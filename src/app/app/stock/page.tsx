import { titled } from '@/lib/site/meta';
import { baseIds } from '@/lib/batches/add';
import { stillToWeigh } from '@/lib/batches/mix';
import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { makeFormat } from '@/lib/utils/format';
import { stockOverview, type StockStatus } from '@/lib/formulas/stock';
import RouteTabs from '@/components/ui/RouteTabs';
import { ButtonLink, Empty, PageHeader, Pill, cx, listCard, table, td, th } from '@/components/ui';

const HIDE_MD = 'max-md:hidden';

function StockBadge({ status, labels }: { status: StockStatus; labels: Record<StockStatus, string> }) {
  if (status === 'untracked') return <span className="text-muted">{labels.untracked}</span>;
  if (status === 'ok')
    return (
      <span className="inline-flex items-center gap-1.5 text-muted">
        <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
        {labels.ok}
      </span>
    );
  return <Pill tone={status === 'low' ? 'warn' : 'bad'}>{labels[status]}</Pill>;
}

export const generateMetadata = titled('stockTab');

export default async function StockPage() {
  const { t, l } = await getT();
  const supabase = await createClient();

  const [{ data: materials }, { data: lots }, { data: planned }, { data: profile }] = await Promise.all([
    supabase.from('materials').select('id,name,cas,price,pack_g,low_stock_g').order('name'),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('batches').select('id,base:snapshot->base').eq('status', 'planned'),
    supabase.from('profiles').select('currency,low_stock_g').single(),
  ]);

  const plannedIds = (planned ?? []).map((batch) => batch.id as string);
  const { data: items } = plannedIds.length
    ? await supabase.from('batch_items').select('id,material_id,planned_g,actual_g').in('batch_id', plannedIds)
    : { data: [] };

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const lines = (materials ?? []).map((material) => ({
    id: material.id as string,
    name: material.name as string,
    pricePerG: material.price != null && material.pack_g ? Number(material.price) / Number(material.pack_g) : null,
    packG: material.pack_g != null ? Number(material.pack_g) : null,
    limit: material.low_stock_g != null ? Number(material.low_stock_g) : null,
  }));

  const overview = stockOverview(
    lines,
    stock,
    stillToWeigh(items ?? [], baseIds(planned ?? [])),
    profile?.low_stock_g != null ? Number(profile.low_stock_g) : undefined,
  );
  const f = makeFormat(l);
  const currency = String(profile?.currency ?? 'EUR');
  const money = (value: number) => f.money(value, currency);
  /* Gewicht zonder eenheid voor teksten met {n}; in de tabel f.g met eenheid. */
  const qty = (value: number) => f.num(value, 3);
  const shown = overview.rows.filter((row) => row.tracked || row.need > 0);
  const totalValue = overview.rows.reduce((total, row) => total + (row.value ?? 0), 0);
  const stats = [
    [overview.rows.filter((row) => row.tracked).length, t('colStock')],
    [f.g(overview.rows.reduce((total, row) => total + row.stock, 0)), t('stockTotal')],
    [overview.rows.some((row) => row.value != null) ? money(totalValue) : '—', t('stockValue')],
    [overview.rows.filter((row) => row.status === 'out' || row.status === 'short' || row.status === 'low').length, t('stockAttention')],
  ] as const;

  return (
    <RouteTabs
      items={[
        { href: '/app/materials', label: t('matTab') },
        { href: '/app/stock', label: t('stockTab') },
      ]}
      header={<PageHeader title={t('matTitle')} sub={t('stockPageHelp')} />}
    >

      {!(lots ?? []).length ? (
        <Empty>
          <p>{t('stockNoLots')}</p>
          <ButtonLink href="/app/materials" variant="primary" className="mt-3">
            {t('stockGoMaterials')}
          </ButtonLink>
        </Empty>
      ) : (
        <>
          <div className="my-4 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-5">
            {stats.map(([value, label]) => (
              <div key={label}>
                <b className="block text-[1.6rem] font-bold tracking-tight">{value}</b>
                <span className="text-sm text-muted">{label}</span>
              </div>
            ))}
          </div>

          {shown.length ? (
            <div className={listCard}>
              <table className={table}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{t('colName')}</th>
                    <th scope="col" className={th}>{t('colStock')}</th>
                    <th scope="col" className={th}>{t('stockNeed')}</th>
                    <th scope="col" className={th}>{t('stockShortCol')}</th>
                    <th scope="col" className={cx(th, HIDE_MD)}>{t('stockValue')}</th>
                    <th scope="col" className={th}>{t('stockStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={row.id}>
                      <td className={td}>
                        <Link href={`/app/materials/edit/${row.id}#m-stock`} className="font-medium text-ink hover:text-accent-ink">
                          {row.name}
                        </Link>
                      </td>
                      <td className={cx(td, 'font-mono tabular-nums')}>{row.tracked ? f.g(row.stock) : <span className="font-sans text-muted">{t('stockUntracked')}</span>}</td>
                      <td className={cx(td, 'font-mono tabular-nums')}>{row.need > 0 ? f.g(row.need) : <span className="font-sans text-muted">—</span>}</td>
                      <td className={cx(td, 'font-mono tabular-nums', row.short > 0 && 'font-medium text-danger')}>{row.short > 0 ? f.g(row.short) : '—'}</td>
                      <td className={cx(td, HIDE_MD, 'font-mono tabular-nums')}>{row.value != null ? money(row.value) : <span className="font-sans text-muted">—</span>}</td>
                      <td className={td}>
                        <StockBadge status={row.status} labels={{ out: t('stockEmptyLabel'), short: t('stockLowLabel'), low: t('stockSoonLabel'), ok: t('stockOkLabel'), untracked: t('stockUntracked') }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted">{t('stockNoLots')}</p>
          )}

          <section className="card mt-6 rounded-card p-5" aria-labelledby="shop">
            <h2 id="shop" className="mb-1">{t('stockShopTitle')}</h2>
            <p className="mt-0 text-xs text-muted">{t('stockShopHelp')}</p>
            {overview.shopping.length ? (
              <>
                <table className={cx(table, 'text-sm')}>
                  <thead>
                    <tr>
                      <th className={th}>{t('colName')}</th>
                      <th className={cx(th, HIDE_MD)}>{t('stockReasonCol')}</th>
                      <th className={th}>{t('stockBuyCol')}</th>
                      <th className={th}>{t('stockCostCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.shopping.map((row) => (
                      <tr key={row.id}>
                        <td className={td}>
                          <Link href={`/app/materials/edit/${row.id}#m-stock`} className="font-medium text-ink hover:text-accent-ink">
                            {row.name}
                          </Link>
                        </td>
                        <td className={cx(td, HIDE_MD, 'text-muted')}>
                          {row.short > 0
                            ? t('stockReasonShort')
                            : row.status === 'out'
                              ? t('stockReasonOut')
                              : t('stockReasonLow').replace('{n}', qty(row.limit))}
                        </td>
                        <td className={cx(td, 'font-mono tabular-nums')}>
                          {row.buy != null ? (
                            <>
                              {f.g(row.buy)}
                              {row.short === 0 && <span className="ml-1.5 font-sans text-xs text-muted">({t('stockBuyPack')})</span>}
                            </>
                          ) : (
                            <span className="font-sans text-xs text-muted">{t('stockBuyUnknown')}</span>
                          )}
                        </td>
                        <td className={cx(td, 'font-mono tabular-nums')}>{row.cost != null ? money(row.cost) : <span className="font-sans text-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className={td}>{t('stockShopTotal')}</td>
                      <td className={cx(td, HIDE_MD)} />
                      <td className={td} />
                      <td className={cx(td, 'font-mono tabular-nums')}><strong>{money(overview.totalCost)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
                {overview.unknownPrice && <p className="text-xs text-muted">{t('stockShopUnknownPrice')}</p>}
              </>
            ) : (
              <p className="m-0 text-muted">{t('stockShopNone')}</p>
            )}
          </section>
        </>
      )}
    </RouteTabs>
  );
}
