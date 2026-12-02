import { STAGES, stageIndex } from '@/lib/batches/calc';
import { stepBullet, stepItem, stepList } from '@/components/ui';

const KEY: Record<string, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
};

/** De weg die een batch aflegt; laat zien waar je bent en wat er nog komt. */
export default function BatchStepper({ status, L }: { status: string; L: Record<string, string> }) {
  if (status === 'rejected') return <p className="mb-4 text-[13px] text-danger">{L.bsRejected}</p>;
  const index = stageIndex(status);
  return (
    <ol className={stepList} aria-label={L.nextStep}>
      {STAGES.map((stage, position) => {
        const state = position < index ? 'done' : position === index ? 'now' : 'todo';
        return (
          <li key={stage} className={stepItem(state)} aria-current={position === index ? 'step' : undefined}>
            <b className={stepBullet(state)} aria-hidden="true">
              {position < index ? '✓' : position + 1}
            </b>
            <span>{L[KEY[stage]]}</span>
          </li>
        );
      })}
    </ol>
  );
}
