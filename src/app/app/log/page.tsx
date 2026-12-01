import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import LogList, { type MixRow } from '@/components/LogList';
import { PageHeader } from '@/components/ui';

export default async function LogPage() {
  const { t, l } = await getT();
  const supabase = await createClient();
  const [{ data: mixes }, { data: perfumes }] = await Promise.all([
    supabase.from('mixes').select('id,name,items,dominant,created_at').order('created_at', { ascending: false }),
    supabase.from('perfumes').select('id,name'),
  ]);
  const names = Object.fromEntries((perfumes ?? []).map((perfume) => [perfume.id as string, perfume.name as string]));

  return (
    <>
      <PageHeader title={t('logTitle')} />
      <LogList rows={(mixes ?? []) as unknown as MixRow[]} names={names} L={dict[l]} locale={l} />
    </>
  );
}
