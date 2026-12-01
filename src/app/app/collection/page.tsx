import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import CollectionList from '@/components/CollectionList';
import { ButtonLink, Notice, PageHeader } from '@/components/ui';

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { t, l } = await getT();
  const sp = await searchParams;
  const { data } = await (await createClient()).from('perfumes').select(PERFUME_COLS).order('created_at');

  return (
    <>
      <PageHeader
        title={t('collTitle')}
        actions={
          <ButtonLink href="/app/collection/edit/new" variant="primary">
            {t('newPerfume')}
          </ButtonLink>
        }
      />
      {sp.saved && (
        <Notice tone="ok" role="status">
          {t('perfumeSaved').replace('{name}', sp.saved)}
        </Notice>
      )}
      <CollectionList rows={(data ?? []) as unknown as PerfumeRow[]} L={dict[l]} />
    </>
  );
}
