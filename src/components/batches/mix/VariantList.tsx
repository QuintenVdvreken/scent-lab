import Link from 'next/link';
import { Pill } from '@/components/ui';
import { fill, type KText } from '@/lib/i18n/wp/k';

export interface VariantRow {
  id: string;
  number: string;
  mod: string;
  change: string;
  status: string;
  grams: string;
}

/** De varianten die uit deze batch genomen zijn, en wat er nog over is. */
export default function VariantList({ rows, left, k }: { rows: VariantRow[]; left: string; k: KText }) {
  return (
    <section aria-labelledby="variants-h" className="card mb-6 rounded-card p-5 print:hidden">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="variants-h" className="m-0 text-md font-semibold">
          {k.kVariants}
        </h2>
        <span className="text-sm text-muted tabular-nums">{fill(k.kVariantsLeft, { left })}</span>
      </div>
      <ul className="m-0 list-none divide-y divide-line p-0">
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={`/app/batches/${row.id}`} className="flex min-h-11 items-center gap-3 py-2 text-sm text-ink hover:text-accent-ink">
              <strong className="w-4 shrink-0">{row.mod}</strong>
              <span className="min-w-0 flex-1 truncate">
                {row.change || row.number}
                <span className="ml-2 font-mono text-xs text-muted">{row.number}</span>
              </span>
              <span className="shrink-0 text-muted tabular-nums">{row.grams}</span>
              <Pill>{row.status}</Pill>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
