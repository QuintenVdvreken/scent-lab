/* Contract voor de "effectieve IFRA" per grondstof. Mag in clientcode: importeert nooit data.json. */
import type { Fmt } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import type { PillTone } from '@/components/ui';
import * as A from '@/lib/utils/i18n/wp/a';

export type IfraBasis = 'yours' | 'ifra51' | 'ifra51_annex' | 'specification' | 'no_standard' | 'not_verified';

/** Waarom een grondstof niet gecontroleerd is. Schiff-basen en natuurlijke stoffen zonder annexrij zijn nooit "geen standaard". */
export type IfraReason = 'invalid_cas' | 'no_cas' | 'no_match' | 'schiff_base' | 'natural_needs_constituents';

export interface EffectiveIfra {
  basis: IfraBasis;
  /** % pure stof in het eindproduct per categorie; null = geen getal (geen standaard, specificatie of niet gecontroleerd). */
  limits: Record<string, number> | null;
  /** Schatting uit de IFRA-annex: alleen geldig samen met de cumulatieve som per constituent. */
  indicative: boolean;
  /** Elke categorielimiet is 0. */
  prohibited: boolean;
  /** Het standaardtype bevat SPECIFICATION (kwaliteitseis, bv. peroxidewaarde). */
  specification: boolean;
  matchedName: string | null;
  matchedCas: string | null;
  /** Furocoumarinevrij is alleen uit de naam afgeleid. */
  fcfHint: boolean;
  constituents: { cas: string; name: string; pct: number }[];
  /** Alleen bij basis = not_verified. */
  reason: IfraReason | null;
  /** Jouw waarde was ruimer dan de directe IFRA 51-standaard; IFRA 51 is gebruikt. */
  userAboveIfra?: boolean;
}

/** unknown = Niet gecontroleerd, none = Geen IFRA-standaard, spec = onbevestigde specificatie. */
export type IfraStatus = 'over' | 'unknown' | 'warn' | 'ok' | 'spec' | 'none';
/** Ergste eerst: boven > niet gecontroleerd > dicht bij > specificatie > binnen > geen standaard. */
export const IFRA_RANK: Record<IfraStatus, number> = { over: 5, unknown: 4, warn: 3, spec: 2, ok: 1, none: 0 };

export function worstIfra(statuses: IfraStatus[], start: IfraStatus = 'none'): IfraStatus {
  return statuses.reduce<IfraStatus>((w, s) => (IFRA_RANK[s] > IFRA_RANK[w] ? s : w), start);
}

const hasNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Status van één grondstof in een categorie. Met `actualPct` (pure stof in het eindproduct) een echte controle;
 * zonder (grondstoffenlijst, geen formule) de referentiestatus: verboden blijft "over", een limiet is "ok".
 */
export function ifraStatusFor(eff: EffectiveIfra, category: string, actualPct: number | null): { status: IfraStatus; limitPct: number | null } {
  const limit = eff.limits?.[category];
  if (hasNum(limit)) {
    /* Verboden eerst: nooit door 0 delen. */
    if (limit <= 0) return { status: 'over', limitPct: 0 };
    if (actualPct == null) return { status: eff.specification ? 'spec' : 'ok', limitPct: limit };
    if (actualPct > limit) return { status: 'over', limitPct: limit };
    if (actualPct >= limit * 0.9) return { status: 'warn', limitPct: limit };
    return { status: eff.specification ? 'spec' : 'ok', limitPct: limit };
  }
  if (eff.basis === 'no_standard') return { status: 'none', limitPct: null };
  if (eff.specification || eff.basis === 'specification') return { status: 'spec', limitPct: null };
  return { status: 'unknown', limitPct: null };
}

/** Een percentage met genoeg decimalen voor kleine IFRA-limieten (0,0015%). */
export function ifraPct(f: Fmt, v: number): string {
  const a = Math.abs(v);
  return f.pct(v, a > 0 && a < 0.01 ? 4 : a < 0.1 ? 3 : 2);
}

export function ifraStrings(locale: Locale) {
  return locale === 'nl' ? A.nl : A.en;
}

/**
 * De enige plek die IFRA-statustekst schrijft. Elke weergave haalt label, detail en toon hier.
 * `actualPct` null = referentiemodus (grondstoffenlijst): het label wordt dan "Cat 4-limiet 0,11%" of "Verboden door IFRA".
 */
export function ifraStatusCopy(
  r: { status: IfraStatus; limitPct: number | null; actualPct: number | null; indicative?: boolean; prohibited?: boolean; reason?: IfraReason | null },
  category: string,
  f: Fmt,
  locale: Locale,
): { label: string; detail: string; tone: PillTone } {
  const S = ifraStrings(locale);
  const limitText = r.limitPct == null ? '' : r.limitPct >= 100 ? S.aIfraNoLimit : ifraPct(f, r.limitPct);
  const fill = (s: string) =>
    s.replace('{cat}', category).replace('{limit}', limitText).replace('{actual}', r.actualPct == null ? '' : ifraPct(f, r.actualPct));
  const est = r.indicative ? S.aIfraEstimated : '';
  if (r.status === 'over' && (r.prohibited || r.limitPct === 0)) return { label: S.aIfraProhibited, detail: S.aIfraProhibitedDetail, tone: 'bad' };
  switch (r.status) {
    case 'over':
      return { label: S.aIfraOver, detail: fill(S.aIfraDetail), tone: 'bad' };
    case 'warn':
      return { label: S.aIfraWarn, detail: fill(S.aIfraDetail), tone: 'warn' };
    case 'ok':
      if (r.actualPct == null) return { label: fill((r.limitPct ?? 0) >= 100 ? S.aIfraLimitNone : S.aIfraLimit), detail: est, tone: 'neutral' };
      return { label: S.aIfraOk, detail: [fill(S.aIfraDetail), est].filter(Boolean).join(' · '), tone: 'ok' };
    case 'spec':
      return {
        label: S.aIfraSpec,
        detail: [r.limitPct != null ? (r.actualPct == null ? fill(S.aIfraLimit) : fill(S.aIfraDetail)) : '', S.aIfraSpecDetail].filter(Boolean).join(' · '),
        tone: 'neutral',
      };
    case 'none':
      return { label: S.aIfraNone, detail: S.aIfraNoneDetail, tone: 'neutral' };
    default: {
      const detail =
        r.reason === 'invalid_cas' ? S.aIfraInvalidCas
        : r.reason === 'schiff_base' ? S.aIfraSchiff
        : r.reason === 'natural_needs_constituents' ? S.aIfraNatural
        : S.aIfraUnknownDetail;
      return { label: S.aIfraUnknown, detail, tone: 'warn' };
    }
  }
}

/** Bronlabel naast een limiet: "IFRA 51", "IFRA 51 Annex (est.)" of "Your value". Geen bron = null. */
export function ifraSourceChip(e: EffectiveIfra, locale: Locale): string | null {
  const S = ifraStrings(locale);
  if (e.basis === 'yours') return S.aSrcYours;
  if (e.basis === 'ifra51' || e.basis === 'specification') return S.aSrcIfra;
  if (e.basis === 'ifra51_annex') return S.aSrcAnnex;
  return null;
}

/** Extra regels onder een status: gevonden naam, FCF-hint, en dat IFRA won van een te ruime eigen waarde. */
export function ifraNotes(e: EffectiveIfra, locale: Locale): string[] {
  const S = ifraStrings(locale);
  const out: string[] = [];
  if (e.matchedName) out.push(S.aIfraMatched.replace('{name}', e.matchedName));
  if (e.userAboveIfra) out.push(S.aIfraUserAbove);
  if (e.fcfHint) out.push(S.aIfraFcf);
  return out;
}
