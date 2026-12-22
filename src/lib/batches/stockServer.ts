import type { createClient } from '@/lib/db/server';

/** Boekt het verschil tussen de oude en nieuwe weging af op de loten (eerst wat het eerst verloopt). */
export async function adjustStock(
  s: Awaited<ReturnType<typeof createClient>>,
  before: { id: string; material_id: string; actual_g: number | null }[],
  items: { id: string; actual_g: number | null }[],
) {
  const prev = new Map(before.map((b) => [b.id, b]));
  const delta = new Map<string, number>();
  for (const it of items) {
    /* Beide aanroepers geven alleen regels mee die in `before` zitten. */
    const b = prev.get(it.id)!;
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
