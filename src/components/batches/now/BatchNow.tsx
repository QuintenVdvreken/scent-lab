'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, CheckCircle2, Lock, Printer, RotateCcw, Scale } from 'lucide-react';
import { moveBatch, reopenBatch } from '@/app/actions/batches';
import { setFormulaStatus } from '@/app/actions/formulas';
import { DEFAULT_BOARD, STAGES, nextActiveStage, stageIndex, stageOf, type BoardStage, type Stage } from '@/lib/batches/calc';
import type { NowView } from '@/lib/batches/now';
import { stageLabel } from '@/lib/batches/now';
import type { PrimaryAction } from '@/lib/batches/primary';
import { EVALUATE_EVENT, openLogSmell, type SmellPoint } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import { plural } from '@/lib/utils/i18n/plural';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { confirmAction } from '@/components/ui/Confirm';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, ButtonLink, Pill, cx } from '@/components/ui';
import { Stepper, type StepperStep } from '@/components/ui/Stepper';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';
import { packStore, usePack } from '@/components/batches/packStore';
import { NowLayout } from './NowLayout';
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
/** Hoelang de melding met "Ongedaan maken" blijft staan. */
const UNDO_MS = 10_000;
const touch = 'pointer-coarse:h-12';

export interface NowBatch {
  id: string;
  status: string;
  locked: boolean;
  maturation_until: string | null;
  label: { finished_at?: string | null } | null;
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
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash } = useToast();
  const f = makeFormat(locale === 'nl' ? 'nl' : 'en');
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
  const ideaClosed = formula?.status === 'approved' || formula?.status === 'archived';

  /* Na een fasewissel negeert de hoofdactie even elke klik (F7). */
  const stageKey = `${batch.status}:${stage}`;
  const changedAt = useRef(0);
  const lastStage = useRef(stageKey);
  useEffect(() => {
    if (lastStage.current === stageKey) return;
    lastStage.current = stageKey;
    changedAt.current = Date.now();
  }, [stageKey]);
  const guarded = (run: () => void) => () => {
    if (Date.now() - changedAt.current < STAGE_GUARD_MS) return;
    run();
  };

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

  /** Terug naar de vorige fase; een afgeronde batch gaat via heropenen terug naar beoordelen. */
  async function undoMove(to: Stage, from: Stage) {
    const result = to === 'finished' ? await reopenBatch(batch.id) : await moveBatch(batch.id, from);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    router.refresh();
  }

  async function move(to: Stage, opts?: { closeIdea?: boolean; evaluate?: boolean }) {
    setBusy(true);
    const duration = num(days);
    const from = stage!;
    const result = await moveBatch(batch.id, to, to === 'macerating' ? (duration ?? undefined) : undefined);
    if (result.ok && opts?.closeIdea && formula && !ideaClosed) {
      await setFormulaStatus(formula.id, 'approved');
    }
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    const moved = L.hMoved.replace('{stage}', stageLabel(to, activeBoard, L));
    pushToast({
      message: result.filled ? `${moved}. ${L.moveFilled.replace('{n}', String(result.filled))} ${L.hUndoKeeps}` : moved,
      tone: 'ok',
      action: { label: L.hUndo, run: () => void undoMove(to, from) },
      durationMs: UNDO_MS,
    });
    router.refresh();
    /* Evaluate verplaatst naar beoordelen en opent meteen het beoordelingspaneel. */
    if (opts?.evaluate) window.dispatchEvent(new CustomEvent(EVALUATE_EVENT));
  }

  async function handleReopenBatch() {
    setBusy(true);
    const result = await reopenBatch(batch.id);
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    flash(L.stepDone.replace('{s}', L.bsReview));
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

  async function finishWithoutEvaluating() {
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
  type ButtonAction = Exclude<PrimaryAction, null | { kind: 'openEditor' } | { kind: 'collection' }>;
  function primaryLabel(p: ButtonAction): string {
    switch (p.kind) {
      case 'weigh':
        if (p.done === 0) return L.hWeighLines.replace('{n}', String(p.total));
        return p.next != null ? L.hResumeLine.replace('{n}', String(p.next)).replace('{total}', String(p.total)) : L.bWeighN.replace('{done}', String(p.done)).replace('{total}', String(p.total));
      case 'bottle':
        return flowLabel(L.actBottle);
      case 'mature':
        return maturingNext ? nextCustomLabel || L.actMature : flowLabel(L.actMature);
      case 'logSmell':
        return L.fLogSmell;
      case 'evaluate':
        return L.actEvaluate;
      case 'finish':
        return L.actFinish;
    }
  }
  async function runPrimary(p: ButtonAction) {
    switch (p.kind) {
      case 'weigh':
        window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: {} }));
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
        window.dispatchEvent(new CustomEvent(EVALUATE_EVENT));
        return;
      case 'finish':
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
        : null;
  /* De ene hoofdactie */
  const primary: ReactNode = !p ? null : link ? (
    <ButtonLink href={link.href} variant="primary" className={cx('max-sm:w-full', touch)}>
      {link.icon}
      {link.label}
    </ButtonLink>
  ) : (
    <Button variant="primary" onClick={guarded(() => void runPrimary(p as ButtonAction))} aria-busy={busy} className={cx('max-sm:w-full', touch)}>
      {p.kind === 'weigh' && <Scale className="size-4" aria-hidden="true" />}
      {p.kind === 'finish' && <CheckCircle2 className="size-4" aria-hidden="true" />}
      {primaryLabel(p as ButtonAction)}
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
          <Button key={key} variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent(EVALUATE_EVENT))} className={touch}>
            {L.hEvalAgain}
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
  const headline = now.count != null ? plural(L, now.headline, now.count) : Object.entries(now.vars).reduce((text, [k, v]) => text.replace(`{${k}}`, String(v)), L[now.headline]);

  let body: ReactNode;
  switch (now.kind) {
    case 'weigh':
      body = <NowWeigh headline={headline} actions={actions} info={weigh} checks={checks} purpose={purpose} decimals={decimals} tolerance={tolerance} pack={pack} L={L} f={f} />;
      break;
    case 'concentrate':
      body = <NowConcentrate headline={headline} actions={actions} info={concentrate!} decimals={decimals} L={L} f={f} />;
      break;
    case 'bottle':
      body = <NowBottle headline={headline} actions={actions} batchId={batch.id} offersMaturing={maturingNext} days={days} onDays={setDays} locked={batch.locked} missing={missing} locale={locale} L={L} />;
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
      body = <NowFinished headline={headline} actions={actions} finishedAt={batch.label?.finished_at ?? null} L={L} f={f} />;
      break;
    case 'rejected':
      body = <NowRejected headline={headline} actions={actions} L={L} />;
      break;
    default:
      /* Een batch zonder regels, of een onbekende status. */
      body = <NowLayout headline={headline} sentence={now.kind === 'empty' ? L.bEmptyHelp : undefined} actions={actions} />;
  }

  return (
    <div className="print:hidden">
      <Stepper
        label={L.hNowLabel}
        steps={steps}
        body={
          <div className={cx('transition-opacity duration-300', busy && 'opacity-60')}>
            {now.locked && (
              <p className="m-0 flex flex-wrap items-center gap-2 px-5 pt-5 text-sm text-muted sm:px-6">
                <Pill>
                  <Lock className="size-3" aria-hidden="true" />
                  {L.hLocked}
                </Pill>
                {L.hLockedHelp}
              </p>
            )}
            {body}
          </div>
        }
      />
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
