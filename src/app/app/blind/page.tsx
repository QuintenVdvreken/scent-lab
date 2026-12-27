import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import BlindTests, { NewBlindButton, type BlindTest, type BatchChoice } from '@/components/blind/BlindTests';
import NoseTabs from '@/components/modules/NoseTabs';
import { PageHeader } from '@/components/ui';

export const generateMetadata = titled('dBlind');

export default async function BlindPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { l } = await getT();
  const nl = l === 'nl';
  const { t } = await searchParams;
  const supabase = await createClient();
  const [{ data: tests, error }, { data: batches }] = await Promise.all([
    supabase.from('blind_tests').select('id,title,items,ratings,winner,revealed_at,created_at').order('created_at', { ascending: false }).limit(100),
    supabase.from('batches').select('id,number,product_name,snapshot,status').neq('status', 'rejected').order('created_at', { ascending: false }).limit(200),
  ]);
  const choices: BatchChoice[] = ((batches ?? []) as { id: string; number: string; product_name: string | null; snapshot: { formula_name?: string; version?: number } | null }[]).map((batch) => {
    const name = batch.snapshot?.formula_name ?? batch.product_name ?? batch.number;
    const version = batch.snapshot?.version ? ` v${batch.snapshot.version}` : '';
    return { id: batch.id, label: `${name}${version} (${batch.number})` };
  });

  return (
    <NoseTabs
      header={
        <PageHeader
          title={nl ? 'Blindtest' : 'Blind test'}
          sub={nl ? 'Vergelijk stalen zonder te weten welke welke is. Pas na je oordeel zie je wat je rook.' : 'Compare samples without knowing which is which. Only after your verdict do you see what you smelled.'}
          actions={!error && tests?.length ? <NewBlindButton nl={nl} /> : undefined}
        />
      }
    >
      <BlindTests tests={(error ? [] : (tests ?? [])) as unknown as BlindTest[]} batches={choices} nl={nl} openId={t && /^[0-9a-f-]{36}$/i.test(t) ? t : undefined} />
    </NoseTabs>
  );
}
