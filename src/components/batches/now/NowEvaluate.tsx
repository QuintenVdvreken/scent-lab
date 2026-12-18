import type { ReactNode } from 'react';
import { NowLayout } from './NowLayout';

/** Beoordelen: eerst ruiken, dan beslissen. `extra` is het vinkje "idee afsluiten" van BatchNow. */
export function NowEvaluate({ headline, actions, evalCount, extra, L }: { headline: ReactNode; actions: ReactNode; evalCount: number; extra?: ReactNode; L: Record<string, string> }) {
  return <NowLayout headline={headline} sentence={evalCount === 0 ? L.hEvalSentence : undefined} extra={extra} actions={actions} />;
}
