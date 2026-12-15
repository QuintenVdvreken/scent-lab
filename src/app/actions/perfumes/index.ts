'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { listFrom } from '@/lib/formulas/profile';
import { COLORS, PERFUME_COLS, type PerfumeRow } from '@/lib/types/perfumes';
import { perfumeDraftFromBatch } from '@/lib/perfumes/fromBatch';
export interface PerfumeState { errors?: { name?: string; house?: string }; error?: string; saved?: { name: string } }
const PyrZ = z.object({ top: z.array(z.string()), heart: z.array(z.string()), base: z.array(z.string()) });
const Perfume = z.object({
  name: z.string().trim().min(1).max(120), house: z.string().trim().min(1).max(120), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/), is_tester: z.boolean(),
  profile: z.array(z.number().int().min(0).max(5)).length(6), projection: z.number().int().min(1).max(5), longevity: z.number().int().min(1).max(5),
  pyramid: PyrZ.nullable(), pyramid_src: z.string().max(10).nullable(),
});
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }

export async function savePerfume(_: PerfumeState, fd: FormData): Promise<PerfumeState> {
  const { t } = await getT(); const s = await auth();
  const top = listFrom(String(fd.get('top') ?? '')), heart = listFrom(String(fd.get('heart') ?? '')), base = listFrom(String(fd.get('base') ?? ''));
  const parsed = Perfume.safeParse({
    name: fd.get('name'), house: fd.get('house'), color: fd.get('color') ?? COLORS[0], is_tester: fd.get('is_tester') === 'on',
    profile: [0, 1, 2, 3, 4, 5].map((i) => Number(fd.get(`p${i}`))), projection: Number(fd.get('projection')), longevity: Number(fd.get('longevity')),
    pyramid: top.length + heart.length + base.length ? { top, heart, base } : null, pyramid_src: String(fd.get('pyramid_src') ?? '') || (top.length + heart.length + base.length ? 'user' : null),
  });
  if (!parsed.success) {
    const f = parsed.error.flatten().fieldErrors;
    if (f.name || f.house) return { errors: { name: f.name ? t('errName') : undefined, house: f.house ? t('errHouse') : undefined } };
    return { error: t('errSave') };
  }
  const id = String(fd.get('id') ?? '');
  const { error } = id ? await s.from('perfumes').update({ ...parsed.data, note_check: false }).eq('id', id) : await s.from('perfumes').insert(parsed.data);
  if (error) return { error: t('errSave') };
  revalidatePath('/app', 'layout');
  if (fd.get('then') === 'stay') return { saved: { name: parsed.data.name } };
  redirect(`/app/collection?saved=${encodeURIComponent(parsed.data.name)}`);
}

/** Voorstel voor een nieuw parfum uit een batch, voor het paneel. */
export async function perfumeDraft(batchId: string): Promise<PerfumeRow | null> {
  const s = await auth();
  const { t } = await getT();
  return perfumeDraftFromBatch(s, batchId, t('ownStudioHouse'));
}
export async function deletePerfume(id: string) { const s = await auth(); const { error } = await s.from('perfumes').delete().eq('id', id); revalidatePath('/app', 'layout'); return { ok: !error }; }
export async function restorePerfume(row: PerfumeRow) { const s = await auth(); const { error } = await s.from('perfumes').insert(row); revalidatePath('/app', 'layout'); return { ok: !error }; }

const Patch = z.object({ name: z.string().min(1).max(120).optional(), house: z.string().min(1).max(120).optional(), profile: z.array(z.number().int().min(0).max(5)).length(6).optional(), projection: z.number().int().min(1).max(5).optional(), longevity: z.number().int().min(1).max(5).optional(), pyramid: PyrZ.optional() });
export type PerfumePatch = z.infer<typeof Patch>;
/** Past een parfum aan en geeft de vorige waarden terug, zodat het teruggedraaid kan worden. */
export async function patchPerfume(id: string, patch: PerfumePatch): Promise<{ ok: boolean; before?: PerfumePatch }> {
  const s = await auth(); const p = Patch.safeParse(patch); if (!p.success) return { ok: false };
  const { data } = await s.from('perfumes').select(PERFUME_COLS).eq('id', id).single();
  if (!data) return { ok: false };
  const row = data as unknown as PerfumeRow, before: PerfumePatch = {};
  for (const k of Object.keys(p.data) as (keyof PerfumePatch)[]) (before as Record<string, unknown>)[k] = k === 'pyramid' ? (row.pyramid ?? { top: [], heart: [], base: [] }) : row[k as 'name'];
  const { error } = await s.from('perfumes').update({ ...p.data, note_check: false }).eq('id', id);
  revalidatePath('/app', 'layout');
  return { ok: !error, before };
}

const Items = z.array(z.object({ perfume_id: z.string().uuid(), sprays: z.number().int().min(1).max(12) })).min(1).max(12);
export async function saveMix(name: string, items: { perfume_id: string; sprays: number }[], dominant?: string): Promise<{ id: string } | { error: true }> {
  const s = await auth(); const it = Items.safeParse(items); const n = name.trim().slice(0, 120);
  if (!it.success || !n) return { error: true };
  const { data, error } = await s.from('mixes').insert({ name: n, items: it.data, dominant: dominant ?? null }).select('id').single();
  if (error || !data) return { error: true };
  revalidatePath('/app/log'); return { id: data.id as string };
}
export async function deleteMix(id: string) { const s = await auth(); const { error } = await s.from('mixes').delete().eq('id', id); revalidatePath('/app/log'); return { ok: !error }; }
export async function restoreMix(row: { id: string; name: string; items: unknown; dominant: string | null }) { const s = await auth(); const { error } = await s.from('mixes').insert(row); revalidatePath('/app/log'); return { ok: !error }; }
