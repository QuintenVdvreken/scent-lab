import { FlaskConical } from 'lucide-react';
import { Pill, cx, table, td, th } from '@/components/ui';
import type { WeighItem } from '@/components/batches/BatchWeigh';

export default function BatchComposition({
  items,
  showLotNumbers = false,
  decimals = 3,
  locale = 'nl',
  L,
}: {
  items: WeighItem[];
  showLotNumbers?: boolean;
  decimals?: number;
  locale?: string;
  L: Record<string, string>;
}) {
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = decimals) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const resolved = items
    .map((item) => {
      const grams = item.actual ?? item.planned;
      return { ...item, grams };
    })
    .sort((a, b) => b.grams - a.grams);

  const totalGrams = resolved.reduce((sum, item) => sum + item.grams, 0);
  const aromaGrams = resolved
    .filter((item) => !item.isSolvent)
    .reduce((sum, item) => sum + item.grams, 0);
  const concentratePct = totalGrams > 0 ? Math.round((aromaGrams / totalGrams) * 1000) / 10 : 0;

  return (
    <section
      aria-labelledby="comp-title"
      className="overflow-hidden rounded-card border border-line bg-solid shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 id="comp-title" className="m-0 flex items-center gap-2 text-[15px] font-semibold">
            <FlaskConical className="size-4 text-accent-ink" aria-hidden="true" />
            {L.compTitle}
          </h2>
          <p className="m-0 mt-0.5 text-[12px] text-muted">{L.compSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <Pill>{items.length} {L.ingredients.toLowerCase()}</Pill>
          {totalGrams > 0 && (
            <Pill tone="accent">
              {concentratePct.toLocaleString(loc, { maximumFractionDigits: 1 })}%
            </Pill>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className={table}>
          <thead>
            <tr className="bg-fill/40">
              <th scope="col" className={th}>{L.colMaterial}</th>
              <th scope="col" className={cx(th, 'text-right')}>{L.bActual}</th>
              <th scope="col" className={cx(th, 'text-right')}>%</th>
              {showLotNumbers && <th scope="col" className={th}>{L.bLot}</th>}
            </tr>
          </thead>
          <tbody>
            {resolved.map((item) => {
              const pct = totalGrams > 0 ? (item.grams / totalGrams) * 100 : 0;
              return (
                <tr key={item.id} className="hover:bg-fill/25">
                  <td className={td}>
                    <span className="font-medium text-ink">{item.name}</span>
                    {item.dilution < 100 && (
                      <small className="ml-1.5 font-mono text-[11px] text-muted tabular-nums">
                        {item.dilution}%
                      </small>
                    )}
                  </td>
                  <td className={cx(td, 'text-right font-mono text-[13px] text-ink tabular-nums')}>
                    {fmt(item.grams)} g
                  </td>
                  <td className={cx(td, 'text-right font-mono text-[12px] text-muted tabular-nums')}>
                    {pct.toLocaleString(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                  </td>
                  {showLotNumbers && (
                    <td className={cx(td, 'font-mono text-[12px] text-muted')}>
                      {item.lot?.trim() || '—'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-fill/35 font-semibold">
              <td className={cx(td, 'border-b-0')}>{L.bTotal}</td>
              <td className={cx(td, 'border-b-0 text-right font-mono tabular-nums')}>
                {fmt(totalGrams)} g
              </td>
              <td className={cx(td, 'border-b-0 text-right font-mono text-[12px] text-muted tabular-nums')}>
                100%
              </td>
              {showLotNumbers && <td className={cx(td, 'border-b-0')} />}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
