'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Calendar, Package, Pencil, QrCode, Sparkles } from 'lucide-react';
import { moveBatch, rejectBatch, saveLabel } from '@/app/actions/batches';
import { STAGES, stageOf } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Notice, Pill, Textarea, chipClass, cx } from '@/components/ui';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  rejected: 'bsRejected',
};

const MATURATION_PRESETS = ['14', '28', '42', '60'] as const;

interface SavedLabel {
  ingredients?: string[];
  allergens?: string[];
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

const panel = 'rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl';

export default function BatchActions({
  batch,
  suggestion,
  weighProgress,
  totalGrams = 0,
  estimatedMl = 0,
  locale = 'nl',
  L,
}: {
  batch: BatchInfo;
  suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null;
  weighProgress?: { weighed: number; total: number };
  totalGrams?: number;
  estimatedMl?: number;
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const stage = stageOf(batch.status);
  const index = stage ? STAGES.indexOf(stage) : -1;
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';

  const defaultMl = estimatedMl > 0 ? Math.max(1, Math.round(estimatedMl)) : 10;
  const [days, setDays] = useState('28');
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const [bottles, setBottles] = useState(() => String(batch.bottles ?? 1));
  const [ml, setMl] = useState(() => String(batch.bottle_ml ?? defaultMl));
  const [mlTouched, setMlTouched] = useState(false);
  const [editPack, setEditPack] = useState(false);

  const packReady = !editPack && num(bottles) != null && num(ml) != null;
  const packTotalMl = Math.round((num(bottles) ?? 0) * (num(ml) ?? 0) * 10) / 10;

  const initialIngredients = batch.label?.ingredients?.length
    ? batch.label.ingredients
    : (suggestion?.ingredients ?? ['PARFUM']);
  const [ingredients, setIngredients] = useState(initialIngredients.join(', '));
  const [editIngredients, setEditIngredients] = useState(false);
  const [labelDirty, setLabelDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rejected = batch.status === 'rejected';

  const daysRemaining = (() => {
    if (!batch.maturation_until) return null;
    return Math.ceil((new Date(batch.maturation_until).getTime() - Date.now()) / 86_400_000);
  })();

  const handleBottlesChange = (val: string) => {
    setBottles(val);
    setLabelDirty(true);
    if (!mlTouched && estimatedMl > 0) {
      const count = num(val);
      if (count != null && Number.isInteger(count) && count >= 1) {
        const perBottle = count === 1 ? Math.max(1, Math.round(estimatedMl)) : Math.max(0.5, Math.round((estimatedMl / count) * 10) / 10);
        setMl(String(perBottle));
      }
    }
  };

  async function move(to: string) {
    setBusy(true);
    const duration = num(days);
    const result = await moveBatch(batch.id, to, to === 'macerating' ? (duration ?? undefined) : undefined);
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    if (result.filled) flash(L.moveFilled.replace('{n}', String(result.filled)));
    else flash(L.stepDone.replace('{s}', L[KEY[to]]));
    setRejecting(false);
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

  async function persistLabel(navigateToLabel = false): Promise<boolean> {
    const next: Record<string, string> = {};
    const bottleCount = num(bottles);
    const volume = num(ml);
    if (!(bottleCount != null && Number.isInteger(bottleCount) && bottleCount >= 1)) next.bottles = L.errMatNum;
    if (!(volume != null && volume >= 0.5)) next.ml = L.errMatNum;
    if (!ingredients.trim()) next.ingr = L.errMatName;
    setErrors(next);
    if (Object.keys(next).length) return false;

    const list = ingredients
      .split(/[,\n]/)
      .map((entry) => entry.trim())
      .filter(Boolean);

    setBusy(true);
    const result = await saveLabel(batch.id, {
      bottles: bottleCount as number,
      bottle_ml: volume as number,
      ingredients: list,
      allergens: list.filter((entry) => (suggestion?.allergens ?? batch.label?.allergens ?? []).includes(entry)),
    });
    setBusy(false);
    if (!result.ok) {
      flash(L.labelFail);
      return false;
    }
    setEditPack(false);
    setEditIngredients(false);
    setLabelDirty(false);
    if (navigateToLabel) {
      router.push(`/app/batches/${batch.id}/label`);
    } else {
      flash(L.labelSaved);
      router.refresh();
    }
    return true;
  }

  const openLabelPage = async () => {
    if (!batch.locked && (labelDirty || !batch.label?.ingredients?.length || batch.bottles == null || batch.bottle_ml == null)) {
      await persistLabel(true);
    } else {
      router.push(`/app/batches/${batch.id}/label`);
    }
  };

  const totalItems = weighProgress?.total ?? 0;
  const weighedItems = weighProgress?.weighed ?? 0;
  const progressPct = totalItems > 0 ? Math.round((weighedItems / totalItems) * 100) : 0;

  return (
    <aside className="space-y-4 print:hidden">
      {/* Card 1: Huidige fase & volgende actie */}
      <section className={panel} aria-labelledby="ba">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="ba" className="text-[15px] font-semibold">
            {L.nextStep}
          </h2>
          <Pill tone={stage === 'review' ? 'ok' : rejected ? 'bad' : 'accent'}>
            {rejected ? L.bsRejected : L[KEY[stage ?? 'planned'] ?? 'bsPlanned']}
          </Pill>
        </div>

        {rejected && <p className="m-0 text-[13px] text-muted">{L.rejectHelp}</p>}

        {stage === 'planned' && (
          <div className="space-y-3">
            {totalItems > 0 && (
              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-[12px]">
                  <span className="text-muted">{L.summaryWeighed}</span>
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {weighedItems} / {totalItems}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-fill">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}
            <p className="m-0 text-[13px] leading-relaxed text-muted">{L.stageWeighHelp}</p>
            {weighedItems < totalItems && (
              <div className="space-y-1.5 pt-1">
                <Button
                  variant="tinted"
                  onClick={() => move('weighed')}
                  aria-busy={busy}
                  className="w-full"
                >
                  {L.bMarkWeighed}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
                <p className="m-0 text-[11px] leading-snug text-muted">{L.bMarkWeighedHint}</p>
              </div>
            )}
          </div>
        )}

        {stage === 'weighed' && (
          <div className="space-y-3">
            <p className="m-0 text-[13px] leading-relaxed text-muted">{L.stageBottleHelp}</p>
            <Button variant="primary" onClick={() => move('bottled')} aria-busy={busy} className="w-full">
              {L.toBottled}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {stage === 'bottled' && (
          <div className="space-y-3">
            <Field label={L.matDays} htmlFor="md" className="mb-0">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {MATURATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDays(preset)}
                    aria-pressed={days === preset}
                    className={chipClass(days === preset)}
                  >
                    {preset}d
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  id="md"
                  type="text"
                  inputMode="numeric"
                  value={days}
                  onChange={(event) => setDays(event.target.value)}
                  className="max-w-[90px] text-right font-mono tabular-nums"
                />
                <Button variant="primary" onClick={() => move('macerating')} aria-busy={busy} className="flex-1">
                  {L.toMacerating}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </Field>
          </div>
        )}

        {stage === 'macerating' && (
          <div className="space-y-3">
            {batch.maturation_until && (
              <div className="flex items-center justify-between gap-2 rounded-control border border-line bg-solid px-3 py-2.5 text-[13px]">
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  <Calendar className="size-4 text-accent-ink" aria-hidden="true" />
                  {new Date(batch.maturation_until).toLocaleDateString(loc)}
                </span>
                {daysRemaining != null && (
                  <span className="font-mono text-[12px] font-medium text-muted tabular-nums">
                    {daysRemaining <= 0
                      ? L.matReadyToday
                      : L.matDaysRemaining.replace('{n}', String(daysRemaining))}
                  </span>
                )}
              </div>
            )}
            <p className="m-0 text-[13px] leading-relaxed text-muted">{L.stageReviewHelp}</p>
            <Button variant="primary" onClick={() => move('review')} aria-busy={busy} className="w-full">
              {L.toReview}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        {stage === 'review' && (
          <Notice tone="ok" role="status">
            {L.reviewHelp}
          </Notice>
        )}
      </section>

      {/* Vroege verpakkingssamenvatting als flessen al gekozen werden bij aanmaak */}
      {index < 2 && batch.bottles != null && batch.bottle_ml != null && (
        <section className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 text-[13px] backdrop-blur-xl">
          <span className="inline-flex items-center gap-2 text-muted">
            <Package className="size-4 text-accent-ink" aria-hidden="true" />
            <strong className="font-mono text-ink tabular-nums">
              {batch.bottles} × {batch.bottle_ml} ml
            </strong>
          </span>
          <span className="font-mono text-[12px] text-muted tabular-nums">
            {L.packTotal.replace('{n}', String(Math.round(batch.bottles * batch.bottle_ml * 10) / 10))}
          </span>
        </section>
      )}

      {/* Card 2: Flacon, Etiket & QR (automatisch berekend, nooit blokkerend) */}
      {index >= 2 && (
        <section className={panel} aria-labelledby="lbl-card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="lbl-card" className="text-[15px] font-semibold">
              {L.labelTitle}
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
              <Sparkles className="size-3 text-accent-ink" aria-hidden="true" />
              {L.bIngrAutoBadge}
            </span>
          </div>

          {/* Verpakking */}
          {packReady ? (
            <div className="mb-3 rounded-control border border-line bg-solid px-3 py-2.5">
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <p className="m-0 font-mono tabular-nums">
                  <strong className="text-ink">
                    {bottles} × {ml} ml
                  </strong>{' '}
                  <span className="text-[12px] text-muted">{L.packTotal.replace('{n}', String(packTotalMl))}</span>
                </p>
                {!batch.locked && (
                  <Button size="sm" variant="quiet" onClick={() => setEditPack(true)}>
                    <Pencil className="size-3" aria-hidden="true" />
                    {L.packEdit}
                  </Button>
                )}
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 mt-1 text-[11px] text-muted tabular-nums">
                  {L.bVolumeEstHint
                    .replace('{g}', totalGrams.toLocaleString(loc, { maximumFractionDigits: 1 }))
                    .replace('{ml}', estimatedMl.toLocaleString(loc, { maximumFractionDigits: 1 }))}
                </p>
              )}
            </div>
          ) : (
            <div className="mb-3 space-y-2 rounded-control border border-line bg-solid p-3">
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
                      setMl(event.target.value);
                      setMlTouched(true);
                      setLabelDirty(true);
                    }}
                  />
                </Field>
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 text-[11px] text-muted tabular-nums">
                  {L.bVolumeEstHint
                    .replace('{g}', totalGrams.toLocaleString(loc, { maximumFractionDigits: 1 }))
                    .replace('{ml}', estimatedMl.toLocaleString(loc, { maximumFractionDigits: 1 }))}
                </p>
              )}
            </div>
          )}

          {/* Automatische ingrediënten voor QR/veiligheid (alleen uitklappen als gebruiker echt wil tweaken) */}
          <div className="mb-4 rounded-control border border-line/70 bg-fill/40 px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[.08em] text-muted">
                {L.ingredients}
              </span>
              {!batch.locked && (
                <button
                  type="button"
                  onClick={() => setEditIngredients((v) => !v)}
                  className="text-[11px] font-medium text-accent-ink hover:underline"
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
                    setIngredients(event.target.value);
                    setLabelDirty(true);
                  }}
                />
                {errors.ingr && <p className="mt-1 text-[11px] text-danger">{errors.ingr}</p>}
                <p className="mt-1 mb-0 text-[11px] text-muted">{L.labelHelp}</p>
              </div>
            ) : (
              <p className="m-0 text-[12px] leading-relaxed text-ink">
                {ingredients || 'PARFUM'}
              </p>
            )}
            {Boolean(suggestion?.missing.length) && (
              <p className="mt-1.5 mb-0 text-[11px] text-muted">
                {L.labelMissing.replace('{names}', suggestion!.missing.join(', '))}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={openLabelPage} aria-busy={busy} className="w-full">
              <QrCode className="size-4" aria-hidden="true" />
              {L.labelOpen}
            </Button>
            {labelDirty && !batch.locked && (
              <Button variant="outline" size="sm" onClick={() => void persistLabel(false)} aria-busy={busy}>
                {L.bPackSave}
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Subtiele afkeuractie onderaan zodat de primaire flow rustig blijft */}
      {!batch.locked &&
        !rejected &&
        (rejecting ? (
          <div className={cx('rounded-card border border-danger/30 bg-danger/10 p-4')} role="alertdialog">
            <p className="m-0 text-[13px] font-medium text-ink">{L.rejectHelp}</p>
            <div className="mt-3 flex gap-2">
              <Button variant="danger" size="sm" onClick={reject} aria-busy={busy}>
                {L.toRejected}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setRejecting(false)}>
                {L.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end px-1">
            <button
              type="button"
              onClick={() => setRejecting(true)}
              className="text-[12px] font-medium text-muted transition-colors hover:text-danger"
            >
              {L.bRejectAsk}
            </button>
          </div>
        ))}

      {node}
    </aside>
  );
}
