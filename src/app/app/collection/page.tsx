import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import CollectionList from '@/components/CollectionList';
export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { t, l } = await getT(); const sp = await searchParams;
  const { data } = await (await createClient()).from('perfumes').select(PERFUME_COLS).order('created_at');
  return (
    <>
      <div className="head"><h1>{t('collTitle')}</h1><Link className="btn primary" href="/app/collection/edit/new">{t('newPerfume')}</Link></div>
      {sp.saved && <div className="note-ok" role="status">{t('perfumeSaved').replace('{name}', sp.saved)}</div>}
      <CollectionList rows={(data ?? []) as unknown as PerfumeRow[]} L={dict[l]} />
    </>
  );
}
