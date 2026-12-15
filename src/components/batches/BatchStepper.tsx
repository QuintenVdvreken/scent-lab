import { DEFAULT_BOARD, stageOf, type BatchStageLabelHint, type BoardStage } from '@/lib/batches/calc';
import { Notice } from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';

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
    <Stepper
      label={L.nextStep}
      steps={steps.map((step, position) => ({
        key: step.key,
        label: step.label?.trim() || L[KEY[step.key]] || step.key,
        state: position < index || (finishedDone && position === index) ? 'done' : position === index ? 'now' : 'todo',
      }))}
    />
  );
}
