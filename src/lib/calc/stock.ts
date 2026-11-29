export interface StockLine { id: string; name: string; pricePerG: number | null }
export interface StockNeed { material_id: string; grams: number }
export interface StockRow {
  id: string; name: string; tracked: boolean; stock: number; need: number; short: number;
  pricePerG: number | null; cost: number | null; value: number | null;
}
/** Voorraad naast de behoefte van geplande batches. Niet-bijgehouden materiaal is geen 0, maar onbekend. */
export function stockOverview(lines: StockLine[], stock: Record<string, number>, needs: StockNeed[]) {
  const need = new Map<string, number>();
  for (const n of needs) need.set(n.material_id, (need.get(n.material_id) ?? 0) + n.grams);
  const rows: StockRow[] = lines.map((l) => {
    const tracked = stock[l.id] != null;
    const have = stock[l.id] ?? 0;
    const want = need.get(l.id) ?? 0;
    const short = tracked ? Math.max(0, want - have) : 0;
    return {
      ...l, tracked, stock: have, need: want, short,
      cost: short > 0 && l.pricePerG != null ? short * l.pricePerG : null,
      value: tracked && l.pricePerG != null ? have * l.pricePerG : null,
    };
  });
  const shopping = rows.filter((r) => r.short > 0).sort((a, b) => b.short - a.short || a.name.localeCompare(b.name));
  const totalCost = shopping.reduce((s, r) => s + (r.cost ?? 0), 0);
  const unknownPrice = shopping.some((r) => r.cost == null);
  return { rows, shopping, totalCost, unknownPrice };
}
