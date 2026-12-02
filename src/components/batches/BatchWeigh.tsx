'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CheckCheck, Loader2, Maximize2, Minimize2, RotateCcw, Tag } from 'lucide-react';
import { saveWeights } from '@/app/actions/batches';
import { deviationPct, devLevel } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Notice, Textarea, cx, table, td, th } from '@/components/ui';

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

const isTrailingDecimal = (v: string) => /[.,]$/.test(v.trim());

export default function BatchWeigh({
  batchId,
  initialStatus,
  items,
  notes,
  locked,
  L,
  decimals,
  locale,
  tolerance = 1,
}: {
  batchId: string;
  initialStatus: string;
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
  const [rows, setRows] = useState(() =>
    items.map((item) => ({
      id: item.id,
      actual: item.actual == null ? '' : String(item.actual),
      lot: item.lot ?? '',
    })),
  );
  const [note, setNote] = useState(notes);
  const [big, setBig] = useState(false);
  const [showLot, setShowLot] = useState(() => items.some((item) => Boolean(item.lot?.trim())));
  const [autoState, setAutoState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const latestRef = useRef({ rows, note });
  const savingRef = useRef(false);
  const queuedRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef(initialStatus);

  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = decimals) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const validateRows = useCallback(
    (candidateRows: { id: string; actual: string; lot: string }[]) => {
      const next: Record<string, string> = {};
      for (const row of candidateRows) {
        const trimmed = row.actual.trim();
        if (!trimmed || isTrailingDecimal(trimmed)) continue;
        const parsed = num(trimmed);
        if (parsed == null || parsed < 0) next[row.id] = L.errMatNum;
      }
      return next;
    },
    [L.errMatNum],
  );

  const runSave = useCallback(async () => {
    if (locked) return;
    if (savingRef.current) {
      queuedRef.current = true;
      return;
    }

    const snap = latestRef.current;
    const nextErrors = validateRows(snap.rows);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    // Wacht heel even als de gebruiker net een decimaalpunt ("12.") aan het typen is.
    if (snap.rows.some((r) => isTrailingDecimal(r.actual))) return;

    savingRef.current = true;
    queuedRef.current = false;
    dirtyRef.current = false;
    setAutoState('saving');

    const result = await saveWeights(batchId, {
      items: snap.rows.map((row) => ({ id: row.id, actual_g: num(row.actual), lot_code: row.lot })),
      notes: snap.note,
    });

    savingRef.current = false;

    if (!result.ok) {
      dirtyRef.current = true;
      setAutoState('error');
      return;
    }

    if (result.short) flash(L.stockDeductShort.replace('{n}', String(result.short)));

    if (queuedRef.current || dirtyRef.current) {
      void runSave();
      return;
    }

    setAutoState('saved');
    if (result.status && result.status !== statusRef.current) {
      statusRef.current = result.status;
    }
    router.refresh();
  }, [batchId, flash, locked, L.stockDeductShort, router, validateRows]);

  const scheduleSave = useCallback(
    (nextRows: { id: string; actual: string; lot: string }[], nextNote: string, delay = 600) => {
      latestRef.current = { rows: nextRows, note: nextNote };
      if (locked) return;
      dirtyRef.current = true;
      setAutoState('saving');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void runSave();
      }, delay);
    },
    [locked, runSave],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const set = (id: string, patch: Partial<{ actual: string; lot: string }>) => {
    setRows((current) => {
      const next = current.map((row) => (row.id === id ? { ...row, ...patch } : row));
      scheduleSave(next, latestRef.current.note, 600);
      return next;
    });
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

  const flushOnBlur = () => {
    if (locked || !dirtyRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void runSave();
  };

  const filled = rows.filter((row) => num(row.actual) != null).length;
  const remainingCount = items.length - filled;
  const plannedTotal = items.reduce((total, item) => total + item.planned, 0);
  const actualTotal = rows.reduce((total, row) => total + (num(row.actual) ?? 0), 0);

  const nextRow = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      document.getElementById(`a-${rows[index + 1]?.id}`)?.focus();
    }
  };

  /* Bij een exacte weging is dit één klik in plaats van elke regel overtypen. */
  const fillPlanned = () => {
    setErrors({});
    setRows((current) => {
      const next = current.map((row, index) =>
        num(row.actual) == null ? { ...row, actual: String(items[index].planned) } : row,
      );
      scheduleSave(next, latestRef.current.note, 120);
      return next;
    });
  };

  /* Afvinken = toegevoegd. Het plan wordt ingevuld en blijft aanpasbaar. */
  const toggleAdded = (index: number, on: boolean) => {
    setErrors((current) => {
      const next = { ...current };
      delete next[items[index].id];
      return next;
    });
    setRows((current) => {
      const next = current.map((row, position) =>
        position === index
          ? { ...row, actual: on ? (num(row.actual) != null ? row.actual : String(items[index].planned)) : '' }
          : row,
      );
      scheduleSave(next, latestRef.current.note, 150);
      return next;
    });
  };

  const totalDeviation = plannedTotal > 0 ? ((actualTotal - plannedTotal) / plannedTotal) * 100 : null;
  const totalLevel = totalDeviation == null ? null : devLevel(totalDeviation, tolerance);
  const inputSize = big ? '!h-12 !w-[140px] !text-xl' : '!h-8 !w-[104px] text-[13px]';

  return (
    <section aria-labelledby="wh" className="min-w-0 space-y-4">
      <div className="overflow-hidden rounded-card border border-line bg-solid shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="wh" className="text-[15px] font-semibold">
              {L.bWeighTitle}
            </h2>
            <span
              className={cx(
                'font-mono text-[12px] font-semibold tabular-nums',
                remainingCount === 0 ? 'text-success' : 'text-muted',
              )}
            >
              {filled}/{items.length}
            </span>
            <span className="hidden text-[12px] text-muted sm:inline">· ±{tolerance}%</span>

            {!locked && autoState !== 'idle' && (
              <span
                role="status"
                className={cx(
                  'inline-flex items-center gap-1 text-[12px]',
                  autoState === 'error' ? 'text-danger' : autoState === 'saved' ? 'text-success' : 'text-muted',
                )}
              >
                {autoState === 'saving' && (
                  <>
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    {L.labAutoSaving}
                  </>
                )}
                {autoState === 'saved' && (
                  <>
                    <Check className="size-3" aria-hidden="true" />
                    {L.labAutoSaved}
                  </>
                )}
                {autoState === 'error' && (
                  <button
                    type="button"
                    onClick={() => void runSave()}
                    className="inline-flex items-center gap-1 font-medium text-danger underline-offset-2 hover:underline"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    {L.errSave}
                  </button>
                )}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <Button
              size="sm"
              variant={showLot ? 'tinted' : 'quiet'}
              aria-pressed={showLot}
              onClick={() => setShowLot((v) => !v)}
            >
              <Tag className="size-3.5" aria-hidden="true" />
              {L.bLotToggle}
            </Button>
            {!locked && remainingCount > 0 && (
              <Button size="sm" variant="outline" onClick={fillPlanned}>
                <CheckCheck className="size-3.5" aria-hidden="true" />
                {L.bFillPlanned}
              </Button>
            )}
            <Button
              size="sm"
              variant={big ? 'tinted' : 'outline'}
              aria-pressed={big}
              onClick={() => setBig(!big)}
            >
              {big ? <Minimize2 className="size-3.5" aria-hidden="true" /> : <Maximize2 className="size-3.5" aria-hidden="true" />}
              {big ? L.weighModeOff : L.weighMode}
            </Button>
          </div>
        </div>

        <div className={cx('overflow-x-auto', big && '[&_td]:py-3.5 [&_th]:py-3')}>
          <table className={table}>
            <thead>
              <tr className="bg-fill/40">
                <th scope="col" className={th}>{L.colMaterial}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bPlanned}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bActual}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bDeviation}</th>
                {showLot && <th scope="col" className={th}>{L.bLot}</th>}
                <th scope="col" className={cx(th, 'text-center')}>{L.bAdded}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const row = rows[index];
                const actual = num(row.actual);
                const deviation = deviationPct(item.planned, actual);
                const level = deviation == null ? null : devLevel(deviation, tolerance);
                return (
                  <tr key={item.id} className={cx('transition-colors hover:bg-fill/30', actual != null && 'bg-success/[0.03]')}>
                    <td className={cx(td, big && 'text-base')}>
                      <span className="font-medium text-ink">{item.name}</span>
                      {item.dilution < 100 && (
                        <small className="block font-mono text-[11px] text-muted tabular-nums">{item.dilution}%</small>
                      )}
                    </td>
                    <td className={cx(td, 'text-right font-mono text-[13px] text-muted tabular-nums', big && '!text-lg font-semibold text-ink')}>
                      {fmt(item.planned)}
                    </td>
                    <td className={cx(td, 'text-right')}>
                      <label className="sr-only" htmlFor={`a-${item.id}`}>
                        {L.bActual}: {item.name}
                      </label>
                      <div className="inline-flex flex-col items-end">
                        <Input
                          id={`a-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          value={row.actual}
                          disabled={locked}
                          placeholder={fmt(item.planned)}
                          aria-invalid={Boolean(errors[item.id])}
                          aria-describedby={errors[item.id] ? `e-${item.id}` : undefined}
                          className={cx(inputSize, 'px-2 text-right font-mono tabular-nums')}
                          onChange={(event) => {
                            set(item.id, { actual: event.target.value });
                            if (errors[item.id]) check(item.id, event.target.value);
                          }}
                          onBlur={(event) => {
                            check(item.id, event.target.value);
                            flushOnBlur();
                          }}
                          onKeyDown={nextRow(index)}
                        />
                        {errors[item.id] && (
                          <p className="mt-0.5 text-[11px] text-danger" id={`e-${item.id}`}>
                            {errors[item.id]}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className={cx(td, 'text-right font-mono text-[12px] tabular-nums')}>
                      {deviation != null && level ? (
                        <span className={cx('inline-flex items-center gap-1 font-medium whitespace-nowrap', DEV[level].tone)}>
                          <span aria-hidden="true">{DEV[level].symbol}</span>
                          {deviation > 0 ? '+' : ''}
                          {deviation.toFixed(1)}%
                          <span className="sr-only">
                            {level === 'ok' ? L.devOk : level === 'warn' ? L.devWarn : L.devOver}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    {showLot && (
                      <td className={td}>
                        <label className="sr-only" htmlFor={`l-${item.id}`}>
                          {L.bLot}: {item.name}
                        </label>
                        <Input
                          id={`l-${item.id}`}
                          type="text"
                          value={row.lot}
                          disabled={locked}
                          placeholder="—"
                          maxLength={60}
                          className="!h-8 !w-[110px] px-2 font-mono text-[12px]"
                          onChange={(event) => set(item.id, { lot: event.target.value })}
                          onBlur={flushOnBlur}
                        />
                      </td>
                    )}
                    <td className={cx(td, 'text-center')}>
                      <label className="inline-flex cursor-pointer items-center justify-center p-1">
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
              <tr className="bg-fill/35 font-semibold">
                <td className={cx(td, 'border-b-0')}>{L.bTotal}</td>
                <td className={cx(td, 'border-b-0 text-right font-mono tabular-nums')}>{fmt(plannedTotal)} g</td>
                <td className={cx(td, 'border-b-0 text-right font-mono tabular-nums')}>{fmt(actualTotal)} g</td>
                <td className={cx(td, 'border-b-0 text-right font-mono text-[12px] tabular-nums')}>
                  {totalDeviation != null && actualTotal > 0 && totalLevel ? (
                    <span className={DEV[totalLevel].tone}>
                      {totalDeviation > 0 ? '+' : ''}
                      {totalDeviation.toFixed(1)}%
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                {showLot && <td className={cx(td, 'border-b-0')} />}
                <td className={cx(td, 'border-b-0 text-center font-mono text-[12px] text-muted tabular-nums')}>
                  {filled}/{items.length}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="border-t border-line bg-fill/20 px-4 py-3.5">
          <Field label={L.bNotes} htmlFor="bn" className="mb-0">
            <Textarea
              id="bn"
              value={note}
              disabled={locked}
              rows={2}
              className="min-h-[68px] border border-line/60 bg-solid/80 font-sans text-sm focus:bg-solid"
              onChange={(event) => {
                const v = event.target.value;
                setNote(v);
                scheduleSave(latestRef.current.rows, v, 700);
              }}
              onBlur={flushOnBlur}
            />
          </Field>
        </div>
      </div>

      {locked && (
        <Notice tone="ok" role="status">
          {L.bLocked}
        </Notice>
      )}
      {node}
    </section>
  );
}
