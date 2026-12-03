'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import { STARTER, starterRows } from '@/lib/materials/starter';
import { BATCH_MODULES, STAGES, parseIdeaConfig, parseStageModules, parseStages } from '@/lib/batches/calc';
import { IFRA_CATS, num, parseAllergens, parseCsv, parseIfra, parseIfraStandardsCsv, materialFromRow, allergenFromRow, STARTER_ALLERGENS, type IfraStandardRow } from '@/lib/materials';
import { IFRA_OVERVIEW_URL, ifraLimitsByCas, normName, parseIfraOverview } from '@/lib/ifra/table';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');

export interface MatState { errors?: Record<string, string>; error?: string }
export async function saveMaterial(_: MatState, fd: FormData): Promise<MatState> {
  const { t } = await getT(); const s = await auth(); const errors: Record<string, string> = {};
  const txt = (k: string) => String(fd.get(k) ?? '').trim() || null;
  const numF = (k: string, min = 0, max = 1e9) => { const raw = String(fd.get(k) ?? '').trim(); if (!raw) return null; const n = num(raw); if (n == null || n < min || n > max) { errors[k] = t('errMatNum'); return null; } return n; };
  const name = String(fd.get('name') ?? '').trim(); if (!name) errors.name = t('errMatName');
  const dilRaw = String(fd.get('dilution_pct') ?? '100').trim(); const dil = num(dilRaw) ?? 100; if (!(dil > 0 && dil <= 100)) errors.dilution_pct = t('errMatPct');
  const price = numF('price'), pack = numF('pack_g'), density = numF('density', 0.01, 5), tenacity = numF('tenacity_hours', 0, 1000), lowStockG = numF('low_stock_g', 0, 1e9);
  if (Object.keys(errors).length) return { errors };
  const st = num(String(fd.get('strength') ?? ''));
  const pos = String(fd.get('note_position') ?? '');
  const row = {
    name: name.slice(0, 160), inci: txt('inci'), cas: txt('cas'), supplier_name: txt('supplier_name'), parent_id: txt('parent_id'), dilution_pct: dil, solvent: txt('solvent'), is_solvent: fd.get('is_solvent') === 'on',
    price, pack_g: pack, density, odor_desc: txt('odor_desc'), family: txt('family'), note_position: ['top', 'heart', 'base'].includes(pos) ? pos : null, tenacity_hours: tenacity,
    strength: st && st >= 1 && st <= 4 ? Math.round(st) : null, ifra: parseIfra(String(fd.get('ifra') ?? '')), ifra_amendment: txt('ifra_amendment'), allergens: parseAllergens(String(fd.get('allergens') ?? '')),
    low_stock_g: lowStockG,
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
/** Korte code uit de naam, zodat je er zelf geen hoeft te verzinnen. */
const autoCode = (name: string) => {
  const s = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (s.slice(0, 5) || 'FORM').padEnd(2, 'X');
};
export async function createFormula(_: FormulaState, fd: FormData): Promise<FormulaState> {
  const { t } = await getT(); const s = await auth();
  const rawCode = String(fd.get('code') ?? '').trim().toUpperCase();
  const scent = String(fd.get('scent') ?? '').trim();
  const name = String(fd.get('name') ?? '').trim() || scent;
  const inspiration = String(fd.get('inspiration') ?? '').trim().slice(0, 2000);
  const errors: FormulaState['errors'] = {};
  if (rawCode && !/^[A-Z0-9]{2,8}$/.test(rawCode)) errors.code = t('errFCode'); if (!name) errors.name = t('errFName');
  if (errors.code || errors.name) return { errors };
  const { data: prof } = await s.from('profiles').select('ifra_category,solvent').single();
  const base = rawCode || autoCode(name);
  /* Zonder eigen code zoeken we zelf een vrije; met eigen code blijft een botsing een fout. */
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = attempt === 0 ? base : `${base.slice(0, 6)}${attempt + 1}`.slice(0, 8);
    const { data: f, error } = await s.from('formulas').insert({ code, name: name.slice(0, 120) }).select('id').single();
    if (error?.code === '23505') { if (rawCode) return { errors: { code: t('errFExists') } }; continue; }
    if (error || !f) return { error: t('errSave') };
    const { error: e2 } = await s.from('formula_versions').insert({ formula_id: f.id, version: 1, ifra_category: prof?.ifra_category ?? '4', solvent: prof?.solvent ?? null, notes: inspiration || null });
    if (e2) return { error: t('errSave') };
    refresh();
    /* Een idee is een werkplek, geen editor: je landt op het overzicht met je inspiratie en bord. */
    redirect(`/app/atelier/${f.id}`);
  }
  return { errors: { code: t('errFExists') } };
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

/** Voegt de startbibliotheek toe voor deze gebruiker. Wat al bestaat (zelfde CAS of naam) wordt overgeslagen. */
export async function loadStarterMaterials(): Promise<{ n: number; s: number; ok: boolean }> {
  const s = await auth(); const { data } = await s.from('materials').select('cas,name');
  const have = new Set((data ?? []).flatMap((r) => [String(r.cas ?? ''), String(r.name).toLowerCase()]));
  const rows = starterRows().filter((r) => !have.has(r.cas ?? '-') && !have.has(r.name.toLowerCase()));
  for (let i = 0; i < rows.length; i += 50) { const { error } = await s.from('materials').insert(rows.slice(i, i + 50)); if (error) return { n: i, s: STARTER.length - rows.length, ok: false }; }
  refresh(); return { n: rows.length, s: STARTER.length - rows.length, ok: true };
}
/** Brainstormbord per formule: vrije kaartjes met een positie, kleur en tekst. */
const Note = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(600),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  color: z.enum(['sun', 'rose', 'mint', 'sky', 'lilac']),
});
const Board = z.object({ notes: z.array(Note).max(50) });
export async function saveBoard(formulaId: string, board: z.input<typeof Board>): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const parsed = Board.safeParse(board);
  if (!parsed.success) return { ok: false };
  const { error } = await s.from('formulas').update({ board: parsed.data }).eq('id', formulaId);
  return { ok: !error };
}

/** Het productiebord per idee: volgorde, eigen labels en tonen/verbergen. */
const StageSpec = z.object({
  key: z.enum(STAGES),
  label: z.string().trim().max(24).optional(),
  hidden: z.boolean().optional(),
});
const IdeaStages = z.array(StageSpec).min(1).max(STAGES.length);
export async function saveIdeaBoard(formulaId: string, stages: z.input<typeof IdeaStages> | null): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const { data: cur } = await s.from('formulas').select('board_stages').eq('id', formulaId).single();
  const prev = parseIdeaConfig(cur?.board_stages);
  if (stages == null) {
    const nextConfig = {
      inheritWorkflow: true,
      stages: null,
      modules: null,
      prefs: prev.prefs,
    };
    const { error } = await s.from('formulas').update({ board_stages: nextConfig }).eq('id', formulaId);
    refresh(); return { ok: !error };
  }
  const parsed = IdeaStages.safeParse(stages);
  if (!parsed.success) return { ok: false };
  if (new Set(parsed.data.map((stage) => stage.key)).size !== parsed.data.length) return { ok: false };
  const nextConfig = {
    inheritWorkflow: false,
    stages: parseStages(parsed.data),
    modules: prev.modules,
    prefs: prev.prefs,
  };
  const { error } = await s.from('formulas').update({ board_stages: nextConfig }).eq('id', formulaId);
  refresh(); return { ok: !error };
}

const IdeaSettingsSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,8}$/),
  status: z.enum(['draft', 'testing', 'approved', 'archived']),
  inheritWorkflow: z.boolean(),
  stages: IdeaStages,
  modules: z.record(z.enum(STAGES), z.array(z.enum(BATCH_MODULES))),
  prefs: z.object({
    defaultTargetG: z.number().min(0.5).max(1_000_000).nullable().optional(),
    targetConcentratePct: z.number().min(0.5).max(100).nullable().optional(),
    defaultMaturationDays: z.number().int().min(1).max(365).nullable().optional(),
    defaultBottleMl: z.number().min(0.5).max(10_000).nullable().optional(),
    tolerancePct: z.number().min(0.1).max(25).nullable().optional(),
  }),
});

export async function saveIdeaSettings(
  formulaId: string,
  payload: z.input<typeof IdeaSettingsSchema>,
): Promise<{ ok: boolean; reason?: 'code_taken' | 'invalid' | 'db' }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false, reason: 'invalid' };
  const parsed = IdeaSettingsSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, reason: 'invalid' };

  const cleanConfig = {
    inheritWorkflow: parsed.data.inheritWorkflow,
    stages: parsed.data.inheritWorkflow ? null : parseStages(parsed.data.stages),
    modules: parsed.data.inheritWorkflow ? null : parseStageModules({ batch_modules: parsed.data.modules }),
    prefs: {
      defaultTargetG: parsed.data.prefs.defaultTargetG ?? null,
      targetConcentratePct: parsed.data.prefs.targetConcentratePct ?? null,
      defaultMaturationDays: parsed.data.prefs.defaultMaturationDays ?? null,
      defaultBottleMl: parsed.data.prefs.defaultBottleMl ?? null,
      tolerancePct: parsed.data.prefs.tolerancePct ?? null,
    },
  };

  const { error } = await s
    .from('formulas')
    .update({
      name: parsed.data.name,
      code: parsed.data.code,
      status: parsed.data.status,
      board_stages: cleanConfig,
    })
    .eq('id', formulaId);

  if (error) {
    if (error.code === '23505') return { ok: false, reason: 'code_taken' };
    return { ok: false, reason: 'db' };
  }

  refresh();
  return { ok: true };
}

/** Geuren die je bij een idee wilt gebruiken, per notenpositie. Nog geen recept, wel richting. */
const ScentIdea = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  position: z.enum(['top', 'heart', 'base']),
  family: z.string().trim().max(40).nullable().optional(),
});
const ScentIdeas = z.object({ items: z.array(ScentIdea).max(60) });
export async function saveScentIdeas(formulaId: string, data: z.input<typeof ScentIdeas>): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(formulaId).success) return { ok: false };
  const parsed = ScentIdeas.safeParse(data);
  if (!parsed.success) return { ok: false };
  const { error } = await s.from('formulas').update({ scent_ideas: parsed.data }).eq('id', formulaId);
  return { ok: !error };
}

/** Alleen de idee-tekst van een versie bewaren, zodat het atelier-overzicht een werkplek is en niet alleen een samenvatting. */
export async function saveVersionNotes(versionId: string, notes: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!z.string().uuid().safeParse(versionId).success) return { ok: false };
  const { error } = await s.from('formula_versions').update({ notes: String(notes).slice(0, 2000) }).eq('id', versionId);
  refresh(); return { ok: !error };
}

/* Voorraad: loten per grondstof. De som is wat de editor als beschikbaar ziet. */
const Lot = z.object({
  qty_g: z.number().positive().max(10_000_000),
  lot_code: z.string().trim().max(60).optional(),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  opened_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});
export async function addLot(materialId: string, payload: z.input<typeof Lot>): Promise<{ ok: boolean }> {
  const s = await auth(); const p = Lot.safeParse(payload);
  if (!p.success || !z.string().uuid().safeParse(materialId).success) return { ok: false };
  const { error } = await s.from('material_lots').insert({
    material_id: materialId, qty_g: Math.round(p.data.qty_g * 1000) / 1000, lot_code: p.data.lot_code || null,
    received_on: p.data.received_on, opened_on: p.data.opened_on, expires_on: p.data.expires_on,
  });
  refresh(); return { ok: !error };
}
export async function deleteLot(id: string): Promise<{ ok: boolean }> {
  const s = await auth(); if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('material_lots').delete().eq('id', id);
  refresh(); return { ok: !error };
}

/** Zet IFRA-limieten op je grondstoffen, op CAS. Bestaande limieten blijven staan tenzij je overschrijft. */
async function applyIfraRows(s: Awaited<ReturnType<typeof createClient>>, rows: IfraStandardRow[], overwrite: boolean, byName?: Map<string, IfraStandardRow>) {
  const byCas = new Map(rows.map((r) => [r.cas.trim(), r]));
  const { data } = await s.from('materials').select('id,name,cas,ifra,ifra_amendment');
  let matched = 0, none = 0;
  for (const m of data ?? []) {
    const cas = String(m.cas ?? '').trim();
    const ref = byCas.get(cas) ?? byName?.get(normName(String(m.name ?? '')));
    if (!ref || !Object.keys(ref.limits).length) {
      /* Geen standaard voor deze stof: vastleggen dat we gekeken hebben, zodat de check neutraal blijft. */
      if (cas && !m.ifra && m.ifra_amendment !== 'none') {
        const { error } = await s.from('materials').update({ ifra_amendment: 'none' }).eq('id', m.id);
        if (!error) none++;
      }
      continue;
    }
    const existing = (m.ifra as Record<string, number> | null) ?? null;
    const limits = overwrite || !existing ? ref.limits : { ...ref.limits, ...existing };
    const { error } = await s.from('materials').update({ ifra: limits, ifra_amendment: ref.amendment ?? (m.ifra_amendment as string | null) ?? null }).eq('id', m.id);
    if (!error) matched++;
  }
  refresh();
  return { n: rows.length, matched, none };
}

/** Past een zelf aangeleverde IFRA-tabel toe (CSV, lang formaat). */
export async function applyIfraStandards(text: string, overwrite: boolean): Promise<{ n: number; matched: number; none: number } | { error: true }> {
  const s = await auth();
  const rows = parseIfraStandardsCsv(String(text).slice(0, 2_000_000)).slice(0, 5000);
  if (!rows.length) return { error: true };
  return applyIfraRows(s, rows, overwrite);
}

/**
 * Haalt de officiële IFRA Standards Overview rechtstreeks bij IFRA en past hem toe.
 * Zo hoeft niemand limieten over te typen; de data wordt niet meegeleverd in de app.
 */
export async function loadIfraTable(overwrite: boolean): Promise<{ standards: number; n: number; matched: number; none: number; unsure: number; groups: number } | { error: true }> {
  const s = await auth();
  let bytes: Uint8Array;
  try {
    const res = await fetch(IFRA_OVERVIEW_URL, { cache: 'no-store', signal: AbortSignal.timeout(25_000), headers: { 'user-agent': 'Geurlab/1.0' } });
    if (!res.ok) return { error: true };
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 5_000_000) return { error: true };
    bytes = new Uint8Array(buf);
  } catch { return { error: true }; }
  let standards;
  try { standards = parseIfraOverview(bytes); } catch { return { error: true }; }
  if (!standards.length) return { error: true };
  const { rows, unsure, groups, byName } = ifraLimitsByCas(standards);
  if (!rows.length) return { error: true };
  const r = await applyIfraRows(s, rows, overwrite, byName);
  return { standards: standards.length, n: r.n, matched: r.matched, none: r.none, unsure, groups };
}
