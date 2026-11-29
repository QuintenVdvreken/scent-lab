'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { nextBatchNumber } from '@/lib/calc/batch';
import { canMove } from '@/lib/batchcalc';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');
const uuid = z.string().uuid();

/** Maakt een batch met automatisch batchnummer. Bij een botsing op hetzelfde nummer probeert het nog een keer. */
export async function createBatch(versionId: string, targetG: number): Promise<{ ok: boolean; id?: string }> {
  const s = await auth(); if (!uuid.safeParse(versionId).success || !(targetG > 0 && targetG <= 1_000_000)) return { ok: false };
  const { data: v } = await s.from('formula_versions').select('formula_id').eq('id', versionId).single();
  const { data: f } = v ? await s.from('formulas').select('code').eq('id', v.formula_id).single() : { data: null };
  const { data: prof } = await s.from('profiles').select('batch_format').single();
  if (!f) return { ok: false };
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: existing } = await s.from('batches').select('number');
    const number = nextBatchNumber(prof?.batch_format ?? 'GL-{YY}{MM}{DD}-{CODE}-{NN}', new Date(), String(f.code), (existing ?? []).map((r) => String(r.number)));
    const { data, error } = await s.rpc('create_batch', { p_version: versionId, p_target: Math.round(targetG * 1000) / 1000, p_number: number });
    if (!error && data) { refresh(); return { ok: true, id: data as string }; }
    if (error?.code !== '23505') break;
  }
  return { ok: false };
}
const Weights = z.object({ items: z.array(z.object({ id: z.string().uuid(), actual_g: z.number().min(0).max(1_000_000).nullable(), lot_code: z.string().max(60) })).max(80), notes: z.string().max(2000) });
/** Boekt het verschil tussen de oude en nieuwe weging af op de loten (eerst wat het eerst verloopt). */
async function adjustStock(
  s: Awaited<ReturnType<typeof createClient>>,
  before: { id: string; material_id: string; actual_g: number | null }[],
  items: { id: string; actual_g: number | null }[],
) {
  const prev = new Map(before.map((b) => [b.id, b]));
  const delta = new Map<string, number>();
  for (const it of items) {
    const b = prev.get(it.id); if (!b) continue;
    const d = Number(it.actual_g ?? 0) - Number(b.actual_g ?? 0);
    if (d) delta.set(b.material_id, (delta.get(b.material_id) ?? 0) + d);
  }
  if (!delta.size) return 0;
  const { data: lots } = await s.from('material_lots').select('id,material_id,qty_g').in('material_id', [...delta.keys()]).order('expires_on', { ascending: true, nullsFirst: false });
  if (!lots?.length) return 0;
  let short = 0;
  for (const [mid, d] of delta) {
    const mine = lots.filter((l) => l.material_id === mid);
    if (!mine.length) continue; // voorraad niet bijgehouden
    if (d < 0) { const lot = mine[0]; await s.from('material_lots').update({ qty_g: Math.round((Number(lot.qty_g ?? 0) - d) * 1000) / 1000 }).eq('id', lot.id); continue; }
    let need = d;
    for (const lot of mine) {
      if (need <= 0.0005) break;
      const have = Number(lot.qty_g ?? 0); if (have <= 0) continue;
      const take = Math.min(have, need);
      const { error } = await s.from('material_lots').update({ qty_g: Math.round((have - take) * 1000) / 1000 }).eq('id', lot.id);
      if (!error) need -= take;
    }
    if (need > 0.0005) short++;
  }
  return short;
}
export async function saveWeights(batchId: string, payload: z.input<typeof Weights>): Promise<{ ok: boolean; status?: string; short?: number }> {
  const s = await auth(); const p = Weights.safeParse(payload); if (!p.success || !uuid.safeParse(batchId).success) return { ok: false };
  const { data: before } = await s.from('batch_items').select('id,material_id,actual_g').eq('batch_id', batchId);
  const items = p.data.items.map((i) => ({ id: i.id, actual_g: i.actual_g == null ? '' : String(Math.round(i.actual_g * 1000) / 1000), lot_code: i.lot_code.trim() }));
  const { data, error } = await s.rpc('save_batch_weights', { p_batch: batchId, p_items: items, p_notes: p.data.notes });
  if (error) { refresh(); return { ok: false }; }
  const short = await adjustStock(s, (before ?? []) as unknown as { id: string; material_id: string; actual_g: number | null }[], p.data.items);
  refresh(); return { ok: true, status: data as string, short };
}
/** Zet de batch een stap verder. Vrijgeven gaat apart, want dat vergrendelt de batch. */
export async function setBatchStatus(batchId: string, to: string, maturationDays?: number): Promise<{ ok: boolean }> {
  const s = await auth(); if (!uuid.safeParse(batchId).success || to === 'released') return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked').eq('id', batchId).single();
  if (!b || b.locked || !canMove(String(b.status), to)) return { ok: false };
  const patch: Record<string, unknown> = { status: to };
  if (to === 'maturing') {
    const days = Math.round(Number(maturationDays)); if (!(days >= 1 && days <= 365)) return { ok: false };
    const d = new Date(); d.setDate(d.getDate() + days); patch.maturation_days = days; patch.maturation_until = d.toISOString().slice(0, 10);
  }
  const { error } = await s.from('batches').update(patch).eq('id', batchId); refresh(); return { ok: !error };
}
const Release = z.object({ bottles: z.number().int().min(1).max(100000), bottle_ml: z.number().min(1).max(10000), ingredients: z.array(z.string().trim().min(1).max(120)).min(1).max(120), allergens: z.array(z.string().trim().min(1).max(120)).max(120) });
export async function releaseBatch(batchId: string, payload: z.input<typeof Release>): Promise<{ ok: boolean }> {
  const s = await auth(); const p = Release.safeParse(payload); if (!p.success || !uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked').eq('id', batchId).single();
  if (!b || b.locked || b.status !== 'bottled') return { ok: false };
  const { error } = await s.from('batches').update({ status: 'released', locked: true, released_at: new Date().toISOString(), bottles: p.data.bottles, bottle_ml: p.data.bottle_ml, label: { ingredients: p.data.ingredients, allergens: p.data.allergens } }).eq('id', batchId);
  refresh(); return { ok: !error };
}
