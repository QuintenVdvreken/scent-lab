export interface StockLine {
  id: string;
  name: string;
  pricePerG: number | null;
  /** Eigen drempel; leeg = de drempel uit de instellingen. */
  limit?: number | null;
  /** Inhoud van één verpakking, voor het bestelvoorstel bij “bijna op”. */
  packG?: number | null;
}
export interface StockNeed { material_id: string; grams: number }
/** Eén regel voor alle schermen: dashboard, meldingen en voorraadpagina zeggen hetzelfde. */
export type StockStatus = 'untracked' | 'out' | 'short' | 'low' | 'ok';
export interface StockRow {
  id: string; name: string; tracked: boolean; stock: number; need: number; short: number;
  pricePerG: number | null; cost: number | null; value: number | null;
  status: StockStatus;
  /** De drempel die voor deze grondstof geldt. */
  limit: number;
  /** Voorgestelde hoeveelheid om te kopen (g); null als we het niet weten. */
  buy: number | null;
}
/** Onder deze hoeveelheid noemen we een bijgehouden grondstof “bijna op”. */
export const LOW_STOCK_G = 5;
export type LowStockReason = 'out' | 'short' | 'low';
export interface LowStockRow {
  id: string; name: string; stock: number; need: number; reason: LowStockReason;
}

const RANK: Record<StockStatus, number> = { out: 0, short: 1, low: 2, ok: 3, untracked: 4 };

/** De drempel voor één grondstof: eigen drempel, anders die uit de instellingen. */
export function limitFor(line: Pick<StockLine, 'limit'>, fallback = LOW_STOCK_G): number {
  return line.limit != null && line.limit >= 0 ? line.limit : fallback;
}

/** Op, te kort voor gepland werk, bijna op of in orde. Onbekende voorraad is geen waarschuwing. */
export function stockStatus(have: number | undefined, want: number, limit: number): StockStatus {
  if (have == null) return 'untracked';
  if (have <= 0) return 'out';
  if (want > have) return 'short';
  if (have < limit) return 'low';
  return 'ok';
}

function needMap(needs: StockNeed[]) {
  const need = new Map<string, number>();
  for (const n of needs) need.set(n.material_id, (need.get(n.material_id) ?? 0) + n.grams);
  return need;
}

/**
 * Wat vraagt aandacht in de voorraad: op, te kort voor gepland werk of bijna op.
 * Alleen bijgehouden grondstoffen tellen mee; onbekende voorraad is geen waarschuwing.
 */
export function lowStock(lines: StockLine[], stock: Record<string, number>, needs: StockNeed[], limit = LOW_STOCK_G): LowStockRow[] {
  const need = needMap(needs);
  return lines
    .flatMap((line): LowStockRow[] => {
      const want = need.get(line.id) ?? 0;
      const status = stockStatus(stock[line.id], want, limitFor(line, limit));
      return status === 'ok' || status === 'untracked' ? [] : [{ id: line.id, name: line.name, stock: stock[line.id], need: want, reason: status }];
    })
    .sort((a, b) => RANK[a.reason] - RANK[b.reason] || a.name.localeCompare(b.name));
}

/**
 * Voorraad naast de behoefte van geplande batches. Niet-bijgehouden materiaal is geen 0, maar onbekend.
 * De inkooplijst bevat wat te kort is voor geplande batches én wat op of bijna op is.
 */
export function stockOverview(lines: StockLine[], stock: Record<string, number>, needs: StockNeed[], limit = LOW_STOCK_G) {
  const need = needMap(needs);
  const rows: StockRow[] = lines.map((l) => {
    const tracked = stock[l.id] != null;
    const have = stock[l.id] ?? 0;
    const want = need.get(l.id) ?? 0;
    const short = tracked ? Math.max(0, want - have) : 0;
    const own = limitFor(l, limit);
    const status = stockStatus(stock[l.id], want, own);
    /* Te kort: precies wat ontbreekt. Op of bijna op: één verpakking, als we die kennen. */
    const buy = short > 0 ? short : status === 'out' || status === 'low' ? (l.packG && l.packG > 0 ? l.packG : null) : null;
    return {
      id: l.id, name: l.name, pricePerG: l.pricePerG, tracked, stock: have, need: want, short, status, limit: own, buy,
      cost: buy != null && l.pricePerG != null ? buy * l.pricePerG : null,
      value: tracked && l.pricePerG != null ? have * l.pricePerG : null,
    };
  });
  const shopping = rows
    .filter((r) => r.short > 0 || r.status === 'out' || r.status === 'low')
    .sort((a, b) => (b.short > 0 ? 1 : 0) - (a.short > 0 ? 1 : 0) || b.short - a.short || RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name));
  const totalCost = shopping.reduce((s, r) => s + (r.cost ?? 0), 0);
  const unknownPrice = shopping.some((r) => r.cost == null);
  return { rows, shopping, totalCost, unknownPrice };
}
