import { cx } from '@/components/ui';
import type { Flash } from './useWeighSession';

export interface Segment {
  id: string;
  state: 'open' | 'done' | 'skipped' | 'off';
}

/** Onderbalk: één stukje per regel, de stand in grammen, de totale afwijking, de volgende regel en een kort signaal na bewaren. */
export default function WeighProgress({ segments, text, next, flash, flashOut = false }: { segments: Segment[]; text: string; next: string | null; flash: Flash | null; flashOut?: boolean }) {
  return (
    <div className="card flex flex-col gap-2 rounded-card px-4 py-3">
      <div className="flex gap-0.5" aria-hidden="true">
        {segments.map((s) => (
          <span key={s.id} data-state={s.state} className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill">
            {/* M18/M20: een gewogen stukje vult zich van links (scaleX), ongedaan maken laat het weer leeglopen. */}
            <span
              className={cx(
                'block h-full origin-left rounded-full transition-transform duration-300 ease-snappy',
                s.state === 'open' ? 'scale-x-0' : 'scale-x-100',
                s.state === 'off' ? 'bg-warn' : s.state === 'skipped' ? 'bg-muted/40' : 'bg-accent',
              )}
            />
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p className="m-0 flex flex-wrap items-center gap-2 font-mono text-muted tabular-nums">
          <span>{text}</span>
          {flash && (
            <span key={flash.n} role="status" className={cx(flashOut ? 'animate-leave' : 'animate-pop-in', 'rounded-full bg-fill px-2 py-0.5 font-sans text-xs font-medium', flash.tone === 'ok' ? 'text-success' : 'text-warn-ink')}>
              {flash.text}
            </span>
          )}
        </p>
        {next && <p className="m-0 truncate text-muted">{next}</p>}
      </div>
    </div>
  );
}
