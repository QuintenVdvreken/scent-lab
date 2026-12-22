import type { createClient } from '@/lib/db/server';
import { readBase, type SnapBase } from '@/lib/batches/add';
import { round3, type MixPart } from '@/lib/batches/mix';
import { readRound, type RoundInfo } from '@/lib/rounds';

export interface BatchPart extends MixPart {
  base: SnapBase;
  round: RoundInfo | null;
}

/** Alles wat uit een batch genomen is, in volgorde van maken. */
export async function loadParts(s: Awaited<ReturnType<typeof createClient>>, batchId: string): Promise<BatchPart[]> {
  const { data } = await s.from('batches').select('id,number,status,snapshot,created_at').contains('snapshot', { base: { batch_id: batchId } }).order('created_at');
  const rows = ((data ?? []) as { id: string; number: string; status: string; snapshot: unknown }[]).flatMap((row) => {
    const base = readBase(row.snapshot);
    return base?.batch_id === batchId ? [{ ...row, base }] : [];
  });
  if (!rows.length) return [];
  const { data: items } = await s.from('batch_items').select('id,actual_g').in('batch_id', rows.map((row) => row.id));
  const actual = new Map(((items ?? []) as { id: string; actual_g: number | null }[]).map((item) => [item.id, Number(item.actual_g ?? 0)]));
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    status: row.status,
    taken_g: row.base.taken_g,
    poured_at: row.base.poured_at,
    poured_g: round3(row.base.item_ids.reduce((sum, id) => sum + (actual.get(id) ?? 0), 0)),
    base: row.base,
    round: readRound(row.snapshot),
  }));
}
