import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { suggestLabel, stageIndex, type LabelItem } from '@/lib/batchcalc';
import BatchWeigh, { type WeighItem } from '@/components/BatchWeigh';
import BatchActions from '@/components/BatchActions';
import BatchEvaluations from '@/components/BatchEvaluations';
import PrintButton from '@/components/PrintButton';
import { batchSchema } from '@/lib/batchSchema';
import BatchStepper from '@/components/BatchStepper';
interface Item { id: string; planned_g: number; actual_g: number | null; lot_code?: string | null; materials: { name: string; inci: string | null; dilution_pct: number; is_solvent: boolean; allergens: { cas: string; name: string; pct: number }[] | null } }
interface BatchRow { id: string; number: string; product_name: string | null; status: string; locked: boolean; target_g: number | null; notes?: string | null; maturation_until: string | null; bottles: number | null; bottle_ml: number | null; label: { ingredients?: string[]; allergens?: string[] } | null; ifra_category: string; snapshot: unknown; public_token: string; created_at: string; formula_version_id: string | null }
export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await createClient();
  const schema = await batchSchema(s);
  const batchCols = `id,number,product_name,status,locked,target_g,${schema.notes ? 'notes,' : ''}maturation_until,bottles,bottle_ml,label,ifra_category,snapshot,public_token,created_at,formula_version_id`;
  const { data: bRaw } = await s.from('batches').select(batchCols).eq('id', id).single();
  const b = bRaw as unknown as BatchRow | null;
  if (!b) notFound();
  const itemCols = `id,planned_g,actual_g,${schema.lotCode ? 'lot_code,' : ''}materials(name,inci,dilution_pct,is_solvent,allergens)`;
  const itemQuery = s.from('batch_items').select(itemCols).eq('batch_id', id);
  const [{ data: it }, { data: refs }, { data: prof }, { data: evals }] = await Promise.all([
    schema.position ? itemQuery.order('position') : itemQuery,
    s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    s.from('profiles').select('weigh_mode').single(),
    s.from('evaluations').select('id,timepoint_min,intensity,notes,created_at').eq('batch_id', id).order('timepoint_min'),
  ]);
  const items = (it ?? []) as unknown as Item[];
  const weigh: WeighItem[] = items.map((i) => ({ id: i.id, name: i.materials.name, dilution: i.materials.dilution_pct, isSolvent: i.materials.is_solvent, planned: Number(i.planned_g), actual: i.actual_g == null ? null : Number(i.actual_g), lot: i.lot_code ?? null }));
  const label: LabelItem[] = items.map((i) => ({ name: i.materials.name, inci: i.materials.inci, dilutionPct: i.materials.dilution_pct, isSolvent: i.materials.is_solvent, grams: Number(i.actual_g ?? i.planned_g), composition: i.materials.allergens ? i.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null }));
  const sug = stageIndex(b.status) >= 2 ? suggestLabel(label, (refs ?? []).map((r) => ({ cas: r.cas as string, inci: r.inci as string, thresholdLeaveOn: Number(r.threshold_leave_on), thresholdRinseOff: Number(r.threshold_rinse_off) }))) : null;
  const snap = b.snapshot as { formula_name?: string; version?: number };
  const weighed = items.filter((i) => i.actual_g != null).length;
  const { data: fv } = b.formula_version_id ? await s.from('formula_versions').select('formula_id').eq('id', b.formula_version_id).single() : { data: null as { formula_id: string } | null };
  const ideaHref = fv?.formula_id ? `/app/atelier/${fv.formula_id as string}` : null;
  return (
    <>
      <div className="head"><div><p className="slate" style={{ margin: 0 }}><a href="/app/batches">{t('batchesTitle')}</a>{ideaHref && <> / <a href={ideaHref}>{snap.formula_name ?? b.product_name ?? t('factsTitle')}</a></>}</p><h1 className="mono" style={{ fontSize: '1.7rem', background: 'none', padding: 0 }}>{b.number}</h1><p className="slate" style={{ margin: '2px 0 0' }}>{t('bSnapshot').replace('{name}', snap.formula_name ?? b.product_name ?? '').replace('{v}', String(snap.version ?? '')).replace('{cat}', String(b.ifra_category))}</p></div><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{ideaHref && <Link className="btn" href={`${ideaHref}/edit#make-batch`}>{t('batchNew')}</Link>}<PrintButton label={t('bPrintSheet')} /></div></div>
      <BatchStepper status={b.status} L={dict[l]} />
      <div className="batch-stats">
        <div><b>{b.target_g ? `${Number(b.target_g).toLocaleString(l === 'nl' ? 'nl-BE' : 'en-GB')} g` : '—'}</b><span>{t('summaryTarget')}</span></div>
        <div><b>{weighed} / {items.length}</b><span>{t('summaryWeighed')}</span></div>
        <div><b>{b.bottles ? `${b.bottles} × ${b.bottle_ml} ml` : new Date(b.created_at).toLocaleDateString(l === 'nl' ? 'nl-BE' : 'en-GB')}</b><span>{b.bottles ? t('bBottles') : t('createdOn')}</span></div>
      </div>
      <div className="batch-grid">
        <BatchWeigh batchId={b.id} items={weigh} notes={b.notes ?? ''} locked={!!b.locked} L={dict[l]} decimals={prof?.weigh_mode === 'g2' ? 2 : 3} locale={l} />
        <BatchActions batch={{ id: b.id, status: b.status, locked: !!b.locked, maturation_until: b.maturation_until, bottles: b.bottles, bottle_ml: b.bottle_ml, label: b.label }} suggestion={sug ? { ingredients: sug.ingredients, allergens: sug.allergens, missing: sug.missing } : null} L={dict[l]} />
      </div>
      <div className="noprint" style={{ marginTop: 24 }}>
        <BatchEvaluations batchId={b.id} rows={(evals ?? []).map((e) => ({ id: e.id as string, timepoint_min: Number(e.timepoint_min), intensity: e.intensity == null ? null : Number(e.intensity), notes: e.notes as string | null, created_at: e.created_at as string }))} L={dict[l]} locale={l} />
      </div>
    </>
  );
}
