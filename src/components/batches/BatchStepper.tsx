import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { STAGES, stageIndex } from '@/lib/batches/calc';
import { Notice, cx } from '@/components/ui';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
};

/** De weg die een batch aflegt; laat zien waar je bent en wat er nog komt. */
export default function BatchStepper({ status, L }: { status: string; L: Record<string, string> }) {
  if (status === 'rejected') {
    return (
      <Notice tone="bad" role="status">
        <strong>{L.bsRejected}</strong> — {L.rejectHelp}
      </Notice>
    );
  }

  const index = stageIndex(status);

  return (
    <nav aria-label={L.nextStep} className="mb-5 rounded-card border border-line bg-surface px-4 py-3 backdrop-blur-xl">
      <ol className="m-0 flex list-none flex-wrap items-center justify-between gap-x-2 gap-y-2.5 p-0">
        {STAGES.map((stage, position) => {
          const state = position < index ? 'done' : position === index ? 'now' : 'todo';
          return (
            <Fragment key={stage}>
              <li
                className={cx(
                  'flex items-center gap-2 text-[13px] whitespace-nowrap',
                  state === 'todo' && 'text-muted',
                  state === 'now' && 'font-semibold text-ink',
                  state === 'done' && 'font-medium text-ink',
                )}
                aria-current={position === index ? 'step' : undefined}
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid size-6 shrink-0 place-items-center rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors',
                    state === 'done' && 'bg-success/15 text-success',
                    state === 'now' && 'bg-accent text-on-accent ring-4 ring-accent/15',
                    state === 'todo' && 'bg-fill text-muted',
                  )}
                >
                  {state === 'done' ? <Check className="size-3.5" strokeWidth={2.5} /> : position + 1}
                </span>
                <span>{L[KEY[stage]]}</span>
              </li>
              {position < STAGES.length - 1 && (
                <li aria-hidden="true" className="hidden min-w-4 flex-1 sm:block">
                  <div className={cx('h-[2px] w-full rounded-full', position < index ? 'bg-success/45' : 'bg-line')} />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
