'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { openLogSmell } from '@/lib/smell';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Package,
  Pencil,
  QrCode,
  RotateCcw,
} from 'lucide-react';
import { moveBatch, rejectBatch, reopenBatch, saveLabel } from '@/app/actions/batches';
import { primaryFor, todayIso, type PrimaryAction } from '@/lib/batches/primary';
import { makeFormat } from '@/lib/utils/format';
import { confirmAction } from '@/components/ui/Confirm';
import { setFormulaStatus } from '@/app/actions/formulas';
import {
  DEFAULT_BOARD,
  nextActiveStage,
  stageIndex,
  stageOf,
  type BoardStage,
  type Stage,
} from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, ButtonLink, Field, Input, Pill, Textarea, chipClass, cx } from '@/components/ui';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
  rejected: 'bsRejected',
};

/* De werkwoorden uit DESIGN.md: Weigh, Bottle, Start maturing, Evaluate, Finish. */
const ACTION_LABEL: Record<Stage, string> = {
  planned: 'actWeigh',
  weighed: 'bMarkWeighed',
  bottled: 'actBottle',
  macerating: 'actMature',
  review: 'actEvaluate',
  finished: 'actFinish',
};

/** Ga naar het beoordelingsformulier (na een verversing kan het even duren voor het er staat). */
function focusEvaluation() {
  let tries = 0;
  const tick = () => {
    const el = document.getElementById('ev-n') as HTMLTextAreaElement | null;
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.focus({ preventScroll: true });
      return;
    }
    if (tries++ < 20) setTimeout(tick, 150);
  };
  tick();
}

const MATURATION_PRESETS = ['14', '28', '42', '60'] as const;

interface SavedLabel {
  ingredients?: string[];
  allergens?: string[];
  finished_at?: string | null;
}

interface BatchInfo {
  id: string;
  status: string;
  locked: boolean;
  maturation_until: string | null;
  bottles: number | null;
  bottle_ml: number | null;
  label: SavedLabel | null;
}

const panel = 'card rounded-card p-5';
const stageIndexOf = (s: Stage) => ['planned', 'weighed', 'bottled', 'macerating', 'review', 'finished'].indexOf(s);

export default function BatchActions({
  batch,
  suggestion,
  weighProgress,
  totalGrams = 0,
  estimatedMl = 0,
  labelModal,
  board,
  showPackaging = true,
  formula = null,
  defaultMaturationDays = null,
  locale = 'en',
  collectionOn = false,
  evalCount = 0,
  L,
}: {
  batch: BatchInfo;
  suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null;
  weighProgress?: { weighed: number; total: number };
  totalGrams?: number;
  estimatedMl?: number;
  labelModal?: { title: string; studio: Omit<BottleLabelStudioProps, 'embedded' | 'bottleMl'> };
  board?: BoardStage[];
  showPackaging?: boolean;
  formula?: { id: string; status: string } | null;
  defaultMaturationDays?: number | null;
  locale?: string;
  /** Collectie-module: alleen dan kan een batch als fles in je collectie. */
  collectionOn?: boolean;
  /** Aantal beoordelingen: met minstens één is "Finish" de hoofdactie. */
  evalCount?: number;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const stage = stageOf(batch.status, batch.label);
  const index = stageIndex(batch.status, batch.label);
  const activeBoard = board?.length ? board : DEFAULT_BOARD;
  const nextStageInFlow = stage ? nextActiveStage(stage, activeBoard) : null;
  const f = makeFormat(locale === 'nl' ? 'nl' : 'en');

  const defaultMl = estimatedMl > 0 ? Math.max(1, Math.round(estimatedMl)) : 10;
  const [days, setDays] = useState(() => String(defaultMaturationDays ?? 28));
  const [busy, setBusy] = useState(false);
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [closeIdeaOnFinish, setCloseIdeaOnFinish] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const [bottles, setBottles] = useState(() => String(batch.bottles ?? 1));
  const [ml, setMl] = useState(() => String(batch.bottle_ml ?? defaultMl));
  const [mlTouched, setMlTouched] = useState(false);
  const [editPack, setEditPack] = useState(false);

  const packReady = !editPack && num(bottles) != null && num(ml) != null;
  const packTotalMl = Math.round((num(bottles) ?? 0) * (num(ml) ?? 0) * 10) / 10;

  /* De lijst komt uit de snapshot (met je eigen aanpassingen erin); het oude etiketveld is alleen een terugval. */
  const initialIngredients = suggestion?.ingredients?.length
    ? suggestion.ingredients
    : batch.label?.ingredients?.length
      ? batch.label.ingredients
      : ['PARFUM'];
  const suggestedIngredients = initialIngredients.join(', ');
  const [ingredients, setIngredients] = useState(suggestedIngredients);
  const [ingredientsTouched, setIngredientsTouched] = useState(false);
  const [editIngredients, setEditIngredients] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rejected = batch.status === 'rejected';
  const ideaClosed = formula?.status === 'approved' || formula?.status === 'archived';

  const packRef = useRef({ bottles, ml, ingredients });

  /* Bottel je op deze pagina, dan komt de ingrediëntenlijst pas daarna uit de snapshot. Zonder dit bleef "PARFUM"
     staan en kwam dat zonder allergenen op het etiket. Zelf aangepast? Dan blijft jouw tekst staan. */
  useEffect(() => {
    if (ingredientsTouched) return;
    setIngredients(suggestedIngredients);
    packRef.current = { ...packRef.current, ingredients: suggestedIngredients };
  }, [suggestedIngredients, ingredientsTouched]);
  const packTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const daysRemaining = (() => {
    if (!batch.maturation_until) return null;
    return Math.ceil((new Date(batch.maturation_until).getTime() - Date.now()) / 86_400_000);
  })();

  /* Alleen bij een open batch: plannen en de etiketknop slaan een vergrendelde batch al over. */
  const savePack = useCallback(
    async (snap: { bottles: string; ml: string; ingredients: string }) => {
      const next: Record<string, string> = {};
      const bottleCount = num(snap.bottles);
      const volume = num(snap.ml);
      if (!(bottleCount != null && Number.isInteger(bottleCount) && bottleCount >= 1)) next.bottles = L.errMatNum;
      if (!(volume != null && volume >= 0.5)) next.ml = L.errMatNum;
      if (!snap.ingredients.trim()) next.ingr = L.errMatName;
      setErrors(next);
      if (Object.keys(next).length) return false;

      const list = snap.ingredients
        .split(/[,\n]/)
        .map((entry) => entry.trim())
        .filter(Boolean);

      const result = await saveLabel(batch.id, {
        bottles: bottleCount as number,
        bottle_ml: volume as number,
        ingredients: list,
        allergens: list.filter((entry) => (suggestion?.allergens ?? batch.label?.allergens ?? []).includes(entry)),
      });
      if (!result.ok) {
        flash(L.labelFail);
        return false;
      }
      router.refresh();
      return true;
    },
    [batch.id, batch.label?.allergens, flash, L.errMatName, L.errMatNum, L.labelFail, router, suggestion?.allergens],
  );

  const schedulePackSave = useCallback(
    (nextSnap: { bottles: string; ml: string; ingredients: string }) => {
      packRef.current = nextSnap;
      /* De velden staan alleen open op de verpakkingskaart (vanaf gebotteld) van een open batch. */
      if (packTimerRef.current) clearTimeout(packTimerRef.current);
      packTimerRef.current = setTimeout(() => {
        packTimerRef.current = null;
        void savePack(packRef.current);
      }, 650);
    },
    [savePack],
  );

  useEffect(() => {
    if (batch.bottle_ml == null && !mlTouched && estimatedMl > 0 && index < 2) {
      /* Vóór het bottelen is het aantal flessen nog het getal waarmee de batch begon. */
      const count = num(packRef.current.bottles)!;
      const perBottle =
        count <= 1
          ? Math.max(1, Math.round(estimatedMl))
          : Math.max(0.5, Math.round((estimatedMl / count) * 10) / 10);
      setMl(String(perBottle));
    }
  }, [estimatedMl, batch.bottle_ml, mlTouched, index]);

  useEffect(() => {
    return () => {
      if (packTimerRef.current) clearTimeout(packTimerRef.current);
    };
  }, []);

  const handleBottlesChange = (val: string) => {
    setBottles(val);
    let nextMl = ml;
    if (!mlTouched && estimatedMl > 0) {
      const count = num(val);
      if (count != null && Number.isInteger(count) && count >= 1) {
        const perBottle = count === 1 ? Math.max(1, Math.round(estimatedMl)) : Math.max(0.5, Math.round((estimatedMl / count) * 10) / 10);
        nextMl = String(perBottle);
        setMl(nextMl);
      }
    }
    schedulePackSave({ bottles: val, ml: nextMl, ingredients });
  };

  /** Regels die nog niet gewogen zijn, worden bij deze stap volgens plan gevuld: eerst bevestigen. */
  async function moveConfirmed(to: Stage) {
    const missing = (weighProgress?.total ?? 0) - (weighProgress?.weighed ?? 0);
    if (index < 1 && stageIndexOf(to) >= 1 && missing > 0) {
      const ok = await confirmAction({
        title: plural(L, 'bFillTitle', missing),
        body: L.bFillBody,
        confirmLabel: L.bFillConfirm,
        cancelLabel: L.cancel,
      });
      if (!ok) return;
    }
    await move(to);
  }

  async function move(to: Stage, opts?: { closeIdea?: boolean; evaluate?: boolean }) {
    setBusy(true);
    const duration = num(days);
    const result = await moveBatch(batch.id, to, to === 'macerating' ? (duration ?? undefined) : undefined);
    if (result.ok && opts?.closeIdea && formula && !ideaClosed) {
      await setFormulaStatus(formula.id, 'approved');
    }
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    if (result.filled) flash(L.moveFilled.replace('{n}', String(result.filled)));
    else flash(L.stepDone.replace('{s}', L[KEY[to]]));
    setRejecting(false);
    router.refresh();
    /* Evaluate verplaatst naar beoordelen en opent meteen het beoordelingsformulier. */
    if (opts?.evaluate) focusEvaluation();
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

  async function reject() {
    setBusy(true);
    const result = await rejectBatch(batch.id);
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    flash(L.stepDone.replace('{s}', L.bsRejected));
    setRejecting(false);
    router.refresh();
  }

  const openLabelDialog = async () => {
    if (packTimerRef.current) {
      clearTimeout(packTimerRef.current);
      packTimerRef.current = null;
      await savePack(packRef.current);
    } else if (!batch.locked && (!batch.label?.ingredients?.length || batch.bottles == null || batch.bottle_ml == null)) {
      await savePack(packRef.current);
    }

    /* Deze knop staat er alleen zonder labelModal: met een etiketvenster opent het via het Meer-menu. */
    router.push(`/app/batches/${batch.id}/label`);
  };

  const totalItems = weighProgress?.total ?? 0;
  const weighedItems = weighProgress?.weighed ?? 0;
  const progressPct = totalItems > 0 ? Math.round((weighedItems / totalItems) * 100) : 0;
  const customStageLabel = activeBoard.find((s) => s.key === stage)?.label?.trim();
  const nextCustomLabel = nextStageInFlow ? activeBoard.find((s) => s.key === nextStageInFlow)?.label?.trim() : null;

  const primary: PrimaryAction = primaryFor(stage, {
    rejected,
    done: weighedItems,
    total: totalItems,
    maturationUntil: batch.maturation_until,
    today: todayIso(),
    evalCount,
    collectionOn,
    hasFormula: Boolean(formula?.id),
  });
  /* Bij een eigen proces kan de volgende stap een andere zijn (bv. gewogen overslaan): dan telt die. */
  const flowLabel = (fallback: string) => (nextStageInFlow ? nextCustomLabel || L[ACTION_LABEL[nextStageInFlow]] || fallback : fallback);
  /* Naar de editor en naar de collectie zijn links; de rest is een knop. */
  type ButtonAction = Exclude<PrimaryAction, null | { kind: 'openEditor' } | { kind: 'collection' }>;
  function primaryLabel(p: ButtonAction): string {
    switch (p.kind) {
      case 'weigh':
        return p.total > 0 ? L.bWeighN.replace('{done}', String(p.done)).replace('{total}', String(p.total)) : L.actWeigh;
      case 'bottle':
        return flowLabel(L.actBottle);
      case 'mature':
        return nextStageInFlow === 'macerating' || !nextStageInFlow ? nextCustomLabel || L.actMature : flowLabel(L.actMature);
      case 'evaluateOn':
        return L.bEvaluateOn.replace('{date}', f.date(p.date));
      case 'evaluate':
        return L.actEvaluate;
      case 'finish':
        return L.actFinish;
    }
  }
  /* "Beoordelen op <datum>" staat uit, dus die komt hier niet langs. */
  async function runPrimary(p: Exclude<ButtonAction, { kind: 'evaluateOn' }>) {
    switch (p.kind) {
      case 'weigh':
        /* Op de telefoon opent de weegmodus, op een computer springt de cursor naar de eerste lege regel. */
        window.dispatchEvent(new CustomEvent('scentlab:weigh'));
        return;
      case 'bottle':
        return moveConfirmed(nextStageInFlow ?? 'bottled');
      case 'mature':
        return move(nextStageInFlow === 'macerating' || !nextStageInFlow ? 'macerating' : nextStageInFlow);
      case 'evaluate':
        if (p.move) return move('review', { evaluate: true });
        focusEvaluation();
        return;
      case 'finish':
        return move('finished', { closeIdea: closeIdeaOnFinish });
    }
  }

  return (
    <aside className="space-y-4 print:hidden">
      {/* Card 1: Huidige fase en de ene hoofdactie van die fase */}
      <section className={panel} aria-labelledby="ba">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="ba" className="text-md font-semibold">
            {L.nextStep}
          </h2>
          <Pill tone={stage === 'review' || stage === 'finished' ? 'ok' : rejected ? 'bad' : 'accent'}>
            {rejected ? L.bsRejected : (customStageLabel || L[KEY[stage ?? 'planned']])}
          </Pill>
        </div>

        {stage === 'planned' && !rejected && totalItems > 0 && (
          <div className="mb-3">
            <div className="mb-1.5 flex items-baseline justify-between text-xs">
              <span className="text-muted">{L.summaryWeighed}</span>
              <span className="font-mono font-semibold text-ink tabular-nums">
                {weighedItems} / {totalItems}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-fill">
              <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {stage === 'bottled' && !rejected && (nextStageInFlow === 'macerating' || !nextStageInFlow) && (
          <Field label={L.matDays} htmlFor="md" className="mb-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {MATURATION_PRESETS.map((preset) => (
                <button key={preset} type="button" onClick={() => setDays(preset)} aria-pressed={days === preset} className={chipClass(days === preset)}>
                  {preset}d
                </button>
              ))}
            </div>
            <Input
              id="md"
              type="text"
              inputMode="numeric"
              value={days}
              onChange={(event) => setDays(event.target.value)}
              className="max-w-[90px] text-right font-mono tabular-nums"
            />
          </Field>
        )}

        {stage === 'macerating' && !rejected && batch.maturation_until && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-control bg-fill/50 px-3 py-2.5 text-sm">
            <span className="inline-flex items-center gap-2 font-medium text-ink">
              <Calendar className="size-4 text-accent-ink" aria-hidden="true" />
              {f.date(batch.maturation_until)}
            </span>
            {daysRemaining != null && (
              <span className="font-mono text-xs font-medium text-muted tabular-nums">
                {daysRemaining <= 0 ? L.matReadyToday : L.matDaysRemaining.replace('{n}', String(daysRemaining))}
              </span>
            )}
          </div>
        )}

        {stage === 'review' && !rejected && evalCount > 0 && formula && !ideaClosed && (
          <label className="mb-3 flex cursor-pointer items-start gap-2.5 rounded-control bg-fill/40 px-3 py-2.5 text-sm">
            <input
              type="checkbox"
              checked={closeIdeaOnFinish}
              onChange={(e) => setCloseIdeaOnFinish(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--blue)]"
            />
            <span>
              <span className="block font-medium text-ink">{L.bCloseIdea}</span>
              <small className="block text-2xs leading-snug text-muted">{L.bCloseIdeaHint}</small>
            </span>
          </label>
        )}

        {/* De ene hoofdactie. */}
        {primary && (
          /* Naar de editor bestaat alleen met een formule (primaryFor: hasFormula). */
          primary.kind === 'openEditor' ? (
            <ButtonLink href={`/app/atelier/${formula!.id}?tab=lab`} variant="primary" className="w-full">
              {L.openEditor}
            </ButtonLink>
          ) : primary.kind === 'collection' ? (
            <ButtonLink href={`/app/collection/edit/new?fromBatch=${batch.id}`} variant="primary" className="w-full">
              <BookOpen className="size-4" aria-hidden="true" />
              {L.bSaveToCollection}
            </ButtonLink>
          ) : (
            <Button
              variant="primary"
              onClick={primary.kind === 'evaluateOn' ? undefined : () => void runPrimary(primary)}
              disabled={primary.kind === 'evaluateOn' || batch.locked}
              aria-busy={busy}
              className="w-full"
            >
              {primary.kind === 'finish' && <CheckCircle2 className="size-4" aria-hidden="true" />}
              {primaryLabel(primary)}
            </Button>
          )
        )}

        {/* Rustige extra acties: nooit een tweede hoofdactie. */}
        <div className="mt-2 flex flex-col gap-2 empty:hidden">
          {/* WP-F: tijdens het rijpen ruik je op dag 1, 7 en de einddatum; "vroeg ruiken" en "ruiken noteren" zijn één actie. */}
          {stage === 'macerating' && !rejected && !batch.locked && (
            <Button variant="secondary" onClick={() => openLogSmell()} className="w-full">
              {L.fLogSmell}
            </Button>
          )}
          {stage === 'planned' && !rejected && !batch.locked && nextStageInFlow && (
            <Button variant="quiet" onClick={() => void moveConfirmed(nextStageInFlow)} aria-busy={busy} className="w-full">
              {nextStageInFlow === 'weighed' ? L.bMarkWeighed : nextCustomLabel || L[ACTION_LABEL[nextStageInFlow]]}
            </Button>
          )}
          {stage === 'review' && !rejected && evalCount === 0 && !batch.locked && (
            <Button variant="quiet" onClick={() => void move('finished', { closeIdea: closeIdeaOnFinish })} aria-busy={busy} className="w-full">
              {L.actFinish}
            </Button>
          )}
          {stage === 'review' && collectionOn && (
            <ButtonLink href={`/app/collection/edit/new?fromBatch=${batch.id}`} variant="secondary" className="w-full">
              <BookOpen className="size-4" aria-hidden="true" />
              {L.bSaveToCollection}
            </ButtonLink>
          )}
          {stage === 'finished' && !batch.locked && (
            <Button variant="secondary" onClick={() => void handleReopenBatch()} aria-busy={busy} className="w-full">
              <RotateCcw className="size-4" aria-hidden="true" />
              {L.reopenBatch}
            </Button>
          )}
          {stage === 'finished' && formula && (
            <Button variant={ideaClosed ? 'quiet' : 'secondary'} onClick={() => void handleToggleIdea()} aria-busy={ideaBusy} className="w-full">
              {ideaClosed ? (
                <>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  {L.bReopenIdea}
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  {L.ideaCloseBtn}
                </>
              )}
            </Button>
          )}
        </div>
      </section>

      {/* Vroege verpakkingssamenvatting als flessen al gekozen werden bij aanmaak */}
      {index < 2 && batch.bottles != null && batch.bottle_ml != null && (
        <section className="card flex items-center justify-between gap-3 rounded-card px-4 py-3 text-sm">
          <span className="inline-flex items-center gap-2 text-muted">
            <Package className="size-4 text-accent-ink" aria-hidden="true" />
            <strong className="font-mono text-ink tabular-nums">
              {batch.bottles} × {batch.bottle_ml} ml
            </strong>
          </span>
          <span className="font-mono text-xs text-muted tabular-nums">
            {L.packTotal.replace('{n}', f.num(batch.bottles * batch.bottle_ml, 1))}
          </span>
        </section>
      )}

      {/* Card 2: Flacon, Etiket & QR (automatisch berekend en automatisch opgeslagen) */}
      {index >= 2 && showPackaging && (
        <section className={panel} aria-labelledby="lbl-card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="lbl-card" className="text-md font-semibold">
              {L.labelTitle}
            </h2>
          </div>

          {/* Verpakking */}
          {packReady ? (
            <div className="mb-3 rounded-control border border-line bg-solid px-3 py-2.5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <p className="m-0 font-mono tabular-nums">
                  <strong className="text-ink">
                    {bottles} × {ml} ml
                  </strong>{' '}
                  <span className="text-xs text-muted">{L.packTotal.replace('{n}', f.num(packTotalMl, 1))}</span>
                </p>
                {!batch.locked && (
                  <Button size="sm" variant="quiet" onClick={() => setEditPack(true)}>
                    <Pencil className="size-3" aria-hidden="true" />
                    {L.packEdit}
                  </Button>
                )}
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 mt-1 text-2xs text-muted tabular-nums">
                  {L.bVolumeEstHint
                    .replace('{g}', f.num(totalGrams, 1))
                    .replace('{ml}', f.num(estimatedMl, 1))}
                </p>
              )}
            </div>
          ) : (
            <div className="mb-3 space-y-2 rounded-control border border-line bg-solid p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">
                  {L.bottles}
                </span>
                {num(bottles) != null && num(ml) != null && (
                  <button
                    type="button"
                    onClick={() => setEditPack(false)}
                    className="text-2xs font-medium text-accent-ink hover:underline"
                  >
                    {L.bIngrEditDone}
                  </button>
                )}
              </div>
              <div className="grid gap-x-3 sm:grid-cols-2">
                <Field label={L.bBottles} htmlFor="rb" error={errors.bottles} className="mb-0">
                  <Input
                    id="rb"
                    type="text"
                    inputMode="numeric"
                    value={bottles}
                    disabled={batch.locked}
                    aria-invalid={Boolean(errors.bottles)}
                    className="font-mono tabular-nums"
                    onChange={(event) => handleBottlesChange(event.target.value)}
                  />
                </Field>
                <Field label={L.bBottleMl} htmlFor="rm" error={errors.ml} className="mb-0">
                  <Input
                    id="rm"
                    type="text"
                    inputMode="decimal"
                    value={ml}
                    disabled={batch.locked}
                    aria-invalid={Boolean(errors.ml)}
                    className="font-mono tabular-nums"
                    onChange={(event) => {
                      const v = event.target.value;
                      setMl(v);
                      setMlTouched(true);
                      schedulePackSave({ bottles, ml: v, ingredients });
                    }}
                  />
                </Field>
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 text-2xs text-muted tabular-nums">
                  {L.bVolumeEstHint
                    .replace('{g}', f.num(totalGrams, 1))
                    .replace('{ml}', f.num(estimatedMl, 1))}
                </p>
              )}
            </div>
          )}

          {/* Automatische ingrediënten voor QR/veiligheid */}
          <div className="mb-4 rounded-control border border-line/70 bg-fill/40 px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">
                {L.ingredients}
              </span>
              {!batch.locked && (
                <button
                  type="button"
                  onClick={() => setEditIngredients((v) => !v)}
                  className="text-2xs font-medium text-accent-ink hover:underline"
                >
                  {editIngredients ? L.bIngrEditDone : L.bIngrEdit}
                </button>
              )}
            </div>
            {editIngredients ? (
              <div className="mt-1.5">
                <Textarea
                  id="ri"
                  aria-label={L.labelIngr}
                  value={ingredients}
                  rows={3}
                  disabled={batch.locked}
                  aria-invalid={Boolean(errors.ingr)}
                  className="border border-line/60 bg-solid font-sans text-xs"
                  onChange={(event) => {
                    const v = event.target.value;
                    setIngredientsTouched(true);
                    setIngredients(v);
                    schedulePackSave({ bottles, ml, ingredients: v });
                  }}
                />
                {errors.ingr && <p className="mt-1 text-2xs text-danger">{errors.ingr}</p>}
                <p className="mt-1 mb-0 text-2xs text-muted">{L.labelHelp}</p>
              </div>
            ) : (
              <p className="m-0 text-xs leading-relaxed text-ink">
                {ingredients || 'PARFUM'}
              </p>
            )}
            {Boolean(suggestion?.missing.length) && (
              <p className="mt-1.5 mb-0 text-2xs text-muted">
                {L.labelMissing.replace('{names}', suggestion!.missing.join(', '))}
              </p>
            )}
          </div>

          {!labelModal && (
            <Button variant="secondary" onClick={() => void openLabelDialog()} aria-busy={busy} className="w-full">
              <QrCode className="size-4" aria-hidden="true" />
              {L.labelOpen}
            </Button>
          )}
        </section>
      )}

      {/* Subtiele afkeuractie onderaan zodat de primaire flow rustig blijft */}
      {!batch.locked &&
        !rejected &&
        (rejecting ? (
          <div className={cx('rounded-card border border-danger/30 bg-danger/10 p-4')} role="alertdialog">
            <p className="m-0 text-sm font-medium text-ink">{L.rejectHelp}</p>
            <div className="mt-3 flex gap-2">
              <Button variant="danger" size="sm" onClick={reject} aria-busy={busy}>
                {L.toRejected}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setRejecting(false)}>
                {L.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={() => setRejecting(true)}
              className="text-xs font-medium text-muted transition-colors hover:text-danger"
            >
              {L.bRejectAsk}
            </button>
          </div>
        ))}

      {node}
    </aside>
  );
}
