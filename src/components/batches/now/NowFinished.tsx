import type { ReactNode } from 'react';
import type { BatchVerdict } from '@/lib/batches/label';
import type { Fmt } from '@/lib/utils/format';
import { Pill } from '@/components/ui';
import { NowLayout } from './NowLayout';
import { VERDICT_KEY } from './NowEvaluate';

const VERDICT_TONE = { keep: 'ok', adjust: 'accent', reject: 'bad' } as const;

/** Afgerond: het oordeel en de datum. Het dossier blijft; heropenen en het idee afsluiten blijven mogelijk. */
export function NowFinished({
  headline,
  actions,
  finishedAt,
  verdict,
  L,
  f,
}: {
  headline: ReactNode;
  actions: ReactNode;
  finishedAt: string | null;
  verdict: BatchVerdict | null;
  L: Record<string, string>;
  f: Fmt;
}) {
  return (
    <NowLayout
      headline={headline}
      metric={verdict ? <Pill tone={VERDICT_TONE[verdict]}>{L[VERDICT_KEY[verdict]]}</Pill> : undefined}
      sentence={finishedAt ? L.hFinishedOn.replace('{date}', f.date(finishedAt)) : undefined}
      actions={actions}
    />
  );
}
