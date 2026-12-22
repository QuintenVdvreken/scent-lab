/*
 * De ene hoofdactie per batchfase (DESIGN.md: Weigh, Bottle, Start maturing, Evaluate, Finish).
 * Puur, zodat de test kan nagaan dat elke fase hoogstens één primaire knop heeft. Er is nooit een
 * uitgeschakelde hoofdactie: als er (nog) niets te doen is, is het antwoord null.
 */
import type { Stage } from '@/lib/batches/calc';

export type PrimaryAction =
  /** `next`: het nummer (vanaf 1) van de eerste open regel, of null als alles gewogen is. */
  | { kind: 'weigh'; done: number; total: number; next: number | null }
  | { kind: 'bottle' }
  | { kind: 'mature' }
  | { kind: 'logSmell'; day: number }
  | { kind: 'evaluate'; move: boolean }
  | { kind: 'finish' }
  | { kind: 'collection' }
  | { kind: 'openEditor' }
  /** Verder met een gemengde batch: splitsen, of naar de varianten die er al zijn. */
  | { kind: 'split' }
  | { kind: 'variants'; roundId: string; weigh: boolean }
  /** Een variant laten macereren zonder eerst te bottelen. */
  | { kind: 'macerate' }
  | null;

export interface PrimaryCtx {
  rejected: boolean;
  done: number;
  total: number;
  /** Nummer (vanaf 1) van de eerste open regel, of null. */
  next?: number | null;
  /** maturation_until (YYYY-MM-DD) */
  maturationUntil: string | null;
  /** Vandaag als YYYY-MM-DD. */
  today: string;
  evalCount: number;
  collectionOn: boolean;
  hasFormula: boolean;
  /** De dag van een ruikmoment dat nu aan de beurt is (of kort gemist), anders null. */
  smellDue?: number | null;
}

export function primaryFor(stage: Stage | null, ctx: PrimaryCtx): PrimaryAction {
  if (ctx.rejected) return ctx.hasFormula ? { kind: 'openEditor' } : null;
  switch (stage) {
    case 'planned':
      /* Een batch zonder regels: naar de editor (als er een formule is). */
      if (ctx.total === 0) return ctx.hasFormula ? { kind: 'openEditor' } : null;
      return { kind: 'weigh', done: ctx.done, total: ctx.total, next: ctx.next ?? null };
    case 'weighed':
      return { kind: 'bottle' };
    case 'bottled':
      return { kind: 'mature' };
    case 'macerating':
      if (ctx.maturationUntil && ctx.maturationUntil > ctx.today) return ctx.smellDue != null ? { kind: 'logSmell', day: ctx.smellDue } : null;
      return { kind: 'evaluate', move: true };
    case 'review':
      return ctx.evalCount > 0 ? { kind: 'finish' } : { kind: 'evaluate', move: false };
    case 'finished':
      return ctx.collectionOn ? { kind: 'collection' } : null;
    default:
      return null;
  }
}

/** Vandaag als YYYY-MM-DD in Brussel, zodat "rijp op 27 dec" niet afhangt van de servertijd. */
export function todayIso(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
