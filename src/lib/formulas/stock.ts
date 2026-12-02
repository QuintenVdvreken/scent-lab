export interface StockLine { id: string; name: string; pricePerG: number | null; /** Eigen drempel; leeg = de drempel uit de instellingen. */ limit?: number | null }
export interface StockNeed { material_id: string; grams: number }
export interface StockRow {
  id: string; name: string; tracked: boolean; stock: number; need: number; short: number;
  pricePerG: number | null; cost: number | null; value: number | null;
}
/** Onder deze hoeveelheid noemen we een bijgehouden grondstof “bijna op”. */
export const LOW_STOCK_G = 5;
export type LowStockReason = 'out' | 'short' | 'low';
export interface LowStockRow {
  id: string; name: string; stock: number; need: number; reason: LowStockReason;
}
/**
 * Wat vraagt aandacht in de voorraad: op, te kort voor gepland werk of bijna op.
 * Alleen bijgehouden grondstoffen tellen mee; onbekende voorraad is geen waarschuwing.
 */
export function lowStock(lines: StockLine[], stock: Record<string, number>, needs: StockNeed[], limit = LOW_STOCK_G): LowStockRow[] {
  const need = new Map<string, number>();
  for (const n of needs) need.set(n.material_id, (need.get(n.material_id) ?? 0) + n.grams);
  const rank: Record<LowStockReason, number> = { out: 0, short: 1, low: 2 };
  return lines.flatMap((line): LowStockRow[] => {
    const have = stock[line.id];
    if (have == null) return [];
    const want = need.get(line.id) ?? 0;
    const own = line.limit != null && line.limit >= 0 ? line.limit : limit;
    const reason: LowStockReason | null = have <= 0 ? 'out' : want > have ? 'short' : have < own ? 'low' : null;
    return reason ? [{ id: line.id, name: line.name, stock: have, need: want, reason }] : [];
  }).sort((a, b) => rank[a.reason] - rank[b.reason] || a.name.localeCompare(b.name));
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
