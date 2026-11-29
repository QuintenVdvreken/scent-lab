import { STAGES, stageIndex } from '@/lib/batchcalc';

const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', bottled: 'bsBottled', macerating: 'bsMacerating', review: 'bsReview' };

/** De weg die een batch aflegt; laat zien waar je bent en wat er nog komt. */
export default function BatchStepper({ status, L }: { status: string; L: Record<string, string> }) {
  if (status === 'rejected') return <p className="err">{L.bsRejected}</p>;
  const idx = stageIndex(status);
  return (
    <ol className="stepper" aria-label={L.nextStep}>
      {STAGES.map((s, i) => (
        <li key={s} className={`step${i < idx ? ' done' : i === idx ? ' now' : ''}`} aria-current={i === idx ? 'step' : undefined}>
          <b aria-hidden="true">{i < idx ? '✓' : i + 1}</b>
          <span>{L[KEY[s]]}</span>
        </li>
      ))}
    </ol>
  );
}
