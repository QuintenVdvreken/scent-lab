import type { MaterialRow } from '@/lib/types/materials';

type Row = Pick<MaterialRow, 'id' | 'name' | 'parent_id' | 'dilution_pct' | 'solvent' | 'is_solvent'>;

/** Alles wat het paneel "Verdunning maken" nodig heeft, uit de grondstoffen die een scherm al heeft. */
export function dilutionFor(row: Row, rows: Row[], stock: Record<string, number>, solvent: string) {
  const stockOf = (id: string) => stock[id] ?? null;
  return {
    root: { id: row.id, name: row.name, stock: stockOf(row.id) },
    dilutions: rows.filter((r) => r.parent_id === row.id).map((r) => ({ id: r.id, name: r.name, pct: Number(r.dilution_pct), solvent: r.solvent, stock: stockOf(r.id) })),
    solvents: rows.filter((r) => r.is_solvent).map((r) => ({ id: r.id, name: r.name, stock: stockOf(r.id) })),
    defaultSolvent: row.solvent || solvent,
  };
}
