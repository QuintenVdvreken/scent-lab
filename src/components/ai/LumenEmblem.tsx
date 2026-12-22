import { cx } from '@/components/ui/cx';

/** Het teken van Lumen; klopt zachtjes terwijl er een antwoord komt. */
export function LumenEmblem({ active = false, size = 'md' }: { active?: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cx(
        'relative grid shrink-0 place-items-center border border-[color-mix(in_srgb,var(--blue)_28%,var(--line))] bg-[radial-gradient(120%_120%_at_25%_20%,rgba(10,132,255,0.22),rgba(94,92,230,0.15)_55%,rgba(191,90,242,0.10)_100%)] text-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]',
        size === 'sm' ? 'size-7 rounded-control' : 'size-8 rounded-card',
        active && 'ring-2 ring-accent/35',
      )}
      aria-hidden="true"
    >
      <LumenMark active={active} className={size === 'sm' ? 'size-3.5' : 'size-4'} />
    </span>
  );
}

/** Alleen de lijn, zonder vakje: voor knoppen. */
export function LumenMark({ active = false, className }: { active?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M4 13h2.5l2-5.5L11.5 18l3-12 2.5 7H20"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={active ? 'animate-pulse' : undefined}
      />
    </svg>
  );
}
