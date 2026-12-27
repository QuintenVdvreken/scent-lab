import { titled } from '@/lib/site/meta';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { COLORS, PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import { perfumeDraftFromBatch } from '@/lib/perfumes/fromBatch';
import PerfumeForm from '@/components/PerfumeForm';
import { PageHeader } from '@/components/ui';

export const generateMetadata = titled('newPerfume');

export default async function EditPerfume({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fromBatch?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { t, l } = await getT();
  const supabase = await createClient();

  let initial: PerfumeRow | null = null;
  if (id !== 'new') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from('perfumes').select(PERFUME_COLS).eq('id', id).single();
    if (!data) notFound();
    initial = data as unknown as PerfumeRow;
  } else if (sp.fromBatch) {
    initial = await perfumeDraftFromBatch(supabase, sp.fromBatch, t('ownStudioHouse'));
  }

  const { count } = await supabase.from('perfumes').select('id', { count: 'exact', head: true });
  const isEditingExisting = id !== 'new';

  return (
    <>
      <PageHeader title={isEditingExisting ? t('editPerfume') : t('newPerfume')} />
      <PerfumeForm
        L={dict[l]}
        axes={AXES_NAMES[l]}
        initial={initial}
        defaultColor={COLORS[(count ?? 0) % COLORS.length]}
      />
    </>
  );
}
