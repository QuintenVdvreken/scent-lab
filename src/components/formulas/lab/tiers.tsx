import type { ReactNode } from 'react';
import type { LText } from '@/lib/i18n/wp/m';
import type { Tier } from '@/lib/types/materials';
import { cx } from '@/components/ui';

export const TIER_TEXT_CLS: Record<Tier, string> = { top: 'text-tier-top', heart: 'text-tier-heart', base: 'text-tier-base' };
export const TIER_BG_CLS: Record<Tier, string> = { top: 'bg-tier-top', heart: 'bg-tier-heart', base: 'bg-tier-base' };
export const TIER_SOFT_CLS: Record<Tier, string> = { top: 'bg-tier-top/10', heart: 'bg-tier-heart/10', base: 'bg-tier-base/10' };
/** Zolang je een geur boven de laag houdt. */
export const TIER_OVER_CLS: Record<Tier, string> = { top: 'data-over:bg-tier-top/25', heart: 'data-over:bg-tier-heart/25', base: 'data-over:bg-tier-base/25' };
export const TIER_RING_CLS: Record<Tier, string> = { top: 'ring-tier-top', heart: 'ring-tier-heart', base: 'ring-tier-base' };

export const tierNames = (L: Record<string, string>): Record<Tier, string> => ({ top: L.noteTop, heart: L.noteHeart, base: L.noteBase });
export const tierWhen = (l: LText): Record<Tier, string> => ({ top: l.lWhenTop, heart: l.lWhenHeart, base: l.lWhenBase });

/** Vier balkjes voor geursterkte. */
export function StrengthBars({ level, title }: { level: number; title?: string }) {
  return (
    <span className="inline-flex items-end gap-0.5 align-middle" title={title} role={title ? 'img' : undefined} aria-label={title}>
      {[1, 2, 3, 4].map((step) => (
        <span key={step} className={cx('w-0.5 rounded-full', step <= level ? 'bg-ink/70' : 'bg-line')} style={{ height: 3 + step * 2 }} />
      ))}
    </span>
  );
}

/** Een van de drie lagen kiezen, als knopjes in de kleur van de laag. */
export function TierChips({ value, onPick, names, label, solid = false }: { value?: Tier | null; onPick: (tier: Tier) => void; names: Record<Tier, string>; label: string; /** Op een grijs vlak: dan zijn de knopjes wit, zodat de kleur leesbaar blijft. */ solid?: boolean }): ReactNode {
  return (
    <span role="group" aria-label={label} className="inline-flex flex-wrap gap-1.5">
      {(['top', 'heart', 'base'] as const).map((tier) => (
        <button
          key={tier}
          type="button"
          aria-pressed={value === undefined ? undefined : value === tier}
          onClick={() => onPick(tier)}
          className={cx('press h-8 rounded-full px-3 text-sm font-medium pointer-coarse:h-11 pointer-coarse:px-4', value === tier ? cx(TIER_BG_CLS[tier], 'text-solid') : cx(solid ? 'bg-solid' : 'bg-fill', TIER_TEXT_CLS[tier]))}
        >
          {names[tier]}
        </button>
      ))}
    </span>
  );
}
