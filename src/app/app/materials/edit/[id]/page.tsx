import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { MATERIAL_COLS, type MaterialRow } from '@/lib/calc/atelier';
import MaterialForm from '@/components/MaterialForm';
export default async function EditMaterial({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { t, l } = await getT(); const s = await createClient();
  let initial: MaterialRow | null = null;
  if (id !== 'new') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await s.from('materials').select(MATERIAL_COLS).eq('id', id).single();
    if (!data) notFound(); initial = data as unknown as MaterialRow;
  }
  const { data: parents } = await s.from('materials').select('id,name').is('parent_id', null).order('name');
  return (<><div className="head"><h1>{initial ? t('matEdit') : t('matNew')}</h1></div><MaterialForm L={dict[l]} initial={initial} parents={(parents ?? []).filter((p) => p.id !== initial?.id) as { id: string; name: string }[]} /></>);
}
