import { cx } from '@/components/ui';

/**
 * Het merkteken: een paars vlak met een beker erin. Eén effen kleur, zodat hij op elke
 * achtergrond hetzelfde leest en niet afhankelijk is van een gradient-definitie.
 */
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="Scent Lab" className={cx('shrink-0', className)}>
      <rect width="32" height="32" rx="9" fill="#7C3AED" />
      <path
        d="M10.5 9h11v2.2l-1.6 2.6v8.4a2.2 2.2 0 0 1-2.2 2.2h-3.4a2.2 2.2 0 0 1-2.2-2.2v-8.4L10.5 11.2Z"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M11.2 16.5h9.6v5.1a1.5 1.5 0 0 1-1.5 1.5h-6.6a1.5 1.5 0 0 1-1.5-1.5Z" fill="#fff" fillOpacity="0.32" />
    </svg>
  );
}

export function Logo({ size = 24, className, showWordmark = false }: { size?: number; className?: string; showWordmark?: boolean }) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <LogoMark size={size} />
      {showWordmark ? <span className="font-semibold tracking-[-.02em]">Scent Lab</span> : null}
    </span>
  );
}
