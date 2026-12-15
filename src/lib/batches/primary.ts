/*
 * De ene hoofdactie per batchfase (DESIGN.md: Weigh, Bottle, Start maturing, Evaluate, Finish).
 * Puur, zodat de test kan nagaan dat elke fase precies één primaire knop heeft.
 */
import type { Stage } from '@/lib/batches/calc';

export type PrimaryAction =
  | { kind: 'weigh'; done: number; total: number }
  | { kind: 'bottle' }
  | { kind: 'mature' }
  | { kind: 'evaluateOn'; date: string; disabled: true }
  | { kind: 'evaluate'; move: boolean }
  | { kind: 'finish' }
  | { kind: 'collection' }
  | { kind: 'openEditor' }
  | null;

export interface PrimaryCtx {
  rejected: boolean;
  done: number;
  total: number;
  /** maturation_until (YYYY-MM-DD) */
  maturationUntil: string | null;
  /** Vandaag als YYYY-MM-DD. */
  today: string;
  evalCount: number;
  collectionOn: boolean;
  hasFormula: boolean;
}

export function primaryFor(stage: Stage | null, ctx: PrimaryCtx): PrimaryAction {
  if (ctx.rejected) return ctx.hasFormula ? { kind: 'openEditor' } : null;
  switch (stage) {
    case 'planned':
      return { kind: 'weigh', done: ctx.done, total: ctx.total };
    case 'weighed':
      return { kind: 'bottle' };
    case 'bottled':
      return { kind: 'mature' };
    case 'macerating':
      if (ctx.maturationUntil && ctx.maturationUntil > ctx.today) return { kind: 'evaluateOn', date: ctx.maturationUntil, disabled: true };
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
