import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { photoLabel, photoSrc, type MotifKey } from '@/lib/materials/photos';
import { cx } from '@/components/ui';

/** Een geur als foto met zijn naam eronder. `pressed` maakt er een keuze van, `dim` zegt: heb je nog niet. */
export default function ScentTile({
  motif,
  nl,
  onClick,
  pressed,
  dim = false,
  children,
}: {
  motif: MotifKey;
  nl: boolean;
  onClick: () => void;
  pressed?: boolean;
  dim?: boolean;
  children?: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className="press group flex w-full min-w-0 flex-col gap-1.5 rounded-card text-left">
      <span className={cx('relative block w-full overflow-hidden rounded-card bg-fill', pressed && 'ring-3 ring-accent')}>
        {/* eslint-disable-next-line @next/next/no-img-element -- al op maat gemaakt (640 px webp) */}
        <img src={photoSrc(motif)} alt="" width={640} height={480} loading="lazy" decoding="async" className={cx('aspect-[4/3] w-full object-cover', dim && 'opacity-55 grayscale-[60%]')} />
        {pressed && (
          <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-accent text-on-accent" aria-hidden="true">
            <Check className="size-3.5" />
          </span>
        )}
      </span>
      <span className="block min-w-0 px-0.5">
        <span className={cx('block text-sm leading-snug font-medium first-letter:uppercase', dim ? 'text-muted' : 'text-ink')}>{photoLabel(motif, nl)}</span>
        {children}
      </span>
    </button>
  );
}
