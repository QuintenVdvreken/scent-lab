import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { suggestLabel, type LabelItem } from '@/lib/batchcalc';
import BatchWeigh, { type WeighItem } from '@/components/BatchWeigh';
import BatchActions from '@/components/BatchActions';
import BatchEvaluations from '@/components/BatchEvaluations';
import PrintButton from '@/components/PrintButton';
interface Item { id: string; planned_g: number; actual_g: number | null; lot_code: string | null; materials: { name: string; inci: string | null; dilution_pct: number; is_solvent: boolean; allergens: { cas: string; name: string; pct: number }[] | null } }
export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const s = await createClient();
  const { data: b } = await s.from('batches').select('id,number,product_name,status,locked,target_g,notes,maturation_until,bottles,bottle_ml,ifra_category,snapshot,public_token').eq('id', id).single();
  if (!b) notFound();
  const [{ data: it }, { data: refs }, { data: prof }, { data: evals }] = await Promise.all([
    s.from('batch_items').select('id,planned_g,actual_g,lot_code,materials(name,inci,dilution_pct,is_solvent,allergens)').eq('batch_id', id).order('position'),
    s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    s.from('profiles').select('weigh_mode').single(),
    s.from('evaluations').select('id,timepoint_min,intensity,notes,created_at').eq('batch_id', id).order('timepoint_min'),
  ]);
  const items = (it ?? []) as unknown as Item[];
  const weigh: WeighItem[] = items.map((i) => ({ id: i.id, name: i.materials.name, dilution: i.materials.dilution_pct, isSolvent: i.materials.is_solvent, planned: Number(i.planned_g), actual: i.actual_g == null ? null : Number(i.actual_g), lot: i.lot_code }));
  const label: LabelItem[] = items.map((i) => ({ name: i.materials.name, inci: i.materials.inci, dilutionPct: i.materials.dilution_pct, isSolvent: i.materials.is_solvent, grams: Number(i.actual_g ?? i.planned_g), composition: i.materials.allergens ? i.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null }));
  const sug = b.status === 'bottled' ? suggestLabel(label, (refs ?? []).map((r) => ({ cas: r.cas as string, inci: r.inci as string, thresholdLeaveOn: Number(r.threshold_leave_on), thresholdRinseOff: Number(r.threshold_rinse_off) }))) : null;
  const snap = b.snapshot as { formula_name?: string; version?: number };
  return (
    <>
      <div className="head"><div><p className="slate" style={{ margin: 0 }}><a href="/app/batches">{t('batchesTitle')}</a></p><h1 className="mono" style={{ fontSize: '1.6rem', background: 'none', padding: 0 }}>{b.number}</h1></div><PrintButton label={t('bPrintSheet')} /></div>
      <p className="slate" style={{ marginTop: -8 }}>{t('bSnapshot').replace('{name}', snap.formula_name ?? b.product_name ?? '').replace('{v}', String(snap.version ?? '')).replace('{cat}', String(b.ifra_category))}</p>
      <div className="batch-grid">
        <BatchWeigh batchId={b.id} items={weigh} notes={b.notes ?? ''} locked={!!b.locked} L={dict[l]} decimals={prof?.weigh_mode === 'g2' ? 2 : 3} locale={l} />
        <BatchActions batch={{ id: b.id, status: b.status, maturation_until: b.maturation_until, bottles: b.bottles, bottle_ml: b.bottle_ml }} suggestion={sug ? { ingredients: sug.ingredients, allergens: sug.allergens, missing: sug.missing } : null} L={dict[l]} />
      </div>
      <div className="noprint" style={{ marginTop: 24 }}>
        <BatchEvaluations batchId={b.id} rows={(evals ?? []).map((e) => ({ id: e.id as string, timepoint_min: Number(e.timepoint_min), intensity: e.intensity == null ? null : Number(e.intensity), notes: e.notes as string | null, created_at: e.created_at as string }))} L={dict[l]} locale={l} />
      </div>
    </>
  );
}
