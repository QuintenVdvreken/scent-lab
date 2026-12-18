import type { ReactNode, Ref } from 'react';
import { Input, Pill, cx } from '@/components/ui';

/** Links (of boven op een telefoon): de grondstof, het doel in grote cijfers, de marge en de meter. */
export default function WeighReadout({
  name,
  dilution,
  lot,
  targetLabel,
  digits,
  unit,
  meta,
  meter,
  extra,
}: {
  name: string;
  dilution: string;
  lot?: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; onDone: () => void; ref: Ref<HTMLInputElement> } | null;
  targetLabel: string;
  digits: string;
  unit: string;
  meta: ReactNode;
  meter: ReactNode;
  extra?: ReactNode;
}) {
  /* Meer dan 6 cijfers (1 234,567): een stap kleiner zodat het op 360 px past. */
  const long = digits.replace(/\D/g, '').length > 6;
  return (
    <section className="card flex min-w-0 flex-col gap-4 rounded-shell p-8 max-sm:p-5">
      <div className="min-w-0">
        <h2 className="m-0 line-clamp-2 text-2xl font-semibold text-ink max-sm:text-xl">{name}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Pill>{dilution}</Pill>
          {lot && (
            <label className="inline-flex items-center gap-1.5 text-xs text-muted">
              {lot.label}
              <Input
                ref={lot.ref}
                data-weigh-field=""
                value={lot.value}
                maxLength={60}
                placeholder="—"
                onChange={(event) => lot.onChange(event.target.value)}
                onBlur={lot.onBlur}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === 'Escape') {
                    event.preventDefault();
                    lot.onDone();
                  }
                }}
                className="!h-7 !w-28 font-mono text-xs"
              />
            </label>
          )}
        </div>
      </div>
      <div className="@container min-w-0">
        <p className="m-0 text-xs font-medium tracking-wide text-muted uppercase">{targetLabel}</p>
        <p className="m-0 flex items-baseline gap-2 text-ink">
          <span data-testid="weigh-target" className={cx('font-mono leading-none font-semibold tabular-nums', long ? 'text-3xl @lg:text-display' : 'text-display')}>
            {digits}
          </span>
          <span className="text-3xl text-muted">{unit}</span>
        </p>
        <p className="m-0 mt-2 flex flex-wrap gap-x-4 text-sm text-muted tabular-nums">{meta}</p>
      </div>
      {meter}
      {extra}
    </section>
  );
}
