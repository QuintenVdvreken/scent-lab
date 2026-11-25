import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import LogList, { type MixRow } from '@/components/LogList';
export default async function LogPage() {
  const { t, l } = await getT(); const s = await createClient();
  const [{ data: mixes }, { data: ps }] = await Promise.all([s.from('mixes').select('id,name,items,dominant,created_at').order('created_at', { ascending: false }), s.from('perfumes').select('id,name')]);
  const names = Object.fromEntries((ps ?? []).map((p) => [p.id as string, p.name as string]));
  return (<><div className="head"><h1>{t('logTitle')}</h1></div><LogList rows={(mixes ?? []) as unknown as MixRow[]} names={names} L={dict[l]} locale={l} /></>);
}
