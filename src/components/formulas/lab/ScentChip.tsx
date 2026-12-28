'use client';

import { cx } from '@/components/ui';
import { shortScent, type ChosenScent } from '@/lib/formulas/scentChoice';
import { fill, type LText } from '@/lib/i18n/wp/m';
import type { Tier } from '@/lib/types/materials';
import { ScentMenu } from './ScentMenu';

/** Een gekozen geur: alleen zijn naam. Sleep hem naar een andere laag, of open het menu. Foto's horen bij het kiezen, niet hier. */
export function ScentChip({ scent, drag, locked = false, small = false, onMove, onRemove, l, L }: { scent: ChosenScent; /** De sleutel waarmee hij sleept; een oplosmiddel sleept niet. */ drag: string; locked?: boolean; /** In een smal bakje op de telefoon: kleiner, en de naam mag over twee regels. */ small?: boolean; onMove: (tier: Tier) => void; onRemove: () => void; l: LText; L: Record<string, string> }) {
  const look = cx('flex min-h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full bg-fill px-3 py-1 text-left text-sm leading-tight pointer-coarse:min-h-11', scent.owned ? 'text-ink' : 'text-muted', small && 'max-sm:w-full max-sm:rounded-control max-sm:px-2 max-sm:text-xs');
  const face = (
    <>
      <span className={small ? 'line-clamp-2 min-w-0 sm:line-clamp-1' : 'truncate'} title={scent.name}>
        {shortScent(scent.name)}
      </span>
      {!scent.owned && <span className="shrink-0 text-xs">{l.lNotYoursShort}</span>}
    </>
  );
  if (locked) return <span className={look}>{face}</span>;
  return (
    <ScentMenu
      scent={scent}
      onMove={onMove}
      onRemove={onRemove}
      l={l}
      L={L}
      trigger={
        <button
          type="button"
          aria-label={fill(l.lMoveOr, { name: scent.name })}
          data-drag={scent.solvent ? undefined : drag}
          data-label={shortScent(scent.name)}
          className={cx('press touch-manipulation transition-colors select-none hover:bg-line', look, !scent.solvent && 'cursor-grab')}
        />
      }
    >
      {face}
    </ScentMenu>
  );
}
