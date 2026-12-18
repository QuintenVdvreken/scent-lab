import { cx } from '@/components/ui';
import type { Flash } from './useWeighSession';

export interface Segment {
  id: string;
  state: 'open' | 'done' | 'skipped' | 'off';
}

/** Het korte signaal na bewaren (role="status": dat is meteen de melding bij bevestigen). */
export function FlashChip({ flash, out = false }: { flash: Flash; out?: boolean }) {
  return (
    <span key={flash.n} role="status" className={cx(out ? 'animate-leave' : 'animate-pop-in', 'rounded-full bg-fill px-2 py-0.5 font-sans text-xs font-medium', flash.tone === 'ok' ? 'text-success-ink' : 'text-warn-ink')}>
      {flash.text}
    </span>
  );
}

function Segments({ segments }: { segments: Segment[] }) {
  return (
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
  );
}

/**
 * Onderbalk: één stukje per regel, de stand in grammen, de totale afwijking, de volgende regel en een kort signaal na bewaren.
 * `bar`: alleen de stukjes (telefoon, onder de bovenbalk). `tallOnly`: de tekststrook alleen op een scherm van 760 px hoog of meer.
 */
export default function WeighProgress({
  segments,
  text = '',
  next = null,
  flash = null,
  flashOut = false,
  bar = false,
  tallOnly = false,
}: {
  segments: Segment[];
  text?: string;
  next?: string | null;
  flash?: Flash | null;
  flashOut?: boolean;
  bar?: boolean;
  tallOnly?: boolean;
}) {
  if (bar) return <Segments segments={segments} />;
  return (
    <div className={cx('card flex flex-col gap-2 rounded-card px-4 py-3', tallOnly && 'shrink-0 [@media(max-height:759.98px)]:hidden')} data-testid="weigh-strip">
      {!tallOnly && <Segments segments={segments} />}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <p className="m-0 flex flex-wrap items-center gap-2 font-mono text-muted tabular-nums">
          <span>{text}</span>
          {flash && <FlashChip flash={flash} out={flashOut} />}
        </p>
        {next && <p className="m-0 truncate text-muted">{next}</p>}
      </div>
    </div>
  );
}
