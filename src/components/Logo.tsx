import { cx } from './ui';

export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label="Scent Lab"
      className={cx('shrink-0', className)}
    >
      <defs>
        <linearGradient id="sl-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0071E3" />
          <stop offset="1" stopColor="#AF52DE" />
        </linearGradient>
        <linearGradient id="sl-liquid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#sl-mark)" />
      <path
        d="M10.5 9h11v2.2l-1.6 2.6v8.4a2.2 2.2 0 0 1-2.2 2.2h-3.4a2.2 2.2 0 0 1-2.2-2.2v-8.4L10.5 11.2Z"
        fill="none"
        stroke="white"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M11.2 16.5h9.6v5.1a1.5 1.5 0 0 1-1.5 1.5h-6.6a1.5 1.5 0 0 1-1.5-1.5Z"
        fill="url(#sl-liquid)"
      />
      <path
        d="M16 7.2c-1.4-1.6-3-3.4-1.2-5.4"
        fill="none"
        stroke="white"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M19.6 8c1.2-1.4 2.6-2.8 0.9-4.6"
        fill="none"
        stroke="white"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.7"
      />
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
