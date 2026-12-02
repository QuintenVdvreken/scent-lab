import { Fragment } from 'react';
import { Check } from 'lucide-react';
import { DEFAULT_BOARD, stageOf, type BatchStageLabelHint, type BoardStage } from '@/lib/batches/calc';
import { Notice, cx } from '@/components/ui';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

/** De weg die een batch aflegt; laat zien waar je bent en wat er nog komt. */
export default function BatchStepper({
  status,
  label,
  board,
  L,
}: {
  status: string;
  label?: BatchStageLabelHint | null;
  board?: BoardStage[];
  L: Record<string, string>;
}) {
  if (status === 'rejected') {
    return (
      <Notice tone="bad" role="status">
        <strong>{L.bsRejected}</strong> — {L.rejectHelp}
      </Notice>
    );
  }

  const config = board?.length ? board : DEFAULT_BOARD;
  const visible = config.filter((s) => !s.hidden);
  const steps = visible.length ? visible : config.slice(0, 1);
  const currentStage = stageOf(status, label) ?? 'planned';

  const currentIdxInConfig = config.findIndex((s) => s.key === currentStage);
  let activeStage = currentStage;
  if (currentIdxInConfig >= 0 && config[currentIdxInConfig].hidden) {
    for (let i = currentIdxInConfig; i >= 0; i--) {
      if (!config[i].hidden) {
        activeStage = config[i].key;
        break;
      }
    }
  }
  const index = Math.max(0, steps.findIndex((s) => s.key === activeStage));
  const finishedDone = currentStage === 'finished';

  return (
    <nav aria-label={L.nextStep} className="mb-5 rounded-card border border-line bg-surface px-4 py-3 backdrop-blur-xl">
      <ol className="m-0 flex list-none flex-wrap items-center justify-between gap-x-2 gap-y-2.5 p-0">
        {steps.map((step, position) => {
          const state =
            position < index || (finishedDone && position === index)
              ? 'done'
              : position === index
                ? 'now'
                : 'todo';
          const text = step.label?.trim() || L[KEY[step.key]] || step.key;
          return (
            <Fragment key={step.key}>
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
                <span>{text}</span>
              </li>
              {position < steps.length - 1 && (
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
