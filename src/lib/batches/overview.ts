/*
 * Eén blik op een batch voor het dashboard en het batchbord (B6): dezelfde dagtelling, hetzelfde ruikmoment en
 * dezelfde hoofdactie als het Nu-paneel van de batchpagina. Puur, zodat alle schermen hetzelfde zeggen.
 */
import { stageOf, type BatchStageLabelHint, type Stage } from '@/lib/batches/calc';
import { primaryFor, type PrimaryAction } from '@/lib/batches/primary';
import { plural } from '@/lib/utils/i18n/plural';
import { daysBetween, maturationStart, nextSmell, smellSchedule, type Drydown } from '@/lib/smell';

/** De weegstand zoals de batchpagina hem telt: alleen regels met een geplande hoeveelheid, in de volgorde van de batch. */
export function weighCounts(rows: { planned_g: number | null; actual_g: number | null }[]): { done: number; total: number; next: number | null } {
  const lines = rows.filter((r) => Number(r.planned_g ?? 0) > 0);
  const open = lines.findIndex((r) => r.actual_g == null);
  return { done: lines.filter((r) => r.actual_g != null).length, total: lines.length, next: open >= 0 ? open + 1 : null };
}

/** "Dag n van N" tijdens het rijpen: gerekend vanaf het begin van het rijpen (einddatum min de duur), niet vanaf het aanmaken. */
export function maturationDay(until: string, maturationDays: number | null, today: string, defaultDays?: number) {
  const start = maturationStart(until, maturationDays, defaultDays);
  const total = daysBetween(start, until.slice(0, 10));
  return { n: Math.max(0, Math.min(total, daysBetween(start, today))), total, until };
}

export interface BatchNextCtx {
  /** Vandaag als YYYY-MM-DD (Brussel). */
  today: string;
  maturationDays: number | null;
  evals: { created_at: string; drydown?: Drydown | null }[];
  weigh: { done: number; total: number; next: number | null };
  defaultDays?: number;
  now?: Date;
}

/** De fase, de hoofdactie, de dagtelling en het ruikmoment dat nu aan de beurt is (of null). */
export function batchNext(b: { status: string; label?: BatchStageLabelHint | null; maturation_until: string | null }, ctx: BatchNextCtx): {
  stage: Stage | null;
  primary: PrimaryAction;
  dayOf: { n: number; total: number; until: string } | null;
  smellDue: number | null;
} {
  const stage = stageOf(b.status, b.label);
  const maturing = stage === 'macerating' && b.maturation_until;
  const points = maturing ? smellSchedule({ maturation_until: b.maturation_until, maturation_days: ctx.maturationDays }, ctx.evals, ctx.now ?? new Date(), ctx.defaultDays) : [];
  const next = nextSmell(points, ctx.today);
  const smellDue = next?.due ? next.point.day : null;
  const primary = primaryFor(stage, {
    rejected: b.status === 'rejected',
    done: ctx.weigh.done,
    total: ctx.weigh.total,
    next: ctx.weigh.next,
    maturationUntil: b.maturation_until,
    today: ctx.today,
    evalCount: ctx.evals.length,
    collectionOn: false,
    hasFormula: false,
    smellDue,
  });
  return { stage, primary, dayOf: maturing ? maturationDay(b.maturation_until!, ctx.maturationDays, ctx.today, ctx.defaultDays) : null, smellDue };
}

/** De naam van een hoofdactie, overal dezelfde woorden (DESIGN.md): Weigh · 8 lines, Resume · line 4 of 8, Log smell … */
export function primaryText(p: Exclude<PrimaryAction, null>, L: Record<string, string>): string {
  switch (p.kind) {
    case 'weigh':
      if (p.done === 0) return plural(L, 'hWeighLines', p.total);
      return p.next != null ? L.hResumeLine.replace('{n}', String(p.next)).replace('{total}', String(p.total)) : L.bWeighN.replace('{done}', String(p.done)).replace('{total}', String(p.total));
    case 'bottle':
      return L.actBottle;
    case 'mature':
      return L.actMature;
    case 'logSmell':
      return L.fLogSmell;
    case 'evaluate':
      return L.actEvaluate;
    case 'finish':
      return L.actFinish;
    case 'collection':
      return L.bSaveToCollection;
    default:
      return L.openEditor;
  }
}
