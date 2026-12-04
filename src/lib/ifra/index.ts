import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IfraStandardRow } from '@/lib/materials';
import { IFRA_OVERVIEW_URL, ifraLimitsByCas, parseIfraOverview } from '@/lib/ifra/table';

export interface IfraIndex { byCas: Map<string, IfraStandardRow>; byName: Map<string, IfraStandardRow>; at: number }

/* Per serverinstantie één keer laden; leest lokaal gebundeld IFRA 51-bestand en valt terug op de officiële URL. */
let cached: IfraIndex | null = null;

export async function loadIfraOverviewBytes(): Promise<Uint8Array | null> {
  try {
    const localPath = join(process.cwd(), 'IFRA/ifra-51st-amendment-ifra-standards-overview.xlsx');
    const buf = await readFile(localPath);
    if (buf.byteLength > 0 && buf.byteLength <= 10_000_000) return new Uint8Array(buf);
  } catch {
    /* ga door naar remote download als lokaal bestand niet beschikbaar is */
  }
  try {
    const res = await fetch(IFRA_OVERVIEW_URL, { headers: { 'user-agent': 'Geurlab/1.0' }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 10_000_000) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function getIfraIndex(): Promise<IfraIndex | null> {
  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached;
  try {
    const bytes = await loadIfraOverviewBytes();
    if (!bytes) return cached;
    const { rows, byName } = ifraLimitsByCas(parseIfraOverview(bytes));
    cached = { byCas: new Map(rows.map((r) => [r.cas, r])), byName, at: Date.now() };
    return cached;
  } catch {
    return cached;
  }
}
