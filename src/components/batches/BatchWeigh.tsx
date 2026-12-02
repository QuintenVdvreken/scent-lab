'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveWeights } from '@/app/actions/batches';
import { deviationPct, devLevel } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Notice, Textarea, cx, listCard, table, td, th } from '@/components/ui';

export interface WeighItem {
  id: string;
  name: string;
  dilution: number;
  isSolvent: boolean;
  planned: number;
  actual: number | null;
  lot: string | null;
}

const DEV = {
  ok: { tone: 'text-success', symbol: '✓' },
  warn: { tone: 'text-[#B25E00]', symbol: '!' },
  over: { tone: 'text-danger', symbol: '✕' },
} as const;

export default function BatchWeigh({
  batchId,
  items,
  notes,
  locked,
  L,
  decimals,
  locale,
  tolerance = 1,
}: {
  batchId: string;
  items: WeighItem[];
  notes: string;
  locked: boolean;
  L: Record<string, string>;
  decimals: number;
  locale: string;
  tolerance?: number;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [rows, setRows] = useState(() => items.map((item) => ({ id: item.id, actual: item.actual == null ? '' : String(item.actual), lot: item.lot ?? '' })));
  const [note, setNote] = useState(notes);
  const [big, setBig] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [restored, setRestored] = useState(false);
  const draftKey = `geurlab.weigh.${batchId}`;

  /* Een half ingevulde weging mag een refresh niet kosten. */
  useEffect(() => {
    if (locked) return;
    try {
      const draft = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as { rows?: { id: string; actual: string; lot: string }[]; note?: string } | null;
      if (draft?.rows && draft.rows.length === rows.length) {
        setRows(draft.rows);
        if (typeof draft.note === 'string') setNote(draft.note);
        setDirty(true);
        setRestored(true);
      }
    } catch {
      /* geen concept */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!dirty) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ rows, note }));
    } catch {
      /* vol of geblokkeerd */
    }
  }, [dirty, rows, note, draftKey]);

  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = decimals) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const set = (id: string, patch: Partial<{ actual: string; lot: string }>) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    setDirty(true);
  };

  const check = (id: string, value: string) => {
    setErrors((current) => {
      const next = { ...current };
      const parsed = num(value);
      if (value.trim() && (parsed == null || parsed < 0)) next[id] = L.errMatNum;
      else delete next[id];
      return next;
    });
  };

  const filled = rows.filter((row) => num(row.actual) != null).length;
  const plannedTotal = items.reduce((total, item) => total + item.planned, 0);
  const actualTotal = rows.reduce((total, row) => total + (num(row.actual) ?? 0), 0);

  async function save() {
    if (Object.keys(errors).length) {
      document.getElementById(`a-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    setSaving(true);
    const result = await saveWeights(batchId, {
      items: rows.map((row) => ({ id: row.id, actual_g: num(row.actual), lot_code: row.lot })),
      notes: note,
    });
    setSaving(false);
    if (!result.ok) {
      flash(L.errSave);
      return;
    }
    setDirty(false);
    setRestored(false);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* niets */
    }
    if (result.short) flash(L.stockDeductShort.replace('{n}', String(result.short)));
    else flash(L.bWeightsSaved);
    router.refresh();
  }

  const nextRow = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      document.getElementById(`a-${rows[index + 1]?.id}`)?.focus();
    }
  };

  /* Bij een exacte weging is dit één klik in plaats van elke regel overtypen. */
  const fillPlanned = () => {
    setRows((current) => current.map((row, index) => (num(row.actual) == null ? { ...row, actual: String(items[index].planned) } : row)));
    setErrors({});
    setDirty(true);
  };

  /* Afvinken = toegevoegd. Het plan wordt ingevuld en blijft aanpasbaar. */
  const toggleAdded = (index: number, on: boolean) => {
    setRows((current) =>
      current.map((row, position) =>
        position === index ? { ...row, actual: on ? (num(row.actual) != null ? row.actual : String(items[index].planned)) : '' } : row,
      ),
    );
    setErrors((current) => {
      const next = { ...current };
      delete next[items[index].id];
      return next;
    });
    setDirty(true);
  };

  const totalDeviation = plannedTotal > 0 ? ((actualTotal - plannedTotal) / plannedTotal) * 100 : null;
  const totalLevel = totalDeviation == null ? null : devLevel(totalDeviation, tolerance);
  const inputSize = big ? '!h-14 !max-w-[190px] !text-2xl' : '!h-9 !max-w-[130px]';

  return (
    <section aria-labelledby="wh">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="wh">{L.bWeighTitle}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted">{L.bTolerance.replace('{n}', String(tolerance))}</span>
          <Button size="sm" onClick={fillPlanned} disabled={locked}>
            {L.bFillPlanned}
          </Button>
          <Button size="sm" aria-pressed={big} onClick={() => setBig(!big)}>
            {big ? L.weighModeOff : L.weighMode}
          </Button>
        </div>
      </div>

      <div className={cx(listCard, big && '[&_td]:p-4 [&_th]:p-4')}>
        <table className={table}>
          <thead>
            <tr>
              <th scope="col" className={th}>{L.colMaterial}</th>
              <th scope="col" className={th}>{L.bPlanned}</th>
              <th scope="col" className={th}>{L.bActual}</th>
              <th scope="col" className={th}>{L.bDeviation}</th>
              <th scope="col" className={th}>{L.bAdded}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => {
              const row = rows[index];
              const actual = num(row.actual);
              const deviation = deviationPct(item.planned, actual);
              const level = deviation == null ? null : devLevel(deviation, tolerance);
              return (
                <tr key={item.id}>
                  <td className={cx(td, big && 'text-base')}>
                    <strong>{item.name}</strong>
                    {item.dilution < 100 && <small className="block text-[12px] text-muted">{item.dilution}%</small>}
                  </td>
                  <td className={cx(td, 'font-semibold tabular-nums', big && 'text-2xl')}>{fmt(item.planned)}</td>
                  <td className={td}>
                    <label className="sr-only" htmlFor={`a-${item.id}`}>{L.bActual}: {item.name}</label>
                    <Input
                      id={`a-${item.id}`}
                      type="text"
                      inputMode="decimal"
                      value={row.actual}
                      disabled={locked}
                      aria-invalid={Boolean(errors[item.id])}
                      aria-describedby={`e-${item.id}`}
                      className={inputSize}
                      onChange={(event) => {
                        set(item.id, { actual: event.target.value });
                        if (errors[item.id]) check(item.id, event.target.value);
                      }}
                      onBlur={(event) => check(item.id, event.target.value)}
                      onKeyDown={nextRow(index)}
                    />
                    <p className="mt-0.5 text-[12px] text-danger" id={`e-${item.id}`}>{errors[item.id]}</p>
                  </td>
                  <td className={td}>
                    {deviation != null && level ? (
                      <span className={cx('inline-flex items-center gap-1 rounded-full bg-fill px-2 py-0.5 text-[12px] font-medium whitespace-nowrap', DEV[level].tone)}>
                        <span aria-hidden="true">{DEV[level].symbol}</span> {deviation > 0 ? '+' : ''}{deviation.toFixed(1)}%
                        <span className="sr-only">{level === 'ok' ? L.devOk : level === 'warn' ? L.devWarn : L.devOver}</span>
                      </span>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                  <td className={td}>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={actual != null}
                        disabled={locked}
                        onChange={(event) => toggleAdded(index, event.target.checked)}
                        className="size-[18px] accent-[var(--blue)]"
                      />
                      <span className="sr-only">{L.bAdded}: {item.name}</span>
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className={td}>{L.bTotal}</td>
              <td className={cx(td, 'tabular-nums')}>{fmt(plannedTotal)}</td>
              <td className={cx(td, 'tabular-nums')}>{fmt(actualTotal)}</td>
              <td className={td}>
                {totalDeviation != null && actualTotal > 0 && totalLevel ? (
                  <span className={cx('text-[13px] font-semibold', DEV[totalLevel].tone)}>{totalDeviation > 0 ? '+' : ''}{totalDeviation.toFixed(1)}%</span>
                ) : (
                  <span className="text-muted">-</span>
                )}
              </td>
              <td className={cx(td, 'tabular-nums')}>{filled} / {items.length}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-2 text-[12px] text-muted">{L.bAddedHelp}</p>
      <Field label={L.bNotes} htmlFor="bn" className="mt-4">
        <Textarea
          id="bn"
          value={note}
          disabled={locked}
          rows={3}
          className="font-sans text-sm"
          onChange={(event) => {
            setNote(event.target.value);
            setDirty(true);
          }}
        />
      </Field>

      {restored && dirty && (
        <p className="text-[12px] text-muted" role="status">
          {L.draftRestored}
        </p>
      )}

      {locked ? (
        <Notice tone="ok" role="status">
          {L.bLocked}
        </Notice>
      ) : (
        <div className="sticky bottom-3 flex items-center justify-between gap-4 rounded-card border border-line bg-surface px-3 py-2 shadow-soft backdrop-blur-xl">
          <span className="text-[13px] text-muted" role="status">{dirty ? L.unsavedFormula : ''}</span>
          <Button variant="primary" onClick={save} aria-busy={saving} disabled={!dirty && !saving}>
            {saving ? L.loading : L.bSaveWeights}
          </Button>
        </div>
      )}
      {node}
    </section>
  );
}
