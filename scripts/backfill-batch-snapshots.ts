/*
 * Eenmalige backfill bij de deploy van WP-B: oudere batches zonder volledige snapshot krijgen er één,
 * berekend uit de grondstoffen van nu en gemarkeerd als "reconstructed". Zo tonen oude QR-codes hun ingrediënten
 * zonder dat de publieke kaart nog de service-rol of huidige grondstoffen leest.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/backfill-batch-snapshots.ts          (droog: toont alleen)
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/backfill-batch-snapshots.ts --apply  (schrijft)
 *
 * Elke batch blijft binnen zijn eigenaar (grondstoffen, voorraad en allergenendrempels op user_id).
 * Vergrendelde batches worden overgeslagen (de databank weigert ze); de publieke kaart valt daar terug op de
 * witte lijst uit het etiket (migratie 0017).
 */
import { createClient } from '@supabase/supabase-js';
import { reconstructSnapshot } from '@/lib/batches/snapshotServer';
import { asSnapshot, hasFullSnapshot } from '@/lib/batches/snapshot';

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY zijn nodig.');
  const apply = process.argv.includes('--apply');
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await admin.from('batches').select('id,number,snapshot,locked,status').neq('status', 'rejected');
  if (error) throw error;
  const todo = (data ?? []).filter((b) => !b.locked && !hasFullSnapshot(asSnapshot(b.snapshot)));
  console.log(`${todo.length} batches zonder volledige snapshot${apply ? '' : ' (droog, gebruik --apply om te schrijven)'}`);
  for (const b of todo) {
    if (!apply) {
      console.log(`- ${b.number}`);
      continue;
    }
    const snap = await reconstructSnapshot(admin as never, String(b.id), { asService: true });
    console.log(`${snap ? '✓' : '✗'} ${b.number}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
