import { FlaskConical } from 'lucide-react';
import { Pill, cx, table, td, th } from '@/components/ui';
import type { WeighItem } from '@/components/batches/BatchWeigh';
import { makeFormat } from '@/lib/utils/format';

export default function BatchComposition({
  items,
  showLotNumbers = false,
  decimals = 3,
  locale = 'en',
  concentratePct: productPct,
  L,
}: {
  /** Sterkte van het product uit de snapshot; null bij een proefje (concentraat). Zonder prop: berekend. */
  concentratePct?: number | null;
  items: WeighItem[];
  showLotNumbers?: boolean;
  decimals?: number;
  locale?: string;
  L: Record<string, string>;
}) {
  const F = makeFormat(locale === 'nl' ? 'nl' : 'en');
  const fmt = (value: number, digits = decimals) => F.g(value, { dp: digits, fixed: true }).replace(/\s*g$/, '');

  const resolved = items
    .map((item) => {
      const grams = item.actual ?? item.planned;
      return { ...item, grams };
    })
    .filter((item) => item.grams > 0)
    .sort((a, b) => b.grams - a.grams);

  const totalGrams = resolved.reduce((sum, item) => sum + item.grams, 0);
  const aromaGrams = resolved
    .filter((item) => !item.isSolvent)
    .reduce((sum, item) => sum + item.grams, 0);
  const concentratePct = productPct !== undefined ? productPct : totalGrams > 0 ? Math.round((aromaGrams / totalGrams) * 1000) / 10 : null;

  return (
    <section
      aria-labelledby="comp-title"
      className="card overflow-hidden rounded-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 id="comp-title" className="m-0 flex items-center gap-2 text-md font-semibold">
            <FlaskConical className="size-4 text-accent-ink" aria-hidden="true" />
            {L.compTitle}
          </h2>
          <p className="m-0 mt-0.5 text-xs text-muted">{L.compSub}</p>
        </div>
        <div className="flex items-center gap-2">
          <Pill>{items.length} {L.ingredients.toLowerCase()}</Pill>
          {totalGrams > 0 && concentratePct != null && (
            <Pill tone="accent">
              {F.pct(concentratePct, 1)}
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
              /* Elke getoonde regel heeft meer dan 0 g, dus het totaal ook. */
              const pct = (item.grams / totalGrams) * 100;
              return (
                <tr key={item.id} className="hover:bg-fill/25">
                  <td className={td}>
                    <span className="font-medium text-ink">{item.name}</span>
                    {item.dilution < 100 && (
                      <small className="ml-1.5 font-mono text-2xs text-muted tabular-nums">
                        {item.dilution}%
                      </small>
                    )}
                  </td>
                  <td className={cx(td, 'text-right font-mono text-sm text-ink tabular-nums')}>
                    {fmt(item.grams)}
                  </td>
                  <td className={cx(td, 'text-right font-mono text-xs text-muted tabular-nums')}>
                    {F.pct(pct, 1)}
                  </td>
                  {showLotNumbers && (
                    <td className={cx(td, 'font-mono text-xs text-muted')}>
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
                {fmt(totalGrams)}
              </td>
              <td className={cx(td, 'border-b-0 text-right font-mono text-xs text-muted tabular-nums')}>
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
