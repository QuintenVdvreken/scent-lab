'use client';

import { Drawer, Field, Select, cx } from '@/components/ui';
import { diffItems } from '@/lib/formulas/calc';
import { fill, type LText } from '@/lib/i18n/wp/m';
import type { Fmt } from '@/lib/utils/format';

type Line = { material_id: string; grams: number };

/** Twee versies naast elkaar: wat erbij kwam, wat wegging en wat verschoof. */
export function LabCompare({ open, onClose, version, rows, history, against, onAgainst, nameOf, decimals, l, L, F }: { open: boolean; onClose: () => void; version: number; rows: Line[]; history: { version: number; items: Line[] }[]; against: number | null; onAgainst: (version: number) => void; nameOf: (id: string) => string; decimals: number; l: LText; L: Record<string, string>; F: Fmt }) {
  const others = history.filter((entry) => entry.version !== version).sort((a, b) => b.version - a.version);
  const other = others.find((entry) => entry.version === against);
  const items = (list: Line[]) => list.map((item) => ({ id: item.material_id, grams: item.grams }));
  const diff = diffItems(items(other?.items ?? []), items(rows));
  const changed = diff.rows.filter((row) => Math.abs(row.delta) > 0.0005 || Math.abs(row.pctB - row.pctA) > 0.01);
  const cell = (grams: number, pct: number) => (
    <>
      <span className="block text-ink">{F.num(grams, decimals)} g</span>
      <span className="block text-xs text-muted">{F.pct(pct, 1)}</span>
    </>
  );
  return (
    <Drawer open={open} onClose={onClose} title={fill(l.lCompareTitle, { a: version, b: against ?? '' })} ask={false}>
      {others.length > 1 && (
        <Field label={L.diffPick} htmlFor="lab-against">
          <Select id="lab-against" value={String(against)} onChange={(event) => onAgainst(Number(event.target.value))}>
            {others.map((entry) => (
              <option key={entry.version} value={entry.version}>
                {fill(l.lVersion, { n: entry.version })}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {changed.length ? (
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-muted">
              <th className="py-2 pr-2 text-left font-medium">{L.colMaterial}</th>
              <th className="px-2 py-2 text-right font-medium">{fill(l.lVersion, { n: against! })}</th>
              <th className="px-2 py-2 text-right font-medium">{fill(l.lVersion, { n: version })}</th>
              <th className="py-2 pl-2 text-right font-medium">{L.diffDelta}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {changed.map((row) => (
              <tr key={row.id}>
                <td className="py-2 pr-2 font-medium text-ink">{nameOf(row.id)}</td>
                <td className="px-2 py-2 text-right">{cell(row.gramsA, row.pctA)}</td>
                <td className="px-2 py-2 text-right">{cell(row.gramsB, row.pctB)}</td>
                <td className={cx('py-2 pl-2 text-right font-semibold', Math.abs(row.delta) > 0.0005 ? 'text-ink' : 'text-muted')}>{F.signed(row.delta, 'g', decimals)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-line font-semibold text-ink">
              <td className="py-2 pr-2">{L.diffTotal}</td>
              <td className="px-2 py-2 text-right">{F.num(diff.totalA, decimals)} g</td>
              <td className="px-2 py-2 text-right">{F.num(diff.totalB, decimals)} g</td>
              <td className="py-2 pl-2 text-right">{F.signed(diff.totalB - diff.totalA, 'g', decimals)}</td>
            </tr>
          </tfoot>
        </table>
      ) : (
        <p className="m-0 text-sm text-muted">{l.lSame}</p>
      )}
    </Drawer>
  );
}
