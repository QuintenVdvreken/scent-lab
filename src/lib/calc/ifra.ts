import { type FormulaLine, totals } from './formula';
export type IfraStatus = 'ok' | 'warn' | 'over' | 'unknown';
export interface IfraLine extends FormulaLine { name: string; limits: Record<string, number> | null }
export interface IfraResult { id: string; name: string; actualPct: number; limitPct: number | null; status: IfraStatus }
const rank: Record<IfraStatus, number> = { ok: 0, warn: 1, unknown: 2, over: 3 };
/** Controleer elke regel tegen de IFRA-limiet voor een categorie. Ontbrekende data is "onbekend", nooit "goed". */
export function checkIfra(lines: IfraLine[], category: string) {
  const t = totals(lines);
  const results: IfraResult[] = lines.filter((l) => !l.isSolvent).map((l) => {
    const actualPct = t.perLine.find((p) => p.id === l.id)?.purePct ?? 0;
    const limit = l.limits?.[category];
    if (limit === undefined || limit === null) return { id: l.id, name: l.name, actualPct, limitPct: null, status: 'unknown' as const };
    const status: IfraStatus = actualPct > limit ? 'over' : actualPct >= limit * 0.9 && limit > 0 ? 'warn' : 'ok';
    return { id: l.id, name: l.name, actualPct, limitPct: limit, status };
  });
  const worst = results.reduce<IfraStatus>((w, r) => (rank[r.status] > rank[w] ? r.status : w), 'ok');
  return { results, worst };
}
export interface MatrixRow { category: string; worst: IfraStatus; over: number; warn: number; unknown: number }
/** Controleer alle categorieen in een keer, zodat je ziet welke producttypes kunnen. */
export function ifraMatrix(lines: IfraLine[], categories: string[]): MatrixRow[] {
  return categories.map((category) => {
    const { results, worst } = checkIfra(lines, category);
    return {
      category, worst,
      over: results.filter((r) => r.status === 'over').length,
      warn: results.filter((r) => r.status === 'warn').length,
      unknown: results.filter((r) => r.status === 'unknown').length,
    };
  });
}
