import type { ReactNode } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cx } from './cx';

/**
 * De standaardkaart van de app: witte (of donkere) vlakte, één kop met titel, uitleg en acties.
 * Gebruik `bleed` als de inhoud zelf tot de rand loopt (lijsten, tabellen).
 */
export function Panel({
  title,
  description,
  meta,
  actions,
  children,
  footer,
  bleed = false,
  className,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  bleed?: boolean;
  className?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={cx('flex flex-col rounded-card border border-line bg-solid shadow-soft', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5 pb-4">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="m-0 flex flex-wrap items-baseline gap-x-2 text-[16px] font-semibold tracking-tight text-ink">
                {title}
                {meta && <span className="text-[12.5px] font-normal tracking-normal text-muted">{meta}</span>}
              </h2>
            )}
            {description && <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('min-w-0 flex-1', !bleed && 'px-5 pb-5')}>{children}</div>
      {footer && <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
    </section>
  );
}

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

/** Klein, rustig bewaarsignaal naast een titel. */
export function SaveIndicator({ state, nl, onRetry }: { state: SaveState; nl: boolean; onRetry?: () => void }) {
  if (state === 'idle') return null;
  const busy = state === 'pending' || state === 'saving';
  return (
    <span
      role="status"
      className={cx(
        'inline-flex animate-fade-in items-center gap-1 text-[11.5px] font-normal',
        state === 'error' ? 'text-danger' : state === 'saved' ? 'text-muted' : 'text-muted',
      )}
    >
      {busy && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
      {state === 'saved' && <Check className="size-3 text-success" aria-hidden="true" />}
      {busy ? (nl ? 'Bewaren…' : 'Saving…') : state === 'saved' ? (nl ? 'Bewaard' : 'Saved') : nl ? 'Niet bewaard' : 'Not saved'}
      {state === 'error' && onRetry && (
        <button type="button" onClick={onRetry} className="font-medium underline">
          {nl ? 'Opnieuw' : 'Retry'}
        </button>
      )}
    </span>
  );
}
