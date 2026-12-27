'use client';

import { useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, ChevronDown, Clock, Ellipsis, Flower2 } from 'lucide-react';
import EvaporationTimeline from '@/components/formulas/EvaporationTimeline';
import { Button, Select, cx } from '@/components/ui';
import type { analyse } from '@/lib/formulas/atelier';
import type { cumulativeIfra } from '@/lib/formulas/constituents';
import type { computeEvaporationCurve } from '@/lib/formulas/knowledge';
import { LAYER_TARGET, layerState } from '@/lib/formulas/layers';
import { PCT_RANGE } from '@/lib/formulas/product';
import { TIERS } from '@/lib/formulas/scentChoice';
import { fill, type LText } from '@/lib/i18n/wp/m';
import type { IfraStatus } from '@/lib/ifra/check';
import { IFRA_CATS } from '@/lib/materials';
import type { Tier } from '@/lib/types/materials';
import type { Fmt } from '@/lib/utils/format';
import { TIER_BG_CLS, TIER_TEXT_CLS, tierNames } from './tiers';

export type SafetyState = 'none' | 'over' | 'unknown' | 'warn' | 'ok';
export type Safety = { state: SafetyState; count: number };

type Together = Pick<ReturnType<typeof cumulativeIfra>, 'rows' | 'groups'>;

/**
 * Eén oordeel voor het paneel en de balk op een telefoon. Onbekend is nooit goed.
 * Een bestanddeel dat maar uit één geur komt, is dezelfde melding als die van de geur zelf en telt niet nog eens.
 */
export function safetyOf(weighed: boolean, results: readonly { name: string; status: IfraStatus }[], together: Together): Safety {
  if (!weighed) return { state: 'none', count: 0 };
  const own = new Map(results.map((result) => [result.name, result.status]));
  const count = (status: IfraStatus) => {
    const repeats = new Set(together.rows.filter((row) => row.from.length === 1 && own.get(row.from[0].name) === status).map((row) => row.cas));
    return (
      results.filter((result) => result.status === status).length +
      together.rows.filter((row) => row.status === status && !repeats.has(row.cas)).length +
      together.groups.filter((group) => group.status === status && !group.cas.some((cas) => repeats.has(cas))).length
    );
  };
  for (const state of ['over', 'unknown', 'warn'] as const) {
    const n = count(state);
    if (n) return { state, count: n };
  }
  return { state: 'ok', count: 0 };
}

export const safetyText = ({ state, count }: Safety, l: LText) =>
  ({
    none: l.lSafeNone,
    over: count === 1 ? l.lSafeOver1 : fill(l.lSafeOver, { n: count }),
    unknown: count === 1 ? l.lSafeUnknown1 : fill(l.lSafeUnknown, { n: count }),
    warn: count === 1 ? l.lSafeWarn1 : fill(l.lSafeWarn, { n: count }),
    ok: l.lSafeOk,
  })[state];

const TONE: Record<SafetyState, string> = { none: 'text-muted', over: 'text-danger', unknown: 'text-warn-ink', warn: 'text-warn-ink', ok: 'text-success-ink' };

export function SafetyIcon({ state, className }: { state: SafetyState; className?: string }) {
  const Icon = state === 'none' ? Ellipsis : state === 'ok' ? Check : AlertTriangle;
  return <Icon className={cx('size-4 shrink-0', TONE[state], className)} aria-hidden="true" />;
}

export interface WholeProps {
  shares: Record<Tier, number> | null;
  /** Gram in de formule. */
  total: number;
  safety: Safety;
  analysis: ReturnType<typeof analyse>;
  cumulative: ReturnType<typeof cumulativeIfra>;
  category: string;
  pct: number;
  strengths: { pct: number; label: string }[];
  /** De hoogste sterkte die nog binnen IFRA blijft; null zonder gewicht. */
  safeMax: number | null;
  shortage: { key: string; name: string; need: number; left: number }[];
  /** Gewogen geuren zonder bijgehouden voorraad. */
  untracked: string[];
  evaporation: ReturnType<typeof computeEvaporationCurve>;
  families: { key: string; label: string; share: number }[];
  locked: boolean;
  onCategory: (category: string) => void;
  onStrength: (pct: number) => void;
  onLowerAll: () => void;
  onFocusRow: (key: string) => void;
  hrefOf: (key: string) => string;
  l: LText;
  L: Record<string, string>;
  F: Fmt;
  nl: boolean;
}

const H = 176;
const W = 112;

/** De piramide met hoogtes op echte aandelen: elke plak is zo hoog als die laag zwaar is. */
function Pyramid({ shares, l }: { shares: Record<Tier, number> | null; l: LText }) {
  const cut = TIERS.map((tier) => (shares ? Math.max(5, (shares[tier] / 100) * H) : H / 3));
  const sum = cut.reduce((a, b) => a + b, 0);
  let y = 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-28 shrink-0" role="img" aria-label={shares ? fill(l.lPyramid, shares) : l.lPyramidNone}>
      {TIERS.map((tier, index) => {
        const from = y;
        y += (cut[index] / sum) * H;
        const to = y - (index < 2 ? 1.5 : 0);
        const half = (at: number) => (at / H) * (W / 2);
        return <path key={tier} className={cx(TIER_TEXT_CLS[tier], !shares && 'opacity-25')} fill="currentColor" d={`M${W / 2 - half(from)} ${from}L${W / 2 + half(from)} ${from}L${W / 2 + half(to)} ${to}L${W / 2 - half(to)} ${to}Z`} />;
      })}
    </svg>
  );
}

function verdict(tier: Tier, shares: Record<Tier, number> | null, l: LText) {
  const [min, max] = LAYER_TARGET[tier];
  if (!shares) return fill(l.lUsual, { min, max });
  const state = layerState(tier, shares[tier]);
  return state === 'low' ? fill(l.lLow, { min, max }) : state === 'high' ? fill(l.lHigh, { min, max }) : l.lRight;
}

function Row({ icon, title, sub, children }: { icon: ReactNode; title: string; sub: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-t border-line">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="grid min-h-14 w-full grid-cols-[1rem_minmax(0,1fr)_1rem] items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-fill/50">
        {icon}
        <span>
          <span className="block text-sm leading-snug font-semibold text-ink">{title}</span>
          <span className="block text-xs text-muted">{sub}</span>
        </span>
        <ChevronDown className={cx('size-4 text-muted transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open} className="grid grid-cols-1 gap-3 px-4 pt-1 pb-4 text-sm">
        {open && children}
      </div>
    </div>
  );
}

function Bar({ label, share, value }: { label: string; share: number; value: string }) {
  return (
    <div>
      <div className="flex justify-between gap-2 text-xs">
        <span className="truncate text-ink">{label}</span>
        <span className="text-muted tabular-nums">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill">
        <div className="h-full rounded-full bg-ink/55" style={{ width: `${Math.max(2, Math.min(100, share))}%` }} />
      </div>
    </div>
  );
}

/** Het hele parfum in één blik: de piramide op echte aandelen en vier controles, elk met de uitleg erachter. */
export default function LabWhole({ shares, total, safety, analysis, cumulative, category, pct, strengths, safeMax, shortage, untracked, evaporation, families, locked, onCategory, onStrength, onLowerAll, onFocusRow, hrefOf, l, L, F, nl }: WholeProps) {
  const names = tierNames(L);
  const ids = useId();
  const pctText = F.num(pct, 1);
  const results = analysis.ifra.results.filter((result) => result.status === 'over' || result.status === 'warn');
  const unknown = analysis.ifra.results.filter((result) => result.status === 'unknown');
  const together = [
    ...cumulative.rows.map((row) => ({ key: row.cas, name: row.label, now: row.pct, limit: row.limitPct, status: row.status, from: row.from.map((part) => part.name).join(', ') })),
    ...cumulative.groups.map((group) => ({ key: group.label, name: group.label, now: group.pct, limit: group.limitPct, status: group.status, from: L.cumGroup })),
  ];
  const hours = analysis.longevityHours;
  const tone = (status: string) => (status === 'over' ? 'text-danger' : status === 'warn' ? 'text-warn-ink' : 'text-ink');
  const stockState: SafetyState = !total ? 'none' : shortage.length ? 'warn' : untracked.length ? 'none' : 'ok';

  return (
    <>
      <div className="flex items-stretch gap-4 px-4 pb-4">
        <Pyramid shares={shares} l={l} />
        <ul className="m-0 grid min-w-0 flex-1 list-none grid-rows-3 items-center p-0">
          {TIERS.map((tier) => (
            <li key={tier}>
              <span className="flex items-baseline justify-between gap-2">
                <span className={cx('text-sm font-semibold', TIER_TEXT_CLS[tier])}>{names[tier]}</span>
                {shares && <span className="text-md font-semibold text-ink tabular-nums">{shares[tier]}%</span>}
              </span>
              <span className="block text-xs text-muted">{verdict(tier, shares, l)}</span>
            </li>
          ))}
        </ul>
      </div>
      {/* Bij een laag die afwijkt staat er meteen bij hoe hard je dat moet nemen. */}
      {shares && TIERS.some((tier) => ['low', 'high'].includes(layerState(tier, shares[tier]))) && <p className="m-0 px-4 pb-3 text-xs text-muted">{l.lGuide}</p>}

      <Row icon={<SafetyIcon state={safety.state} />} title={safetyText(safety, l)} sub={total ? fill(l.lSafeSub, { cat: category, pct: pctText }) : l.lSafeNoneSub}>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted" htmlFor={`${ids}c`}>
            {L.ifraCategory}
            <Select id={`${ids}c`} value={category} disabled={locked} className="mt-1" onChange={(event) => onCategory(event.target.value)}>
              {IFRA_CATS.map((entry) => (
                <option key={entry}>{entry}</option>
              ))}
            </Select>
          </label>
          <label className="text-xs text-muted" htmlFor={`${ids}s`}>
            {l.lStrength}
            <Select id={`${ids}s`} value={String(pct)} disabled={locked} className="mt-1" onChange={(event) => onStrength(Number(event.target.value))}>
              {strengths.map((entry) => (
                <option key={entry.pct} value={String(entry.pct)}>
                  {entry.label}
                </option>
              ))}
            </Select>
          </label>
        </div>
        {safeMax !== null && <p className="m-0 text-ink">{safeMax >= 40 ? (unknown.length ? null : l.lSafeAny) : safeMax < PCT_RANGE[0] ? fill(l.lSafeNever, { pct: F.num(PCT_RANGE[0], 1) }) : fill(l.lSafeUpTo, { pct: F.num(safeMax, 1) })}</p>}
        {results.length > 0 && (
          <ul className="m-0 list-none space-y-2 p-0">
            {results.map((result) => (
              <li key={result.id}>
                <button type="button" onClick={() => onFocusRow(result.id)} className="block w-full text-left">
                  <span className={cx('font-medium underline-offset-2 hover:underline', tone(result.status))}>{result.name}</span>
                  <span className="block text-xs text-muted tabular-nums">
                    {F.pct(result.actualPct, 3)} / {F.pct(result.limitPct!, 2)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {analysis.ifra.results.some((result) => result.status === 'over') && !locked && (
          <Button size="sm" onClick={onLowerAll}>
            {l.lLowerAll}
          </Button>
        )}
        {total > 0 && unknown.length > 0 && (
          <div>
            <p className="m-0 text-muted">{l.lUnknownHelp}</p>
            <ul className="m-0 mt-1 list-none p-0">
              {unknown.map((result) => (
                <li key={result.id}>
                  <Link href={hrefOf(result.id)}>{result.name}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {total > 0 && together.length > 0 && (
          <details className="group" open={cumulative.worst === 'over' || cumulative.worst === 'warn'}>
            <summary className="cursor-pointer text-sm font-medium text-ink">{L.cumTitle}</summary>
            <p className="my-1.5 text-xs text-muted">{L.cumHelp}</p>
            <ul className="m-0 list-none space-y-1.5 p-0 text-xs">
              {together.map((entry) => (
                <li key={entry.key}>
                  <span className="flex justify-between gap-2">
                    <span className={cx('truncate font-medium', tone(entry.status))}>{entry.name}</span>
                    <span className="shrink-0 text-muted tabular-nums">
                      {F.pct(entry.now, 3)} / {F.pct(entry.limit, 2)}
                    </span>
                  </span>
                  <span className="block truncate text-muted">{entry.from}</span>
                </li>
              ))}
            </ul>
            {cumulative.unchecked > 0 && <p className="m-0 mt-2 text-xs text-muted">{L.cumUnchecked.replace('{n}', String(cumulative.unchecked))}</p>}
          </details>
        )}
        {total > 0 && (
          <div>
            <h3 className="m-0 text-sm font-medium text-ink">{L.allergenTitle}</h3>
            <p className="m-0 mt-1 text-xs text-muted">{analysis.allergens.declared.length ? analysis.allergens.declared.map((entry) => `${entry.inci} ${F.pct(entry.pct, 3)}`).join(', ') : L.allergenNone}</p>
            {analysis.allergens.missing.length > 0 && <p className="m-0 mt-1 text-xs text-muted">{L.allergenMissing.replace('{names}', analysis.allergens.missing.join(', '))}</p>}
          </div>
        )}
      </Row>

      <Row
        icon={<SafetyIcon state={stockState} />}
        title={!total ? l.lStockNone : shortage.length ? (shortage.length === 1 ? l.lStockShort1 : fill(l.lStockShort, { n: shortage.length })) : untracked.length ? l.lStockOpen : l.lStockOk}
        sub={!total ? l.lStockNoneSub : !shortage.length && untracked.length ? fill(l.lStockOpenSub, { n: untracked.length }) : fill(l.lStockFor, { g: F.num(total, 2) })}
      >
        {shortage.map((entry) => (
          <button key={entry.key} type="button" onClick={() => onFocusRow(entry.key)} className="block w-full text-left">
            <span className="font-medium text-warn-ink underline-offset-2 hover:underline">{entry.name}</span>
            <span className="block text-xs text-muted tabular-nums">{fill(l.lStockNeed, { need: F.num(entry.need, 3), left: F.num(entry.left, 3) })}</span>
          </button>
        ))}
        {!shortage.length && !untracked.length && <p className="m-0 text-muted">{total ? l.lStockFine : l.lAmountFirst}</p>}
        {untracked.length > 0 && <p className="m-0 text-muted">{fill(l.lStockNot, { names: untracked.join(', ') })}</p>}
      </Row>

      <Row icon={<Clock className="size-4 text-muted" aria-hidden="true" />} title={hours !== null && total ? fill(l.lLasts, { n: F.num(hours, 0) }) : l.lLastsNone} sub={l.lLastsSub}>
        {evaporation.hasData && <EvaporationTimeline points={evaporation.points} milestones={evaporation.milestones} onFocusRow={onFocusRow} nl={nl} L={L} />}
        {total > 0 && analysis.projection !== null && <Bar label={l.lReach} share={(analysis.projection / 5) * 100} value={fill(l.lOutOf, { n: F.num(analysis.projection, 1) })} />}
        {(!total || hours === null) && <p className="m-0 text-muted">{total ? l.lLastsHelp : l.lAmountFirst}</p>}
      </Row>

      <Row
        icon={<Flower2 className="size-4 text-muted" aria-hidden="true" />}
        title={!families.length ? l.lMostlyNone : families.length > 1 ? fill(l.lMostlyTwo, { a: families[0].label.toLowerCase(), b: families[1].label.toLowerCase() }) : fill(l.lMostly, { a: families[0].label.toLowerCase() })}
        sub={l.lMostlySub}
      >
        {families.slice(0, 5).map((family) => (
          <Bar key={family.key} label={family.label} share={family.share * 100} value={F.pct(family.share * 100, 0)} />
        ))}
        {analysis.influence.length > 0 && (
          <div className="space-y-2 border-t border-line pt-3">
            <div>
              <h3 className="m-0 text-sm font-medium text-ink">{l.lInfluence}</h3>
              <p className="m-0 text-xs text-muted">{l.lInfluenceHelp}</p>
            </div>
            {analysis.influence.slice(0, 5).map((entry) => (
              <Bar key={entry.key} label={entry.name} share={entry.share * 100} value={F.pct(entry.share * 100, 0)} />
            ))}
          </div>
        )}
        {!families.length && !analysis.influence.length && <p className="m-0 text-muted">{l.lAmountFirst}</p>}
      </Row>
    </>
  );
}

/** De verdeling in één streep, voor de balk op een telefoon. */
export function ShareStrip({ shares, L }: { shares: Record<Tier, number> | null; L: Record<string, string> }) {
  const names = tierNames(L);
  return (
    <span className="block min-w-0">
      <span className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        {shares && TIERS.map((tier) => <span key={tier} className={TIER_BG_CLS[tier]} style={{ width: `${shares[tier]}%` }} />)}
      </span>
      <span className="mt-1 flex gap-x-2 text-2xs font-semibold whitespace-nowrap tabular-nums">
        {TIERS.map((tier) => (
          <span key={tier} className={TIER_TEXT_CLS[tier]}>
            {names[tier]} {shares ? `${shares[tier]}%` : '–'}
          </span>
        ))}
      </span>
    </span>
  );
}
