import { devBand, tolG, type DevLevel } from '@/lib/batches/calc';
import { num } from '@/lib/materials';

/*
 * Rekenwerk van de weegmodus, zonder React. Alles wat in batches.label.weigh staat, komt hier binnen
 * via parseWeighLabel (verdedigend: ontbrekende of rare waarden worden standaardwaarden).
 * planned_g verandert nooit: een herschaling geldt alleen bij het tonen (effectiveTargets).
 */

export type Tare = 'line' | 'cumulative';
export type SkipReason = 'stock' | 'omit';
export interface Rescale {
  /** De regel waarna herschaald is: alle latere regels krijgen de factor. */
  after: string;
  factor: number;
  at: string;
}
export interface TopUp {
  id: string;
  g: number;
  at: string;
}
export interface WeighEvent {
  type: string;
  id?: string;
  at: string;
  g?: number;
  dpct?: number;
}
export interface WeighLabel {
  tare: Tare;
  rescales: Rescale[];
  skips: Record<string, SkipReason>;
  tol: Record<string, number>;
  topups: TopUp[];
  events: WeighEvent[];
}
export interface WeighLine {
  id: string;
  planned: number;
  /** Kleinste stap van de weegschaal voor deze regel, in gram. */
  res: number;
  isSolvent?: boolean;
}
export type Values = Record<string, number | null | undefined>;
export interface DevStatus {
  band: DevLevel;
  dir: 'under' | 'ok' | 'over';
  dg: number;
  dpct: number;
}

export const MAX_RESCALES = 80;
export const MAX_EVENTS = 200;
export const MAX_TOPUPS = 200;

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const emptyWeigh = (): WeighLabel => ({ tare: 'line', rescales: [], skips: {}, tol: {}, topups: [], events: [] });

/** Leest label.weigh uit het batchlabel. Alles wat niet klopt valt weg; lijsten zijn begrensd. */
export function parseWeighLabel(label: unknown): WeighLabel {
  const raw = isObj(label) && isObj(label.weigh) ? label.weigh : {};
  const out = emptyWeigh();
  if (raw.tare === 'cumulative') out.tare = 'cumulative';
  if (Array.isArray(raw.rescales)) {
    out.rescales = raw.rescales
      .filter((r): r is Rescale => isObj(r) && isStr(r.after) && isNum(r.factor) && r.factor > 0.2 && r.factor < 5)
      .slice(0, MAX_RESCALES)
      .map((r) => ({ after: r.after, factor: r.factor, at: isStr(r.at) ? r.at : '' }));
  }
  if (isObj(raw.skips)) {
    for (const [id, why] of Object.entries(raw.skips)) if (why === 'stock' || why === 'omit') out.skips[id] = why;
  }
  if (isObj(raw.tol)) {
    for (const [id, pct] of Object.entries(raw.tol)) if (isNum(pct) && pct >= 0.1 && pct <= 50) out.tol[id] = pct;
  }
  if (Array.isArray(raw.topups)) {
    out.topups = raw.topups
      .filter((t): t is TopUp => isObj(t) && isStr(t.id) && isNum(t.g) && t.g > 0)
      .slice(-MAX_TOPUPS)
      .map((t) => ({ id: t.id, g: t.g, at: isStr(t.at) ? t.at : '' }));
  }
  if (Array.isArray(raw.events)) {
    out.events = raw.events
      .filter((e): e is WeighEvent => isObj(e) && isStr(e.type) && isStr(e.at))
      .slice(-MAX_EVENTS)
      .map((e) => ({
        type: e.type,
        at: e.at,
        ...(isStr(e.id) ? { id: e.id } : {}),
        ...(isNum(e.g) ? { g: e.g } : {}),
        ...(isNum(e.dpct) ? { dpct: e.dpct } : {}),
      }));
  }
  return out;
}

/** De tarra die bij deze batch bewaard is, of null als er nog niets gekozen is. */
export function storedTare(label: unknown): Tare | null {
  const raw = isObj(label) && isObj(label.weigh) ? label.weigh : null;
  return raw?.tare === 'cumulative' || raw?.tare === 'line' ? raw.tare : null;
}

/** Doel per regel: plan × alle factoren van herschalingen op eerdere regels (ook de drager). */
export function effectiveTargets(lines: WeighLine[], weigh: Pick<WeighLabel, 'rescales'>): Record<string, number> {
  const byAfter = new Map<string, number>();
  for (const r of weigh.rescales) byAfter.set(r.after, (byAfter.get(r.after) ?? 1) * r.factor);
  const out: Record<string, number> = {};
  let factor = 1;
  for (const line of lines) {
    out[line.id] = line.planned * factor;
    factor *= byAfter.get(line.id) ?? 1;
  }
  return out;
}

/** Band en richting van een weging tegen het doel, met het verschil in gram en procent. */
export function devStatus(target: number, actual: number, tolPct: number, res: number): DevStatus {
  const band = devBand(target, actual, tolPct, res);
  const dg = actual - target;
  const dpct = target > 0 ? (dg / target) * 100 : 0;
  return { band, dir: band === 'ok' ? 'ok' : dg > 0 ? 'over' : 'under', dg, dpct };
}

/** Alleen de band "over" (meer dan drie keer de tolerantie) vraagt iets; ok en warn bevestigen meteen. */
export function promptFor(status: DevStatus): 'none' | 'over' | 'under' {
  if (status.band !== 'over') return 'none';
  return status.dir === 'over' ? 'over' : 'under';
}

/** Toleranties in gram, met de eigen marge per regel als die er is. */
export const lineTol = (target: number, line: WeighLine, weigh: Pick<WeighLabel, 'tol'>, pct: number) =>
  tolG(target, weigh.tol[line.id] ?? pct, line.res);

/** Bijvullen na een herschaling bij regel `overIndex`: elke eerdere, gewogen en niet overgeslagen regel × (factor − 1). */
export function topUps(lines: WeighLine[], values: Values, overIndex: number, factor: number, skips: Record<string, SkipReason> = {}) {
  const out: { id: string; g: number }[] = [];
  lines.slice(0, Math.max(0, overIndex)).forEach((line) => {
    const actual = values[line.id];
    if (actual == null || skips[line.id] || actual <= 0) return;
    out.push({ id: line.id, g: (factor - 1) * actual });
  });
  return out;
}

/**
 * Wat elke regel nog moet bijkrijgen om de verhouding te herstellen na alle herschalingen op latere regels.
 * Wat al bijgevuld is (weigh.topups) telt mee.
 */
export function pendingTopUps(lines: WeighLine[], values: Values, weigh: Pick<WeighLabel, 'rescales' | 'skips' | 'topups'>): Record<string, number> {
  const index = new Map(lines.map((line, i) => [line.id, i]));
  const out: Record<string, number> = {};
  lines.forEach((line, i) => {
    const actual = values[line.id];
    if (actual == null || weigh.skips[line.id] || actual <= 0) return;
    const factor = weigh.rescales.reduce((f, r) => ((index.get(r.after) ?? -1) > i ? f * r.factor : f), 1);
    const added = weigh.topups.filter((t) => t.id === line.id).reduce((sum, t) => sum + t.g, 0);
    const need = (actual - added) * factor - actual;
    if (need > 0.0005) out[line.id] = need;
  });
  return out;
}

/** "De batch wordt X g": wat gewogen is plus de doelen van wat nog open staat. */
export function projectedTotal(lines: WeighLine[], values: Values, targets: Record<string, number>) {
  return lines.reduce((sum, line) => sum + (values[line.id] ?? targets[line.id]), 0);
}

/** Wat de weegschaal toont vóór regel `index` bij cumulatief wegen (overgeslagen regels tellen 0). */
export function previousTotal(index: number, lines: WeighLine[], values: Values) {
  return lines.slice(0, index).reduce((sum, line) => sum + (values[line.id] ?? 0), 0);
}

/** "Giet tot": het vorige totaal plus het doel van deze regel. */
export function cumulativeTarget(index: number, lines: WeighLine[], values: Values, targets: Record<string, number>) {
  return previousTotal(index, lines, values) + targets[lines[index].id];
}

/** Het gewicht van één regel uit de aflezing; null als de aflezing onder het vorige totaal ligt. */
export function lineFromReading(reading: number, prevTotal: number): number | null {
  if (reading < prevTotal - 1e-9) return null;
  return Math.round((reading - prevTotal) * 1000) / 1000;
}

/** De eerste regel die nog niet gewogen is, of -1. */
export const firstOpen = (lines: WeighLine[], values: Values) => lines.findIndex((line) => values[line.id] == null);

/** De volgende ongewogen regel na `index` (rondom), nooit `index` zelf; -1 als er geen meer is. */
export function nextOpen(lines: WeighLine[], values: Values, index: number) {
  for (let step = 1; step < lines.length; step++) {
    const i = (index + step) % lines.length;
    if (values[lines[i].id] == null) return i;
  }
  return -1;
}

/** Voortgang: aantal gewogen, totaal, grammen, het totale doel en de afwijking van wat al gewogen is. Overgeslagen regels tellen niet mee in het doel. */
export function weighTotals(lines: WeighLine[], values: Values, targets: Record<string, number>, skips: Record<string, SkipReason> = {}) {
  let done = 0;
  let grams = 0;
  let target = 0;
  let doneTarget = 0;
  for (const line of lines) {
    const actual = values[line.id];
    if (!skips[line.id]) target += targets[line.id];
    if (actual == null) continue;
    done++;
    grams += actual;
    if (!skips[line.id]) doneTarget += targets[line.id];
  }
  const deltaPct = doneTarget > 0 ? ((grams - doneTarget) / doneTarget) * 100 : 0;
  return { done, total: lines.length, grams, target, deltaPct };
}

/** Getal uit wat je typte (komma of punt); negatief of onleesbaar wordt null. */
export function parseAmount(text: string): number | null {
  const value = num(text);
  return value == null || value < 0 ? null : value;
}

/** Wat een weegschaal als toetsenbord stuurt ("ST,+00006.300 g"): alleen het getal ("6.300"). */
export function stripScaleInput(text: string): string {
  const match = text.match(/\d+(?:[.,]\d*)?/);
  return match ? match[0].replace(/^0+(?=\d)/, '') : '';
}

/** Onder 1 g ook in milligram: "≈ 412 mg". */
export function mgHint(g: number): string | null {
  return g > 0 && g < 1 ? `≈ ${Math.round(g * 1000)} mg` : null;
}

/** Voegt een gebeurtenis toe aan het weeglogboek en houdt de laatste 200. */
export function appendEvent(weigh: WeighLabel, event: WeighEvent): WeighLabel {
  return { ...weigh, events: [...weigh.events, event].slice(-MAX_EVENTS) };
}

/** Tijdstip van de laatste weeggebeurtenis, of null. */
export function lastEventTime(weigh: Pick<WeighLabel, 'events'>): string | null {
  return weigh.events.at(-1)?.at || null;
}
