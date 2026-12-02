'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addEvaluation, deleteEvaluation } from '@/app/actions/evaluations';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Select, Textarea, cx, table, td, th } from '@/components/ui';

export interface EvalRow {
  id: string;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
}

const CHIPS = [1, 4, 8, 24];
const MATURE = [
  { hours: 168, weeks: 1 },
  { hours: 336, weeks: 2 },
  { hours: 672, weeks: 4 },
];

export default function BatchEvaluations({ batchId, rows, L, locale }: { batchId: string; rows: EvalRow[]; L: Record<string, string>; locale: string }) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [hours, setHours] = useState('');
  const [intensity, setIntensity] = useState('3');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';

  /* Na een dag leest niemand nog "168 uur": rijping denk je in dagen en weken. */
  const when = (minutes: number) => {
    const value = minutes / 60;
    if (value >= 24) {
      const days = Math.round((value / 24) * 10) / 10;
      return `${days} ${days === 1 ? L.day : L.days}`;
    }
    return `${Math.round(value * 10) / 10} ${L.hours}`;
  };

  const add = async () => {
    const value = num(hours);
    if (value == null || value < 0) {
      setError(L.evalErr);
      return;
    }
    setError('');
    setBusy(true);
    const result = await addEvaluation(batchId, { timepoint_min: Math.round(value * 60), intensity: Number(intensity), notes });
    setBusy(false);
    if (!result.ok) {
      setError(L.evalErr);
      return;
    }
    setHours('');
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

  return (
    <section className="rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="ev">
      <h2 id="ev" className="mb-1">{L.evalTitle}</h2>
      <p className="mt-0 text-[12px] text-muted">{L.evalHelp}</p>

      {rows.length ? (
        <div className="mb-4 overflow-hidden rounded-card border border-line">
          <table className={table}>
            <thead>
              <tr>
                <th scope="col" className={th}>{L.evalWhen}</th>
                <th scope="col" className={th}>{L.evalIntensity}</th>
                <th scope="col" className={th}>{L.evalNotes}</th>
                <th scope="col" className={th}><span className="sr-only">{L.del}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((evaluation) => (
                <tr key={evaluation.id}>
                  <td className={td}>
                    <strong>{when(evaluation.timepoint_min)}</strong>
                    <small className="block text-[12px] text-muted">{new Date(evaluation.created_at).toLocaleDateString(loc)}</small>
                  </td>
                  <td className={td}>{evaluation.intensity != null ? `${evaluation.intensity}/5` : <span className="text-muted">—</span>}</td>
                  <td className={td}>{evaluation.notes || <span className="text-muted">—</span>}</td>
                  <td className={cx(td, 'text-right')}>
                    <Button size="sm" variant="danger" onClick={() => remove(evaluation.id)}>
                      {L.del}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="m-0 mb-4 text-muted">{L.evalEmpty}</p>
      )}

      <div className="grid gap-x-4 md:grid-cols-2">
        <Field label={L.evalWhen} htmlFor="ev-h" error={error} help={L.evalMatureHelp}>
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
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {CHIPS.map((value) => (
              <Button key={value} size="sm" onClick={() => setHours(String(value))}>
                {when(value * 60)}
              </Button>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {MATURE.map((entry) => (
              <Button key={entry.hours} size="sm" onClick={() => setHours(String(entry.hours))}>
                {entry.weeks} {entry.weeks === 1 ? L.week : L.weeks}
              </Button>
            ))}
          </div>
        </Field>
        <Field label={L.evalIntensity} htmlFor="ev-i">
          <Select id="ev-i" value={intensity} onChange={(event) => setIntensity(event.target.value)}>
            {[0, 1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value} / 5
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label={L.evalNotes} htmlFor="ev-n">
        <Textarea
          id="ev-n"
          value={notes}
          maxLength={500}
          rows={3}
          className="font-sans text-sm"
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>

      <Button variant="primary" onClick={add} aria-busy={busy}>
        {L.evalAdd}
      </Button>
      {node}
    </section>
  );
}
