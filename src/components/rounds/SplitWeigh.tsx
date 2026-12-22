'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { saveSplitCell, type SaveSplitCellResult } from '@/app/actions/mix';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, ButtonLink, Input, cx, segBar, segItem } from '@/components/ui';
import { devBand } from '@/lib/batches/calc';
import { carrierTarget, round3 } from '@/lib/batches/mix';
import type { Mod } from '@/lib/rounds';
import { num } from '@/lib/materials';
import { fill, kText, type KText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';

export interface SplitLine {
  id: string;
  material_id: string;
  name: string;
  planned_g: number;
  actual_g: number | null;
  carrier: boolean;
}
export interface SplitStrip {
  batchId: string;
  mod: Mod;
  change: string;
  /** Het deel uit het glas: gepland, en wat er echt overgegoten is. */
  pour: { planned: number; actual: number | null; oil: number };
  pct: number | null;
  lines: SplitLine[];
}

/** Eén cel van het weegblad; `target` rekent met wat er echt overgegoten is. */
interface Cell {
  key: string;
  strip: SplitStrip;
  row: string;
  name: string;
  itemId: string | null;
  target: number;
  actual: number | null;
}

/** De cellen in weegvolgorde: per variant overgieten, dan wat erbij komt, dan de alcohol. */
export function splitCells(strips: SplitStrip[], pourName: string): Cell[] {
  return strips.flatMap((strip) => {
    const share = strip.pour.oil / strip.pour.planned;
    const carrier = strip.lines.filter((line) => line.carrier);
    const adds = strip.lines.filter((line) => !line.carrier);
    const rows = [{ planned_g: strip.pour.oil, actual_g: strip.pour.actual == null ? null : round3(strip.pour.actual * share), carrier: false }, ...adds];
    return [
      { key: `${strip.batchId}:pour`, strip, row: 'pour', name: pourName, itemId: null, target: strip.pour.planned, actual: strip.pour.actual },
      ...adds.map((line) => ({ key: line.id, strip, row: line.material_id, name: line.name, itemId: line.id, target: line.planned_g, actual: line.actual_g })),
      ...carrier.map((line) => ({ key: line.id, strip, row: `c:${line.material_id}`, name: line.name, itemId: line.id, target: line.actual_g != null || strip.pct == null ? line.planned_g : carrierTarget(rows, strip.pct), actual: line.actual_g })),
    ];
  });
}

const errorText = (reason: Extract<SaveSplitCellResult, { ok: false }>['reason'], k: KText, short: string) =>
  reason === 'short' ? fill(k.kErrShort, { g: short }) : reason === 'order' ? k.kErrOrder : reason === 'changed' ? k.kErrChanged : reason === 'locked' ? k.kErrLocked : k.kSwNotSaved;

/**
 * Het weegblad van een splitsing: per variant eerst overgieten uit het mengsel, dan toevoegen, dan de alcohol. Eén cel
 * tegelijk; de volgende gaat pas open als deze bewaard is.
 */
export default function SplitWeigh({
  roundId,
  parent,
  strips,
  left,
  tolerance,
  step,
  solo,
  onDone,
  nl,
  L,
}: {
  roundId: string;
  parent: { id: string; number: string };
  strips: SplitStrip[];
  /** Wat er in het glas over is, met alle delen eraf. */
  left: number;
  tolerance: number;
  step: number;
  /** Eén deel: na de laatste cel naar die batch, zonder strips en ruiken. */
  solo: boolean;
  onDone: () => void;
  nl: boolean;
  L: { ok: string; warn: string; over: string };
}) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const dp = step === 0.01 ? 2 : 3;
  const g = (value: number) => f.g(value, { dp, fixed: true });
  /* Wat net bewaard is telt meteen, ook voor de pagina vernieuwd is. */
  const [saved, setSaved] = useState<Record<string, number>>({});
  useEffect(() => setSaved({}), [strips]);
  const live = useMemo<SplitStrip[]>(
    () =>
      strips.map((strip) => ({
        ...strip,
        pour: { ...strip.pour, actual: saved[`${strip.batchId}:pour`] ?? strip.pour.actual },
        lines: strip.lines.map((line) => ({ ...line, actual_g: saved[line.id] ?? line.actual_g })),
      })),
    [strips, saved],
  );
  const cells = splitCells(live, fill(k.kSwFrom, { number: parent.number }));
  const [again, setAgain] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(cells.some((cell) => cell.actual == null));

  const active = cells.find((cell) => cell.key === again) ?? cells.find((cell) => cell.actual == null) ?? null;
  const shownTab = tab ?? active?.strip.batchId ?? strips[0].batchId;
  const allDone = cells.every((cell) => cell.actual != null);
  const value = text.trim() === '' ? null : num(text);
  const isNumber = value != null && value > 0;

  const open = (cell: Cell | null) => {
    setAgain(cell?.key ?? null);
    setTab(null);
    setText(cell?.actual == null ? '' : String(cell.actual));
    setError('');
  };
  useEffect(() => {
    if (active) field.current?.focus();
  }, [active?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const cell = active!;
    if (busy || (text.trim() !== '' && !isNumber)) return;
    const amount = round3(value ?? cell.target);
    setBusy(true);
    setError('');
    const result = await saveSplitCell(roundId, {
      batchId: cell.strip.batchId,
      cell: cell.itemId ? { kind: 'line', itemId: cell.itemId } : { kind: 'pour' },
      g: amount,
      expect: cell.actual,
    }).catch(() => ({ ok: false, reason: 'db' }) as const);
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result.reason, k, g(Math.max(0, amount - left - (cell.actual ?? cell.target)))));
      if (result.reason === 'changed') router.refresh();
      return;
    }
    if (result.short) pushToast({ message: k.kSwShort, tone: 'warn' });
    setSaved((cur) => ({ ...cur, [cell.key]: amount }));
    open(null);
    router.refresh();
  };
  useEffect(() => {
    if (solo && allDone && wasOpen.current) router.push(`/app/batches/${strips[0].batchId}`);
  }, [solo, allDone]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = [...new Map(cells.map((cell) => [cell.row, cell.name])).entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  const cellOf = (strip: SplitStrip, row: string) => cells.find((cell) => cell.strip.batchId === strip.batchId && cell.row === row);
  const status = (cell: Cell) => (cell.actual == null ? null : devBand(cell.target, cell.actual, tolerance, step));

  return (
    <section className="card rounded-card p-5">
      <h2 className="m-0 text-lg">{k.kSwTitle}</h2>
      <p className="mt-1 mb-4 max-w-[60ch] text-sm text-muted">
        {fill(k.kSwHelp, { number: parent.number })} <span className="tabular-nums">{fill(k.kVariantsLeft, { left: g(left) })}.</span>
      </p>

      {active ? (
        <form
          className="mb-5 rounded-card bg-fill p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <p className="m-0 text-xl font-semibold text-ink" aria-live="polite">
            {active.strip.mod} · {active.name}, <span className="tabular-nums">{g(active.target)}</span>
          </p>
          <p className="m-0 mt-1 text-sm text-muted">{active.itemId ? k.kSwAddNow : fill(k.kSwPourNow, { number: parent.number })}</p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="w-36">
              <label htmlFor="split-g" className="mb-1 block text-sm font-medium">
                {k.kSwGrams}
              </label>
              <Input
                id="split-g"
                ref={field}
                type="text"
                inputMode="decimal"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError('');
                }}
                placeholder={f.num(active.target, dp)}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby={error ? 'split-error' : undefined}
                className="text-right font-mono text-lg tabular-nums"
              />
            </div>
            <Button type="submit" variant="primary" disabled={busy || (text.trim() !== '' && !isNumber)} aria-busy={busy} className="pointer-coarse:h-12">
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {text.trim() === '' ? k.kSwAsPlanned : k.kSwSave}
            </Button>
            {again && (
              <Button variant="quiet" onClick={() => open(null)}>
                {k.kCancel}
              </Button>
            )}
          </div>
          {error && (
            <p id="split-error" role="alert" className="m-0 mt-2 text-sm font-medium text-danger">
              {error}
            </p>
          )}
        </form>
      ) : (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-card bg-fill p-4">
          <p className="m-0 flex items-center gap-2 font-semibold text-ink" role="status">
            <Check className="size-4 text-success-ink" aria-hidden="true" />
            {k.kSwAllDone}
          </p>
          {solo ? (
            <ButtonLink href={`/app/batches/${strips[0].batchId}`} variant="primary">
              {k.kSwOpenBatch}
            </ButtonLink>
          ) : (
            <Button variant="primary" onClick={onDone}>
              {k.kSwDip}
            </Button>
          )}
        </div>
      )}

      {strips.length > 1 && (
        <div className={cx(segBar, 'mb-2 sm:hidden')} role="group" aria-label={k.kVariants}>
          {strips.map((strip) => (
            <button key={strip.batchId} type="button" aria-pressed={shownTab === strip.batchId} onClick={() => setTab(strip.batchId)} className={cx(segItem(shownTab === strip.batchId), 'min-w-12 justify-center')}>
              {strip.mod}
            </button>
          ))}
        </div>
      )}
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              {k.kSwMaterial}
            </th>
            {live.map((strip) => (
              <th key={strip.batchId} scope="col" className={cx('py-2 text-right align-bottom font-medium', shownTab !== strip.batchId && 'max-sm:hidden')}>
                <span className="block font-semibold text-ink">{strip.mod}</span>
                <span className="ml-auto block max-w-32 truncate font-normal">{strip.change}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([row, name]) => (
            <tr key={row} className={cx('border-t border-line', !cellOf(live.find((strip) => strip.batchId === shownTab)!, row) && 'max-sm:hidden')}>
              <th scope="row" className="py-2 pr-3 text-left font-normal text-ink">
                {name}
              </th>
              {live.map((strip) => {
                const cell = cellOf(strip, row);
                const band = cell && status(cell);
                const off = band === 'warn' || band === 'over';
                return (
                  <td key={strip.batchId} className={cx('py-1 text-right font-mono tabular-nums', shownTab !== strip.batchId && 'max-sm:hidden')}>
                    {!cell ? (
                      <span className="px-2 text-muted">–</span>
                    ) : cell.actual == null ? (
                      <span className={cx('inline-block rounded-control px-2 py-1.5', cell.key === active?.key ? 'bg-accent/12 font-semibold text-accent-ink' : 'text-muted')} aria-current={cell.key === active?.key ? 'step' : undefined}>
                        {g(cell.target)}
                      </span>
                    ) : (
                      <button type="button" onClick={() => open(cell)} aria-label={`${k.kSwUndo}: ${strip.mod}, ${name}, ${g(cell.actual)}`} className={cx('press inline-flex min-h-11 flex-col items-end justify-center rounded-control px-2 hover:bg-fill', cell.key === again && 'bg-accent/12')}>
                        <span className={cx('inline-flex items-center gap-1', off ? 'text-warn-ink' : 'text-ink')}>
                          {off ? <AlertTriangle className="size-3.5" aria-hidden="true" /> : <Check className="size-3.5 text-success-ink" aria-hidden="true" />}
                          {g(cell.actual)}
                        </span>
                        {off && <span className="font-sans text-2xs text-warn-ink">{fill(k.kSwOff, { dev: f.dev(((cell.actual - cell.target) / cell.target) * 100) })}</span>}
                        {band && <span className="sr-only">{L[band]}</span>}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Overgieten staat bovenaan, alcohol onderaan. */
const rank = (row: string) => (row === 'pour' ? 0 : row.startsWith('c:') ? 2 : 1);
