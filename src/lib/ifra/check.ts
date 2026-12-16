import { type FormulaLine, totals } from '@/lib/formulas/calc';
import { IFRA_RANK, ifraStatusFor, worstIfra, type EffectiveIfra, type IfraBasis, type IfraStatus } from '@/lib/ifra/effectiveTypes';
export type { IfraStatus } from '@/lib/ifra/effectiveTypes';
export interface IfraLine extends FormulaLine {
  name: string;
  limits: Record<string, number> | null;
  noStandard?: boolean;
  /** Effectieve IFRA van de server. Als die er is, bepaalt die de status (ook specificatie en verboden). */
  eff?: EffectiveIfra;
}
export interface IfraResult {
  id: string;
  name: string;
  actualPct: number;
  limitPct: number | null;
  status: IfraStatus;
  basis?: IfraBasis;
  indicative?: boolean;
  matchedName?: string | null;
  prohibited?: boolean;
}
/* 'none' betekent: IFRA 51 heeft voor deze stof geen standaard. Dat is geen probleem, maar ook geen "veilig". */
/** Controleer elke regel tegen de IFRA-limiet voor een categorie. Ontbrekende data is "niet gecontroleerd", nooit "goed". */
export function checkIfra(lines: IfraLine[], category: string) {
  const t = totals(lines);
  /* Een drager met een eigen standaard (benzylbenzoaat) telt wel mee: de hele regel is dan pure stof. */
  const solventWithLimit = (l: IfraLine) => l.isSolvent && typeof l.eff?.limits?.[category] === 'number';
  const results: IfraResult[] = lines.flatMap((l, i) => (!l.isSolvent || solventWithLimit(l) ? [{ l, i }] : [])).map(({ l, i }) => {
    const actualPct = l.isSolvent
      ? (t.totalGrams ? ((l.grams * l.dilutionPct) / 100 / t.totalGrams) * 100 : 0)
      : t.perLine[i].purePct;
    if (l.eff) {
      const { status, limitPct } = ifraStatusFor(l.eff, category, actualPct);
      return { id: l.id, name: l.name, actualPct, limitPct, status, basis: l.eff.basis, indicative: l.eff.indicative, matchedName: l.eff.matchedName, prohibited: limitPct === 0 };
    }
    const limit = l.limits?.[category];
    if (limit === undefined || limit === null) return { id: l.id, name: l.name, actualPct, limitPct: null, status: (l.noStandard ? 'none' : 'unknown') as IfraStatus };
    if (limit <= 0) return { id: l.id, name: l.name, actualPct, limitPct: 0, status: 'over' as IfraStatus, prohibited: true };
    const status: IfraStatus = actualPct > limit ? 'over' : actualPct >= limit * 0.9 ? 'warn' : 'ok';
    return { id: l.id, name: l.name, actualPct, limitPct: limit, status };
  });
  const worst = worstIfra(results.map((r) => r.status), 'ok');
  return { results, worst };
}
export { IFRA_RANK };
export interface MatrixRow { category: string; worst: IfraStatus; over: number; warn: number; unknown: number; none: number }
/** Controleer alle categorieen in een keer, zodat je ziet welke producttypes kunnen. */
export function ifraMatrix(lines: IfraLine[], categories: string[]): MatrixRow[] {
  return categories.map((category) => {
    const { results, worst } = checkIfra(lines, category);
    return {
      category, worst,
      over: results.filter((r) => r.status === 'over').length,
      warn: results.filter((r) => r.status === 'warn').length,
      unknown: results.filter((r) => r.status === 'unknown').length,
      none: results.filter((r) => r.status === 'none').length,
    };
  });
}
