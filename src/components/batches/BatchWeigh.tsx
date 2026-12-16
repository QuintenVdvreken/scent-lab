'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCheck, Lock, RotateCcw } from 'lucide-react';
import { saveWeights } from '@/app/actions/batches';
import { deviationPct, devBand, weighRes } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { makeFormat } from '@/lib/utils/format';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Textarea, cx, table, td, th } from '@/components/ui';
import { confirmAction } from '@/components/ui/Confirm';
import PrintButton from '@/components/ui/PrintButton';
import BenchMode from '@/components/batches/BenchMode';

/** Weegmodus op schermen smaller dan 768 px. */
function useIsBench() {
  const [bench, setBench] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767.98px)');
    const update = () => setBench(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return bench;
}

export interface WeighItem {
  id: string;
  name: string;
  dilution: number;
  isSolvent: boolean;
  planned: number;
  actual: number | null;
  lot: string | null;
  /** Dichtheid, voor de druppelmodus. */
  density?: number | null;
}

const DEV = {
  ok: { tone: 'text-success', symbol: '✓' },
  warn: { tone: 'text-warn-ink', symbol: '!' },
  over: { tone: 'text-danger', symbol: '✕' },
} as const;

const isTrailingDecimal = (v: string) => /[.,]$/.test(v.trim());

export default function BatchWeigh({
  batchId,
  initialStatus,
  stageNum = 0,
  items,
  notes,
  locked,
  showLotNumbers = false,
  showNotes = true,
  L,
  decimals,
  locale,
  tolerance = 1,
  weighMode = 'g3',
  dropsPerMl = 20,
  unmeasured = [],
  printLabel,
}: {
  batchId: string;
  initialStatus: string;
  stageNum?: number;
  items: WeighItem[];
  notes: string;
  locked: boolean;
  showLotNumbers?: boolean;
  showNotes?: boolean;
  L: Record<string, string>;
  decimals: number;
  locale: string;
  tolerance?: number;
  /** g3 (0,001 g), g2 (0,01 g) of drops: bepaalt de kleinste tolerantie. */
  weighMode?: string;
  dropsPerMl?: number;
  /** Regels die volgens plan gevuld zijn, niet echt gemeten. */
  unmeasured?: string[];
  /** Werkblad afdrukken, rustig in de werkbalk van de weegkaart. */
  printLabel?: string;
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
  const [autoState, setAutoState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const latestRef = useRef({ rows, note });
  const savingRef = useRef(false);
  const queuedRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef(initialStatus);
  const unmeasuredRef = useRef<string[]>(unmeasured);

  const weightsLocked = locked || stageNum >= 2;
  const F = makeFormat(locale === 'nl' ? 'nl' : 'en');
  const fmt = (value: number, digits = decimals) => F.num(value, digits);
  const resOf = (item: WeighItem) => weighRes(weighMode, item.density, dropsPerMl);
  const isBench = useIsBench();
  const [benchOpen, setBenchOpen] = useState(false);
  const [unmeasuredIds, setUnmeasuredIds] = useState<string[]>(unmeasured);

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

  /* Alleen bereikbaar met open gewichten: plannen, verlaten en opnieuw proberen houden een slot al tegen. */
  const runSave = useCallback(async () => {
    if (savingRef.current) {
      queuedRef.current = true;
      return;
    }

    const snap = latestRef.current;
    const nextErrors = validateRows(snap.rows);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (snap.rows.some((r) => isTrailingDecimal(r.actual))) return;

    savingRef.current = true;
    queuedRef.current = false;
    dirtyRef.current = false;
    setAutoState('saving');

    const result = await saveWeights(batchId, {
      items: snap.rows.map((row) => ({ id: row.id, actual_g: num(row.actual), lot_code: row.lot })),
      ...(showNotes ? { notes: snap.note } : {}),
      unmeasured: unmeasuredRef.current,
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
  }, [batchId, flash, L.stockDeductShort, router, validateRows]);

  const scheduleSave = useCallback(
    (nextRows: { id: string; actual: string; lot: string }[], nextNote: string, delay = 600) => {
      latestRef.current = { rows: nextRows, note: nextNote };
      if (weightsLocked) return;
      dirtyRef.current = true;
      setAutoState('saving');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void runSave();
      }, delay);
    },
    [weightsLocked, runSave],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const set = (id: string, patch: Partial<{ actual: string; lot: string }>) => {
    if (patch.actual !== undefined && unmeasuredRef.current.includes(id)) {
      unmeasuredRef.current = unmeasuredRef.current.filter((x) => x !== id);
      setUnmeasuredIds(unmeasuredRef.current);
    }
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
    if (weightsLocked || !dirtyRef.current) return;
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

  /* Net gemaakt vanuit "Batch maken": meteen naar de eerste stof die nog gewogen moet worden. */
  useEffect(() => {
    if (window.location.hash !== '#weigh' || weightsLocked) return;
    if (window.matchMedia('(max-width: 767.98px)').matches) {
      setBenchOpen(true);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return;
    }
    const first = rows.find((row) => row.actual.trim() === '') ?? rows[0];
    const el = first ? (document.getElementById(`a-${first.id}`) as HTMLInputElement | null) : null;
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const nextRow = (index: number) => (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      document.getElementById(`a-${rows[index + 1]?.id}`)?.focus();
    }
  };

  /* "Volgens plan" is geen meting: eerst bevestigen, en de regels krijgen het label "niet gemeten". */
  /* De knop staat er alleen met open gewichten en minstens één lege regel. */
  const fillPlanned = async () => {
    const empty = rows.filter((row) => num(row.actual) == null).map((row) => row.id);
    const ok = await confirmAction({
      title: plural(L, 'bFillTitle', empty.length),
      body: L.bFillBody,
      confirmLabel: L.bFillConfirm,
      cancelLabel: L.cancel,
    });
    if (!ok) return;
    unmeasuredRef.current = [...new Set([...unmeasuredRef.current, ...empty])];
    setUnmeasuredIds(unmeasuredRef.current);
    setErrors({});
    setRows((current) => {
      const next = current.map((row, index) =>
        num(row.actual) == null ? { ...row, actual: String(items[index].planned) } : row,
      );
      scheduleSave(next, latestRef.current.note, 120);
      return next;
    });
  };

  /*
   * Het vinkje staat uit bij een slot, en vanaf fase 1 ook bij een regel met een gewicht: uitvinken kan dan niet.
   * Aanvinken kan alleen bij een lege regel, dus die krijgt het geplande gewicht.
   */
  const toggleAdded = (index: number, on: boolean) => {
    const item = items[index];
    setErrors((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    setRows((current) => {
      const next = current.map((row, position) =>
        position === index
          ? { ...row, actual: on ? String(item.planned) : '' }
          : row,
      );
      scheduleSave(next, latestRef.current.note, 150);
      return next;
    });
  };

  const totalDeviation = plannedTotal > 0 ? ((actualTotal - plannedTotal) / plannedTotal) * 100 : null;
  const totalLevel = totalDeviation == null ? null : devBand(plannedTotal, actualTotal, tolerance, weighRes(weighMode, null, dropsPerMl));

  /* De hoofdactie "Weigh": op de telefoon de weegmodus, op een computer de eerste lege regel. */
  useEffect(() => {
    const onWeigh = () => {
      if (weightsLocked) return;
      if (window.matchMedia('(max-width: 767.98px)').matches) {
        setBenchOpen(true);
        return;
      }
      const first = rows.find((row) => row.actual.trim() === '') ?? rows[0];
      const el = first ? (document.getElementById(`a-${first.id}`) as HTMLInputElement | null) : null;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    };
    window.addEventListener('scentlab:weigh', onWeigh);
    return () => window.removeEventListener('scentlab:weigh', onWeigh);
  }, [rows, weightsLocked]);

  /** Weegmodus: één regel meteen bewaren (zonder wachten). */
  const saveLine = async (id: string, actual: number): Promise<boolean> => {
    if (unmeasuredRef.current.includes(id)) {
      unmeasuredRef.current = unmeasuredRef.current.filter((x) => x !== id);
      setUnmeasuredIds(unmeasuredRef.current);
    }
    const next = rows.map((row) => (row.id === id ? { ...row, actual: String(actual) } : row));
    setRows(next);
    latestRef.current = { rows: next, note: latestRef.current.note };
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const result = await saveWeights(batchId, {
      items: next.map((row) => ({ id: row.id, actual_g: num(row.actual), lot_code: row.lot })),
      unmeasured: unmeasuredRef.current,
    });
    if (result.ok && result.short) flash(L.stockDeductShort.replace('{n}', String(result.short)));
    return result.ok;
  };

  return (
    <section aria-labelledby="wh" className="min-w-0 space-y-4 max-md:pb-[var(--dock,0px)]">
      <div className="card overflow-hidden rounded-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="wh" className="text-md font-semibold">
              {L.bWeighTitle}
            </h2>
            <span
              className={cx(
                'font-mono text-xs font-semibold tabular-nums',
                remainingCount === 0 ? 'text-success' : 'text-muted',
              )}
            >
              {filled}/{items.length}
            </span>
            <span className="hidden text-xs text-muted sm:inline">· ±{F.pct(tolerance, 1)}</span>

            {!weightsLocked && autoState === 'error' && (
              <button
                type="button"
                onClick={() => void runSave()}
                className="inline-flex items-center gap-1 text-xs font-medium text-danger underline-offset-2 hover:underline"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                {L.errSave}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            {!weightsLocked && isBench && (
              <Button size="sm" variant="secondary" onClick={() => setBenchOpen(true)}>
                {L.bBenchOpen}
              </Button>
            )}
            {!weightsLocked && remainingCount > 0 && (
              <Button size="sm" variant="quiet" onClick={() => void fillPlanned()}>
                <CheckCheck className="size-3.5" aria-hidden="true" />
                {L.bFillPlanned}
              </Button>
            )}
            {printLabel && <PrintButton label={printLabel} />}
            {weightsLocked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-fill px-2.5 py-1 text-2xs font-medium text-muted">
                <Lock className="size-3" aria-hidden="true" />
                {L.bItemsLocked}
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={table}>
            <thead>
              <tr className="bg-fill/40">
                <th scope="col" className={th}>{L.colMaterial}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bPlanned}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bActual}</th>
                <th scope="col" className={cx(th, 'text-right')}>{L.bDeviation}</th>
                {showLotNumbers && <th scope="col" className={th}>{L.bLot}</th>}
                <th scope="col" className={cx(th, 'text-center')}>{L.bAdded}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const row = rows[index];
                const actual = num(row.actual);
                const deviation = deviationPct(item.planned, actual);
                const level = actual == null || deviation == null ? null : devBand(item.planned, actual, tolerance, resOf(item));
                const notMeasured = unmeasuredIds.includes(item.id) && actual != null;
                const checkLocked = weightsLocked || (stageNum >= 1 && (item.actual != null || actual != null));
                return (
                  <tr key={item.id} className={cx('transition-colors hover:bg-fill/30', actual != null && 'bg-success/[0.03]')}>
                    <td className={td}>
                      <span className="font-medium text-ink">{item.name}</span>
                      {item.dilution < 100 && (
                        <small className="block font-mono text-2xs text-muted tabular-nums">{F.pct(item.dilution, 1)}</small>
                      )}
                      {notMeasured && <small className="block text-2xs font-medium text-warn-ink">{L.bNotMeasured}</small>}
                    </td>
                    <td className={cx(td, 'text-right font-mono text-sm text-muted tabular-nums')}>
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
                          disabled={weightsLocked}
                          placeholder={fmt(item.planned)}
                          aria-invalid={Boolean(errors[item.id])}
                          aria-describedby={errors[item.id] ? `e-${item.id}` : undefined}
                          className="!h-8 !w-[104px] px-2 text-right font-mono text-sm tabular-nums"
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
                          <p className="mt-0.5 text-2xs text-danger" id={`e-${item.id}`}>
                            {errors[item.id]}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className={cx(td, 'text-right font-mono text-xs tabular-nums')}>
                      {deviation != null && level ? (
                        <span className={cx('inline-flex items-center gap-1 font-medium whitespace-nowrap', DEV[level].tone)}>
                          <span aria-hidden="true">{DEV[level].symbol}</span>
                          {F.signed(deviation, '%', 1)}
                          <span className="sr-only">
                            {level === 'ok' ? L.devOk : level === 'warn' ? L.devWarn : L.devOver}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    {showLotNumbers && (
                      <td className={td}>
                        <label className="sr-only" htmlFor={`l-${item.id}`}>
                          {L.bLot}: {item.name}
                        </label>
                        <Input
                          id={`l-${item.id}`}
                          type="text"
                          value={row.lot}
                          disabled={weightsLocked}
                          placeholder="—"
                          maxLength={60}
                          className="!h-8 !w-[110px] px-2 font-mono text-xs"
                          onChange={(event) => set(item.id, { lot: event.target.value })}
                          onBlur={flushOnBlur}
                        />
                      </td>
                    )}
                    <td className={cx(td, 'text-center')}>
                      <label className={cx('inline-flex items-center justify-center p-1', checkLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer')}>
                        <input
                          type="checkbox"
                          checked={actual != null}
                          disabled={checkLocked}
                          title={checkLocked ? L.bItemsLocked : undefined}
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
                <td className={cx(td, 'border-b-0 text-right font-mono text-xs tabular-nums')}>
                  {totalDeviation != null && actualTotal > 0 && totalLevel ? (
                    <span className={DEV[totalLevel].tone}>
                      {F.signed(totalDeviation, '%', 1)}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                {showLotNumbers && <td className={cx(td, 'border-b-0')} />}
                <td className={cx(td, 'border-b-0 text-center font-mono text-xs text-muted tabular-nums')}>
                  {filled}/{items.length}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {showNotes && (
          <div className="border-t border-line bg-fill/20 px-4 py-3.5">
            <Field label={L.bNotes} htmlFor="bn" className="mb-0">
              <Textarea
                id="bn"
                value={note}
                disabled={weightsLocked}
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
        )}
      </div>

      {!weightsLocked && (
        <BenchMode
          open={benchOpen}
          onClose={() => setBenchOpen(false)}
          title={L.bBench}
          items={items.map((item) => ({
            id: item.id,
            name: item.name,
            planned: item.planned,
            dilution: item.dilution,
            res: resOf(item),
            dropG: weighMode === 'drops' ? resOf(item) : null,
          }))}
          initial={Object.fromEntries(rows.map((row) => [row.id, num(row.actual)]))}
          tolerancePct={tolerance}
          onSaveLine={saveLine}
          onDone={() => {
            setBenchOpen(false);
            router.refresh();
          }}
          f={F}
          L={L}
        />
      )}
      {node}
    </section>
  );
}
