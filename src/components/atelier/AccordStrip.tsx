import { cx } from '@/components/ui';

export interface AccordShare {
  top: number;
  heart: number;
  base: number;
}

/** Zet grammen per laag om in een verhouding (oplosmiddelen en noten zonder laag tellen niet mee). */
export function accordShare(lines: { grams: number; position: string | null | undefined }[]): AccordShare {
  const share = { top: 0, heart: 0, base: 0 };
  for (const line of lines) {
    if (line.position === 'top' || line.position === 'heart' || line.position === 'base') share[line.position] += Math.max(0, line.grams);
  }
  return share;
}

/**
 * Het kenmerk van een formule in één oogopslag: hoeveel top, hart en basis erin zit.
 * Een lege formule toont een rustige grijze lijn.
 */
export function AccordStrip({ share, className, label }: { share: AccordShare; className?: string; label?: string }) {
  const total = share.top + share.heart + share.base;
  /* Only used for the label when there is a total. */
  const pct = (value: number) => Math.round((value / total) * 100);
  const parts = (
    [
      ['top', share.top, 'bg-tier-top'],
      ['heart', share.heart, 'bg-tier-heart'],
      ['base', share.base, 'bg-tier-base'],
    ] as const
  ).filter(([, value]) => value > 0);
  return (
    <div
      role="img"
      aria-label={label ?? (total ? `Top ${pct(share.top)}%, hart ${pct(share.heart)}%, basis ${pct(share.base)}%` : 'Nog geen noten')}
      className={cx('flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full', !total && 'bg-fill', className)}
    >
      {parts.map(([key, value, color]) => (
        <span key={key} className={cx('h-full rounded-full', color)} style={{ flexGrow: value, flexBasis: 0 }} />
      ))}
    </div>
  );
}
