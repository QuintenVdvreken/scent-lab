'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { moveBatch, rejectBatch, saveLabel } from '@/app/actions/batches';
import { STAGES, stageOf } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, ButtonLink, Field, Input, Notice, Pill, Textarea, cx } from '@/components/ui';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  rejected: 'bsRejected',
};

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

const panel = 'rounded-card border border-line bg-surface p-5 backdrop-blur-xl';

export default function BatchActions({
  batch,
  suggestion,
  L,
}: {
  batch: BatchInfo;
  suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null;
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

  async function move(to: string) {
    setBusy(true);
    const duration = num(days);
    const result = await moveBatch(batch.id, to, to === 'macerating' ? (duration ?? undefined) : undefined);
    setBusy(false);
    if (!result.ok) {
      flash(L.stepFail);
      return;
    }
    flash(L.stepDone.replace('{s}', L[KEY[to]]));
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

  return (
    <section className={panel} aria-labelledby="ba">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="ba">{L.nextStep}</h2>
        <Pill tone={stage === 'review' ? 'ok' : 'neutral'}>{rejected ? L.bsRejected : L[KEY[stage ?? 'planned'] ?? 'bsPlanned']}</Pill>
      </div>

      {rejected && <p className="text-muted">{L.rejectHelp}</p>}
      {stage === 'macerating' && batch.maturation_until && (
        <p>{L.matUntil.replace('{date}', new Date(batch.maturation_until).toLocaleDateString())}</p>
      )}
      {stage === 'planned' && <p className="text-muted">{L.stageWeighHelp}</p>}
      {stage === 'weighed' && (
        <div>
          <p className="text-muted">{L.stageBottleHelp}</p>
          <Button variant="primary" onClick={() => move('bottled')} aria-busy={busy}>
            {L.toBottled}
          </Button>
        </div>
      )}
      {stage === 'bottled' && (
        <div>
          {packReady && <p className="text-[12px] text-muted">{L.batchPack.replace('{n}', bottles).replace('{ml}', ml)}</p>}
          <Field label={L.matDays} htmlFor="md">
            <div className="flex gap-2">
              <Input id="md" type="text" inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value)} className="max-w-[110px]" />
              <Button variant="primary" onClick={() => move('macerating')} aria-busy={busy}>
                {L.toMacerating}
              </Button>
            </div>
          </Field>
        </div>
      )}
      {stage === 'macerating' && (
        <div>
          <p className="text-muted">{L.stageReviewHelp}</p>
          <Button variant="primary" onClick={() => move('review')} aria-busy={busy}>
            {L.toReview}
          </Button>
        </div>
      )}
      {stage === 'review' && (
        <Notice tone="ok" role="status">
          {L.reviewHelp}
        </Notice>
      )}

      {index >= 2 && (
        <div className="mt-5">
          <h3 className="my-2 mb-3">{L.labelTitle}</h3>
          {packReady ? (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-card bg-fill px-3 py-2.5">
              <p className="m-0">
                <strong>{bottles} × {ml} ml</strong> <span className="text-muted">{L.packTotal.replace('{n}', String(packTotalMl))}</span>
              </p>
              {!batch.locked && (
                <Button size="sm" onClick={() => setEditPack(true)}>
                  {L.packEdit}
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-x-4 md:grid-cols-2">
              <Field label={L.bBottles} htmlFor="rb" error={errors.bottles}>
                <Input
                  id="rb"
                  type="text"
                  inputMode="numeric"
                  value={bottles}
                  disabled={batch.locked}
                  aria-invalid={Boolean(errors.bottles)}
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
                  onChange={(event) => setMl(event.target.value)}
                />
              </Field>
            </div>
          )}

          <Field label={L.labelIngr} htmlFor="ri" help={L.labelHelp} error={errors.ingr}>
            <Textarea
              id="ri"
              value={ingredients}
              rows={3}
              disabled={batch.locked}
              aria-invalid={Boolean(errors.ingr)}
              aria-describedby="ri-h"
              className="font-sans text-sm"
              onChange={(event) => {
                setIngredients(event.target.value);
                setHasLabel(false);
              }}
            />
          </Field>
          {Boolean(suggestion?.missing.length) && (
            <p className="text-[12px] text-muted">{L.labelMissing.replace('{names}', suggestion!.missing.join(', '))}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!batch.locked && (
              <Button variant="primary" onClick={saveTheLabel} aria-busy={busy}>
                {L.labelSave}
              </Button>
            )}
            {hasLabel && (
              <ButtonLink href={`/app/batches/${batch.id}/label`}>{L.labelOpen}</ButtonLink>
            )}
          </div>
          {!hasLabel && !batch.locked && <p className="mt-2 text-[12px] text-muted">{L.labelNeedSave}</p>}
        </div>
      )}

      {!batch.locked &&
        !rejected &&
        (rejecting ? (
          <div className={cx('mt-4 rounded-card bg-danger/10 p-4')} role="alertdialog">
            <strong>{L.rejectHelp}</strong>
            <div className="mt-2 flex gap-2">
              <Button variant="danger" size="sm" onClick={reject} aria-busy={busy}>
                {L.toRejected}
              </Button>
              <Button size="sm" onClick={() => setRejecting(false)}>
                {L.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <Button variant="danger" size="sm" onClick={() => setRejecting(true)}>
              {L.toRejected}
            </Button>
          </div>
        ))}

      {node}
    </section>
  );
}
