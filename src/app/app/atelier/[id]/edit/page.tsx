import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { getIfraIndex } from '@/lib/ifra';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow } from '@/lib/types/materials';
import FormulaEditor from '@/components/formulas/FormulaEditor';
export default async function FormulaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params; const sp = await searchParams; const { l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await createClient();
  const { data: f } = await s.from('formulas').select('id,code,name,status').eq('id', id).single(); if (!f) notFound();
  const { data: vs } = await s.from('formula_versions').select('id,version,notes,ifra_category').eq('formula_id', id).order('version');
  const versions = vs ?? []; const want = Number(sp.v); const v = versions.find((x) => x.version === want) ?? versions[versions.length - 1]; if (!v) notFound();
  const [{ data: items }, { data: mats }, { data: refs }, { data: prof }, { data: lots }, { data: evals }, { data: allItems }, ifraIndex] = await Promise.all([
    s.from('formula_items').select('material_id,grams,flag').eq('version_id', v.id).order('position'),
    s.from('materials').select(MATERIAL_COLS).order('name'),
    s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    s.from('profiles').select('weigh_mode,currency,drops_per_ml').single(),
    s.from('material_lots').select('material_id,qty_g'),
    s.from('evaluations').select('formula_version_id,timepoint_min,intensity,notes,created_at').in('formula_version_id', versions.map((x) => x.id)).order('created_at', { ascending: false }).limit(80),
    s.from('formula_items').select('version_id,material_id,grams').in('version_id', versions.map((x) => x.id)),
    getIfraIndex(),
  ]);
  const history = versions.map((x) => ({ version: x.version as number, items: (allItems ?? []).filter((i) => i.version_id === x.id).map((i) => ({ material_id: i.material_id as string, grams: Number(i.grams) })) }));
  /* Alleen de bestanddelen die in deze bibliotheek voorkomen, zodat de editor niet de hele tabel krijgt. */
  const constCas = new Set<string>();
  for (const m of mats ?? []) for (const a of (m.allergens ?? [])) constCas.add(a.cas);
  const constituents: Record<string, { label: string; limits: Record<string, number> }> = {};
  if (ifraIndex) for (const cas of constCas) { const r = ifraIndex.byCas.get(cas); if (r) constituents[cas] = { label: r.name ?? cas, limits: r.limits }; }
  /* Voorraad per grondstof: alleen materialen met loten komen in de map, zodat "niet bijgehouden" eerlijk blijft. */
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);
  const versionNo = new Map(versions.map((x) => [x.id as string, x.version as number]));
  const evaluations = (evals ?? []).flatMap((e) => {
    const version = versionNo.get(e.formula_version_id as string);
    return version ? [{ version, timepoint_min: Number(e.timepoint_min), intensity: e.intensity == null ? null : Number(e.intensity), notes: e.notes as string | null, created_at: e.created_at as string }] : [];
  });
  return <FormulaEditor key={v.id} formula={f as never} versions={versions.map((x) => ({ id: x.id as string, version: x.version as number }))} version={v as never} items={(items ?? []) as never} materials={(mats ?? []) as unknown as MaterialRow[]}
    refs={withDefaultAllergenRefs(refs).map((r) => ({ cas: r.cas as string, inci: r.inci as string, thresholdLeaveOn: Number(r.threshold_leave_on), thresholdRinseOff: Number(r.threshold_rinse_off) }))}
    stock={stock} evals={evaluations} history={history} dropsPerMl={Number(prof?.drops_per_ml ?? 20)} weighMode={(prof?.weigh_mode as string) ?? 'g3'}     ifraLoaded={(mats ?? []).some((m) => m.ifra != null)} constituents={constituents}
    decimals={prof?.weigh_mode === 'g2' ? 2 : 3} currency={(prof?.currency as string) ?? 'EUR'} locale={l} L={dict[l]} />;
}
