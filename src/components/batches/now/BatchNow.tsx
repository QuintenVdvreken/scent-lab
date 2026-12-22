'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { ArrowUpRight, BookOpen, CalendarPlus, CheckCircle2, Lock, Printer, RotateCcw, Scale, StickyNote } from 'lucide-react';
import { moveBatch, reopenBatch } from '@/app/actions/batches';
import { setFormulaStatus } from '@/app/actions/formulas';
import { LEFT_MIN } from '@/lib/batches/mix';
import { DEFAULT_BOARD, STAGES, nextActiveStage, stageIndex, stageOf, type BoardStage, type Stage } from '@/lib/batches/calc';
import type { NowView } from '@/lib/batches/now';
import { stageLabel } from '@/lib/batches/now';
import { primaryText } from '@/lib/batches/overview';
import type { PrimaryAction } from '@/lib/batches/primary';
import type { BatchReviewPayload, BatchVerdict } from '@/lib/batches/label';
import { buildIcs, downloadIcs, smellEvents } from '@/lib/batches/ics';
import { todayIso } from '@/lib/batches/primary';
import { addDays, openEvaluate, openLogSmell, smellSchedule, type SmellPoint } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import { plural } from '@/lib/utils/i18n/plural';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { confirmAction } from '@/components/ui/Confirm';
import { Button, ButtonLink, Pill, cx } from '@/components/ui';
import { Stepper, type StepperStep } from '@/components/ui/Stepper';
import { SPRING_SMOOTH } from '@/components/ui/motion';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';
import { packStore, usePack } from '@/components/batches/packStore';
import { reviewStore, useReview } from '@/components/batches/reviewStore';
import QuickNote from '@/components/batches/QuickNote';
import { NowLayout } from './NowLayout';
import { cancelAddition } from '@/app/actions/mix';
import { onMix, openMix } from '@/components/batches/mix/mixInfo';
import MacerateDrawer from '@/components/batches/tune/MacerateDrawer';
import TuneBox from '@/components/batches/tune/TuneBox';
import { fill, kText } from '@/lib/i18n/wp/k';
import { focusLost, focusNow } from './focus';
import { noteStage, pushChanged, pushMoveToast } from './moveToast';
import { createFromActuals, type FromActualsInfo } from './fromActuals';
import { NowWeigh, type NowCheck, type NowWeighInfo } from './NowWeigh';
import { NowConcentrate, type NowConcentrateInfo } from './NowConcentrate';
import { NowBottle } from './NowBottle';
import { NowMaturing } from './NowMaturing';
import { NowEvaluate } from './NowEvaluate';
import { NowFinished } from './NowFinished';
import { NowRejected } from './NowRejected';

/* De werkwoorden uit DESIGN.md: Weigh, Bottle, Start maturing, Evaluate, Finish. */
const ACTION_LABEL: Record<Stage, string> = {
  planned: 'actWeigh',
  weighed: 'bMarkWeighed',
  bottled: 'actBottle',
  macerating: 'actMature',
  review: 'actEvaluate',
  finished: 'actFinish',
};

/** Hoelang de hoofdactie na een fasewissel kliks negeert (een dubbelklik schuift anders twee fasen op). */
export const STAGE_GUARD_MS = 600;
const touch = 'pointer-coarse:h-12';

export interface NowBatch {
  id: string;
  /** Batchnummer, voor de titels in de agenda. */
  number?: string;
  status: string;
  locked: boolean;
  maturation_until: string | null;
  label: { finished_at?: string | null; review?: BatchReviewPayload | null } | null;
}

/**
 * Het Nu-paneel: de stappenbalk met daaronder wat er nu te doen is. Dit is de enige plek op de batchpagina met een
 * primaire knop. De fase-onderdelen (now/Now*.tsx) krijgen de knoppen als prop en hebben er zelf geen.
 * De verplaatslogica komt ongewijzigd uit de oude zijkolom: vulbevestiging, meldingen, idee afsluiten.
 */
export default function BatchNow({
  batch,
  now,
  steps,
  board,
  formula = null,
  collectionOn = false,
  evalCount = 0,
  defaultMaturationDays = null,
  weigh,
  checks = [],
  purpose = null,
  decimals = 3,
  tolerance = 1,
  pack = null,
  concentrate = null,
  missing = null,
  labelModal,
  smell = null,
  dayOf = null,
  notes = null,
  testerNotes = 0,
  fromActuals = null,
  estimatedMl = 0,
  mix = null,
  tune = null,
  aiEnabled = false,
  locale = 'en',
  L,
}: {
  batch: NowBatch;
  now: NowView;
  steps: StepperStep[];
  board?: BoardStage[];
  formula?: { id: string; status: string } | null;
  collectionOn?: boolean;
  evalCount?: number;
  defaultMaturationDays?: number | null;
  /** Voortgang van het wegen (ook na het wegen: de vulbevestiging telt de open regels). */
  weigh: NowWeighInfo;
  checks?: NowCheck[];
  purpose?: string | null;
  decimals?: number;
  tolerance?: number;
  /** De flessen die bij het aanmaken gekozen werden (voor het bottelen). */
  pack?: { bottles: number; ml: number } | null;
  concentrate?: NowConcentrateInfo | null;
  missing?: string[] | null;
  labelModal?: { title: string; studio: Omit<BottleLabelStudioProps, 'embedded'> };
  smell?: { points: SmellPoint[]; next: SmellPoint | null } | null;
  dayOf?: { n: number; total: number; until: string } | null;
  /** De notities van de batch, of null zonder kolom notes (dan geen snelle notitie). */
  notes?: string | null;
  /** Aantal reacties van testers op de geurkaart. */
  testerNotes?: number;
  /** De volgende versie uit de gewogen gewichten: het plan (met voorvertoning), de notitie en het versienummer. */
  fromActuals?: FromActualsInfo | null;
  /** Het geschatte volume van de batch (ml), voor de waarschuwing bij te veel flessen. */
  estimatedMl?: number;
  /** Wat er in het glas zit en waar de batch vandaan komt ("B-0412", "B"). */
  mix?: { left: number; total: number; split: boolean; part: { number: string; mod: string; roundId?: string } | null } | null;
  /** Ruiken en bijsturen, zolang er nog iets bij kan: waar je naartoe wilde en wat je al deed. */
  tune?: { wish: string; log: string[] } | null;
  aiEnabled?: boolean;
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash } = useToast();
  const f = makeFormat(locale === 'nl' ? 'nl' : 'en');
  const k = kText(locale === 'nl');
  const stage = stageOf(batch.status, batch.label);
  const index = stageIndex(batch.status, batch.label);
  const activeBoard = board?.length ? board : DEFAULT_BOARD;
  const nextStageInFlow = stage ? nextActiveStage(stage, activeBoard) : null;
  const nextCustomLabel = nextStageInFlow ? activeBoard.find((s) => s.key === nextStageInFlow)?.label?.trim() : null;

  const [days, setDays] = useState(() => String(defaultMaturationDays ?? 28));
  const [busy, setBusy] = useState(false);
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [closeIdeaOnFinish, setCloseIdeaOnFinish] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const livePack = usePack(batch.id);
  const [resting, setResting] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [verdictMissing, setVerdictMissing] = useState(false);
  const { review } = useReview(batch.id, batch.label?.review);
  const verdict: BatchVerdict | null = review.verdict;
  const ideaClosed = formula?.status === 'approved' || formula?.status === 'archived';

  /* Na een fasewissel negeert de hoofdactie even elke klik (F7), licht de nieuwe stap op en hoort een schermlezer
     "Stap bereikt: Afgevuld" (D26, M4). */
  const stageKey = `${batch.status}:${stage}`;
  const changedAt = useRef(0);
  const lastStage = useRef(stageKey);
  const rootRef = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState<{ index: number; text: string } | null>(null);
  /* De stap die de pagina nu toont: een oude melding met "Ongedaan maken" kijkt hiernaar (B3). */
  useEffect(() => {
    noteStage(batch.id, batch.status === 'rejected' ? 'rejected' : String(stage));
  }, [stageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (lastStage.current === stageKey) return;
    lastStage.current = stageKey;
    changedAt.current = Date.now();
    /* B4: na de wissel staat de focus op de nieuwe hoofdactie (of de kop), niet op <body>. */
    const timer = setTimeout(() => focusNow(rootRef.current), 0);
    /* De stap die nu loopt; een afgeronde batch heeft er geen (dan de laatste stap), een afgekeurde batch ook niet. */
    const now = steps.findIndex((step) => step.state === 'now');
    const at = now >= 0 ? now : steps.findIndex((step) => step.key === stage);
    setReached({ index: at, text: L.hStepReached.replace('{stage}', at >= 0 ? steps[at].label : L.bsRejected) });
    return () => clearTimeout(timer);
  }, [stageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!reached) return;
    const timer = setTimeout(() => setReached((cur) => ({ ...cur!, index: -1 })), 1200);
    return () => clearTimeout(timer);
  }, [reached?.text]); // eslint-disable-line react-hooks/exhaustive-deps
  /* C4: verdwijnt de hoofdactie terwijl ze de focus had (Log smell na bewaren), dan niet op <body> blijven staan. */
  const primaryKey = `${stageKey}|${now.primary?.kind ?? ''}|${now.secondaries.join(',')}`;
  const firstPaint = useRef(true);
  useEffect(() => {
    if (firstPaint.current) {
      firstPaint.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) focusNow(rootRef.current);
    }, 0);
    return () => clearTimeout(timer);
  }, [primaryKey]);
  const guarded = (run: () => void) => () => {
    if (Date.now() - changedAt.current < STAGE_GUARD_MS) return;
    run();
  };

  /** Mislukt: stond de batch al ergens anders, dan "Al gewijzigd" en de pagina vernieuwen; anders de gewone fout. */
  function changedOrFail(result: { reason?: string; changed?: boolean }) {
    if (result.reason === 'changed' || result.changed) {
      pushChanged(batch.id, L.hAlreadyChanged);
      router.refresh();
      return;
    }
    flash(L.stepFail);
  }

  /** Regels die nog niet gewogen zijn, worden bij deze stap volgens plan gevuld: eerst bevestigen. */
  async function moveConfirmed(to: Stage) {
    const missingLines = weigh.total - weigh.done;
    if (index < 1 && STAGES.indexOf(to) >= 1 && missingLines > 0) {
      const ok = await confirmAction({
        title: plural(L, 'bFillTitle', missingLines),
        body: L.bFillBody,
        confirmLabel: L.bFillConfirm,
        cancelLabel: L.cancel,
      });
      if (!ok) return;
    }
    await move(to);
  }

  /* "Zo bottelen" staat in Meer; dit paneel verplaatst de batch. */
  const bottleRef = useRef<(() => void) | null>(null);
  bottleRef.current = () => void moveConfirmed(nextStageInFlow ?? 'bottled');
  useEffect(() => onMix((detail) => detail.panel === 'bottle' && bottleRef.current!()), []);

  async function cancelAdd() {
    setBusy(true);
    const result = await cancelAddition(batch.id).catch(() => ({ ok: false, reason: 'db' }) as const);
    setBusy(false);
    if (!result.ok) flash(result.reason === 'started' ? k.kCancelAddStarted : k.kCancelAddFail);
    router.refresh();
  }

  /** Terug naar de vorige fase; een afgeronde batch gaat via heropenen terug naar beoordelen. */
  async function undoMove(to: Stage, from: Stage) {
    /* De server controleert dat de batch nog in `to` staat (R2-D9): een oude melding in een ander tabblad doet niets. */
    const result = to === 'finished' ? await reopenBatch(batch.id, { from: to }) : await moveBatch(batch.id, from, undefined, { from: to });
    if (!result.ok) {
      changedOrFail(result);
      return;
    }
    noteStage(batch.id, from);
    pushMoveToast({ batchId: batch.id, message: L.hMoved.replace('{stage}', stageLabel(from, activeBoard, L)) });
    router.refresh();
    /* G2: de knop Ongedaan maken is met zijn melding weg. Ook als de pagina de fase ertussen nooit toonde (twee
       verversingen in één), staat de focus op de teruggezette hoofdactie en niet op <body>. */
    if (focusLost()) focusNow(rootRef.current);
  }

  async function move(to: Stage, opts?: { closeIdea?: boolean; evaluate?: boolean; days?: number }) {
    setBusy(true);
    const duration = opts?.days ?? num(days);
    const from = stage!;
    const result = await moveBatch(batch.id, to, to === 'macerating' ? (duration ?? undefined) : undefined, { from });
    if (result.ok && opts?.closeIdea && formula && !ideaClosed) {
      await setFormulaStatus(formula.id, 'approved');
    }
    setBusy(false);
    if (!result.ok) {
      changedOrFail(result);
      return;
    }
    const moved = L.hMoved.replace('{stage}', stageLabel(to, activeBoard, L));
    noteStage(batch.id, to);
    pushMoveToast({
      batchId: batch.id,
      message: result.filled ? `${moved}. ${L.moveFilled.replace('{n}', String(result.filled))} ${L.hUndoKeeps}` : moved,
      undo: { label: L.hUndo, expect: to, changed: L.hAlreadyChanged, run: () => void undoMove(to, from) },
    });
    router.refresh();
    /* Evaluate verplaatst naar beoordelen en opent meteen het beoordelingspaneel. */
    if (opts?.evaluate) openEvaluate();
  }

  async function handleReopenBatch() {
    setBusy(true);
    const result = await reopenBatch(batch.id, { from: 'finished' });
    setBusy(false);
    if (!result.ok) {
      changedOrFail(result);
      return;
    }
    noteStage(batch.id, 'review');
    pushMoveToast({ batchId: batch.id, message: L.stepDone.replace('{s}', L.bsReview) });
    router.refresh();
  }

  /* De knop staat er alleen met een formule. */
  async function handleToggleIdea() {
    setIdeaBusy(true);
    const next = ideaClosed ? 'testing' : 'approved';
    const res = await setFormulaStatus(formula!.id, next);
    setIdeaBusy(false);
    if (!res.ok) {
      flash(L.errSave);
      return;
    }
    flash(ideaClosed ? L.bReopenIdea : L.bIdeaClosed);
    router.refresh();
  }

  /** Afronden vraagt eerst een oordeel (F9): geen uitgeschakelde knop, wel een melding en de focus op de keuze. */
  function needVerdict() {
    if (verdict) return false;
    setVerdictMissing(true);
    document.querySelector<HTMLElement>('#now-verdict button')?.focus();
    return true;
  }

  function pickVerdict(v: BatchVerdict) {
    setVerdictMissing(false);
    reviewStore(batch.id).update({ verdict: v }, 120);
  }

  /** "Maak v{n} van de gewogen gewichten": eerst een voorvertoning (B15), dan de review bewaren en de nieuwe versie. */
  /* E1: tijdens het maken en de navigatie erna doet een tweede klik niets (aria-busy alleen houdt hem niet tegen). */
  const fromActualsRun = async () =>
    busy ||
    createFromActuals({ batchId: batch.id, plan: fromActuals!, info: fromActuals!, L, f, router, onError: () => flash(L.errSave), setBusy });

  /** De ruikmomenten als .ics: tijdens het rijpen uit het schema, bij het afvullen uit de gekozen rijptijd. */
  function addToCalendar(points: { key: string; day: number; date: string }[]) {
    const name = batch.number ?? '';
    downloadIcs(`${name || 'batch'}-smell.ics`, buildIcs(smellEvents(points, name, L), batch.id));
  }
  const calDays = Math.round(num(days) ?? 0);
  const plannedPoints = () => {
    const today = todayIso();
    return smellSchedule({ maturation_until: addDays(today, calDays), maturation_days: calDays }, [], new Date(), calDays);
  };

  async function finishWithoutEvaluating() {
    if (needVerdict()) return;
    const ok = await confirmAction({ title: L.hFinishNoEval, body: L.hFinishNoEvalBody, confirmLabel: L.actFinish, cancelLabel: L.cancel });
    if (ok) await move('finished', { closeIdea: closeIdeaOnFinish });
  }

  /** Etiket maken: de studio als venster (met een publieke link), anders de etiketpagina na het bewaren. */
  async function makeLabel() {
    if (labelModal) {
      setStudioOpen(true);
      return;
    }
    await packStore(batch.id).flush();
    router.push(`/app/batches/${batch.id}/label`);
  }

  /* Bij een eigen proces kan de volgende stap een andere zijn (bv. gewogen overslaan): dan telt die. */
  const flowLabel = (fallback: string) => (nextStageInFlow ? nextCustomLabel || L[ACTION_LABEL[nextStageInFlow]] || fallback : fallback);
  const maturingNext = nextStageInFlow === 'macerating' || !nextStageInFlow;
  type ButtonAction = Exclude<PrimaryAction, null | { kind: 'openEditor' } | { kind: 'collection' } | { kind: 'variants' }>;
  function primaryLabel(p: ButtonAction): string {
    switch (p.kind) {
      case 'split':
        return k.kSplitVariants;
      case 'macerate':
        return k.kBoardOne;
      case 'bottle':
        return flowLabel(L.actBottle);
      case 'mature':
        return maturingNext ? nextCustomLabel || L.actMature : flowLabel(L.actMature);
      default:
        /* Dezelfde woorden als het dashboard en het bord (B6). */
        return primaryText(p, L);
    }
  }
  async function runPrimary(p: ButtonAction) {
    switch (p.kind) {
      case 'weigh':
        window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: {} }));
        return;
      case 'split':
        openMix({ panel: 'split' });
        return;
      case 'macerate':
        setResting(true);
        return;
      case 'bottle':
        return moveConfirmed(nextStageInFlow ?? 'bottled');
      case 'mature':
        return move(maturingNext ? 'macerating' : nextStageInFlow!);
      case 'logSmell':
        openLogSmell();
        return;
      case 'evaluate':
        if (p.move) return move('review', { evaluate: true });
        openEvaluate();
        return;
      case 'finish':
        if (needVerdict()) return;
        return move('finished', { closeIdea: closeIdeaOnFinish });
    }
  }

  const p = now.primary;
  /* Naar de editor (alleen met een formule, primaryFor: hasFormula) en naar de collectie zijn links; de rest is een knop. */
  const link =
    p?.kind === 'openEditor'
      ? { href: `/app/atelier/${formula!.id}?tab=lab`, icon: null, label: L.openEditor }
      : p?.kind === 'collection'
        ? { href: `/app/collection/edit/new?fromBatch=${batch.id}`, icon: <BookOpen className="size-4" aria-hidden="true" />, label: L.bSaveToCollection }
        : p?.kind === 'variants'
          ? { href: `/app/rounds/${p.roundId}`, icon: null, label: p.weigh ? k.kWeighTogether : k.kOpenVariants }
          : null;
  /* De ene hoofdactie */
  const primary: ReactNode = !p ? null : link ? (
    <ButtonLink href={link.href} variant="primary" data-now-primary="" className={cx('max-sm:w-full', touch)}>
      {link.icon}
      <span key={link.label} className="animate-fade-in">
        {link.label}
      </span>
    </ButtonLink>
  ) : (
    <Button variant="primary" data-now-primary="" onClick={guarded(() => void runPrimary(p as ButtonAction))} aria-busy={busy} className={cx('max-sm:w-full', touch)}>
      {p.kind === 'weigh' && <Scale className="size-4" aria-hidden="true" />}
      {p.kind === 'finish' && <CheckCircle2 className="size-4" aria-hidden="true" />}
      {/* M5: een nieuw label (Weigh · 11 of 23 → Bottle) vervaagt in. */}
      <span key={primaryLabel(p as ButtonAction)} className="animate-fade-in">
        {primaryLabel(p as ButtonAction)}
      </span>
    </Button>
  );

  /* Rustige extra acties: nooit een tweede hoofdactie. */
  const secondary = (key: string): ReactNode => {
    switch (key) {
      case 'markWeighed':
        return (
          <Button key={key} variant="quiet" onClick={() => void moveConfirmed(nextStageInFlow!)} aria-busy={busy} className={touch}>
            {nextStageInFlow === 'weighed' ? L.bMarkWeighed : nextCustomLabel || L[ACTION_LABEL[nextStageInFlow!]]}
          </Button>
        );
      case 'print':
        return (
          <Button key={key} variant="quiet" onClick={() => window.print()} className={touch}>
            <Printer className="size-4" aria-hidden="true" />
            {L.bPrintSheet}
          </Button>
        );
      case 'editWeights':
        return (
          <Button key={key} variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: { view: 'lines' } }))} className={touch}>
            {L.hEditWeights}
          </Button>
        );
      case 'makeLabel':
        return (
          <Button key={key} variant="secondary" onClick={() => void makeLabel()} className={touch}>
            {L.hMakeLabel}
          </Button>
        );
      case 'logSmellNow':
      case 'logSmell':
        return (
          <Button key={key} variant="secondary" onClick={() => openLogSmell()} className={touch}>
            {key === 'logSmellNow' ? L.hLogSmellNow : L.fLogSmell}
          </Button>
        );
      case 'evaluateAgain':
        return (
          <Button key={key} variant="secondary" onClick={openEvaluate} className={touch}>
            {L.hEvalAgain}
          </Button>
        );
      case 'quickNote':
        return (
          <Button key={key} variant="quiet" onClick={() => setNoteOpen(true)} className={touch}>
            <StickyNote className="size-4" aria-hidden="true" />
            {L.hQuickNote}
          </Button>
        );
      case 'calendar':
        return (
          <Button key={key} variant="quiet" onClick={() => addToCalendar(smell?.points ?? [])} className={touch}>
            <CalendarPlus className="size-4" aria-hidden="true" />
            {L.hAddCalendar}
          </Button>
        );
      case 'fromActuals':
        return fromActuals!.made ? (
          <ButtonLink key={key} href={fromActuals!.made.href} variant="secondary" className={touch}>
            {L.r3MadeFrom.replace('{n}', String(fromActuals!.made.version))}
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </ButtonLink>
        ) : (
          <Button key={key} variant="secondary" onClick={() => void fromActualsRun()} aria-busy={busy} className={touch}>
            {L.hCreateFromActual.replace('{n}', String(fromActuals!.next))}
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Button>
        );
      case 'split':
      case 'addAlcohol':
      case 'useLast':
        return (
          <Button
            key={key}
            variant="secondary"
            onClick={() => openMix(key === 'split' ? { panel: 'split' } : key === 'useLast' ? { panel: 'split', last: true } : { panel: 'add', focus: 'alcohol' })}
            className={touch}
          >
            {key === 'split' ? k.kSplitVariants : key === 'addAlcohol' ? k.kAddAlcohol : fill(k.kUseLast, { g: f.g(mix!.left, { dp: 3 }) })}
          </Button>
        );
      case 'macerate':
        return (
          <Button key={key} variant="secondary" onClick={() => setResting(true)} className={touch}>
            {k.kRestOne}
          </Button>
        );
      case 'allVariants':
        return (
          <ButtonLink key={key} href={`/app/rounds/${mix!.part!.roundId}`} variant="secondary" className={touch}>
            {k.kAllVariants}
          </ButtonLink>
        );
      case 'cancelAdd':
        return (
          <Button key={key} variant="quiet" onClick={() => void cancelAdd()} aria-busy={busy} className={touch}>
            {k.kCancelAdd}
          </Button>
        );
      case 'finishNoEval':
        return (
          <Button key={key} variant="quiet" onClick={() => void finishWithoutEvaluating()} aria-busy={busy} className={touch}>
            {L.hFinishNoEval}
          </Button>
        );
      case 'collection':
        return (
          <ButtonLink key={key} href={`/app/collection/edit/new?fromBatch=${batch.id}`} variant="secondary" className={touch}>
            <BookOpen className="size-4" aria-hidden="true" />
            {L.bSaveToCollection}
          </ButtonLink>
        );
      case 'reopen':
        return (
          <Button key={key} variant="secondary" onClick={() => void handleReopenBatch()} aria-busy={busy} className={touch}>
            <RotateCcw className="size-4" aria-hidden="true" />
            {L.reopenBatch}
          </Button>
        );
      default:
        /* toggleIdea: alleen met een formule (nowFor). */
        return (
          <Button key={key} variant={ideaClosed ? 'quiet' : 'secondary'} onClick={() => void handleToggleIdea()} aria-busy={ideaBusy} className={touch}>
            {ideaClosed ? <RotateCcw className="size-4" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
            {ideaClosed ? L.bReopenIdea : L.ideaCloseBtn}
          </Button>
        );
    }
  };

  const actions = (
    <>
      {primary}
      {now.secondaries.map(secondary)}
    </>
  );
  const more = Number(now.vars.add);
  const headline = now.headline === '' && now.kind === 'concentrate' ? k.kWeighedNow : now.kind === 'part' ? fill(k.kPartReady, mix!.part!) : now.vars.add != null ? (more === 1 ? k.kWeighMore : fill(k.kWeighMoreN, { n: more })) : now.count != null ? plural(L, now.headline, now.count) : Object.entries(now.vars).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), L[now.headline]);

  let body: ReactNode;
  switch (now.kind) {
    case 'weigh':
      body = <NowWeigh headline={headline} actions={actions} info={weigh} checks={checks} purpose={purpose} decimals={decimals} tolerance={tolerance} pack={pack} L={L} f={f} />;
      break;
    case 'concentrate':
      body = <NowConcentrate headline={headline} actions={actions} info={concentrate!} decimals={decimals} left={mix?.split ? (mix.left >= LEFT_MIN ? fill(k.kLeftOf, { left: f.g(mix.left, { dp: 3 }), total: f.g(mix.total, { dp: 3 }) }) : k.kAllUsed) : null} extra={tune && <TuneBox key={tune.log.length} batchId={batch.id} aiEnabled={aiEnabled} start={tune.log.length ? '' : tune.wish} log={tune.log} onUse={(use) => openMix({ panel: 'add', focus: 'material', ...use })} nl={locale === 'nl'} />} L={L} f={f} />;
      break;
    case 'part':
      body = <NowLayout headline={headline} sentence={k.kPartSentence} actions={actions} />;
      break;
    case 'bottle':
      body = (
        <NowBottle
          headline={headline}
          actions={actions}
          batchId={batch.id}
          offersMaturing={maturingNext}
          days={days}
          onDays={setDays}
          locked={batch.locked}
          missing={missing}
          onCalendar={calDays >= 1 && calDays <= 365 ? () => addToCalendar(plannedPoints()) : undefined}
          estimatedMl={estimatedMl}
          locale={locale}
          L={L}
        />
      );
      break;
    case 'maturing':
      body = <NowMaturing headline={headline} actions={actions} dayOf={dayOf} points={smell?.points ?? []} next={smell?.next ?? null} waiting={!now.primary && !now.locked} L={L} f={f} />;
      break;
    case 'evaluate':
      body = (
        <NowEvaluate
          headline={headline}
          actions={actions}
          evalCount={evalCount}
          verdict={verdict}
          onVerdict={now.locked ? undefined : pickVerdict}
          verdictMissing={verdictMissing}
          testerNotes={testerNotes}
          L={L}
          extra={
            evalCount > 0 && formula && !ideaClosed && !batch.locked ? (
              <label className="mt-4 flex max-w-md cursor-pointer items-start gap-2.5 rounded-control bg-fill/40 px-3 py-2.5 text-sm">
                <input type="checkbox" checked={closeIdeaOnFinish} onChange={(e) => setCloseIdeaOnFinish(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--blue)]" />
                <span>
                  <span className="block font-medium text-ink">{L.bCloseIdea}</span>
                  <small className="block text-2xs leading-snug text-muted">{L.bCloseIdeaHint}</small>
                </span>
              </label>
            ) : null
          }
        />
      );
      break;
    case 'finished':
      body = <NowFinished headline={headline} actions={actions} finishedAt={batch.label?.finished_at ?? null} verdict={verdict} L={L} f={f} />;
      break;
    case 'rejected':
      body = <NowRejected headline={headline} actions={actions} L={L} />;
      break;
    default:
      /* Een batch zonder regels, of een onbekende status. */
      body = <NowLayout headline={headline} sentence={now.kind === 'empty' ? L.bEmptyHelp : undefined} actions={actions} />;
  }

  return (
    <div ref={rootRef} className="print:hidden">
      <Stepper
        label={L.hNowLabel}
        steps={steps}
        highlight={reached && reached.index >= 0 ? reached.index : null}
        body={
          <div className={cx('overflow-hidden transition-opacity duration-300', busy && 'opacity-60')}>
            {now.locked && (
              <p className="m-0 flex flex-wrap items-center gap-2 px-5 pt-5 text-sm text-muted sm:px-6">
                <Pill>
                  <Lock className="size-3" aria-hidden="true" />
                  {L.hLocked}
                </Pill>
                {L.hLockedHelp}
              </p>
            )}
            {/* M3: bij een fasewissel schuift het oude deel weg en het nieuwe in (alleen opacity en transform). */}
            <AnimatePresence mode="popLayout" initial={false}>
              <StageBody key={stageKey}>{body}</StageBody>
            </AnimatePresence>
          </div>
        }
      />
      <p className="sr-only" role="status" data-testid="now-announce">
        {reached?.text ?? ''}
      </p>
      {notes != null && <QuickNote batchId={batch.id} notes={notes} open={noteOpen} onClose={() => setNoteOpen(false)} locale={locale} L={L} />}
      {stage === 'weighed' && (
        <MacerateDrawer
          open={resting}
          onClose={() => setResting(false)}
          items={[{ id: batch.id, name: batch.number ?? '' }]}
          defaultDays={defaultMaturationDays ?? 28}
          aiEnabled={aiEnabled}
          onStart={async (chosen) => {
            await move('macerating', { days: chosen[batch.id] });
            setResting(false);
          }}
          nl={locale === 'nl'}
        />
      )}
      {labelModal && (
        <BottleLabelDialog
          open={studioOpen}
          onClose={() => setStudioOpen(false)}
          title={labelModal.title}
          studio={{ ...labelModal.studio, bottleMl: num(livePack?.ml) ?? labelModal.studio.bottleMl }}
        />
      )}
    </div>
  );
}

/**
 * Eén fase in het Nu-paneel (M3): komt binnen met opacity en een kleine verschuiving; de vorige fase vervaagt in
 * 160 ms en is intussen inert (geen focus, geen klik, niet voor schermlezers), zodat er nooit twee hoofdacties zijn.
 */
function StageBody({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      inert={!present}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: SPRING_SMOOTH }}
      exit={{ opacity: 0, y: -6, transition: { duration: 0.16, ease: 'easeIn' } }}
    >
      {children}
    </motion.div>
  );
}

