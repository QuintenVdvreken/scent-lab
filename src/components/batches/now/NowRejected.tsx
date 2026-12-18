import type { ReactNode } from 'react';
import { NowLayout } from './NowLayout';

/** Afgekeurd: de kop in de gevarenkleur, wat het betekent, en (met een formule) naar de editor. */
export function NowRejected({ headline, actions, L }: { headline: ReactNode; actions: ReactNode; L: Record<string, string> }) {
  return <NowLayout headline={headline} tone="bad" sentence={L.rejectHelp} actions={actions} />;
}
