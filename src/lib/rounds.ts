/**
 * Proefrondes: perfumers noemen het "mods". Je zet je formule naast een of twee varianten
 * met elk één verandering, weegt van alle drie een klein proefje af, en ruikt ze naast elkaar
 * op strips. De winnaar wordt je volgende versie.
 *
 * Er komt geen nieuwe tabel bij: elke variant is een formuleversie, elk proefje een batch met
 * `snapshot.round`, en wat je ruikt wordt een gewone beoordeling met een tijdstip.
 */
import { makeFormat } from '@/lib/utils/format';

export type Tier = 'top' | 'heart' | 'base';
export type Mod = 'A' | 'B' | 'C' | 'D';
export const MODS: Mod[] = ['A', 'B', 'C', 'D'];

export type Change =
  | { kind: 'scale'; material_id: string; factor: number }
  | { kind: 'remove'; material_id: string }
  | { kind: 'add'; material_id: string; grams: number }
  | { kind: 'tier'; tier: Tier; factor: number };

export interface RoundLine {
  material_id: string;
  name: string;
  grams: number;
  tier: Tier | null;
}

/** Wat bij elke batch van de ronde in `snapshot.round` staat. */
export interface RoundInfo {
  id: string;
  mod: Mod;
  /** Leesbare omschrijving, bv. "Iso E Super +25%". Leeg voor A, de formule zoals ze is. */
  change: string;
  started_at: string;
  /** Wanneer de strips gedoopt zijn; vanaf dan lopen de ruikmomenten. */
  dipped_at?: string | null;
  /** Batch-id van de winnaar, zodra je gekozen hebt. */
  winner?: string | null;
  /** Afgesplitst van een gemengde batch: je giet over in plaats van alles opnieuw te wegen. */
  split?: true;
  /** Splitsen in één: geen strips, ruiken of kiezen. */
  solo?: true;
}

/** De vaste ruikmomenten op een strip: wat je meteen ruikt, het hart, en wat er de volgende dag nog is. */
export const MOMENTS = [
  { min: 0, nl: 'Meteen', en: 'Right away', hint: { nl: 'De top: wat er het eerst uit springt.', en: 'The top: what jumps out first.' } },
  { min: 60, nl: 'Na een uur', en: 'After an hour', hint: { nl: 'Het hart komt naar voren.', en: 'The heart comes forward.' } },
  { min: 240, nl: 'Na vier uur', en: 'After four hours', hint: { nl: 'Wat blijft er over van het hart?', en: 'What is left of the heart?' } },
  { min: 1440, nl: 'Volgende dag', en: 'Next day', hint: { nl: 'De basis: hoe lang en hoe mooi het blijft.', en: 'The base: how long and how well it lasts.' } },
] as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Past één verandering toe op de grondstoffen van een formule. Grammen blijven positief, weglaten haalt de regel weg. */
export function applyChange(lines: { material_id: string; grams: number; tier?: Tier | null }[], change: Change) {
  switch (change.kind) {
    case 'scale':
      return lines.map((line) => (line.material_id === change.material_id ? { ...line, grams: round3(line.grams * change.factor) } : line));
    case 'remove':
      return lines.filter((line) => line.material_id !== change.material_id);
    case 'tier':
      return lines.map((line) => (line.tier === change.tier ? { ...line, grams: round3(line.grams * change.factor) } : line));
    case 'add': {
      const hit = lines.find((line) => line.material_id === change.material_id);
      if (hit) return lines.map((line) => (line === hit ? { ...line, grams: round3(line.grams + change.grams) } : line));
      return [...lines, { material_id: change.material_id, grams: round3(change.grams), tier: null }];
    }
  }
}

const pct = (factor: number) => {
  const value = Math.round((factor - 1) * 100);
  return `${value > 0 ? '+' : value < 0 ? '−' : '±'}${Math.abs(value)}%`;
};

const TIER_NAME = {
  nl: { top: 'Topnoten', heart: 'Hartnoten', base: 'Basisnoten' },
  en: { top: 'Top notes', heart: 'Heart notes', base: 'Base notes' },
} as const;

/** Een korte, leesbare naam voor de verandering, zoals ze op de strip en in de versienotitie komt. */
export function describeChange(change: Change, nameOf: (id: string) => string, nl: boolean) {
  const lang = nl ? 'nl' : 'en';
  switch (change.kind) {
    case 'scale':
      return `${nameOf(change.material_id)} ${pct(change.factor)}`;
    case 'remove':
      return nl ? `Zonder ${nameOf(change.material_id)}` : `Without ${nameOf(change.material_id)}`;
    case 'tier':
      return `${TIER_NAME[lang][change.tier]} ${pct(change.factor)}`;
    case 'add': {
      const grams = makeFormat(nl ? 'nl' : 'en').g(change.grams, { dp: 3 });
      return nl ? `Met ${nameOf(change.material_id)} (${grams})` : `With ${nameOf(change.material_id)} (${grams})`;
    }
  }
}

export interface Suggestion {
  change: Change;
  /** Waarom deze verandering de moeite is, in één korte zin. */
  why: { nl: string; en: string };
}

/**
 * Voorstellen voor een variant, op basis van de formule zelf: de grootste grondstoffen een kwart
 * meer of minder, en een laag van de piramide wat sterker of zwakker. Geen gok buiten de formule.
 */
export function suggestChanges(lines: RoundLine[]): Suggestion[] {
  const total = lines.reduce((sum, line) => sum + line.grams, 0);
  if (!lines.length || total <= 0) return [];
  const out: Suggestion[] = [];
  const share = (tier: Tier) => lines.filter((line) => line.tier === tier).reduce((sum, line) => sum + line.grams, 0) / total;

  const biggest = [...lines].sort((a, b) => b.grams - a.grams).slice(0, 3);
  for (const line of biggest) {
    out.push({
      change: { kind: 'scale', material_id: line.material_id, factor: 1.25 },
      why: { nl: `${line.name} is je grootste bouwsteen; een kwart meer laat horen wat hij draagt.`, en: `${line.name} is a main building block; a quarter more shows what it adds.` },
    });
    out.push({
      change: { kind: 'scale', material_id: line.material_id, factor: 0.75 },
      why: { nl: `Een kwart minder ${line.name} geeft de rest meer ruimte.`, en: `A quarter less ${line.name} gives the rest more room.` },
    });
  }

  const top = share('top');
  const base = share('base');
  if (top > 0 && top < 0.2) {
    out.push({ change: { kind: 'tier', tier: 'top', factor: 1.3 }, why: { nl: 'Je top is klein; zo opent de geur helderder.', en: 'Your top is small; this opens brighter.' } });
  } else if (top > 0) {
    out.push({ change: { kind: 'tier', tier: 'top', factor: 0.8 }, why: { nl: 'Minder top laat het hart sneller zien.', en: 'Less top lets the heart show sooner.' } });
  }
  if (base > 0 && base < 0.3) {
    out.push({ change: { kind: 'tier', tier: 'base', factor: 1.3 }, why: { nl: 'Meer basis: blijft langer op de strip.', en: 'More base: lasts longer on the blotter.' } });
  } else if (base > 0) {
    out.push({ change: { kind: 'tier', tier: 'base', factor: 0.8 }, why: { nl: 'Minder basis maakt het lichter en luchtiger.', en: 'Less base makes it lighter and airier.' } });
  }

  const smallest = [...lines].filter((line) => line.grams / total < 0.05).sort((a, b) => a.grams - b.grams)[0];
  if (smallest && lines.length > 3) {
    out.push({
      change: { kind: 'remove', material_id: smallest.material_id },
      why: { nl: `Mis je ${smallest.name} als hij er niet in zit? Dan weet je of hij nodig is.`, en: `Do you miss ${smallest.name} without it? Then you know if it is needed.` },
    });
  }
  return out;
}

/** Leest `snapshot.round` uit een batch; alles wat niet klopt wordt genegeerd. */
export function readRound(snapshot: unknown): RoundInfo | null {
  const raw = snapshot && typeof snapshot === 'object' ? (snapshot as { round?: unknown }).round : null;
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !MODS.includes(r.mod as Mod)) return null;
  return {
    id: r.id,
    mod: r.mod as Mod,
    change: typeof r.change === 'string' ? r.change : '',
    started_at: typeof r.started_at === 'string' ? r.started_at : '',
    dipped_at: typeof r.dipped_at === 'string' ? r.dipped_at : null,
    winner: typeof r.winner === 'string' ? r.winner : null,
    ...(r.split === true ? { split: true as const } : {}),
    ...(r.solo === true ? { solo: true as const } : {}),
  };
}

/** De naam van een variant als eerste wens, tenzij die alleen zegt wat er al bij ging ("+0,05 g Vanilline"). */
export const wishOf = (change: string) => (/^(\+|Unchanged$|Ongewijzigd$)/.test(change) ? '' : change);

/** Welk ruikmoment is nu aan de beurt, en hoe lang nog tot het volgende. */
export function momentState(dippedAt: string | null | undefined, now = Date.now()) {
  if (!dippedAt) return { due: 0, next: null as null | { min: number; inMs: number } };
  const elapsed = (now - new Date(dippedAt).getTime()) / 60000;
  let due = 0;
  for (let i = 0; i < MOMENTS.length; i++) if (elapsed >= MOMENTS[i].min) due = i;
  const upcoming = MOMENTS.find((moment) => moment.min > elapsed);
  return { due, next: upcoming ? { min: upcoming.min, inMs: (upcoming.min - elapsed) * 60000 } : null };
}
