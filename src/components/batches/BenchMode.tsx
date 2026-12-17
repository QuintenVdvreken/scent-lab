'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { devBand, tolG } from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import type { Fmt } from '@/lib/utils/format';
import { Button, Check, Drawer, cx } from '@/components/ui';

export interface BenchItem {
  id: string;
  name: string;
  planned: number;
  dilution: number;
  /** Kleinste stap van de weegschaal voor deze regel, in gram. */
  res: number;
  /** In druppelmodus: gram per druppel. */
  dropG?: number | null;
}

const TONE = { ok: 'text-success', warn: 'text-warn-ink', over: 'text-danger' } as const;

/** Houdt het scherm aan terwijl je weegt; vraagt opnieuw als je terugkomt naar de app. Zonder ondersteuning: niets. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    /* Effecten draaien alleen in de browser, dus navigator bestaat altijd. */
    if (!active || !('wakeLock' in navigator)) return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<Sentinel> } };
    let sentinel: Sentinel | null = null;
    let stopped = false;
    const request = async () => {
      try {
        const next = await nav.wakeLock.request('screen');
        if (stopped) void next.release().catch(() => undefined);
        else sentinel = next;
      } catch {
        /* Geen toestemming of niet ondersteund: gewoon doorgaan. */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}

/**
 * Weegmodus op de telefoon: één grondstof per scherm, grote cijfers, de afwijking in woorden en kleur,
 * optioneel de totale aflezing van de weegschaal (cumulatief). Elke regel wordt bewaard bij "Volgende".
 */
export default function BenchMode({
  open,
  onClose,
  items,
  initial,
  tolerancePct,
  onSaveLine,
  onDone,
  f,
  L,
  title,
}: {
  open: boolean;
  onClose: () => void;
  items: BenchItem[];
  /** Wat al gewogen is, per regel-id. */
  initial: Record<string, number | null>;
  tolerancePct: number;
  /** Bewaart één regel; geeft false als het mislukte. */
  onSaveLine: (id: string, actual: number) => Promise<boolean>;
  /** Na de laatste regel: terug naar de batchpagina. */
  onDone: () => void;
  f: Fmt;
  L: Record<string, string>;
  title: string;
}) {
  const lines = useMemo(() => items.filter((i) => i.planned > 0), [items]);
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Record<string, number | null>>(initial);
  const [reading, setReading] = useState('');
  const [cumulative, setCumulative] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useWakeLock(open);

  /* Bij openen: naar de eerste regel die nog niet gewogen is. */
  useEffect(() => {
    if (!open) return;
    setValues(initial);
    const first = lines.findIndex((l) => initial[l.id] == null);
    setIndex(first >= 0 ? first : 0);
    setFailed(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const line = lines[index];
  /* Wat de weegschaal al toonde vóór deze regel: alle eerdere regels samen. */
  const previousTotal = useMemo(
    () => lines.slice(0, index).reduce((sum, l) => sum + (values[l.id] ?? 0), 0),
    [lines, index, values],
  );

  useEffect(() => {
    if (!line) return;
    const have = values[line.id];
    setReading(have == null ? '' : f.num(cumulative ? previousTotal + have : have, 3));
    setFailed(false);
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [index, cumulative, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = num(reading);
  const below = cumulative && parsed != null && parsed < previousTotal - 1e-9;
  const actual = parsed == null || below ? null : cumulative ? parsed - previousTotal : parsed;
  const band = line && actual != null ? devBand(line.planned, actual, tolerancePct, line.res) : null;
  const diff = line && actual != null ? actual - line.planned : 0;
  const tol = line ? tolG(line.planned, tolerancePct, line.res) : 0;
  const isLast = index >= lines.length - 1;

  const go = useCallback(
    async (dir: 1 | -1) => {
      if (!line || saving) return;
      if (dir === 1 && actual != null) {
        setSaving(true);
        setFailed(false);
        const ok = await onSaveLine(line.id, Math.round(actual * 1000) / 1000);
        setSaving(false);
        if (!ok) {
          setFailed(true);
          return;
        }
        setValues((cur) => ({ ...cur, [line.id]: Math.round(actual * 1000) / 1000 }));
      }
      if (dir === 1 && isLast) {
        onDone();
        return;
      }
      setIndex((i) => Math.min(lines.length - 1, Math.max(0, i + dir)));
    },
    [line, saving, actual, onSaveLine, isLast, onDone, lines.length],
  );

  if (!lines.length) return null;

  const bandText =
    band === 'ok'
      ? L.bBenchOk
      : band === 'warn'
        ? L.bBenchWarn.replace('{d}', f.signed(diff, 'g'))
        : band === 'over'
          ? L.bBenchOver.replace('{d}', f.signed(diff, 'g'))
          : '';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      description={`${index + 1} / ${lines.length}`}
      size="md"
      className="max-sm:h-[calc(100dvh-2.5rem)] !bg-solid !backdrop-blur-none"
      footer={
        <div className="flex w-full items-center gap-2">
          <Button variant="secondary" className="!h-11 flex-1" onClick={() => void go(-1)} disabled={index === 0 || saving}>
            <ChevronLeft className="size-4" aria-hidden="true" />
            {L.bBenchPrev}
          </Button>
          <Button variant="primary" className="!h-11 flex-1" onClick={() => void go(1)} aria-busy={saving} disabled={below}>
            {isLast ? L.bBenchDone : L.bBenchNext}
            {!isLast && <ChevronRight className="size-4" aria-hidden="true" />}
          </Button>
        </div>
      }
    >
      {line && (
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void go(1);
          }}
        >
          <div>
            <p className="m-0 font-mono text-sm text-muted tabular-nums" aria-hidden="true">
              {index + 1} / {lines.length}
            </p>
            <h3 className="m-0 mt-1 text-xl font-semibold text-ink">{line.name}</h3>
            {line.dilution < 100 && <p className="m-0 text-sm text-muted">{f.pct(line.dilution, 1)}</p>}
          </div>

          <div>
            <p className="m-0 text-sm text-muted">{L.bBenchTarget}</p>
            <p className="m-0 font-mono text-2xl font-semibold text-ink tabular-nums">{f.g(line.planned)}</p>
            <p className="m-0 text-xs text-muted tabular-nums">
              {L.bBenchTol.replace('{g}', f.g(tol))}
              {line.dropG ? ` · ${L.bBenchDrops.replace('{n}', f.num(line.planned / line.dropG, 0))}` : ''}
            </p>
            {cumulative && (
              <p className="m-0 mt-1 text-sm font-medium text-accent-ink tabular-nums">
                {L.bBenchShouldRead.replace('{g}', f.g(previousTotal + line.planned))}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="bench-reading" className="mb-1.5 block text-sm font-medium text-ink">
              {L.bBenchReading}
            </label>
            <input
              id="bench-reading"
              ref={inputRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint={isLast ? 'done' : 'next'}
              value={reading}
              onChange={(event) => setReading(event.target.value)}
              aria-invalid={below}
              aria-describedby="bench-band"
              className="field h-14 w-full rounded-control bg-fill px-4 text-right font-mono text-xl text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            <p id="bench-band" className={cx('m-0 mt-2 min-h-6 text-md font-medium', below ? 'text-danger' : band ? TONE[band] : 'text-muted')} aria-live="polite">
              {below ? L.bBenchBelow : bandText}
              {!below && band && actual != null && <>{" "}<span className="font-mono text-sm text-muted tabular-nums">({f.g(actual)})</span></>}
            </p>
          </div>

          <Check label={L.bBenchCumulative} checked={cumulative} onChange={(event) => setCumulative(event.target.checked)} />

          {failed && (
            <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-danger" role="alert">
              {L.bBenchSaveFail}
              <Button size="sm" variant="secondary" onClick={() => void go(1)}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {L.bBenchRetry}
              </Button>
            </p>
          )}
          <button type="submit" className="sr-only" tabIndex={-1}>
            {isLast ? L.bBenchDone : L.bBenchNext}
          </button>
        </form>
      )}
    </Drawer>
  );
}
