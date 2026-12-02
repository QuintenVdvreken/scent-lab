import type { SupabaseClient } from '@supabase/supabase-js';

/** Kolommen die pas in migratie 0003 zijn toegevoegd. De app werkt ook zonder, met minder detail. */
export interface BatchSchema { notes: boolean; position: boolean; lotCode: boolean; maturationDays: boolean }

let cached: BatchSchema | null = null;

export async function batchSchema(s: SupabaseClient): Promise<BatchSchema> {
  if (cached) return cached;
  const has = async (table: string, col: string) => !(await s.from(table).select(col).limit(1)).error;
  const [notes, position, lotCode, maturationDays] = await Promise.all([
    has('batches', 'notes'),
    has('batch_items', 'position'),
    has('batch_items', 'lot_code'),
    has('batches', 'maturation_days'),
  ]);
  cached = { notes, position, lotCode, maturationDays };
  return cached;
}
