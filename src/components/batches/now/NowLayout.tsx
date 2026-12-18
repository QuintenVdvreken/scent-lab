import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

/**
 * De vaste vorm van het Nu-paneel: links de kop, het kerngetal, één zin en de knoppen; rechts (op een telefoon
 * eronder) wat deze beslissing ondersteunt. De knoppen komen van BatchNow: een fase zelf heeft geen hoofdactie.
 */
export function NowLayout({
  headline,
  tone,
  metric,
  sentence,
  extra,
  actions,
  context,
}: {
  headline: ReactNode;
  tone?: 'bad';
  metric?: ReactNode;
  sentence?: ReactNode;
  extra?: ReactNode;
  actions: ReactNode;
  context?: ReactNode;
}) {
  return (
    <div className={cx('grid gap-6 p-5 sm:p-6', Boolean(context) && 'lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]')}>
      <div className="min-w-0">
        <h2 className={cx('m-0 text-xl font-semibold tracking-tight text-balance', tone === 'bad' ? 'text-danger' : 'text-ink')}>{headline}</h2>
        {metric && <div className="mt-4">{metric}</div>}
        {sentence && <p className="mt-3 mb-0 max-w-[60ch] text-base text-muted">{sentence}</p>}
        {extra}
        <div className="mt-5 flex flex-wrap items-center gap-2 empty:hidden">{actions}</div>
      </div>
      {context && <div className="card min-w-0 self-start rounded-card p-4 text-sm">{context}</div>}
    </div>
  );
}

/** Kop van het contextblok. */
export const ContextTitle = ({ children }: { children: ReactNode }) => <h3 className="m-0 mb-2 text-sm font-semibold text-ink">{children}</h3>;

/** Eén rij in het contextblok: label links, waarde rechts. */
export function ContextRow({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0', className)}>
      <span className="text-muted">{label}</span>
      <span className="min-w-0 text-right text-ink tabular-nums">{children}</span>
    </div>
  );
}

/** De voortgangsbalk (weegregels, rijpingsdagen). Alleen transform beweegt. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const part = Math.max(0, Math.min(1, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} className="h-1.5 overflow-hidden rounded-full bg-fill">
      <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500 ease-smooth" style={{ transform: `scaleX(${part})` }} />
    </div>
  );
}
