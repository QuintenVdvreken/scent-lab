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

/** Het product van alle herschalingen (alleen op regels die in de batch staan); 1 zonder herschaling. */
export function rescaleFactor(lines: WeighLine[], weigh: Pick<WeighLabel, 'rescales'>): number {
  const ids = new Set(lines.map((line) => line.id));
  return weigh.rescales.reduce((f, r) => (ids.has(r.after) ? f * r.factor : f), 1);
}

/** Het geplande aandeel concentraat (Σ gepland zonder draagstof / Σ gepland): de sterkte van de formule, nooit herschaald. */
export function plannedShare(lines: WeighLine[]): number {
  const total = lines.reduce((sum, line) => sum + line.planned, 0);
  const conc = lines.filter((line) => !line.isSolvent).reduce((sum, line) => sum + line.planned, 0);
  return total > 0 ? conc / total : 1;
}

/**
 * Doelen die de verhouding van de formule houden (C1). Zonder herschaling: het plan (= effectiveTargets).
 * Na een herschaling krijgt élke regel plan × alle factoren: een eerdere regel die niet bijgevuld werd toont zo
 * zijn echte tekort, en de regel waar je meeschaalde staat op ✓. Zodra al het concentraat gewogen is, is het doel
 * van de draagstof wat de geplande sterkte geeft bij het concentraat dat je echt woog (verdeeld volgens plan).
 */
export function ratioTargets(lines: WeighLine[], values: Values, weigh: Pick<WeighLabel, 'rescales'>): Record<string, number> {
  const ids = new Set(lines.map((line) => line.id));
  if (!weigh.rescales.some((r) => ids.has(r.after))) return effectiveTargets(lines, weigh);
  const factor = rescaleFactor(lines, weigh);
  const out: Record<string, number> = {};
  for (const line of lines) out[line.id] = line.planned * factor;
  const carriers = lines.filter((line) => line.isSolvent);
  const conc = lines.filter((line) => !line.isSolvent);
  if (carriers.length && conc.length && conc.every((line) => values[line.id] != null)) {
    const share = plannedShare(lines);
    const weighed = conc.reduce((sum, line) => sum + values[line.id]!, 0);
    const need = Math.max(0, weighed / share - weighed);
    const carrierPlanned = carriers.reduce((sum, line) => sum + line.planned, 0);
    for (const line of carriers) out[line.id] = carrierPlanned > 0 ? (need * line.planned) / carrierPlanned : 0;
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

/**
 * Wat elke regel nog moet bijkrijgen na een herschaling op een latere regel (G1): het verschil tot het doel van
 * ratioTargets (plan × alle factoren), nooit de gewogen hoeveelheid × factor. Zo vraagt een eerder gehouden afwijking
 * niet om nog meer, en staat de regel na het bijvullen op ✓. `actual` bevat al wat eerder bijgevuld is.
 */
export function pendingTopUps(lines: WeighLine[], values: Values, weigh: Pick<WeighLabel, 'rescales' | 'skips'>): Record<string, number> {
  const index = new Map(lines.map((line, i) => [line.id, i]));
  const targets = ratioTargets(lines, values, weigh);
  const out: Record<string, number> = {};
  lines.forEach((line, i) => {
    const actual = values[line.id];
    if (actual == null || weigh.skips[line.id] || actual <= 0) return;
    if (!weigh.rescales.some((r) => (index.get(r.after) ?? -1) > i)) return;
    const need = targets[line.id] - actual;
    if (need > 0.0005) out[line.id] = need;
  });
  return out;
}

/** Hoeveel gram bijvullen in totaal (de samenvatting op Meeschalen). */
export const sumTopUps = (pending: Record<string, number>) => Object.values(pending).reduce((sum, g) => sum + g, 0);

/**
 * "De batch wordt X g" (G1): wat je krijgt als je elke aanwijzing volgt. Gewogen regels plus hun bijvulling, open
 * concentraat op zijn doel, en open draagstof op wat de geplande sterkte vraagt bij dat concentraat.
 */
export function projectedTotal(lines: WeighLine[], values: Values, weigh: Pick<WeighLabel, 'rescales' | 'skips'>) {
  const pending = pendingTopUps(lines, values, weigh);
  const targets = ratioTargets(lines, values, weigh);
  const projected: Values = {};
  for (const line of lines) {
    const actual = values[line.id];
    if (actual != null) projected[line.id] = actual + (pending[line.id] ?? 0);
    else if (!line.isSolvent) projected[line.id] = targets[line.id];
  }
  const carrierTargets = ratioTargets(lines, projected, weigh);
  return lines.reduce((sum, line) => sum + (projected[line.id] ?? carrierTargets[line.id]), 0);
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

/** Gebeurtenissen die een waarde of een keuze vastleggen (en dus ongedaan te maken zijn). */
const WEIGH_EVENTS = new Set(['confirm', 'kept', 'rescale', 'skip', 'topup', 'topup-skip']);

export interface RebuiltUndo {
  id: string;
  prev: number | null;
  rescale?: Rescale;
  skip?: boolean;
  topup?: TopUp;
  topupSkip?: boolean;
}

/**
 * Na herladen (C3): wat Ongedaan maken terugdraait, uit de laatste gebeurtenis in het weeglogboek. Alleen als de
 * bewaarde gegevens er nog bij passen; bij een tweede weging van dezelfde regel is de oude waarde onbekend (null).
 */
export function undoFromEvents(lines: WeighLine[], values: Values, weigh: WeighLabel): RebuiltUndo | null {
  const last = weigh.events.at(-1);
  if (!last?.id || !WEIGH_EVENTS.has(last.type)) return null;
  const id = last.id;
  const value = values[id];
  if (!lines.some((line) => line.id === id) || value == null) return null;
  if (last.type === 'topup-skip') return { id, prev: value, topupSkip: true };
  if (last.type === 'topup') {
    const topup = weigh.topups.findLast((t) => t.id === id && t.at === last.at);
    return topup ? { id, prev: Math.round((value - topup.g) * 1000) / 1000, topup } : null;
  }
  if (last.g == null || Math.abs(value - last.g) > 0.0005) return null;
  /* Eerder al gewogen (en niet ongedaan gemaakt): de waarde van daarvoor staat nergens. */
  const before = weigh.events.slice(0, -1).reduce((n, e) => (e.id !== id ? n : e.type === 'undo' ? n - 1 : e.type !== 'topup-skip' && WEIGH_EVENTS.has(e.type) ? n + 1 : n), 0);
  if (before > 0) return null;
  if (last.type === 'skip') return weigh.skips[id] ? { id, prev: null, skip: true } : null;
  if (last.type === 'rescale') {
    const rescale = weigh.rescales.findLast((r) => r.after === id);
    return rescale ? { id, prev: null, rescale } : null;
  }
  return { id, prev: null };
}
