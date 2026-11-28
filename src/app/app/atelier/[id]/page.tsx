import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { MATERIAL_COLS, type MaterialRow } from '@/lib/calc/atelier';
import FormulaEditor from '@/components/FormulaEditor';
export default async function FormulaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await createClient();
  const { data: f } = await s.from('formulas').select('id,code,name,status').eq('id', id).single(); if (!f) notFound();
  const { data: vs } = await s.from('formula_versions').select('id,version,notes,ifra_category').eq('formula_id', id).order('version');
  const versions = vs ?? []; const want = Number(sp.v); const v = versions.find((x) => x.version === want) ?? versions[versions.length - 1]; if (!v) notFound();
  const [{ data: items }, { data: mats }, { data: refs }, { data: prof }] = await Promise.all([
    s.from('formula_items').select('material_id,grams,flag').eq('version_id', v.id).order('position'),
    s.from('materials').select(MATERIAL_COLS).order('name'),
    s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    s.from('profiles').select('weigh_mode,currency').single(),
  ]);
  return <FormulaEditor key={v.id} formula={f as never} versions={versions.map((x) => ({ id: x.id as string, version: x.version as number }))} version={v as never} items={(items ?? []) as never} materials={(mats ?? []) as unknown as MaterialRow[]}
    refs={(refs ?? []).map((r) => ({ cas: r.cas as string, inci: r.inci as string, thresholdLeaveOn: Number(r.threshold_leave_on), thresholdRinseOff: Number(r.threshold_rinse_off) }))} decimals={prof?.weigh_mode === 'g2' ? 2 : 3} currency={(prof?.currency as string) ?? 'EUR'} locale={l} L={dict[l]} />;
}
