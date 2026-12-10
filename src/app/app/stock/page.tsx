import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { stockOverview } from '@/lib/formulas/stock';
import RouteTabs from '@/components/ui/RouteTabs';
import { ButtonLink, Empty, PageHeader, Pill, cx, listCard, table, td, th } from '@/components/ui';

const HIDE_MD = 'max-md:hidden';

export default async function StockPage() {
  const { t, l } = await getT();
  const supabase = await createClient();

  const [{ data: materials }, { data: lots }, { data: planned }, { data: profile }] = await Promise.all([
    supabase.from('materials').select('id,name,cas,price,pack_g').order('name'),
    supabase.from('material_lots').select('material_id,qty_g'),
    supabase.from('batches').select('id').eq('status', 'planned'),
    supabase.from('profiles').select('currency').single(),
  ]);

  const plannedIds = (planned ?? []).map((batch) => batch.id as string);
  const { data: items } = plannedIds.length
    ? await supabase.from('batch_items').select('material_id,planned_g').in('batch_id', plannedIds)
    : { data: [] as { material_id: string; planned_g: number }[] };

  const stock: Record<string, number> = {};
  for (const lot of lots ?? []) stock[lot.material_id as string] = (stock[lot.material_id as string] ?? 0) + Number(lot.qty_g ?? 0);

  const lines = (materials ?? []).map((material) => ({
    id: material.id as string,
    name: material.name as string,
    pricePerG: material.price != null && material.pack_g ? Number(material.price) / Number(material.pack_g) : null,
  }));

  const overview = stockOverview(
    lines,
    stock,
    (items ?? []).map((item) => ({ material_id: item.material_id as string, grams: Number(item.planned_g) })),
  );
  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const money = (value: number, digits = 2) => {
    try {
      return new Intl.NumberFormat(loc, {
        style: 'currency',
        currency: String(profile?.currency ?? 'EUR'),
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value);
    } catch {
      return value.toFixed(digits);
    }
  };
  const qty = (value: number) => (Math.round(value * 1000) / 1000).toLocaleString(loc, { maximumFractionDigits: 3 });
  const shown = overview.rows.filter((row) => row.tracked || row.need > 0);
  const totalValue = overview.rows.reduce((total, row) => total + (row.value ?? 0), 0);
  const stats = [
    [overview.rows.filter((row) => row.tracked).length, t('colStock')],
    [`${qty(overview.rows.reduce((total, row) => total + row.stock, 0))} g`, t('stockTotal')],
    [money(totalValue), t('stockValue')],
    [overview.shopping.length, t('stockLowLabel')],
  ] as const;

  return (
    <RouteTabs
      items={[
        { href: '/app/materials', label: t('matTab') },
        { href: '/app/stock', label: t('stockTab') },
      ]}
    >

      <PageHeader
        title={t('stock')}
        sub={t('stockPageHelp')}
        actions={(lots ?? []).length > 0 ? <ButtonLink href="/app/materials">{t('stockGoMaterials')}</ButtonLink> : undefined}
      />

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
                <span className="text-[13px] text-muted">{label}</span>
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
                        <Link href={`/app/materials/edit/${row.id}#stock`} className="font-medium text-ink hover:text-accent-ink">
                          {row.name}
                        </Link>
                      </td>
                      <td className={cx(td, 'font-mono tabular-nums')}>{row.tracked ? `${qty(row.stock)} g` : <span className="font-sans text-muted">{t('stockUntracked')}</span>}</td>
                      <td className={cx(td, 'font-mono tabular-nums')}>{row.need > 0 ? `${qty(row.need)} g` : <span className="font-sans text-muted">—</span>}</td>
                      <td className={cx(td, 'font-mono tabular-nums', row.short > 0 && 'font-medium text-danger')}>{row.short > 0 ? `${qty(row.short)} g` : '—'}</td>
                      <td className={cx(td, HIDE_MD, 'font-mono tabular-nums')}>{row.value != null ? money(row.value) : <span className="font-sans text-muted">—</span>}</td>
                      <td className={td}>
                        {row.short > 0 ? (
                          <Pill tone="bad">{t('stockLowLabel')}</Pill>
                        ) : !row.tracked ? (
                          <span className="text-muted">{t('stockUntracked')}</span>
                        ) : row.stock <= 0 ? (
                          <Pill tone="warn">{t('stockEmptyLabel')}</Pill>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-muted">
                            <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                            {t('stockOkLabel')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted">{t('stockNoLots')}</p>
          )}

          <section className="mt-6 rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="shop">
            <h2 id="shop" className="mb-1">{t('stockShopTitle')}</h2>
            <p className="mt-0 text-[12px] text-muted">{t('stockShopHelp')}</p>
            {overview.shopping.length ? (
              <>
                <table className={cx(table, 'text-[13px]')}>
                  <thead>
                    <tr>
                      <th className={th}>{t('colName')}</th>
                      <th className={th}>{t('stockShortCol')}</th>
                      <th className={th}>{t('stockValue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.shopping.map((row) => (
                      <tr key={row.id}>
                        <td className={td}>
                          <Link href={`/app/materials/edit/${row.id}#stock`} className="font-medium text-ink hover:text-accent-ink">
                            {row.name}
                          </Link>
                        </td>
                        <td className={cx(td, 'font-mono tabular-nums')}>{qty(row.short)} g</td>
                        <td className={cx(td, 'font-mono tabular-nums')}>{row.cost != null ? money(row.cost) : <span className="font-sans text-muted">—</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td className={td}>{t('stockShopTotal')}</td>
                      <td className={td} />
                      <td className={cx(td, 'font-mono tabular-nums')}><strong>{money(overview.totalCost)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
                {overview.unknownPrice && <p className="text-[12px] text-muted">{t('stockShopUnknownPrice')}</p>}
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
