'use client';

import { useRef, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { TIERS, type ChosenScent } from '@/lib/formulas/scentChoice';
import { fill, type LText } from '@/lib/i18n/wp/m';
import type { Tier } from '@/lib/types/materials';
import type { Fmt } from '@/lib/utils/format';
import { cx } from '@/components/ui';
import { LabRow, MissingRow, type RowActions, type RowView } from './LabRow';
import { TIER_BG_CLS, TIER_OVER_CLS, TIER_TEXT_CLS, tierNames, tierWhen } from './tiers';
import { useScentDrag } from './useScentDrag';

/** Je formule: één regel per geur, in de laag waar je hem zette. Sleep de foto om van laag te wisselen. */
export function LabBench({
  rows,
  missing,
  scale,
  openKey,
  lit,
  locked,
  act,
  onMove,
  onRemoveMissing,
  onAdd,
  l,
  L,
  F,
  decimals,
}: {
  rows: RowView[];
  missing: ChosenScent[];
  /** Gram waarbij een balk vol is. */
  scale: number;
  openKey: string | null;
  lit: ReadonlySet<string>;
  locked: boolean;
  act: RowActions;
  onMove: (key: string, tier: Tier) => void;
  onRemoveMissing: (key: string) => void;
  onAdd: (tier: Tier) => void;
  l: LText;
  L: Record<string, string>;
  F: Fmt;
  decimals: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  useScentDrag(root, onMove, { enabled: !locked });
  const names = tierNames(L);
  const when = tierWhen(l);

  const group = (key: string, title: string, sub: string, list: RowView[], tier?: Tier): ReactNode => {
    const wanted = tier ? missing.filter((scent) => scent.tier === tier) : [];
    const empty = !list.length && !wanted.length;
    if (empty && (!tier || locked)) return null;
    return (
      <section key={key} data-zone={tier} aria-label={title} className={cx('border-t border-line px-3 py-1.5 @lg:py-2 transition-colors sm:px-5', tier && TIER_OVER_CLS[tier])}>
        <div className="flex min-h-9 items-center gap-2">
          {tier && <span className={cx('size-2 rounded-full', TIER_BG_CLS[tier])} aria-hidden="true" />}
          <h3 className={cx('m-0 text-sm font-semibold', tier ? TIER_TEXT_CLS[tier] : 'text-muted')}>{title}</h3>
          <span className="min-w-0 flex-1 truncate text-xs text-muted">{sub}</span>
          {tier && !locked && !empty && (
            <button type="button" onClick={() => onAdd(tier)} aria-label={fill(l.lAddTo, { layer: names[tier] })} title={fill(l.lAddTo, { layer: names[tier] })} className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink pointer-coarse:-my-1 pointer-coarse:size-11">
              <Plus className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {empty ? (
          <button type="button" onClick={() => onAdd(tier!)} className="press mb-1.5 flex min-h-11 w-full items-center gap-2 rounded-control border border-dashed border-line px-3 text-left text-sm text-muted hover:text-ink">
            <Plus className="size-4" aria-hidden="true" />
            {fill(l.lAddFirst, { layer: names[tier!] })}
          </button>
        ) : (
          <ul className="m-0 list-none p-0">
            {list.map((row) => (
              <LabRow key={row.key} row={row} scale={scale} open={openKey === row.key} locked={locked} lit={lit.has(row.key)} act={act} l={l} L={L} F={F} decimals={decimals} />
            ))}
            {wanted.map((scent) => (
              <MissingRow key={scent.key} scent={scent} locked={locked} onRemove={() => onRemoveMissing(scent.key)} l={l} />
            ))}
          </ul>
        )}
      </section>
    );
  };

  return (
    <div ref={root} className="@container">
      {TIERS.map((tier) => group(tier, names[tier], when[tier], rows.filter((row) => row.tier === tier), tier))}
      {group('none', l.lNoLayer, l.lNoLayerHint, rows.filter((row) => !row.tier && !row.solvent))}
      {group('solvent', l.lSolvent, l.lSolventHint, rows.filter((row) => row.solvent))}
    </div>
  );
}
