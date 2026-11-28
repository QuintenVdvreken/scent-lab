'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getT } from '@/lib/i18n';
import { MATERIAL_COLS, type MaterialRow } from '@/lib/calc/atelier';
import { IFRA_CATS, num, parseAllergens, parseCsv, parseIfra, materialFromRow, allergenFromRow, STARTER_ALLERGENS } from '@/lib/materials';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');

export interface MatState { errors?: Record<string, string>; error?: string }
export async function saveMaterial(_: MatState, fd: FormData): Promise<MatState> {
  const { t } = await getT(); const s = await auth(); const errors: Record<string, string> = {};
  const txt = (k: string) => String(fd.get(k) ?? '').trim() || null;
  const numF = (k: string, min = 0, max = 1e9) => { const raw = String(fd.get(k) ?? '').trim(); if (!raw) return null; const n = num(raw); if (n == null || n < min || n > max) { errors[k] = t('errMatNum'); return null; } return n; };
  const name = String(fd.get('name') ?? '').trim(); if (!name) errors.name = t('errMatName');
  const dilRaw = String(fd.get('dilution_pct') ?? '100').trim(); const dil = num(dilRaw) ?? 100; if (!(dil > 0 && dil <= 100)) errors.dilution_pct = t('errMatPct');
  const price = numF('price'), pack = numF('pack_g'), density = numF('density', 0.01, 5), tenacity = numF('tenacity_hours', 0, 1000);
  if (Object.keys(errors).length) return { errors };
  const st = num(String(fd.get('strength') ?? ''));
  const pos = String(fd.get('note_position') ?? '');
  const row = {
    name: name.slice(0, 160), inci: txt('inci'), cas: txt('cas'), supplier_name: txt('supplier_name'), parent_id: txt('parent_id'), dilution_pct: dil, solvent: txt('solvent'), is_solvent: fd.get('is_solvent') === 'on',
    price, pack_g: pack, density, odor_desc: txt('odor_desc'), family: txt('family'), note_position: ['top', 'heart', 'base'].includes(pos) ? pos : null, tenacity_hours: tenacity,
    strength: st && st >= 1 && st <= 4 ? Math.round(st) : null, ifra: parseIfra(String(fd.get('ifra') ?? '')), allergens: parseAllergens(String(fd.get('allergens') ?? '')),
  };
  const id = String(fd.get('id') ?? '');
  const { error } = id ? await s.from('materials').update(row).eq('id', id) : await s.from('materials').insert(row);
  if (error) return { error: t('errSave') };
  refresh(); redirect(`/app/materials?saved=${encodeURIComponent(row.name)}`);
}
export async function deleteMaterial(id: string) { const s = await auth(); const { error } = await s.from('materials').delete().eq('id', id); refresh(); return { ok: !error, inUse: error?.code === '23503' }; }
export async function restoreMaterial(row: MaterialRow) { const s = await auth(); const { error } = await s.from('materials').insert(row); refresh(); return { ok: !error }; }
export async function makeDilution(id: string, pct: number): Promise<{ ok: boolean; name?: string }> {
  const s = await auth(); if (!(pct > 0 && pct < 100)) return { ok: false };
  const { data } = await s.from('materials').select(MATERIAL_COLS).eq('id', id).single();
  const m = data as unknown as MaterialRow | null; if (!m || m.parent_id) return { ok: false };
  const solvent = m.solvent || 'ethanol', name = `${m.name} ${pct}% in ${solvent}`.slice(0, 160);
  const { error } = await s.from('materials').insert({ name, parent_id: m.id, dilution_pct: pct, solvent, supplier_name: m.supplier_name });
  refresh(); return { ok: !error, name };
}
export async function importMaterials(text: string): Promise<{ n: number; s: number } | { error: true }> {
  const s = await auth(); const rows = parseCsv(String(text).slice(0, 2_000_000)).slice(0, 2000);
  const ok = rows.map(materialFromRow).filter((x): x is NonNullable<typeof x> => !!x);
  if (!rows.length || !ok.length) return { error: true };
  for (let i = 0; i < ok.length; i += 200) { const { error } = await s.from('materials').insert(ok.slice(i, i + 200)); if (error) return { error: true }; }
  refresh(); return { n: ok.length, s: rows.length - ok.length };
}
export async function loadStarterAllergens(): Promise<{ n: number }> {
  const s = await auth(); await s.from('allergen_refs').upsert(STARTER_ALLERGENS.map(([inci, cas]) => ({ inci, cas })), { onConflict: 'user_id,cas' }); refresh(); return { n: STARTER_ALLERGENS.length };
}
export async function importAllergens(text: string): Promise<{ n: number } | { error: true }> {
  const s = await auth(); const rows = parseCsv(String(text).slice(0, 500_000)).map(allergenFromRow).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 500);
  if (!rows.length) return { error: true };
  const { error } = await s.from('allergen_refs').upsert(rows, { onConflict: 'user_id,cas' }); if (error) return { error: true };
  refresh(); return { n: rows.length };
}

export interface FormulaState { errors?: { code?: string; name?: string }; error?: string }
export async function createFormula(_: FormulaState, fd: FormData): Promise<FormulaState> {
  const { t } = await getT(); const s = await auth();
  const code = String(fd.get('code') ?? '').trim().toUpperCase(), name = String(fd.get('name') ?? '').trim();
  const errors: FormulaState['errors'] = {};
  if (!/^[A-Z0-9]{2,8}$/.test(code)) errors.code = t('errFCode'); if (!name) errors.name = t('errFName');
  if (errors.code || errors.name) return { errors };
  const { data: prof } = await s.from('profiles').select('ifra_category,solvent').single();
  const { data: f, error } = await s.from('formulas').insert({ code, name: name.slice(0, 120) }).select('id').single();
  if (error?.code === '23505') return { errors: { code: t('errFExists') } };
  if (error || !f) return { error: t('errSave') };
  const { error: e2 } = await s.from('formula_versions').insert({ formula_id: f.id, version: 1, ifra_category: prof?.ifra_category ?? '4', solvent: prof?.solvent ?? null });
  if (e2) return { error: t('errSave') };
  refresh(); redirect(`/app/atelier/${f.id}`);
}
const Save = z.object({ notes: z.string().max(2000), ifra_category: z.enum(IFRA_CATS as [string, ...string[]]), items: z.array(z.object({ material_id: z.string().uuid(), grams: z.number().min(0).max(1_000_000), flag: z.enum(['strong', 'weak']).nullable() })).max(80) });
export async function saveVersion(versionId: string, payload: z.input<typeof Save>): Promise<{ ok: boolean }> {
  const s = await auth(); const p = Save.safeParse(payload); if (!p.success || !z.string().uuid().safeParse(versionId).success) return { ok: false };
  const items = p.data.items.map((i, position) => ({ ...i, grams: Math.round(i.grams * 1000) / 1000, position, flag: i.flag ?? '' }));
  const { error } = await s.rpc('replace_formula_items', { p_version: versionId, p_notes: p.data.notes, p_ifra: p.data.ifra_category, p_items: items });
  refresh(); return { ok: !error };
}
export async function newVersion(fromVersionId: string): Promise<{ ok: boolean; id?: string; version?: number }> {
  const s = await auth(); if (!z.string().uuid().safeParse(fromVersionId).success) return { ok: false };
  const { data, error } = await s.rpc('clone_formula_version', { p_from: fromVersionId }); if (error || !data) return { ok: false };
  const { data: v } = await s.from('formula_versions').select('version').eq('id', data as string).single();
  refresh(); return { ok: true, id: data as string, version: (v?.version as number) ?? undefined };
}
export async function setFormulaStatus(formulaId: string, status: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!['draft', 'testing', 'approved', 'archived'].includes(status)) return { ok: false };
  const { error } = await s.from('formulas').update({ status }).eq('id', formulaId); refresh(); return { ok: !error };
}
