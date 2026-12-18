import type { ReactNode } from 'react';
import type { Fmt } from '@/lib/utils/format';
import { NowLayout } from './NowLayout';

/** Afgerond: het dossier blijft; heropenen en het idee afsluiten blijven mogelijk. */
export function NowFinished({ headline, actions, finishedAt, L, f }: { headline: ReactNode; actions: ReactNode; finishedAt: string | null; L: Record<string, string>; f: Fmt }) {
  return <NowLayout headline={headline} sentence={finishedAt ? L.hFinishedOn.replace('{date}', f.date(finishedAt)) : undefined} actions={actions} />;
}
