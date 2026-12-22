/*
 * Verder werken met een gemengde batch: wat er in het glas zit, wat er bij kan en wat er overblijft na splitsen.
 * Puur rekenwerk in gram, gedeeld door de panelen (client) en de acties (server), zodat beide hetzelfde zeggen.
 */
import { productOf, type BatchSnapshot, type SnapItem } from '@/lib/batches/snapshot';
import { carrierGrams, round1 } from '@/lib/formulas/product';

export const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** Verschillen hieronder zijn afronding. */
export const EPS = 0.0005;
/** Minder dan dit in het glas is op. */
export const LEFT_MIN = 0.1;

export interface MixRow {
  id: string;
  material_id: string;
  planned_g: number;
  actual_g: number | null;
}

/** Welke snapshotregel bij welke batchregel hoort: op id, en bij oude batches per grondstof in volgorde. */
export function matchItems(rows: { id: string; material_id: string }[], items: SnapItem[]): Map<string, SnapItem> {
  const out = new Map<string, SnapItem>();
  const byId = new Map(items.flatMap((item) => (item.item_id ? [[item.item_id, item] as const] : [])));
  const loose = new Map<string, SnapItem[]>();
  for (const item of items) if (!item.item_id) loose.set(item.material_id, [...(loose.get(item.material_id) ?? []), item]);
  for (const row of rows) {
    const hit = byId.get(row.id) ?? loose.get(row.material_id)?.shift();
    if (hit) out.set(row.id, hit);
  }
  return out;
}

export interface GlassLine {
  row_id: string;
  material_id: string;
  grams: number;
  carrier: boolean;
}
export interface Glass {
  oil: number;
  carrier: number;
  total: number;
  lines: GlassLine[];
}

/** Wat er nu in het glas zit, met de echt gewogen grammen. */
export function glassOf(rows: MixRow[], snapshot: BatchSnapshot): Glass {
  const items = matchItems(rows, snapshot.items ?? []);
  /* Oude batches hadden de alcohol als gewone regel in de formule: dan zijn de oplosmiddelen de drager. */
  const legacy = !snapshot.trial && !snapshot.product && productOf(snapshot).kind === 'spray';
  const lines = rows
    .filter((row) => Number(row.actual_g ?? 0) > 0)
    .map((row) => {
      const item = items.get(row.id);
      const carrier = item ? Boolean(item.carrier || (legacy && item.is_solvent)) : row.material_id === snapshot.product?.carrier_id;
      return { row_id: row.id, material_id: row.material_id, grams: Number(row.actual_g), carrier };
    });
  const sum = (carrier: boolean) => round3(lines.reduce((a, line) => a + (line.carrier === carrier ? line.grams : 0), 0));
  const oil = sum(false);
  const carrier = sum(true);
  return { oil, carrier, total: round3(oil + carrier), lines };
}

/**
 * Verdeelt een gewicht naar verhouding, op 0,001 g, en de som klopt precies (grootste rest eerst). Een regel met
 * gewicht houdt minstens 0,001 g: zo valt een spoor nooit van het etiket.
 */
export function spread(total: number, weights: number[]): number[] {
  const mg = Math.round(total * 1000);
  const sum = weights.reduce((a, w) => a + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (w / sum) * mg);
  const out = raw.map(Math.floor);
  const byRest = raw.map((_, i) => i).sort((a, b) => raw[b] - out[b] - (raw[a] - out[a]) || a - b);
  let rest = mg - out.reduce((a, v) => a + v, 0);
  for (const i of byRest) if (rest-- > 0) out[i]++;
  for (let i = 0; i < out.length; i++) {
    if (weights[i] <= 0 || out[i] > 0) continue;
    const big = out.indexOf(Math.max(...out));
    if (out[big] < 2) break;
    out[big]--;
    out[i] = 1;
  }
  return out.map((v) => v / 1000);
}

/** Een deel dat uit een batch genomen is. */
export interface MixPart {
  id: string;
  number: string;
  status: string;
  taken_g: number;
  poured_at: string | null;
  /** Som van wat er echt overgegoten is. */
  poured_g: number;
}

export const partUsed = (part: Pick<MixPart, 'status' | 'taken_g' | 'poured_at' | 'poured_g'>) =>
  part.poured_at ? part.poured_g : part.status === 'rejected' ? 0 : part.taken_g;

/** Wat er nog in het glas zit nadat de delen eruit zijn. */
export const leftOf = (total: number, parts: Parameters<typeof partUsed>[0][]) => Math.max(0, round3(total - parts.reduce((a, part) => a + partUsed(part), 0)));

/** Hoeveel drager er nog bij moet voor deze sterkte (negatief: er zit al te veel in). */
export const carrierNeed = (oil: number, carrierNow: number, pct: number) => round3(carrierGrams(oil, pct) - carrierNow);

export const strengthOf = (oil: number, carrier: number) => (oil + carrier > 0 ? round1((oil / (oil + carrier)) * 100) : 0);

/**
 * Een formuleversie uit wat er in het glas zit: de olie geschaald naar de grootte van de oude versie.
 * `rows` staat per regel, `items` per grondstof; samen altijd even zwaar.
 */
export function versionLines(lines: { material_id: string; grams: number }[], targetOil: number): { rows: number[]; items: { material_id: string; grams: number }[] } {
  const rows = spread(targetOil, lines.map((line) => line.grams));
  const byMaterial = new Map<string, number>();
  lines.forEach((line, i) => byMaterial.set(line.material_id, round3((byMaterial.get(line.material_id) ?? 0) + rows[i])));
  return { rows, items: [...byMaterial].map(([material_id, grams]) => ({ material_id, grams })) };
}

/** De regels van geplande batches die nog van je voorraad af gaan: niet gewogen, en niet uit een andere batch gegoten. */
export function stillToWeigh(rows: { id?: unknown; material_id: unknown; planned_g: unknown; actual_g?: unknown }[], baseIds: ReadonlySet<string>): { material_id: string; grams: number }[] {
  return rows.filter((row) => row.actual_g == null && !baseIds.has(String(row.id))).map((row) => ({ material_id: String(row.material_id), grams: Number(row.planned_g) }));
}

/** Voor de voortgang: alles wat uit een andere batch komt is één handeling (overgieten), dus één regel. */
export function foldBase<T extends { id?: unknown; planned_g: number | null; actual_g: number | null }>(rows: T[], baseIds: ReadonlySet<string>): { planned_g: number | null; actual_g: number | null }[] {
  const poured = rows.filter((row) => baseIds.has(String(row.id)));
  if (!poured.length) return rows;
  const sum = (key: 'planned_g' | 'actual_g') => round3(poured.reduce((a, row) => a + Number(row[key] ?? 0), 0));
  return [{ planned_g: sum('planned_g'), actual_g: poured.every((row) => row.actual_g != null) ? sum('actual_g') : null }, ...rows.filter((row) => !baseIds.has(String(row.id)))];
}

/** Hoeveel gram per variant als je niets kiest: gelijke delen, en een beetje over. */
export function defaultPart(left: number, n: number): number {
  const each = (left * 0.95) / n;
  return each >= 0.05 ? round3(Math.floor(each / 0.05 + 1e-9) * 0.05) : Math.floor(each * 1000) / 1000;
}

/** Hoeveel alcohol een variant krijgt, gerekend op de olie die er echt in zit (wat nog open is: het plan). */
export function carrierTarget(rows: { planned_g: number; actual_g: number | null; carrier: boolean }[], pct: number): number {
  return Math.max(0, carrierNeed(rows.reduce((sum, row) => sum + (row.carrier ? 0 : (row.actual_g ?? row.planned_g)), 0), 0, pct));
}
