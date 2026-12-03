'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { addEvaluation, deleteEvaluation } from '@/app/actions/evaluations';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Textarea, chipClass, cx, table, td, th } from '@/components/ui';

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
}: {
  batchId: string;
  rows: EvalRow[];
  stageNum?: number;
  L: Record<string, string>;
  locale: string;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [open, setOpen] = useState(true);
  void stageNum;
  const [hours, setHours] = useState('24');
  const [intensity, setIntensity] = useState(3);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';

  /* Na een dag leest niemand nog "168 uur": rijping denk je in dagen en weken. */
  const when = (minutes: number) => {
    const value = minutes / 60;
    if (value >= 168 && value % 168 === 0) {
      const weeks = value / 168;
      return `${weeks} ${weeks === 1 ? L.week : L.weeks}`;
    }
    if (value >= 24) {
      const days = Math.round((value / 24) * 10) / 10;
      return `${days} ${days === 1 ? L.day : L.days}`;
    }
    return `${Math.round(value * 10) / 10} ${L.hours}`;
  };

  const rated = rows.filter((r) => r.intensity != null);
  const avgIntensity = rated.length
    ? (rated.reduce((sum, r) => sum + (r.intensity ?? 0), 0) / rated.length).toFixed(1)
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

  if (!open) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-5 py-3.5 backdrop-blur-xl" aria-labelledby="ev">
        <div>
          <h2 id="ev" className="m-0 text-[15px] font-semibold">
            {L.evalTitle}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-muted">{L.evalEmpty}</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus className="size-3.5" aria-hidden="true" />
          {L.evalToggleAdd}
        </Button>
      </section>
    );
  }

  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl" aria-labelledby="ev">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ev" className="m-0 text-[15px] font-semibold">
          {L.evalTitle}
        </h2>
        {rows.length > 0 && (
          <span className="font-mono text-[12px] text-muted tabular-nums">
            {L.evalCount.replace('{n}', String(rows.length))}
            {avgIntensity ? ` · ${L.evalAvg.replace('{n}', avgIntensity)}` : ''}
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
              {rows.map((evaluation) => (
                <tr key={evaluation.id} className="hover:bg-fill/25">
                  <td className={cx(td, 'whitespace-nowrap')}>
                    <strong className="font-mono text-[13px] tabular-nums">{when(evaluation.timepoint_min)}</strong>
                    <small className="block text-[11px] text-muted">
                      {new Date(evaluation.created_at).toLocaleDateString(loc)}
                    </small>
                  </td>
                  <td className={cx(td, 'whitespace-nowrap font-mono text-[13px] tabular-nums')}>
                    {evaluation.intensity != null ? `${evaluation.intensity} / 5` : <span className="text-muted">—</span>}
                  </td>
                  <td className={cx(td, 'min-w-[160px] text-[13px]')}>
                    {evaluation.notes || <span className="text-muted">—</span>}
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
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-control border border-line bg-fill/30 p-4">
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
                      'h-full rounded-[6px] px-2.5 font-mono text-[12px] font-medium tabular-nums transition-colors',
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

        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={add} aria-busy={busy}>
            {L.evalAdd}
          </Button>
        </div>
      </div>

      {node}
    </section>
  );
}
