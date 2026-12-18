'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import { addEvaluation, createVersionFromDrydown, deleteEvaluation } from '@/app/actions/evaluations';
import { num } from '@/lib/materials';
import { scentLabel } from '@/lib/materials/families';
import { drydownWantsVersion, type Drydown } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Textarea, chipClass, cx, table, td, th } from '@/components/ui';
import SmellSchedule, { type SmellScheduleInput } from './SmellSchedule';

export interface EvalRow {
  id: string;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
}

const PRESETS = [
  { hours: 1, key: 'h' },
  { hours: 4, key: 'h' },
  { hours: 8, key: 'h' },
  { hours: 24, key: 'd' },
  { hours: 168, weeks: 1 },
  { hours: 336, weeks: 2 },
  { hours: 672, weeks: 4 },
] as const;

export default function BatchEvaluations({
  batchId,
  rows,
  stageNum = 0,
  L,
  locale,
  drydowns = {},
  schedule,
}: {
  batchId: string;
  rows: EvalRow[];
  stageNum?: number;
  L: Record<string, string>;
  locale: string;
  /** Drydown-notities per evaluatie-id (WP-F). */
  drydowns?: Record<string, Drydown>;
  /** Met dit veld toont de kaart het ruikschema (WP-F). */
  schedule?: SmellScheduleInput;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  void stageNum;
  const [hours, setHours] = useState('24');
  const [intensity, setIntensity] = useState(3);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loc: Locale = locale === 'nl' ? 'nl' : 'en';
  const f = makeFormat(loc);
  const [making, setMaking] = useState<string | null>(null);
  /* Het formulier staat dicht tot je iets wilt vastleggen: anders domineert het de pagina. */
  const [formOpen, setFormOpen] = useState(false);

  /* Een drydown-notitie in één regel, met dezelfde woorden als het formulier. */
  const drydownText = (d: Drydown) =>
    [
      d.medium === 'skin' ? L.fSkin : L.fBlotter,
      d.opening.length ? `${L.fOpening}: ${d.opening.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.heart.length ? `${L.fHeart}: ${d.heart.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.drydown.length ? `${L.fDrydown}: ${d.drydown.map((w) => scentLabel(w, loc)).join(', ')}` : '',
      d.longevityH != null ? `${L.fLongevityShort} ${L.fHours.replace('{h}', f.num(d.longevityH, 1))}` : '',
      d.projection != null ? `${L.fProjection} ${L.fScaleOf.replace('{n}', String(d.projection))}` : '',
      d.rating != null ? `${L.fRating} ${L.fScaleOf.replace('{n}', String(d.rating))}` : '',
      d.offNotes ? `${L.fOffNotes}: ${d.offNotes}` : '',
      d.verdict ? `${L.fVerdict}: ${d.verdict === 'keep' ? L.fKeep : d.verdict === 'adjust' ? L.fAdjust : L.fReject}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

  /* Terwijl er een versie gemaakt wordt, staan alle knoppen uit: een tweede aanvraag kan niet. */
  const makeVersion = async (evaluationId: string) => {
    setMaking(evaluationId);
    const res = await createVersionFromDrydown(evaluationId);
    setMaking(null);
    if (!res.ok || !res.formulaId) {
      flash(L.fMakeVersionErr, 'bad');
      return;
    }
    router.push(`/app/atelier/${res.formulaId}?tab=lab&v=${res.version ?? ''}`);
  };

  /* Na een dag leest niemand nog "168 uur": rijping denk je in dagen en weken. */
  const when = (minutes: number) => {
    const value = minutes / 60;
    if (value >= 168 && value % 168 === 0) {
      const weeks = value / 168;
      return `${weeks} ${weeks === 1 ? L.week : L.weeks}`;
    }
    if (value >= 24) {
      const days = Math.round((value / 24) * 10) / 10;
      return `${f.num(days, 1)} ${days === 1 ? L.day : L.days}`;
    }
    return `${f.num(value, 1)} ${L.hours}`;
  };

  const rated = rows.filter((r) => r.intensity != null);
  const avgIntensity = rated.length
    ? /* Alleen beoordeelde regels tellen mee. */ f.num(rated.reduce((sum, r) => sum + r.intensity!, 0) / rated.length, 1)
    : null;

  const add = async () => {
    const value = num(hours);
    if (value == null || value < 0) {
      setError(L.evalErr);
      return;
    }
    setError('');
    setBusy(true);
    const result = await addEvaluation(batchId, {
      timepoint_min: Math.round(value * 60),
      intensity,
      notes,
    });
    setBusy(false);
    if (!result.ok) {
      setError(L.evalErr);
      return;
    }
    setNotes('');
    setFormOpen(false);
    flash(L.evalSaved);
    router.refresh();
  };

  const remove = async (id: string) => {
    if (!(await deleteEvaluation(id)).ok) {
      flash(L.errSave);
      return;
    }
    flash(L.evalDeleted);
    router.refresh();
  };

  return (
    <>
    {schedule && (
      <SmellSchedule
        batchId={batchId}
        schedule={schedule}
        evals={rows.map((r) => ({ created_at: r.created_at, drydown: drydowns[r.id] ?? null }))}
        L={L}
        locale={loc}
      />
    )}
    <section className="card rounded-card p-5" aria-labelledby="ev">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ev" className="m-0 text-md font-semibold">
          {L.evalTitle}
        </h2>
        {rows.length > 0 && (
          <span className="font-mono text-xs text-muted tabular-nums">
            {L.evalCount.replace('{n}', String(rows.length))}
            {avgIntensity ? `, ${L.evalAvg.replace('{n}', avgIntensity)}` : ''}
          </span>
        )}
      </div>

      {rows.length > 0 && (
        <div className="mb-4 overflow-x-auto rounded-control border border-line bg-solid">
          <table className={table}>
            <thead>
              <tr className="bg-fill/40">
                <th scope="col" className={th}>{L.evalWhen}</th>
                <th scope="col" className={th}>{L.evalIntensity}</th>
                <th scope="col" className={th}>{L.evalNotes}</th>
                <th scope="col" className={cx(th, 'w-10')}><span className="sr-only">{L.del}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((evaluation) => {
                const dd = drydowns[evaluation.id] ?? null;
                return (
                <tr key={evaluation.id} className="hover:bg-fill/25">
                  <td className={cx(td, 'whitespace-nowrap')}>
                    <strong className="font-mono text-sm tabular-nums">
                      {dd ? `${L.fDay} ${dd.day}` : when(evaluation.timepoint_min)}
                    </strong>
                    <small className="block text-2xs text-muted">
                      {f.date(evaluation.created_at)}
                    </small>
                  </td>
                  <td className={cx(td, 'whitespace-nowrap font-mono text-sm tabular-nums')}>
                    {evaluation.intensity != null ? `${evaluation.intensity} / 5` : <span className="text-muted">—</span>}
                  </td>
                  <td className={cx(td, 'min-w-[160px] text-sm')}>
                    {dd ? drydownText(dd) : evaluation.notes || <span className="text-muted">—</span>}
                    {dd && drydownWantsVersion(dd) && schedule?.nextVersion != null && (
                      <div className="mt-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void makeVersion(evaluation.id)}
                          aria-busy={making === evaluation.id}
                          disabled={making != null}
                          title={L.fMakeVersionHelp}
                        >
                          {L.fMakeVersion.replace('{next}', String(schedule.nextVersion))}
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </td>
                  <td className={cx(td, 'text-right')}>
                    <button
                      type="button"
                      onClick={() => remove(evaluation.id)}
                      aria-label={L.del}
                      className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!formOpen ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {rows.length === 0 && <p className="m-0 text-sm text-muted">{L.evalEmpty}</p>}
          <Button variant="secondary" size="sm" onClick={() => setFormOpen(true)} className="ml-auto" aria-expanded={false} aria-controls="ev-form">
            {L.evalAdd}
          </Button>
        </div>
      ) : (
      <div id="ev-form" className="rounded-control border border-line bg-fill/30 p-4">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <Field label={L.evalWhen} htmlFor="ev-h" error={error} className="mb-0">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="ev-h"
                type="text"
                inputMode="decimal"
                value={hours}
                onChange={(event) => {
                  setHours(event.target.value);
                  if (error) setError('');
                }}
                aria-invalid={Boolean(error)}
                placeholder={L.hours}
                className="!w-20 bg-solid font-mono tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => {
                  const active = num(hours) === preset.hours;
                  const label =
                    'weeks' in preset
                      ? `${preset.weeks}${L.week.charAt(0)}`
                      : `${preset.hours}${L.hours.charAt(0)}`;
                  return (
                    <button
                      key={preset.hours}
                      type="button"
                      className={chipClass(active)}
                      aria-pressed={active}
                      onClick={() => {
                        setHours(String(preset.hours));
                        if (error) setError('');
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </Field>

          <Field label={L.evalIntensity} className="mb-0">
            <div role="group" aria-label={L.evalIntensity} className="inline-flex h-[34px] items-center rounded-control border border-line bg-solid p-0.5">
              {[0, 1, 2, 3, 4, 5].map((value) => {
                const active = intensity === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setIntensity(value)}
                    className={cx(
                      'h-full rounded-sm px-2.5 font-mono text-xs font-medium tabular-nums transition-colors',
                      active ? 'bg-accent font-semibold text-on-accent' : 'text-muted hover:text-ink',
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </Field>
        </div>

        <Field label={L.evalNotes} htmlFor="ev-n" className="mt-3 mb-3">
          <Textarea
            id="ev-n"
            value={notes}
            maxLength={500}
            rows={2}
            className="min-h-[64px] border border-line/60 bg-solid font-sans text-sm"
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>

        <div className="flex justify-end gap-2">
          <Button variant="quiet" size="sm" onClick={() => setFormOpen(false)}>
            {L.cancel}
          </Button>
          {/* Secundair: de enige hoofdactie van de batchpagina hoort bij de fase (het Nu-paneel, BatchNow). */}
          <Button variant="secondary" size="sm" onClick={add} aria-busy={busy}>
            {L.save}
          </Button>
        </div>
      </div>
      )}

      {node}
    </section>
    </>
  );
}
