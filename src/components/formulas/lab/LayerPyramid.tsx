import { ArrowDown, ArrowUp, Check, Plus } from 'lucide-react';
import { TIER_BG_CLS, TIER_TEXT_CLS } from '@/components/formulas/MaterialOrgan';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { LAYER_TARGET, layerOver, layerState, type LayerState } from '@/lib/formulas/layers';
import { photoLabel, type MotifKey } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';
import { fill, kText } from '@/lib/i18n/wp/k';
import { cx } from '@/components/ui';

export interface LayerNote {
  key: string;
  name: string;
  /** Aandeel in de piramide, in procent; null zolang er niets gewogen is of de regel gedempt is. */
  share: number | null;
  /** Wat er op de weegschaal staat, leesbaar ("0,5 g"); null zolang er niets gewogen is. */
  amount: string | null;
  photo: MotifKey | null;
}

const TIERS: Tier[] = ['top', 'heart', 'base'];
/* Waar elke plak van de driehoek begint en eindigt, van 0 (punt) tot 1 (voet). */
const EDGE: Record<Tier, readonly [number, number]> = { top: [0, 1 / 3], heart: [1 / 3, 2 / 3], base: [2 / 3, 1] };
/* De driehoek laat links en rechts ruimte voor wat er te veel is. */
const HALF = 40;
const BULGE = 50 - HALF;
const STEP: Record<Tier, string> = { top: 'sm:w-3/5', heart: 'sm:w-4/5', base: '' };
const SOFT: Record<Tier, string> = { top: 'bg-tier-top/15', heart: 'bg-tier-heart/15', base: 'bg-tier-base/15' };
const HATCH = 'bg-[repeating-linear-gradient(135deg,currentColor_0_2px,transparent_2px_6px)]';
const ICON = { low: ArrowDown, justLow: ArrowDown, good: Check, justHigh: ArrowUp, high: ArrowUp } as const;
const TONE: Record<LayerState, string> = { low: 'text-warn-ink', justLow: 'text-muted', good: 'text-success-ink', justHigh: 'text-muted', high: 'text-warn-ink' };

const pctText = (share: number | null) => (share === null ? '–' : share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`);

/** Eén plak van de driehoek; `extra` schuift de schuine zijden naar buiten. */
const slice = (tier: Tier, extra = 0) => {
  const [from, to] = EDGE[tier].map((edge) => HALF * edge + extra);
  return `polygon(${50 - from}% 0, ${50 + from}% 0, ${50 + to}% 100%, ${50 - to}% 100%)`;
};

/** "Boven richtlijn 30–45%": wat het aandeel van een laag betekent. Staat bij de piramide en boven elke laag in de tabel. */
export function LayerVerdict({ tier, share, nl }: { tier: Tier; share: number | null; nl: boolean }) {
  const k = kText(nl);
  const [min, max] = LAYER_TARGET[tier];
  if (share === null) return <span className="text-xs text-muted tabular-nums">{fill(k.kLayerAim, { min, max })}</span>;
  const state = layerState(tier, share);
  const Icon = ICON[state];
  return (
    <span className={cx('inline-flex items-baseline gap-1 text-xs font-medium tabular-nums', TONE[state])}>
      <Icon className="size-3 shrink-0 self-center" aria-hidden="true" />
      {fill({ low: k.kLayerLow, justLow: k.kLayerJustLow, good: k.kLayerGood, justHigh: k.kLayerJustHigh, high: k.kLayerHigh }[state], { min, max })}
    </span>
  );
}

/** De geurpiramide van je formule: als driehoek of als foto's, met per laag hoeveel erin zit en hoeveel gebruikelijk is. */
export default function LayerPyramid({
  view,
  notes,
  shares,
  labels,
  onFocusRow,
  onAdd,
  nl,
}: {
  view: 'pyramid' | 'photos';
  notes: Record<Tier, LayerNote[]>;
  shares: Record<Tier, number> | null;
  labels: Record<Tier, string>;
  onFocusRow: (key: string) => void;
  /** Ontbreekt op een vergrendelde versie: dan kun je kijken, niet toevoegen. */
  onAdd?: (tier: Tier) => void;
  nl: boolean;
}) {
  const k = kText(nl);

  /* Tussen de twee streepjes ligt de richtlijn, de gekleurde balk is wat er nu in zit. */
  const meter = (tier: Tier) => {
    const [min, max] = LAYER_TARGET[tier];
    return (
      <span className="relative block h-3 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        <span className="absolute inset-y-0 border-x-2 border-ink/65 bg-ink/15" style={{ left: `${min}%`, width: `${max - min}%` }} />
        <span
          className={cx('absolute inset-x-0 top-1 bottom-1 origin-left transition-transform duration-200 motion-reduce:transition-none', TIER_BG_CLS[tier])}
          style={{ transform: `scaleX(${(shares?.[tier] ?? 0) / 100})` }}
        />
      </span>
    );
  };

  const head = (tier: Tier) => (
    <>
      <h3 className={cx('m-0 text-sm font-semibold', TIER_TEXT_CLS[tier])}>{labels[tier]}</h3>
      <span className="text-sm font-semibold text-ink tabular-nums">{pctText(shares?.[tier] ?? null)}</span>
      <LayerVerdict tier={tier} share={shares?.[tier] ?? null} nl={nl} />
    </>
  );

  const tileName = (note: LayerNote) =>
    [note.name, note.photo && fill(k.kLayerSmells, { scent: photoLabel(note.photo, nl) }), note.share === null ? k.kLayerUnweighed : pctText(note.share), note.amount].filter(Boolean).join(', ');

  return (
    <section aria-label={k.kLayerTitle} className="border-b border-line px-3.5 py-4 sm:px-4">
      {view === 'pyramid' ? (
        <div className="grid auto-rows-fr grid-cols-[minmax(104px,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1">
          {TIERS.map((tier) => {
            const share = shares?.[tier] ?? 0;
            const over = layerOver(tier, share);
            return (
              <div key={tier} className="contents">
                <div className="relative min-h-16" aria-hidden="true">
                  {/* Te veel: de laag puilt gestreept buiten de driehoek, breder naarmate het meer is. */}
                  {over > 0 && (
                    <span
                      data-over={tier}
                      className={cx('absolute inset-0', HATCH, TIER_TEXT_CLS[tier])}
                      style={{ clipPath: slice(tier, BULGE * (0.35 + 0.65 * over)) }}
                    />
                  )}
                  <span className="absolute inset-0 bg-solid" style={{ clipPath: slice(tier) }}>
                    <span className={cx('absolute inset-0', SOFT[tier])} />
                    {/* Vol zodra de laag haar ondergrens haalt. */}
                    <span
                      className={cx('absolute inset-0 origin-bottom transition-transform duration-300 motion-reduce:transition-none', TIER_BG_CLS[tier])}
                      style={{ transform: `scaleY(${Math.min(1, share / LAYER_TARGET[tier][0])})` }}
                    />
                  </span>
                </div>
                <div className="flex min-w-0 flex-col justify-center gap-1.5 py-1.5">
                  <div className="flex flex-wrap items-baseline gap-x-2">{head(tier)}</div>
                  {meter(tier)}
                  <p className="m-0 truncate text-xs text-muted">{notes[tier].length ? notes[tier].map((note) => note.name).join(', ') : k.kLayerEmpty}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          {TIERS.map((tier) => (
            <div key={tier} className={cx('w-full rounded-card p-3', SOFT[tier], STEP[tier])}>
              <div className="mb-1.5 flex flex-wrap items-baseline justify-center gap-x-2">{head(tier)}</div>
              {meter(tier)}
              <ul className="m-0 mt-3 flex list-none flex-wrap justify-center gap-x-2 gap-y-3 p-0">
                {notes[tier].map((note) => (
                  <li key={note.key} className="w-21">
                    <button type="button" title={note.name} aria-label={tileName(note)} onClick={() => onFocusRow(note.key)} className="press block w-full rounded-sm text-center">
                      <ScentThumb photo={note.photo} className={cx('mx-auto size-16! rounded-control!', note.share === null && 'opacity-50')} />
                      <span className="mt-1 line-clamp-2 text-xs leading-tight font-medium text-ink">{note.name.replace(/\s*\(.*\)$/, '')}</span>
                      {note.photo && <span className="block truncate text-2xs text-muted first-letter:uppercase">{photoLabel(note.photo, nl)}</span>}
                      <span className="block text-2xs text-ink tabular-nums">{note.share === null ? k.kLayerUnweighed : [pctText(note.share), note.amount].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
                {onAdd && (
                  <li className="w-21">
                    <button
                      type="button"
                      onClick={() => onAdd(tier)}
                      aria-label={fill(k.kLayerAdd, { layer: labels[tier] })}
                      className="press mx-auto grid size-16 place-items-center rounded-control border border-dashed border-ink/50 text-muted hover:text-accent-ink"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                )}
                {!onAdd && !notes[tier].length && <li className="text-xs text-muted">{k.kLayerEmpty}</li>}
              </ul>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-5 border-x-2 border-ink/65 bg-ink/15" />
          {k.kLayerKeyGuide}
        </span>
        {view === 'pyramid' && (
          <span className="inline-flex items-center gap-1.5">
            <span className={cx('h-3 w-5', HATCH)} />
            {k.kLayerKeyOver}
          </span>
        )}
      </div>
      <p className="m-0 mt-1.5 text-xs text-muted">{k.kLayerNote}</p>
    </section>
  );
}
