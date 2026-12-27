import { titled } from '@/lib/site/meta';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import CollectionList from '@/components/CollectionList';
import { ButtonLink, PageHeader } from '@/components/ui';
import SavedToast from '@/components/ui/SavedToast';
import CollectionTabs from '@/components/modules/CollectionTabs';

export const generateMetadata = titled('collTitle');

export default async function CollectionPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { t, l } = await getT();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from('perfumes').select(PERFUME_COLS).order('created_at', { ascending: false });
  const rows = (data ?? []) as unknown as PerfumeRow[];

  return (
    <>
      <SavedToast message={sp.saved ? t('perfumeSaved').replace('{name}', sp.saved) : null} />
      <CollectionTabs
        header={
        <PageHeader
          title={t('collTitle')}
          actions={
            rows.length > 0 ? (
              <ButtonLink href="/app/collection/edit/new" variant="primary">
                {t('newPerfume')}
              </ButtonLink>
            ) : undefined
          }
        />
        }
      >
        <CollectionList rows={rows} L={dict[l]} />
      </CollectionTabs>
    </>
  );
}
