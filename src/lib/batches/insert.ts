import type { createClient } from '@/lib/db/server';
import { nextBatchNumber } from '@/lib/batches/batch';
import { batchSchema } from '@/lib/batches/schema';

export interface NewBatch {
  /** De code van de formule, voor het batchnummer. */
  code: string;
  row: Record<string, unknown>;
  items: { id: string; material_id: string; planned_g: number; position: number }[];
}
export type InsertResult = { ok: true; id: string } | { ok: false; reason: 'schema' | 'db'; detail: string };
const detail = (error: { code?: string; message?: string } | null) => `${error?.code ?? ''} ${error?.message ?? ''}`.trim().slice(0, 180);

/** Bewaart een batch met haar regels onder het volgende vrije nummer. Lukken de regels niet, dan blijft er niets achter. */
export async function insertBatch(s: Awaited<ReturnType<typeof createClient>>, batch: NewBatch): Promise<InsertResult> {
  const schema = await batchSchema(s);
  const { data: existing } = await s.from('batches').select('number');
  const { data: prof } = await s.from('profiles').select('batch_format').single();
  const taken = new Set((existing ?? []).map((r) => String(r.number)));
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = nextBatchNumber(prof?.batch_format ?? '{CODE}-{YY}{MM}{DD}-{NN}', new Date(), batch.code, taken);
    const { data: b, error } = await s.from('batches').insert({ number, ...batch.row }).select('id').single();
    if (error || !b) {
      if (error?.code === '23505') {
        taken.add(number);
        continue;
      }
      return { ok: false, reason: 'db', detail: detail(error) };
    }
    const rows = batch.items.map(({ position, ...item }) => ({ ...item, batch_id: b.id, ...(schema.position ? { position } : {}) }));
    const { error: e2 } = await s.from('batch_items').insert(rows);
    if (e2) {
      await s.from('batches').delete().eq('id', b.id);
      return { ok: false, reason: 'schema', detail: detail(e2) };
    }
    return { ok: true, id: String(b.id) };
  }
  return { ok: false, reason: 'db', detail: 'geen vrij batchnummer' };
}
