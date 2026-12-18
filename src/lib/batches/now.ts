/*
 * Het Nu-paneel van een batch als data: welke stappen de balk toont, welke kop, welke hoofdactie en
 * welke rustige extra acties. Alleen sleutels en getallen, geen zinnen: de pagina kan het nakijken
 * zonder te renderen, en de componenten vertalen.
 */
import { DEFAULT_BOARD, stageOf, type BatchStageLabelHint, type BoardStage, type Stage } from '@/lib/batches/calc';
import { primaryFor, type PrimaryAction, type PrimaryCtx } from '@/lib/batches/primary';
import type { StepperStep } from '@/components/ui/Stepper';

export const STAGE_KEY: Record<Stage, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

/** Het label van een fase: je eigen naam uit het proces, anders de standaardnaam. */
export const stageLabel = (key: Stage, board: BoardStage[], L: Record<string, string>) =>
  board.find((s) => s.key === key)?.label?.trim() || L[STAGE_KEY[key]] || key;

/**
 * De weg die een batch aflegt (verplaatst uit de oude stappenbalk): verborgen fasen vallen weg, een verborgen
 * huidige fase toont de laatste zichtbare ervoor. Een afgekeurde batch: elke stap rood en overgeslagen.
 */
export function batchSteps(status: string, label: BatchStageLabelHint | null | undefined, board: BoardStage[] | undefined, L: Record<string, string>): StepperStep[] {
  const config = board?.length ? board : DEFAULT_BOARD;
  const visible = config.filter((s) => !s.hidden);
  const steps = visible.length ? visible : config.slice(0, 1);
  const name = (step: BoardStage) => step.label?.trim() || L[STAGE_KEY[step.key]] || step.key;

  if (status === 'rejected') return steps.map((step) => ({ key: step.key, label: name(step), state: 'skipped', tone: 'bad' }));

  const currentStage = stageOf(status, label) ?? 'planned';
  const currentIdxInConfig = config.findIndex((s) => s.key === currentStage);
  let activeStage = currentStage;
  if (currentIdxInConfig >= 0 && config[currentIdxInConfig].hidden) {
    for (let i = currentIdxInConfig; i >= 0; i--) {
      if (!config[i].hidden) {
        activeStage = config[i].key;
        break;
      }
    }
  }
  const index = Math.max(0, steps.findIndex((s) => s.key === activeStage));
  const finishedDone = currentStage === 'finished';
  return steps.map((step, position) => ({
    key: step.key,
    label: name(step),
    state: position < index || (finishedDone && position === index) ? 'done' : position === index ? 'now' : 'todo',
  }));
}

export type NowKind = 'none' | 'empty' | 'weigh' | 'concentrate' | 'bottle' | 'maturing' | 'evaluate' | 'finished' | 'rejected';
export type NowSecondary =
  | 'markWeighed'
  | 'print'
  | 'editWeights'
  | 'makeLabel'
  | 'logSmellNow'
  | 'logSmell'
  | 'evaluateAgain'
  | 'finishNoEval'
  | 'collection'
  | 'reopen'
  | 'toggleIdea'
  | 'quickNote'
  | 'calendar'
  | 'fromActuals';

export interface NowCtx extends PrimaryCtx {
  locked: boolean;
  /** De volgende zichtbare stap in het proces (eigen processen kunnen stappen overslaan). */
  nextFlow: Stage | null;
  /** Open controles van bij het aanmaken. */
  checksOpen: number;
  /** Dag van de rijping vandaag en de totale duur, als de batch rijpt. */
  dayOf: { n: number; total: number } | null;
  /** De kolom notes bestaat: dan kan er een snelle notitie bij (F10). */
  notesOn?: boolean;
  /** Er is een formule en een volledige snapshot: "Maak v{n} van de gewogen gewichten" (F9). */
  fromActuals?: boolean;
}

export interface NowView {
  kind: NowKind;
  /** Sleutel van de kop; met `count` is het een meervoudssleutel (plural()). */
  headline: string;
  vars: Record<string, string | number>;
  count?: number;
  primary: PrimaryAction;
  secondaries: NowSecondary[];
  locked: boolean;
}

export function nowFor(stage: Stage | null, ctx: NowCtx): NowView {
  const open = !ctx.locked;
  /* De hoofdactie zoals ze zonder vergrendeling zou zijn: de kop volgt de fase, niet het slot. */
  const action = primaryFor(stage, ctx);
  const view = (kind: NowKind, headline: string, secondaries: NowSecondary[], vars: Record<string, string | number> = {}, count?: number): NowView => ({
    kind,
    headline,
    vars,
    ...(count == null ? {} : { count }),
    primary: open ? action : null,
    secondaries,
    locked: ctx.locked,
  });
  const when = (on: boolean, list: NowSecondary[]) => (on ? list : []);
  const note = when(open && Boolean(ctx.notesOn), ['quickNote']);
  const actuals = when(Boolean(ctx.fromActuals), ['fromActuals']);

  if (ctx.rejected) return view('rejected', 'hRejected', []);
  switch (stage) {
    case 'planned':
      if (ctx.total === 0) return view('empty', 'hNoLines', []);
      if (ctx.done > 0) return view('weigh', 'hResume', [...when(open && ctx.nextFlow != null, ['markWeighed']), 'print']);
      return ctx.checksOpen > 0
        ? view('weigh', 'hChecksOpen', [...when(open && ctx.nextFlow != null, ['markWeighed']), 'print'], {}, ctx.checksOpen)
        : view('weigh', 'hReady', [...when(open && ctx.nextFlow != null, ['markWeighed']), 'print']);
    case 'weighed':
      return view('concentrate', 'hWeighDone', when(open, ['editWeights']));
    case 'bottled':
      return view('bottle', 'hBottledTitle', ['makeLabel', ...note]);
    case 'macerating':
      /* De agenda kan altijd: het is een bestand op je eigen toestel. */
      if (action?.kind === 'logSmell') return view('maturing', 'hSmellDue', [...note, 'calendar'], { n: action.day });
      if (action?.kind === 'evaluate') return view('maturing', 'hMatured', [...when(open, ['logSmell']), ...note, 'calendar']);
      /* Nog niets te doen: geen hoofdactie, wel vroeg ruiken. Zonder evaluate heeft de batch een einddatum (dayOf). */
      return view('maturing', 'hDayOf', [...when(open, ['logSmellNow']), ...note, 'calendar'], { n: ctx.dayOf!.n, total: ctx.dayOf!.total });
    case 'review':
      if (ctx.evalCount > 0) return view('evaluate', 'hSmelledN', [...when(open, ['evaluateAgain']), ...actuals, ...when(ctx.collectionOn, ['collection'])], { n: ctx.evalCount });
      return view('evaluate', 'hEvalFirst', [...when(open, ['finishNoEval']), ...actuals, ...when(ctx.collectionOn, ['collection'])]);
    case 'finished':
      return view('finished', 'bsFinished', [...actuals, ...when(open, ['reopen']), ...when(ctx.hasFormula, ['toggleIdea'])]);
    default:
      return view('none', 'bsPlanned', []);
  }
}
