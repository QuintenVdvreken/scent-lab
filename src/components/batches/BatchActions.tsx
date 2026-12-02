'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Calendar, Package, QrCode } from 'lucide-react';
import { moveBatch, rejectBatch, saveLabel } from '@/app/actions/batches';
import { STAGES, stageOf } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, ButtonLink, Field, Input, Notice, Pill, Textarea, chipClass, cx } from '@/components/ui';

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
  L,
}: {
  batch: BatchInfo;
  suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null;
  weighProgress?: { weighed: number; total: number };
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const stage = stageOf(batch.status);
  const index = stage ? STAGES.indexOf(stage) : -1;

  const [days, setDays] = useState('28');
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [bottles, setBottles] = useState(String(batch.bottles ?? ''));
  const [ml, setMl] = useState(String(batch.bottle_ml ?? ''));
  /* Kwam de verpakking al mee uit "batch maken"? Dan tonen we ze in plaats van ze opnieuw te vragen. */
  const [editPack, setEditPack] = useState(batch.bottles == null || batch.bottle_ml == null);
  const packReady = !editPack && num(bottles) != null && num(ml) != null;
  const packTotalMl = Math.round((num(bottles) ?? 0) * (num(ml) ?? 0) * 10) / 10;

  const initialIngredients = batch.label?.ingredients?.length ? batch.label.ingredients : (suggestion?.ingredients ?? []);
  const [ingredients, setIngredients] = useState(initialIngredients.join(', '));
  const [hasLabel, setHasLabel] = useState(Boolean(batch.label?.ingredients?.length));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rejected = batch.status === 'rejected';

  const daysRemaining = (() => {
    if (!batch.maturation_until) return null;
    const diff = Math.ceil((new Date(batch.maturation_until).getTime() - Date.now()) / 86_400_000);
    return diff;
  })();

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

  async function saveTheLabel() {
    const next: Record<string, string> = {};
    const bottleCount = num(bottles);
    const volume = num(ml);
    if (!(bottleCount != null && Number.isInteger(bottleCount) && bottleCount >= 1)) next.bottles = L.errMatNum;
    if (!(volume != null && volume > 0)) next.ml = L.errMatNum;
    if (!ingredients.trim()) next.ingr = L.errMatName;
    setErrors(next);
    if (Object.keys(next).length) return;

    const list = ingredients.split(/[,\n]/).map((entry) => entry.trim()).filter(Boolean);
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
      return;
    }
    setHasLabel(true);
    setEditPack(false);
    flash(L.labelSaved);
    router.refresh();
  }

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
            <div className="space-y-1.5 pt-1">
              <Button
                variant={weighedItems === totalItems && totalItems > 0 ? 'primary' : 'tinted'}
                onClick={() => move('weighed')}
                aria-busy={busy}
                className="w-full"
              >
                {L.bMarkWeighed}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
              {weighedItems < totalItems && (
                <p className="m-0 text-[11px] leading-snug text-muted">{L.bMarkWeighedHint}</p>
              )}
            </div>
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
                  {new Date(batch.maturation_until).toLocaleDateString()}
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
      {index < 2 && packReady && (
        <section className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 text-[13px] backdrop-blur-xl">
          <span className="inline-flex items-center gap-2 text-muted">
            <Package className="size-4 text-accent-ink" aria-hidden="true" />
            <strong className="font-mono text-ink tabular-nums">
              {bottles} × {ml} ml
            </strong>
          </span>
          <span className="font-mono text-[12px] text-muted tabular-nums">
            {L.packTotal.replace('{n}', String(packTotalMl))}
          </span>
        </section>
      )}

      {/* Card 2: Verpakking & Etiket (pas relevant zodra de batch gebotteld wordt) */}
      {index >= 2 && (
        <section className={panel} aria-labelledby="lbl-card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="lbl-card" className="text-[15px] font-semibold">
              {L.labelTitle}
            </h2>
            {hasLabel && (
              <ButtonLink href={`/app/batches/${batch.id}/label`} size="sm" variant="tinted">
                <QrCode className="size-3.5" aria-hidden="true" />
                {L.labelOpen}
              </ButtonLink>
            )}
          </div>

          {packReady ? (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-control border border-line bg-solid px-3 py-2 text-[13px]">
              <p className="m-0 font-mono tabular-nums">
                <strong className="text-ink">
                  {bottles} × {ml} ml
                </strong>{' '}
                <span className="text-[12px] text-muted">{L.packTotal.replace('{n}', String(packTotalMl))}</span>
              </p>
              {!batch.locked && (
                <Button size="sm" variant="quiet" onClick={() => setEditPack(true)}>
                  {L.packEdit}
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label={L.bBottles} htmlFor="rb" error={errors.bottles}>
                <Input
                  id="rb"
                  type="text"
                  inputMode="numeric"
                  value={bottles}
                  disabled={batch.locked}
                  aria-invalid={Boolean(errors.bottles)}
                  className="font-mono tabular-nums"
                  onChange={(event) => setBottles(event.target.value)}
                />
              </Field>
              <Field label={L.bBottleMl} htmlFor="rm" error={errors.ml}>
                <Input
                  id="rm"
                  type="text"
                  inputMode="decimal"
                  value={ml}
                  disabled={batch.locked}
                  aria-invalid={Boolean(errors.ml)}
                  className="font-mono tabular-nums"
                  onChange={(event) => setMl(event.target.value)}
                />
              </Field>
            </div>
          )}

          <Field label={L.labelIngr} htmlFor="ri" help={L.labelHelp} error={errors.ingr} className="mb-3">
            <Textarea
              id="ri"
              value={ingredients}
              rows={3}
              disabled={batch.locked}
              aria-invalid={Boolean(errors.ingr)}
              className="border border-line/60 bg-solid/80 font-sans text-sm focus:bg-solid"
              onChange={(event) => {
                setIngredients(event.target.value);
                setHasLabel(false);
              }}
            />
          </Field>

          {Boolean(suggestion?.missing.length) && (
            <p className="mb-3 text-[12px] text-muted">
              {L.labelMissing.replace('{names}', suggestion!.missing.join(', '))}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!batch.locked && (
              <Button variant={hasLabel ? 'outline' : 'primary'} onClick={saveTheLabel} aria-busy={busy}>
                {L.labelSave}
              </Button>
            )}
            {!hasLabel && !batch.locked && (
              <span className="text-[12px] text-muted">{L.labelNeedSave}</span>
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
