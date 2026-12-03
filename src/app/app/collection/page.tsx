import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import CollectionList from '@/components/CollectionList';
import { ButtonLink, PageHeader } from '@/components/ui';
import SavedToast from '@/components/ui/SavedToast';

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { t, l } = await getT();
  const sp = await searchParams;
  const { data } = await (await createClient()).from('perfumes').select(PERFUME_COLS).order('created_at');

  return (
    <>
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />
      <PageHeader
        title={t('collTitle')}
        actions={
          <ButtonLink href="/app/collection/edit/new" variant="primary">
            {t('newPerfume')}
          </ButtonLink>
        }
      />
      <CollectionList rows={(data ?? []) as unknown as PerfumeRow[]} L={dict[l]} />
    </>
  );
}
