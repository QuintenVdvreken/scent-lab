import type { IfraStandardRow } from '@/lib/materials';
import { IFRA_OVERVIEW_URL, ifraLimitsByCas, parseIfraOverview } from '@/lib/calc/ifraTable';

export interface IfraIndex { byCas: Map<string, IfraStandardRow>; byName: Map<string, IfraStandardRow>; at: number }

/* Per serverinstantie één keer ophalen; de tabel verandert alleen bij een nieuw amendement. */
let cached: IfraIndex | null = null;

export async function getIfraIndex(): Promise<IfraIndex | null> {
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached;
  try {
    const res = await fetch(IFRA_OVERVIEW_URL, { headers: { 'user-agent': 'Geurlab/1.0' }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return cached;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 5_000_000) return cached;
    const { rows, byName } = ifraLimitsByCas(parseIfraOverview(new Uint8Array(buf)));
    cached = { byCas: new Map(rows.map((r) => [r.cas, r])), byName, at: Date.now() };
    return cached;
  } catch {
    return cached;
  }
}
