import { TriangleAlert } from 'lucide-react';
import { num } from '@/lib/materials';
import type { Fmt } from '@/lib/utils/format';

/** Iets ruimte voor afronding: de standaardverdeling rondt per fles af en mag niet meteen waarschuwen. */
const SLACK = 1.02;

/** Wat past er wel: zoveel volle flessen van deze maat en één kleinere voor de rest (hele ml). */
export function packFit(estimatedMl: number, ml: number): { full: number; rest: number } {
  const full = Math.floor(estimatedMl / ml);
  return { full, rest: Math.floor(estimatedMl - full * ml) };
}

/**
 * Flessen × inhoud groter dan de batch (B13): een waarschuwing met wat er wel past. Blokkeert niets.
 * Toont niets bij ongeldige velden (die hebben hun eigen foutmelding) of zonder schatting van het volume.
 */
export function PackWarning({ bottles, ml, estimatedMl, f, L }: { bottles: string; ml: string; estimatedMl: number; f: Fmt; L: Record<string, string> }) {
  const n = num(bottles);
  const size = num(ml);
  if (n == null || size == null || !Number.isInteger(n) || n < 1 || size <= 0 || estimatedMl <= 0 || n * size <= estimatedMl * SLACK) return null;
  const { full, rest } = packFit(estimatedMl, size);
  const parts = [full > 0 ? `${full} × ${f.num(size, 1)}` : null, rest >= 1 ? `1 × ${f.num(rest, 0)}` : null].filter(Boolean);
  return (
    <p role="status" className="m-0 mt-2 flex items-start gap-1.5 text-xs text-warn-ink tabular-nums" data-testid="pack-warning">
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>
        {L.hPackOver.replace('{planned}', `${f.num(n * size, 1)} ml`).replace('{ml}', `${f.num(estimatedMl, 1)} ml`)}
        {parts.length > 0 && <> {L.hPackFits.replace('{plan}', `${parts.join(' + ')} ml`)}</>}
      </span>
    </p>
  );
}
