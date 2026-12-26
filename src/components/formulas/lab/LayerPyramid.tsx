import { ArrowDown, ArrowUp, Check, Plus } from 'lucide-react';
import { TIER_BG_CLS, TIER_TEXT_CLS } from '@/components/formulas/MaterialOrgan';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { LAYER_TARGET, layerState, type LayerState } from '@/lib/formulas/layers';
import type { MotifKey } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';
import { fill, kText } from '@/lib/i18n/wp/k';
import { cx } from '@/components/ui';

export interface LayerNote {
  key: string;
  name: string;
  /** Aandeel in de piramide, in procent; null zolang er niets gewogen is of de regel gedempt is. */
  share: number | null;
  photo: MotifKey | null;
}

const TIERS: Tier[] = ['top', 'heart', 'base'];
/* Drie plakken van één driehoek; samen lopen de schuine zijden door. */
const SLICE: Record<Tier, string> = {
  top: 'polygon(50% 0, 66.67% 100%, 33.33% 100%)',
  heart: 'polygon(33.33% 0, 66.67% 0, 83.33% 100%, 16.67% 100%)',
  base: 'polygon(16.67% 0, 83.33% 0, 100% 100%, 0 100%)',
};
const STEP: Record<Tier, string> = { top: 'w-3/5 sm:w-1/2', heart: 'w-4/5 sm:w-3/4', base: 'w-full' };
const SOFT: Record<Tier, string> = { top: 'bg-tier-top/15', heart: 'bg-tier-heart/15', base: 'bg-tier-base/15' };
const ICON = { low: ArrowDown, good: Check, high: ArrowUp } as const;
const TONE: Record<LayerState, string> = { low: 'text-warn-ink', good: 'text-success-ink', high: 'text-warn-ink' };

const pctText = (share: number | null) => (share === null ? '–' : share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`);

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
  onAdd: (tier: Tier) => void;
  nl: boolean;
}) {
  const k = kText(nl);

  const status = (tier: Tier) => {
    if (!shares) return null;
    const state = layerState(tier, shares[tier]);
    const Icon = ICON[state];
    return (
      <span className={cx('inline-flex items-center gap-0.5 text-2xs font-medium whitespace-nowrap', TONE[state])}>
        <Icon className="size-3" aria-hidden="true" />
        {{ low: k.kLayerLow, good: k.kLayerGood, high: k.kLayerHigh }[state]}
      </span>
    );
  };

  /* De donkere zone is wat gebruikelijk is, de gekleurde balk wat er nu in zit. */
  const meter = (tier: Tier) => {
    const [min, max] = LAYER_TARGET[tier];
    return (
      <span className="relative block h-2 overflow-hidden rounded-full bg-fill" aria-hidden="true">
        <span className="absolute inset-y-0 bg-ink/20" style={{ left: `${min}%`, width: `${max - min}%` }} />
        <span
          className={cx('absolute inset-y-0.5 left-0 w-full origin-left rounded-full transition-transform duration-200', TIER_BG_CLS[tier])}
          style={{ transform: `scaleX(${(shares?.[tier] ?? 0) / 100})` }}
        />
      </span>
    );
  };

  const target = (tier: Tier) => fill(k.kLayerAim, { min: LAYER_TARGET[tier][0], max: LAYER_TARGET[tier][1] });
  const head = (tier: Tier) => (
    <>
      <span className={cx('text-sm font-semibold', TIER_TEXT_CLS[tier])}>{labels[tier]}</span>
      <span className="text-sm font-semibold text-ink tabular-nums">{pctText(shares?.[tier] ?? null)}</span>
      <span className="text-2xs text-muted tabular-nums">{target(tier)}</span>
      {status(tier)}
    </>
  );

  return (
    <section aria-label={k.kLayerTitle} className="border-b border-line px-3.5 py-4 sm:px-4">
      {view === 'pyramid' ? (
        <div className="grid auto-rows-fr grid-cols-[minmax(96px,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1">
          {TIERS.map((tier) => (
            <div key={tier} className="contents">
              <div className={cx('relative min-h-18', SOFT[tier])} style={{ clipPath: SLICE[tier] }} aria-hidden="true">
                {/* Vol zodra de laag haar ondergrens haalt. */}
                <span
                  className={cx('absolute inset-0 origin-bottom transition-transform duration-300', TIER_BG_CLS[tier])}
                  style={{ transform: `scaleY(${Math.min(1, (shares?.[tier] ?? 0) / LAYER_TARGET[tier][0])})` }}
                />
              </div>
              <div className="flex min-w-0 flex-col justify-center gap-1.5 py-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">{head(tier)}</div>
                {meter(tier)}
                <p className="m-0 truncate text-xs text-muted">{notes[tier].length ? notes[tier].map((note) => note.name).join(', ') : k.kLayerEmpty}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          {TIERS.map((tier) => (
            <div key={tier} className={cx('rounded-card p-3', SOFT[tier], STEP[tier])}>
              <div className="mb-1.5 flex flex-wrap items-baseline justify-center gap-x-2">{head(tier)}</div>
              {meter(tier)}
              <ul className="m-0 mt-3 flex list-none flex-wrap justify-center gap-x-2 gap-y-3 p-0">
                {notes[tier].map((note) => (
                  <li key={note.key} className="w-19">
                    <button type="button" title={note.name} onClick={() => onFocusRow(note.key)} className="press block w-full rounded-sm text-center">
                      <ScentThumb photo={note.photo} className={cx('mx-auto size-16! rounded-control!', note.share === null && 'opacity-50')} />
                      <span className="mt-1 line-clamp-2 text-2xs leading-tight font-medium text-ink">{note.name.replace(/\s*\(.*\)$/, '')}</span>
                      <span className="block text-2xs text-muted tabular-nums">{pctText(note.share)}</span>
                    </button>
                  </li>
                ))}
                <li className="w-19">
                  <button
                    type="button"
                    onClick={() => onAdd(tier)}
                    aria-label={fill(k.kLayerAdd, { layer: labels[tier] })}
                    className="press mx-auto grid size-16 place-items-center rounded-control border border-dashed border-ink/25 text-muted hover:text-accent-ink"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="m-0 mt-3 text-2xs text-muted">{k.kLayerNote}</p>
    </section>
  );
}
