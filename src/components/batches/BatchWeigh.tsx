'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCheck, Lock, Scale } from 'lucide-react';
import { deviationPct, devBand, weighRes } from '@/lib/batches/calc';
import { emptyWeigh, pendingTopUps, ratioTargets, type WeighLabel } from '@/lib/batches/weigh';
import { num } from '@/lib/materials';
import { kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import { Button, Input, SaveIndicator, cx, table, td, th } from '@/components/ui';
import { confirmAction } from '@/components/ui/Confirm';
import { pushToast } from '@/components/ui/ToastProvider';
import { useWeighStore, weighStore } from '@/components/batches/weigh/weighStore';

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
  ok: { tone: 'text-success-ink', symbol: '✓' },
  warn: { tone: 'text-warn-ink', symbol: '!' },
  over: { tone: 'text-danger', symbol: '✕' },
} as const;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const NO_UNMEASURED: string[] = [];
const NO_WEIGH = emptyWeigh();

/**
 * De weegtabel: aan het bureau gewichten en loten invullen. Leest en schrijft via dezelfde winkel als de
 * weegmodus (alleen wat veranderde gaat naar de server). "Vanaf hier wegen" opent de weegmodus op die regel.
 */
export default function BatchWeigh({
  batchId,
  initialStatus,
  stageNum = 0,
  items,
  locked,
  showLotNumbers = false,
  L,
  decimals,
  locale,
  tolerance = 1,
  weighMode = 'g3',
  dropsPerMl = 20,
  unmeasured = NO_UNMEASURED,
  weigh = NO_WEIGH,
  lockedNote,
  mixed = NO_UNMEASURED,
}: {
  batchId: string;
  initialStatus: string;
  stageNum?: number;
  items: WeighItem[];
  locked: boolean;
  showLotNumbers?: boolean;
  L: Record<string, string>;
  decimals: number;
  locale: string;
  tolerance?: number;
  /** g3 (0,001 g), g2 (0,01 g) of drops: bepaalt de kleinste tolerantie. */
  weighMode?: string;
  dropsPerMl?: number;
  /** Regels die volgens plan gevuld zijn, niet echt gemeten. */
  unmeasured?: string[];
  /** De weegsessie uit batches.label.weigh (herschalingen, overgeslagen regels). */
  weigh?: WeighLabel;
  /** Waarom de gewichten vaststaan, als dat niet door het bottelen komt. */
  lockedNote?: string;
  /** Regels die al in het mengsel zitten: die zijn klaar en alleen om te lezen. */
  mixed?: string[];
}) {
  const router = useRouter();
  const server = useMemo(
    () => ({ items: items.map((item) => ({ id: item.id, actual: item.actual, lot: item.lot })), unmeasured, weigh, status: initialStatus }),
    [items, unmeasured, weigh, initialStatus],
  );
  const state = useWeighStore(batchId, server, (result) => {
    if (result.short) pushToast({ message: L.stockDeductShort.replace('{n}', String(result.short)), tone: 'warn' });
    router.refresh();
  });
  const rows = items.map((item) => state.lines.find((line) => line.id === item.id)!);
  const unmeasuredIds = state.unmeasured;
  const [errors, setErrors] = useState<Record<string, string>>({});

  const weightsLocked = locked || stageNum >= 2;
  const F = makeFormat(locale === 'nl' ? 'nl' : 'en');
  /* Grammen altijd op de resolutie van de weegschaal: 2.400, niet 2.4 (R1-D9). */
  const fmt = (value: number) => F.g(value, { dp: decimals, fixed: true }).replace(/\s?g$/, '');
  /* Het veld toont een bewaarde waarde ook zo; tijdens het typen staat er precies wat je typte. */
  const [focused, setFocused] = useState<string | null>(null);
  const shown = (id: string, text: string) => {
    const v = num(text);
    return focused === id || v == null || v < 0 || /[.,]$/.test(text.trim()) ? text : fmt(v);
  };
  const resOf = (item: WeighItem) => weighRes(weighMode, item.density, dropsPerMl);
  /* Doelen die de verhouding houden (C1): na een herschaling toont een niet bijgevulde regel zijn tekort. */
  const weighLines = items.map((item) => ({ id: item.id, planned: item.planned, res: resOf(item), isSolvent: item.isSolvent }));
  const lineValues = Object.fromEntries(rows.map((row) => [row.id, num(row.actual)]));
  const targets = ratioTargets(weighLines, lineValues, state.weigh);
  const pending = pendingTopUps(weighLines, lineValues, state.weigh);
  /* E3: na een herschaling is de kolom het doel; de regel eronder zegt wat de formule vroeg en met welke factor. */
  const moved = (item: WeighItem) => Math.abs(targets[item.id] - item.planned) > 0.0005;
  const rescaled = items.some(moved);
  const store = () => weighStore(batchId);

  const set = (id: string, patch: Partial<{ actual: string; lot: string }>) => {
    if (patch.actual !== undefined && unmeasuredIds.includes(id)) store().setUnmeasured(unmeasuredIds.filter((x) => x !== id));
    store().setLine(id, patch);
    store().schedule(600);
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

  /* Alleen met open gewichten: een slot houdt typen en verlaten al tegen. */
  const flushOnBlur = () => {
    if (!weightsLocked) void store().flush();
  };

  const filled = rows.filter((row) => num(row.actual) != null).length;
  const remainingCount = items.length - filled;
  const plannedTotal = items.reduce((total, item) => total + targets[item.id], 0);
  const actualTotal = rows.reduce((total, row) => total + (num(row.actual) ?? 0), 0);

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
    store().setUnmeasured([...new Set([...unmeasuredIds, ...empty])]);
    setErrors({});
    for (const id of empty) store().setLine(id, { actual: String(round3(targets[id])) });
    store().schedule(120);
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
    store().setLine(item.id, { actual: on ? String(round3(targets[item.id])) : '' });
    store().schedule(150);
  };

  const totalDeviation = plannedTotal > 0 ? ((actualTotal - plannedTotal) / plannedTotal) * 100 : null;
  const totalLevel = totalDeviation == null ? null : devBand(plannedTotal, actualTotal, tolerance, weighRes(weighMode, null, dropsPerMl));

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
                remainingCount === 0 ? 'text-success-ink' : 'text-muted',
              )}
            >
              {filled}/{items.length}
            </span>
            <span className="hidden text-xs text-muted sm:inline">· ±{F.pct(tolerance, 1)}</span>

            {!weightsLocked && <SaveIndicator state={state.save} nl={locale === 'nl'} onRetry={() => void store().flush()} />}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            {!weightsLocked && remainingCount > 0 && (
              <Button size="sm" variant="quiet" onClick={() => void fillPlanned()}>
                <CheckCheck className="size-3.5" aria-hidden="true" />
                {L.bFillPlanned}
              </Button>
            )}
            {weightsLocked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-fill px-2.5 py-1 text-2xs font-medium text-muted">
                <Lock className="size-3" aria-hidden="true" />
                {lockedNote ?? L.hLockedWeights}
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={table}>
            <thead>
              <tr className="bg-fill/40">
                <th scope="col" className={th}>{L.colMaterial}</th>
                <th scope="col" className={cx(th, 'text-right')}>{rescaled ? L.r3Target : L.bPlanned}</th>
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
                const target = targets[item.id];
                const skipped = actual != null && state.weigh.skips[item.id];
                const deviation = skipped ? null : deviationPct(target, actual);
                const level = actual == null || deviation == null ? null : devBand(target, actual, tolerance, resOf(item));
                const notMeasured = unmeasuredIds.includes(item.id) && actual != null;
                const done = mixed.includes(item.id);
                const checkLocked = weightsLocked || done || (stageNum >= 1 && (item.actual != null || actual != null));
                return (
                  <tr key={item.id} className={cx('transition-colors hover:bg-fill/30', actual != null && 'bg-success/[0.03]')}>
                    <td className={td}>
                      {/* De naam met "Weigh from here" ernaast op één lijn (wikkelt op een smal scherm). */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium text-ink">{item.name}</span>
                        {!weightsLocked && actual == null && (
                          <Button
                            size="sm"
                            variant="quiet"
                            className="print:hidden"
                            aria-label={`${L.hWeighFromHere}: ${item.name}`}
                            onClick={() => window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: { at: item.id } }))}
                          >
                            <Scale className="size-3.5" aria-hidden="true" />
                            {L.hWeighFromHere}
                          </Button>
                        )}
                      </div>
                      {item.dilution < 100 && (
                        <small className="block font-mono text-2xs text-muted tabular-nums">{F.pct(item.dilution, 1)}</small>
                      )}
                      {done && <small className="block text-2xs text-muted">{kText(locale === 'nl').kInMix}</small>}
                      {notMeasured && <small className="block text-2xs font-medium text-warn-ink">{L.bNotMeasured}</small>}
                      {pending[item.id] != null && <small className="block text-2xs font-medium text-warn-ink">{L.r2NotToppedUp}</small>}
                      {skipped && (
                        <small className="block text-2xs font-medium text-warn-ink">
                          {L.hSkipped.replace('{why}', state.weigh.skips[item.id] === 'stock' ? L.hSkipStock : L.hSkipOmit)}
                        </small>
                      )}
                    </td>
                    <td className={cx(td, 'text-right font-mono text-sm text-muted tabular-nums')}>
                      {fmt(target)}
                      {moved(item) && (
                        <small className="block text-2xs">
                          {L.r3FormulaRescaled.replace('{g}', fmt(item.planned)).replace('{f}', F.num(target / item.planned, 3))}
                        </small>
                      )}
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
                          value={shown(item.id, row.actual)}
                          disabled={weightsLocked || done}
                          placeholder={fmt(target)}
                          aria-invalid={Boolean(errors[item.id])}
                          aria-describedby={errors[item.id] ? `e-${item.id}` : undefined}
                          className="!h-8 !w-[104px] px-2 text-right font-mono text-sm tabular-nums"
                          onChange={(event) => {
                            set(item.id, { actual: event.target.value });
                            if (errors[item.id]) check(item.id, event.target.value);
                          }}
                          onFocus={() => setFocused(item.id)}
                          onBlur={(event) => {
                            setFocused(null);
                            check(item.id, row.actual);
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
                          {F.dev(deviation)}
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
                      {F.dev(totalDeviation)}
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

      </div>
    </section>
  );
}
