import type { SupabaseClient } from '@supabase/supabase-js';
import type { BatchReviewItemNote, BatchVerdict } from '@/lib/batches/label';

/*
 * Ruikschema tijdens het rijpen: dag 1, dag 7, dag 14 (bij een rijping langer dan 14 dagen) en het einde.
 * Puur en zonder serverimports, zodat de batchpagina, de bel en de dagelijkse e-mail hetzelfde rekenen.
 * Datums zijn kalenderdagen in Europe/Brussels, niet in de tijdzone van de server.
 */

export type SmellKey = 'd1' | 'd7' | 'd14' | 'end';
export type SmellState = 'upcoming' | 'due' | 'done' | 'late';

export interface SmellPoint {
  key: SmellKey;
  /** Dag sinds het begin van de rijping (1, 7, 14 of de rijpingsduur). */
  day: number;
  /** Kalenderdag, YYYY-MM-DD. */
  date: string;
  state: SmellState;
  /** Nog zinvol om te melden: vandaag, of kort gemist (het einde: tot je beoordeelt). */
  remind: boolean;
}

export interface Drydown {
  day: number;
  medium: 'blotter' | 'skin';
  opening: string[];
  heart: string[];
  drydown: string[];
  longevityH: number | null;
  projection: 1 | 2 | 3 | 4 | 5 | null;
  rating: 1 | 2 | 3 | 4 | 5 | null;
  /** Per grondstof (sleutel = material_id), dezelfde vorm als de batch-review. */
  items: Record<string, BatchReviewItemNote>;
  offNotes: string;
  verdict: BatchVerdict | null;
}

export const DEFAULT_MATURATION_DAYS = 28;
/** Hoelang een gemist tussenpunt (dag 1, 7, 14) nog herinnert. Het einde blijft herinneren tot je beoordeelt. */
export const SMELL_GRACE_DAYS = 2;
export const DRYDOWN_LIMITS = { day: [0, 365], longevityH: [0, 48], descriptors: 12, offNotes: 500 } as const;

const BRUSSELS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' });

/** De kalenderdag in België voor een tijdstip, als YYYY-MM-DD. */
export function brusselsDay(at: Date): string {
  return BRUSSELS.format(at);
}

const utc = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function addDays(iso: string, n: number): string {
  return new Date(utc(iso) + n * 86400000).toISOString().slice(0, 10);
}

/** Aantal kalenderdagen van `from` tot `to` (beide YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86400000);
}

const clampDays = (v: unknown, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 365 ? n : fallback;
};

/** De dag waarop het rijpen begon: einddatum min de rijpingsduur. */
export function maturationStart(until: string, maturationDays: number | null, defaultDays = DEFAULT_MATURATION_DAYS): string {
  return addDays(until, -clampDays(maturationDays, clampDays(defaultDays, DEFAULT_MATURATION_DAYS)));
}

/**
 * Bouwt het ruikschema. Zonder einddatum (nog niet aan het rijpen) is het leeg.
 * Een beoordeling telt voor een punt: met drydown-dag het dichtstbijzijnde punt, anders het laatste punt
 * waarvan de datum op of voor de dag van de beoordeling ligt.
 */
export function smellSchedule(
  b: { maturation_until: string | null; maturation_days: number | null },
  evals: { created_at: string; drydown?: Drydown | null }[],
  today: Date = new Date(),
  defaultDays: number = DEFAULT_MATURATION_DAYS,
): SmellPoint[] {
  if (!b.maturation_until) return [];
  const until = b.maturation_until.slice(0, 10);
  const days = clampDays(b.maturation_days, clampDays(defaultDays, DEFAULT_MATURATION_DAYS));
  const start = addDays(until, -days);

  const base: { key: SmellKey; day: number }[] = [];
  if (days > 1) base.push({ key: 'd1', day: 1 });
  if (days > 7) base.push({ key: 'd7', day: 7 });
  if (days > 14) base.push({ key: 'd14', day: 14 });
  base.push({ key: 'end', day: days });

  const done = new Set<SmellKey>();
  for (const e of evals) {
    const dd = e.drydown && Number.isFinite(Number(e.drydown.day)) ? Number(e.drydown.day) : null;
    if (dd != null) {
      let best = base[0];
      for (const p of base) if (Math.abs(p.day - dd) < Math.abs(best.day - dd)) best = p;
      done.add(best.key);
      continue;
    }
    const at = new Date(e.created_at);
    if (Number.isNaN(at.getTime())) continue;
    const dayOf = daysBetween(start, brusselsDay(at));
    const hit = [...base].reverse().find((p) => p.day <= dayOf);
    if (hit) done.add(hit.key);
  }

  const now = brusselsDay(today);
  return base.map((p, i) => {
    const date = addDays(start, p.day);
    const next = base[i + 1] ? addDays(start, base[i + 1].day) : null;
    const state: SmellState = done.has(p.key) ? 'done' : date > now ? 'upcoming' : date === now ? 'due' : 'late';
    const remind =
      state === 'due' || (state === 'late' && (next == null || (next > now && daysBetween(date, now) <= SMELL_GRACE_DAYS)));
    return { key: p.key, day: p.day, date, state, remind };
  });
}

/** Het punt om nu te ruiken: het eerste dat herinnert, anders het eerstvolgende open punt. */
export function currentSmellPoint(points: SmellPoint[]): SmellPoint | null {
  return points.find((p) => p.remind) ?? points.find((p) => p.state !== 'done') ?? null;
}

/**
 * Voor het Nu-paneel: het ruikmoment dat nu aan de beurt is (`due`: vandaag of kort gemist), anders het
 * eerstvolgende open moment na vandaag. Null als alles gedaan is of er geen schema is.
 */
export function nextSmell(points: SmellPoint[], today: string): { point: SmellPoint; due: boolean } | null {
  const due = points.find((p) => p.remind && p.date <= today);
  if (due) return { point: due, due: true };
  const next = points.find((p) => p.state === 'upcoming');
  return next ? { point: next, due: false } : null;
}

/** Leest een opgeslagen drydown terug; onbruikbare waarden vallen weg. */
export function parseDrydown(raw: unknown): Drydown | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const day = Number(r.day);
  if (!Number.isFinite(day)) return null;
  const words = (v: unknown) => (Array.isArray(v) ? v.filter((w): w is string => typeof w === 'string').slice(0, DRYDOWN_LIMITS.descriptors) : []);
  const scale = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? (v as 1 | 2 | 3 | 4 | 5) : null);
  const items: Record<string, BatchReviewItemNote> = {};
  if (r.items && typeof r.items === 'object') {
    for (const [k, v] of Object.entries(r.items as Record<string, unknown>)) {
      const bal = v && typeof v === 'object' ? (v as BatchReviewItemNote).balance : null;
      if (bal === 'too_strong' || bal === 'balanced' || bal === 'too_weak') items[k] = { balance: bal };
    }
  }
  const verdict = r.verdict === 'keep' || r.verdict === 'adjust' || r.verdict === 'reject' ? r.verdict : null;
  return {
    day,
    medium: r.medium === 'skin' ? 'skin' : 'blotter',
    opening: words(r.opening),
    heart: words(r.heart),
    drydown: words(r.drydown),
    longevityH: typeof r.longevityH === 'number' && Number.isFinite(r.longevityH) ? r.longevityH : null,
    projection: scale(r.projection),
    rating: scale(r.rating),
    items,
    offNotes: typeof r.offNotes === 'string' ? r.offNotes : '',
    verdict,
  };
}

/** Field-level checks for the drydown form (also run on the server). Keys match the form fields. */
export function validateDrydown(d: { day: string | number; longevityH: string | number | null }): { day?: 'range'; longevityH?: 'range' } {
  const out: { day?: 'range'; longevityH?: 'range' } = {};
  const parse = (v: string | number) => (typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.')));
  const day = parse(d.day);
  if (String(d.day).trim() === '' || !Number.isInteger(day) || day < DRYDOWN_LIMITS.day[0] || day > DRYDOWN_LIMITS.day[1]) out.day = 'range';
  if (d.longevityH != null && String(d.longevityH).trim() !== '') {
    const h = parse(d.longevityH);
    if (!Number.isFinite(h) || h < DRYDOWN_LIMITS.longevityH[0] || h > DRYDOWN_LIMITS.longevityH[1]) out.longevityH = 'range';
  }
  return out;
}

/** Adjustments from a drydown that can pre-fill the next version: material flags plus a note. */
export function drydownFlags(d: Drydown): Record<string, 'strong' | 'weak' | null> {
  const out: Record<string, 'strong' | 'weak' | null> = {};
  for (const [mid, v] of Object.entries(d.items)) {
    if (v.balance === 'too_strong') out[mid] = 'strong';
    else if (v.balance === 'too_weak') out[mid] = 'weak';
    else if (v.balance === 'balanced') out[mid] = null;
  }
  return out;
}

export const drydownWantsVersion = (d: Drydown | null | undefined) =>
  Boolean(d && (d.verdict === 'adjust' || Object.values(d.items).some((v) => v.balance === 'too_strong' || v.balance === 'too_weak')));

/**
 * Haalt op wat het ruikschema van één batch nodig heeft: de drydowns per evaluatie en de rijpingsduur.
 * Zonder migratie 0020 (geen drydown-kolom) of zonder maturation_days valt het stil terug.
 */
export async function loadSmellData(s: SupabaseClient, batchId: string): Promise<{ drydowns: Record<string, Drydown>; maturationDays: number | null }> {
  const [ev, b] = await Promise.all([
    s.from('evaluations').select('id,drydown').eq('batch_id', batchId),
    s.from('batches').select('maturation_days').eq('id', batchId).maybeSingle(),
  ]);
  const drydowns: Record<string, Drydown> = {};
  if (!ev.error) {
    for (const row of (ev.data ?? []) as { id: string; drydown: unknown }[]) {
      const d = parseDrydown(row.drydown);
      if (d) drydowns[String(row.id)] = d;
    }
  }
  const raw = b.error ? null : (b.data as { maturation_days?: unknown } | null)?.maturation_days;
  return { drydowns, maturationDays: raw == null ? null : Number(raw) };
}

/**
 * Voor het dashboard en het bord: per batch de rijpingsduur en de beoordelingen (met drydown-dag als die kolom
 * bestaat). Oudere databases zonder maturation_days of drydown vallen terug op de standaardduur en de datum.
 */
export async function loadSmellMany(
  s: SupabaseClient,
  ids: string[],
): Promise<{ maturationDays: Record<string, number | null>; evals: Record<string, { created_at: string; drydown: Drydown | null }[]> }> {
  const maturationDays: Record<string, number | null> = {};
  const evals: Record<string, { created_at: string; drydown: Drydown | null }[]> = {};
  if (!ids.length) return { maturationDays, evals };
  const evalSelect = (cols: string) => s.from('evaluations').select(cols).in('batch_id', ids);
  const [days, first] = await Promise.all([s.from('batches').select('id,maturation_days').in('id', ids), evalSelect('batch_id,timepoint_min,created_at,drydown')]);
  const ev = first.error ? await evalSelect('batch_id,timepoint_min,created_at') : first;
  if (!days.error) {
    for (const row of (days.data ?? []) as unknown as { id: string; maturation_days?: unknown }[]) {
      maturationDays[String(row.id)] = row.maturation_days == null ? null : Number(row.maturation_days);
    }
  }
  for (const row of (ev.data ?? []) as unknown as { batch_id: string | null; timepoint_min?: number; created_at: string; drydown?: unknown }[]) {
    if (!row.batch_id || isFreshNote(row.timepoint_min, row.drydown)) continue;
    (evals[row.batch_id] ??= []).push({ created_at: row.created_at, drydown: parseDrydown(row.drydown) });
  }
  return { maturationDays, evals };
}

/** Wat je rook voor de batch ging rijpen, bij het bijsturen. Telt niet als beoordeling van de rijpe batch. */
export const isFreshNote = (minutes: unknown, drydown: unknown) => Number(minutes) === 0 && !drydown;

/** Opent het drydown-paneel op de batchpagina (bv. vanuit "Evaluate"). */
export const LOG_SMELL_EVENT = 'scentlab:log-smell';
export function openLogSmell(key?: SmellKey) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LOG_SMELL_EVENT, { detail: key ?? null }));
}

/** "Evaluate" (Nu-paneel, "Opnieuw beoordelen", "Beoordeling toevoegen"): opent hetzelfde beoordelingspaneel als "Log smell". */
export const EVALUATE_EVENT = 'scentlab:evaluate';
export function openEvaluate() {
  window.dispatchEvent(new CustomEvent(EVALUATE_EVENT));
}
