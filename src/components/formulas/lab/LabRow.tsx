'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronDown, X } from 'lucide-react';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { Button, Input, chipClass, cx } from '@/components/ui';
import type { ChosenScent } from '@/lib/formulas/scentChoice';
import { fill, type LText } from '@/lib/i18n/wp/m';
import type { IfraStatus } from '@/lib/ifra/check';
import { photoSrc, type MotifKey } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';
import type { Fmt } from '@/lib/utils/format';
import { StrengthBars, TIER_BG_CLS, TierChips, tierNames } from './tiers';

/** Alles wat een regel toont, al uitgerekend door de editor. */
export interface RowView {
  key: string;
  name: string;
  photo: MotifKey | null;
  odor: string | null;
  tier: Tier | null;
  /** De laag van de grondstof zelf; zo snel vervliegt hij, waar je hem ook zet. */
  ownTier: Tier | null;
  solvent: boolean;
  dilution: number;
  /** Zoals getypt. */
  text: string;
  grams: number;
  /** Aandeel van de formule, in procent. */
  share: number;
  shareText: string;
  /** Gram zuivere geurstof. */
  pure: number;
  off: boolean;
  flag: 'strong' | 'weak' | null;
  /** Gram op voorraad; null = niet bijgehouden. */
  stock: number | null;
  ifra: { status: IfraStatus; now: number; limit: number | null } | null;
  /** Hoogste gram binnen de IFRA-limiet, als er een limiet is. */
  maxGrams: number | null;
  /** Gebruikelijke dosering in procent van de geurstof. */
  typical: readonly [number, number] | null;
  strength: number | null;
  /** Gram van één druppel. */
  dropG: number;
  href: string;
  /** Waar je de IFRA-limiet invult; bij een verdunning is dat de pure grondstof. */
  limitHref: string;
  canDilute: boolean;
  error: string | null;
  pctError: string | null;
}

export interface RowActions {
  onType: (key: string, text: string) => void;
  /** Begin van slepen of typen: vanaf hier is het één stap terug. */
  onStart: (key: string, slide?: boolean) => void;
  onSlide: (key: string, grams: number) => void;
  onSlideEnd: () => void;
  onBlur: (key: string) => void;
  onPct: (key: string, text: string) => void;
  onPctDone: (key: string) => void;
  onNudge: (key: string, change: { factor?: number; delta?: number }) => void;
  onLayer: (key: string, tier: Tier) => void;
  onFlag: (key: string, flag: 'strong' | 'weak' | null) => void;
  onLower: (key: string) => void;
  onSwap: (key: string) => void;
  onOff: (key: string) => void;
  onDilute: (key: string) => void;
  onRemove: (key: string) => void;
  onOpen: (key: string) => void;
}

/* De breedte van het blad telt, niet die van het scherm: naast de zijbalk is er op een laptop minder plaats dan je denkt. */
const GRID =
  'grid items-center gap-x-2.5 grid-cols-[2.75rem_minmax(0,1fr)_5.25rem_2rem] grid-rows-[1.25rem_1.5rem] gap-y-1 @lg:gap-x-3 @lg:gap-y-0 @lg:grid-rows-none @lg:grid-cols-[2.75rem_9rem_minmax(0,1fr)_5.5rem_2rem] @2xl:grid-cols-[2.75rem_12.5rem_minmax(0,1fr)_5.75rem_3.25rem_2rem]';

/** De lengte van een balk: twee keer zoveel gram is twee keer zo lang, en alles boven nul blijft zichtbaar. */
export const barWidth = (grams: number, scale: number) => (grams > 0 ? `max(4px, calc((100% - 14px) * ${Math.min(1, grams / scale)}))` : '0px');

function AmountBar({ row, scale, locked, act, l, F, step }: { row: RowView; scale: number; locked: boolean; act: RowActions; l: LText; F: Fmt; step: number }) {
  const grip = useRef<{ x: number; grams: number; width: number; moved: boolean } | null>(null);
  const width = barWidth(row.grams, scale);
  const snap = (grams: number) => Math.max(0, Math.round(grams / step) * step);
  const slide = (grams: number) => act.onSlide(row.key, Number(snap(grams).toFixed(3)));
  const stop = () => {
    if (!grip.current) return;
    grip.current = null;
    act.onSlideEnd();
  };
  return (
    <div className="relative h-6 rounded-sm bg-fill @max-lg:col-start-2 @max-lg:row-start-2 @lg:h-9 @lg:rounded-control">
      <div className={cx('absolute inset-y-0 left-0 overflow-hidden rounded-[inherit]', row.tier ? TIER_BG_CLS[row.tier] : 'bg-muted/50')} style={{ width }}>
        {row.photo && <span className="absolute inset-0 bg-[length:max(100%,11rem)_auto] bg-center" style={{ backgroundImage: `url("${photoSrc(row.photo)}")` }} />}
      </div>
      {row.maxGrams !== null && row.grams > 0 && row.maxGrams < scale && <span className="pointer-events-none absolute -inset-y-0.5 w-0.5 bg-danger" style={{ left: barWidth(row.maxGrams, scale) }} aria-hidden="true" />}
      {!row.grams && !locked && <span className="pointer-events-none absolute inset-y-0 left-6 hidden items-center truncate text-xs text-muted @lg:flex">{l.lDragHint}</span>}
      {!locked && (
        <span
          role="slider"
          tabIndex={0}
          aria-label={fill(l.lAmountOf, { name: row.name })}
          aria-valuemin={0}
          aria-valuemax={Number(scale.toFixed(2))}
          aria-valuenow={Math.min(row.grams, Number(scale.toFixed(2)))}
          aria-valuetext={fill(l.lGrams, { g: F.num(row.grams, 3) })}
          className="absolute -inset-y-2.5 -ml-4.5 grid w-9 cursor-ew-resize touch-none place-items-center rounded-control outline-none focus-visible:ring-3 focus-visible:ring-accent/40 @lg:inset-y-0"
          style={{ left: width }}
          onPointerDown={(event) => {
            if (event.button) return;
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            grip.current = { x: event.clientX, grams: row.grams, width: Math.max(1, event.currentTarget.parentElement!.clientWidth - 14), moved: false };
          }}
          onPointerMove={(event) => {
            const from = grip.current;
            if (!from) return;
            if (!from.moved) {
              from.moved = true;
              act.onStart(row.key, true);
            }
            slide(Math.min(scale, from.grams + ((event.clientX - from.x) / from.width) * scale * (event.shiftKey ? 0.1 : 1)));
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onBlur={act.onSlideEnd}
          onKeyDown={(event) => {
            const way = { ArrowRight: 1, ArrowUp: 1, PageUp: 10, ArrowLeft: -1, ArrowDown: -1, PageDown: -10 }[event.key];
            if (!way && event.key !== 'Home') return;
            event.preventDefault();
            act.onStart(row.key, true);
            slide(way ? row.grams + way * (event.shiftKey ? 0.5 : 0.05) : 0);
          }}
        >
          <span className={cx('h-4 w-1 rounded-full @lg:h-6', row.grams ? 'bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_1px_4px_rgba(0,0,0,0.4)]' : 'bg-muted')} />
        </span>
      )}
    </div>
  );
}

/** Een geur in je formule: foto, balk vanaf nul, grammen en aandeel. De rest zit achter het pijltje. */
export function LabRow({ row, scale, open, locked, lit, act, l, L, F, decimals }: { row: RowView; scale: number; open: boolean; locked: boolean; /** Net toegevoegd: licht even op. */ lit: boolean; act: RowActions; l: LText; L: Record<string, string>; F: Fmt; decimals: number }) {
  const names = tierNames(L);
  const status = row.off ? undefined : row.ifra?.status;
  const short = !row.off && row.stock !== null && row.grams > row.stock;
  const bad = status === 'over';
  const input = useRef<HTMLInputElement>(null);
  const note = `lab-note-${row.key}`;
  const [was, setWas] = useState(open);
  useEffect(() => setWas(open), [open]);

  const sub = row.off ? l.lOff : row.odor;
  return (
    <li data-row={row.key} className={cx('rounded-control transition-colors', lit && 'bg-tint/60')}>
      <div className={cx(GRID, 'py-1 @lg:py-1.5', row.off && 'opacity-50')}>
        <span
          data-drag={locked || row.solvent ? undefined : row.key}
          data-photo={row.photo ? photoSrc(row.photo) : undefined}
          title={locked || row.solvent ? undefined : l.lMoveUp}
          className={cx('row-span-2 touch-manipulation select-none @lg:row-span-1', !locked && !row.solvent && 'cursor-grab')}
        >
          <ScentThumb photo={row.photo} className="size-11! rounded-control!" />
        </span>
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => act.onOpen(row.key)} className="min-w-0 text-left">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm leading-tight font-semibold text-ink">{row.name}</span>
            {row.dilution < 100 && <span className="shrink-0 text-xs text-muted tabular-nums">{F.pct(row.dilution)}</span>}
            {row.flag && <span className="shrink-0 rounded-full bg-warn/15 px-1.5 text-2xs font-semibold text-warn-ink">{row.flag === 'strong' ? l.lTooStrong : l.lTooWeak}</span>}
          </span>
          <span className={cx('hidden truncate text-xs @lg:block', short ? 'text-warn-ink' : 'text-muted')}>{short ? fill(l.lShort, { g: F.num(row.stock!, 2) }) : sub}</span>
        </button>
        <AmountBar row={row} scale={scale} locked={locked} act={act} l={l} F={F} step={decimals === 2 ? 0.01 : 0.005} />
        <span className="relative @max-lg:col-start-3 @max-lg:row-span-2 @max-lg:row-start-1">
          <Input
            ref={input}
            id={`lab-g-${row.key}`}
            type="text"
            inputMode="decimal"
            value={row.text}
            placeholder="0"
            disabled={locked}
            aria-label={`${L.colGrams}: ${row.name}`}
            aria-invalid={Boolean(row.error) || bad || undefined}
            aria-describedby={row.error || status === 'over' || status === 'warn' ? note : undefined}
            className="pr-6.5! pl-2! text-right text-md! font-semibold tabular-nums pointer-coarse:h-11!"
            onChange={(event) => {
              act.onStart(row.key);
              act.onType(row.key, event.target.value);
            }}
            onBlur={() => act.onBlur(row.key)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                /* Enter gaat naar de volgende regel, zoals in een werkblad. */
                const all = [...document.querySelectorAll<HTMLInputElement>('[id^="lab-g-"]')];
                const next = all[all.indexOf(event.currentTarget) + 1];
                if (next) {
                  next.focus();
                  next.select();
                } else event.currentTarget.blur();
              } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                act.onStart(row.key);
                act.onSlide(row.key, Math.max(0, Number((row.grams + (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 0.1 : 0.01)).toFixed(3))));
              }
            }}
          />
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted" aria-hidden="true">
            g
          </span>
        </span>
        <span className="hidden text-right text-sm text-muted tabular-nums @2xl:block">{row.grams && !row.off ? F.pct(row.share, 1) : ''}</span>
        <button
          type="button"
          onClick={() => act.onOpen(row.key)}
          aria-expanded={open}
          aria-label={fill(l.lAbout, { name: row.name })}
          className="grid h-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink pointer-coarse:h-11 @max-lg:col-start-4 @max-lg:row-span-2 @max-lg:row-start-1"
        >
          <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </div>

      {(row.error || status === 'over' || status === 'warn') && (
        <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-xs font-medium @lg:pl-14', row.error || bad ? 'text-danger' : 'text-warn-ink')}>
          <span id={note} className="inline-flex items-start gap-1.5">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {row.error ??
              (row.ifra!.limit === 0
                ? l.lBanned
                : bad
                  ? fill(l.lOver, { max: F.num(row.maxGrams ?? 0, decimals), limit: F.num(row.ifra!.limit!, 2) })
                  : fill(l.lNear, { now: F.num(row.ifra!.now, 2), limit: F.num(row.ifra!.limit!, 2) }))}
          </span>
          {bad && !row.error && !locked && row.maxGrams !== null && (
            <Button size="sm" onClick={() => act.onLower(row.key)} className="pointer-coarse:h-11">
              {l.lLower}
            </Button>
          )}
        </div>
      )}

      {!row.tier && !row.solvent && !locked && (
        <div className="flex flex-wrap items-center gap-2 pb-2 text-sm text-muted @lg:pl-14">
          {l.lWhichLayer}
          <TierChips names={names} label={`${l.lWhichLayer} ${row.name}`} onPick={(tier) => act.onLayer(row.key, tier)} />
        </div>
      )}

      {open && <Details row={row} locked={locked} animate={!was} short={short} act={act} l={l} L={L} F={F} decimals={decimals} />}
    </li>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted">{label}</dt>
      <dd className="m-0 font-medium text-ink tabular-nums">{children}</dd>
    </div>
  );
}

function Details({ row, locked, animate, short, act, l, L, F, decimals }: { row: RowView; locked: boolean; animate: boolean; short: boolean; act: RowActions; l: LText; L: Record<string, string>; F: Fmt; decimals: number }) {
  const names = tierNames(L);
  const chip = (label: string, run: () => void, extra: { pressed?: boolean; disabled?: boolean; danger?: boolean } = {}) => (
    <button
      type="button"
      onClick={run}
      disabled={extra.disabled}
      aria-pressed={extra.pressed}
      className={cx(chipClass(Boolean(extra.pressed)), 'bg-solid pointer-coarse:h-11 pointer-coarse:px-4 disabled:opacity-40', extra.danger && 'text-danger!', extra.pressed && 'bg-ink! text-app!')}
    >
      {label}
    </button>
  );
  const limit = row.ifra?.limit;
  return (
    <div className={cx('mt-0.5 mb-3 grid gap-3 rounded-card bg-fill p-3.5 text-sm', animate && 'animate-pop-in')}>
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1">
        {row.odor && <Fact label={l.lSmells}>{row.odor}</Fact>}
        <Fact label={l.lStock}>
          <span className={cx(short && 'text-warn-ink')}>{row.stock === null ? l.lNotKept : row.stock > 0 ? `${F.num(row.stock, 2)} g` : l.lNoneLeft}</span>
        </Fact>
        {row.ifra && (
          <Fact label={l.lLimit}>
            {limit != null && row.maxGrams !== null ? (
              fill(l.lLimitMax, { pct: F.num(limit, 2), g: F.num(row.maxGrams, decimals) })
            ) : row.ifra.status === 'unknown' ? (
              <Link href={row.limitHref}>{l.lLimitUnknown}</Link>
            ) : (
              l.lLimitNone
            )}
          </Fact>
        )}
        {row.dilution < 100 && <Fact label={l.lDiluted}>{fill(l.lDilutedPure, { pct: F.num(row.dilution, 2), g: F.num(row.pure, 3) })}</Fact>}
        {row.strength !== null && (
          <Fact label={l.lStrength}>
            <StrengthBars level={row.strength} title={`${row.strength}/4`} />
          </Fact>
        )}
        {row.typical && <Fact label={l.lTypical}>{`${F.num(row.typical[0], 2)}–${F.pct(row.typical[1], 2)}`}</Fact>}
      </dl>
      {row.ownTier && row.tier !== row.ownTier && !row.solvent && <p className="m-0 text-muted">{fill(l.lOdd, { layer: names[row.ownTier].toLowerCase() })}</p>}
      {!locked && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-2">
              <span className="w-18">
                <Input
                  id={`lab-p-${row.key}`}
                  type="text"
                  inputMode="decimal"
                  value={row.shareText}
                  placeholder="0"
                  disabled={row.off}
                  aria-label={`${L.labPct}: ${row.name}`}
                  aria-invalid={Boolean(row.pctError) || undefined}
                  className="h-8! bg-solid! text-right tabular-nums pointer-coarse:h-11!"
                  onChange={(event) => act.onPct(row.key, event.target.value)}
                  onBlur={() => act.onPctDone(row.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') act.onPctDone(row.key);
                  }}
                />
              </span>
              <span className="text-muted">{l.lPctOf}</span>
            </span>
            {chip(l.lLess, () => act.onNudge(row.key, { factor: 0.9 }), { disabled: !row.grams })}
            {chip(l.lMoreAmount, () => act.onNudge(row.key, { factor: 1.1 }), { disabled: !row.grams })}
            {chip(l.lDrop, () => act.onNudge(row.key, { delta: row.dropG }))}
            {chip(F.signed(0.1, 'g', 1), () => act.onNudge(row.key, { delta: 0.1 }))}
            {chip(F.signed(0.5, 'g', 1), () => act.onNudge(row.key, { delta: 0.5 }))}
          </div>
          {row.pctError && (
            <p role="alert" className="m-0 text-xs text-danger">
              {row.pctError}
            </p>
          )}
          {!row.solvent && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex flex-wrap items-center gap-2 text-muted">
                {l.lLayer}
                <TierChips solid value={row.tier} names={names} label={l.lLayer} onPick={(tier) => act.onLayer(row.key, tier)} />
              </span>
              <span className="inline-flex flex-wrap items-center gap-1.5 text-muted">
                <span className="mr-0.5">{l.lWhenSmell}</span>
                {chip(l.lFlagStrong, () => act.onFlag(row.key, row.flag === 'strong' ? null : 'strong'), { pressed: row.flag === 'strong' })}
                {chip(l.lFlagWeak, () => act.onFlag(row.key, row.flag === 'weak' ? null : 'weak'), { pressed: row.flag === 'weak' })}
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {chip(l.lSwapFor, () => act.onSwap(row.key))}
            {chip(row.off ? l.lPutIn : l.lLeaveOut, () => act.onOff(row.key))}
            {row.canDilute && chip(l.lDilute, () => act.onDilute(row.key))}
            {chip(l.lRemove, () => act.onRemove(row.key), { danger: true })}
            <Link href={row.href} className="ml-1 text-sm">
              {l.lOpenMat}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

/** Een geur die je wilt gebruiken maar nog niet hebt. */
export function MissingRow({ scent, locked, onRemove, l }: { scent: ChosenScent; locked: boolean; onRemove: () => void; l: LText }) {
  return (
    <li className="flex items-center gap-3 py-1 @lg:py-1.5">
      <span data-drag={locked ? undefined : scent.key} data-photo={scent.photo ? photoSrc(scent.photo) : undefined} className={cx('shrink-0 touch-manipulation select-none', !locked && 'cursor-grab')}>
        <ScentThumb photo={scent.photo} className="size-11! rounded-control! opacity-60 grayscale-[40%]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{scent.name}</span>
        <span className={cx('truncate text-xs text-muted', locked ? 'block' : 'hidden @lg:block')}>{l.lMissing}</span>
        {!locked && (
          <Link href={scent.href!} className="block truncate text-xs @lg:hidden pointer-coarse:pb-2">
            {l.lAddOwn}
          </Link>
        )}
      </span>
      {!locked && (
        <>
          <Link href={scent.href!} className="hidden shrink-0 text-sm font-medium @lg:block pointer-coarse:py-3">
            {l.lAddOwn}
          </Link>
          <button type="button" onClick={onRemove} aria-label={`${l.lRemove}: ${scent.name}`} title={l.lRemove} className="grid size-8 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink pointer-coarse:size-11">
            <X className="size-4" aria-hidden="true" />
          </button>
        </>
      )}
    </li>
  );
}
