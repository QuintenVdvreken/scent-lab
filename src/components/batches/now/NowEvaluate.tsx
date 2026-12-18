import type { ReactNode } from 'react';
import { MessageSquare } from 'lucide-react';
import type { BatchVerdict } from '@/lib/batches/label';
import { plural } from '@/lib/utils/i18n/plural';
import { Button, Segmented } from '@/components/ui';
import { openBatchTab } from '@/lib/batches/tabs';
import { NowLayout } from './NowLayout';

export const VERDICT_KEY: Record<BatchVerdict, string> = { keep: 'fKeep', adjust: 'fAdjust', reject: 'fReject' };

/**
 * Beoordelen: eerst ruiken, dan beslissen. Het oordeel (Houden / Aanpassen / Afkeuren) staat boven Afronden en is
 * hetzelfde oordeel als in de reviewkaart (F9). `extra` is het vinkje "idee afsluiten" van BatchNow.
 */
export function NowEvaluate({
  headline,
  actions,
  evalCount,
  verdict,
  onVerdict,
  verdictMissing,
  testerNotes,
  extra,
  L,
}: {
  headline: ReactNode;
  actions: ReactNode;
  evalCount: number;
  /** Het oordeel; `onVerdict` ontbreekt als de batch vergrendeld is (dan geen keuze). */
  verdict: BatchVerdict | null;
  onVerdict?: (v: BatchVerdict) => void;
  /** Afronden zonder oordeel: de melding onder de keuze. */
  verdictMissing: boolean;
  /** Reacties van testers; het kaartje verschijnt pas na je eerste eigen beoordeling (F17). */
  testerNotes: number;
  extra?: ReactNode;
  L: Record<string, string>;
}) {
  return (
    <NowLayout
      headline={headline}
      sentence={evalCount === 0 ? L.hEvalSentence : undefined}
      extra={
        <>
          {onVerdict && (
            <div className="mt-4" id="now-verdict">
              <span className="mb-1 block text-sm font-medium text-ink">{L.hVerdict}</span>
              <Segmented<string>
                label={L.hVerdict}
                value={verdict ?? ''}
                touch
                onChange={(v) => onVerdict(v as BatchVerdict)}
                options={(['keep', 'adjust', 'reject'] as BatchVerdict[]).map((v) => ({ value: v, label: L[VERDICT_KEY[v]] }))}
              />
              {verdictMissing && (
                <p role="alert" className="mt-2 mb-0 text-sm text-danger">
                  {L.hVerdictFirst}
                </p>
              )}
            </div>
          )}
          {extra}
          {evalCount > 0 && testerNotes > 0 && (
            <Button variant="quiet" size="sm" className="mt-3" onClick={() => openBatchTab('card')}>
              <MessageSquare className="size-3.5" aria-hidden="true" />
              {plural(L, 'hTesterNotes', testerNotes)}
            </Button>
          )}
        </>
      }
      actions={actions}
    />
  );
}
