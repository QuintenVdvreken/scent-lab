'use client';

import type { ReactElement, ReactNode } from 'react';
import Link from 'next/link';
import { Menu } from '@base-ui/react/menu';
import { Plus, Trash2 } from 'lucide-react';
import { fill, type LText } from '@/lib/i18n/wp/m';
import { TIERS, type ChosenScent } from '@/lib/formulas/scentChoice';
import type { Tier } from '@/lib/types/materials';
import { cx } from '@/components/ui';
import { TIER_BG_CLS, tierNames } from './tiers';

const ITEM = 'flex min-h-9 w-full cursor-default items-center gap-2.5 rounded-control px-2.5 text-left text-sm text-ink no-underline outline-none select-none data-highlighted:bg-fill hover:no-underline pointer-coarse:min-h-11';

/** Het menu van een gekozen geur: naar een andere laag, toevoegen aan je collectie of verwijderen. Alles wat slepen kan, kan ook hier. */
export function ScentMenu({ scent, trigger, children, onMove, onRemove, l, L }: { scent: ChosenScent; trigger: ReactElement; children: ReactNode; onMove: (tier: Tier) => void; onRemove: () => void; l: LText; L: Record<string, string> }) {
  const names = tierNames(L);
  return (
    <Menu.Root>
      <Menu.Trigger render={trigger}>{children}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} collisionPadding={8} className="z-[80]">
          <Menu.Popup className="card popover min-w-52 rounded-card p-1.5 shadow-lift outline-none">
            <p className="m-0 max-w-64 truncate px-2.5 pt-1 pb-1.5 text-xs text-muted">{scent.name}</p>
            {!scent.solvent &&
              TIERS.filter((tier) => tier !== scent.tier).map((tier) => (
                <Menu.Item key={tier} className={ITEM} onClick={() => onMove(tier)}>
                  <span className={cx('size-2.5 rounded-full', TIER_BG_CLS[tier])} aria-hidden="true" />
                  {fill(l.lMoveTo, { layer: names[tier] })}
                </Menu.Item>
              ))}
            {scent.href && (
              <Menu.Item className={ITEM} render={<Link href={scent.href} />}>
                <Plus className="size-4 text-muted" aria-hidden="true" />
                {l.lAddOwn}
              </Menu.Item>
            )}
            <Menu.Item className={cx(ITEM, 'text-danger')} onClick={onRemove}>
              <Trash2 className="size-4" aria-hidden="true" />
              {l.lRemove}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
