import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import MaterialForm from '@/components/materials/MaterialForm';
import MaterialStock, { type Lot } from '@/components/materials/MaterialStock';
import { PageHeader } from '@/components/ui';

export default async function EditMaterial({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t, l } = await getT();
  const supabase = await createClient();

  let initial: MaterialRow | null = null;
  if (id !== 'new') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from('materials').select(MATERIAL_COLS).eq('id', id).single();
    if (!data) notFound();
    initial = data as unknown as MaterialRow;
  }

  const [{ data: parents }, { data: lots }] = await Promise.all([
    supabase.from('materials').select('id,name').is('parent_id', null).order('name'),
    initial
      ? supabase
          .from('material_lots')
          .select('id,qty_g,lot_code,received_on,opened_on,expires_on')
          .eq('material_id', initial.id)
          .order('expires_on', { ascending: true, nullsFirst: false })
      : Promise.resolve({ data: [] as Lot[] }),
  ]);

  return (
    <>
      <PageHeader title={initial ? t('matEdit') : t('matNew')} />
      <MaterialForm
        L={dict[l]}
        locale={l}
        initial={initial}
        parents={(parents ?? []).filter((parent) => parent.id !== initial?.id) as { id: string; name: string }[]}
      />
      {initial && (
        <div className="mt-6 max-w-[600px]">
          <MaterialStock materialId={initial.id} lots={(lots ?? []) as unknown as Lot[]} L={dict[l]} locale={l} />
        </div>
      )}
    </>
  );
}
