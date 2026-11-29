import { FLOW } from '@/lib/batchcalc';

const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased' };

/** De weg die een batch aflegt; laat zien waar je bent en wat er nog komt. */
export default function BatchStepper({ status, L }: { status: string; L: Record<string, string> }) {
  if (status === 'rejected') return <p className="err">{L.bsRejected}</p>;
  const idx = FLOW.indexOf(status as (typeof FLOW)[number]);
  return (
    <ol className="stepper" aria-label={L.nextStep}>
      {FLOW.map((s, i) => (
        <li key={s} className={`step${i < idx ? ' done' : i === idx ? ' now' : ''}`} aria-current={i === idx ? 'step' : undefined}>
          <b aria-hidden="true">{i < idx ? '✓' : i + 1}</b>
          <span>{L[KEY[s]]}</span>
        </li>
      ))}
    </ol>
  );
}
