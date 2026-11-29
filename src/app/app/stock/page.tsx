import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import { stockOverview } from '@/lib/calc/stock';

export default async function StockPage() {
  const { t, l } = await getT();
  const s = await createClient();
  const [{ data: mats }, { data: lots }, { data: planned }, { data: prof }] = await Promise.all([
    s.from('materials').select('id,name,cas,price,pack_g').order('name'),
    s.from('material_lots').select('material_id,qty_g'),
    s.from('batches').select('id').eq('status', 'planned'),
    s.from('profiles').select('currency').single(),
  ]);
  const plannedIds = (planned ?? []).map((b) => b.id as string);
  const { data: items } = plannedIds.length
    ? await s.from('batch_items').select('material_id,planned_g').in('batch_id', plannedIds)
    : { data: [] as { material_id: string; planned_g: number }[] };
  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);
  const lines = (mats ?? []).map((m) => ({
    id: m.id as string,
    name: m.name as string,
    pricePerG: m.price != null && m.pack_g ? Number(m.price) / Number(m.pack_g) : null,
  }));
  const o = stockOverview(lines, stock, (items ?? []).map((i) => ({ material_id: i.material_id as string, grams: Number(i.planned_g) })));
  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const money = (n: number, d = 2) => {
    try { return new Intl.NumberFormat(loc, { style: 'currency', currency: String(prof?.currency ?? 'EUR'), minimumFractionDigits: d, maximumFractionDigits: d }).format(n); }
    catch { return n.toFixed(d); }
  };
  const qty = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString(loc, { maximumFractionDigits: 3 });
  const shown = o.rows.filter((r) => r.tracked || r.need > 0);
  const totalValue = o.rows.reduce((sum, r) => sum + (r.value ?? 0), 0);

  return (
    <>
      <div className="tabs"><Link href="/app/materials">{t('matTab')}</Link><Link href="/app/stock" aria-current="page" className="on">{t('stockTab')}</Link></div>
      <div className="head"><div><h1>{t('stock')}</h1><p className="slate" style={{ margin: '4px 0 0' }}>{t('stockPageHelp')}</p></div>
        <Link className="btn" href="/app/materials">{t('stockGoMaterials')}</Link></div>

      {!(lots ?? []).length ? (
        <div className="empty"><p>{t('stockNoLots')}</p><Link className="btn primary" href="/app/materials">{t('stockGoMaterials')}</Link></div>
      ) : (
        <>
          <div className="stats">
            <div><b>{o.rows.filter((r) => r.tracked).length}</b><span className="slate">{t('colStock')}</span></div>
            <div><b>{qty(o.rows.reduce((sum, r) => sum + r.stock, 0))} g</b><span className="slate">{t('stockTotal')}</span></div>
            <div><b>{money(totalValue)}</b><span className="slate">{t('stockValue')}</span></div>
            <div><b>{o.shopping.length}</b><span className="slate">{t('stockLowLabel')}</span></div>
          </div>

          {shown.length ? (
            <div className="list tbl"><table>
              <thead><tr><th scope="col">{t('colName')}</th><th scope="col">{t('colStock')}</th><th scope="col">{t('stockNeed')}</th><th scope="col">{t('stockShortCol')}</th><th scope="col" className="hide-md">{t('stockValue')}</th><th scope="col">{t('stockStatus')}</th></tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/app/materials/edit/${r.id}`}><strong>{r.name}</strong></Link></td>
                  <td>{r.tracked ? `${qty(r.stock)} g` : <span className="slate">{t('stockUntracked')}</span>}</td>
                  <td>{r.need > 0 ? `${qty(r.need)} g` : <span className="slate">—</span>}</td>
                  <td className={r.short > 0 ? 'stock-short' : undefined}>{r.short > 0 ? `${qty(r.short)} g` : '—'}</td>
                  <td className="hide-md">{r.value != null ? money(r.value) : <span className="slate">—</span>}</td>
                  <td>{r.short > 0 ? <span className="dev dev-over">{t('stockLowLabel')}</span> : !r.tracked ? <span className="slate">{t('stockUntracked')}</span> : r.stock <= 0 ? <span className="dev dev-warn">{t('stockEmptyLabel')}</span> : <span className="dev dev-ok">{t('stockOkLabel')}</span>}</td>
                </tr>
              ))}</tbody></table></div>
          ) : <p className="slate">{t('stockNoLots')}</p>}

          <section className="section" style={{ marginTop: 24 }} aria-labelledby="shop">
            <h2 id="shop">{t('stockShopTitle')}</h2>
            <p className="help" style={{ marginTop: 0 }}>{t('stockShopHelp')}</p>
            {o.shopping.length ? (
              <>
                <table className="mini">
                  <thead><tr><th>{t('colName')}</th><th>{t('stockShortCol')}</th><th>{t('stockValue')}</th></tr></thead>
                  <tbody>{o.shopping.map((r) => <tr key={r.id}><td>{r.name}</td><td>{qty(r.short)} g</td><td>{r.cost != null ? money(r.cost) : <span className="slate">—</span>}</td></tr>)}</tbody>
                  <tfoot><tr><td>{t('stockShopTotal')}</td><td /><td><strong>{money(o.totalCost)}</strong></td></tr></tfoot>
                </table>
                {o.unknownPrice && <p className="help">{t('stockShopUnknownPrice')}</p>}
              </>
            ) : <p className="slate" style={{ margin: 0 }}>{t('stockShopNone')}</p>}
          </section>
        </>
      )}
    </>
  );
}
