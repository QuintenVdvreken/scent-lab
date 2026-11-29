export interface FormulaLine { id: string; grams: number; dilutionPct: number; isSolvent?: boolean }
export const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
/** Echte hoeveelheid stof in gram, rekening houdend met verdunning (10% in ethanol telt als 0,1). */
export const pureGrams = (l: FormulaLine) => (l.isSolvent ? 0 : (l.grams * l.dilutionPct) / 100);
export function totals(lines: FormulaLine[]) {
  const total = lines.reduce((a, l) => a + l.grams, 0);
  const aroma = lines.filter((l) => !l.isSolvent).reduce((a, l) => a + l.grams, 0);
  return {
    totalGrams: total, aromaGrams: aroma, concentratePct: total ? (aroma / total) * 100 : 0,
    perLine: lines.map((l) => ({ id: l.id, pureGrams: pureGrams(l), purePct: total ? (pureGrams(l) / total) * 100 : 0 })),
  };
}
export interface DiffRow { id: string; gramsA: number; gramsB: number; delta: number; pctA: number; pctB: number }
/** Vergelijk twee versies per grondstof: gram-verschil en aandeel in het totaal. */
export function diffItems(a: { id: string; grams: number }[], b: { id: string; grams: number }[]): { rows: DiffRow[]; totalA: number; totalB: number } {
  const totalA = a.reduce((s, l) => s + l.grams, 0), totalB = b.reduce((s, l) => s + l.grams, 0);
  const map = new Map<string, DiffRow>();
  const row = (id: string) => map.get(id) ?? { id, gramsA: 0, gramsB: 0, delta: 0, pctA: 0, pctB: 0 };
  for (const l of a) { const r = row(l.id); r.gramsA += l.grams; map.set(l.id, r); }
  for (const l of b) { const r = row(l.id); r.gramsB += l.grams; map.set(l.id, r); }
  const rows = [...map.values()].map((r) => ({
    ...r,
    delta: round(r.gramsB - r.gramsA),
    pctA: totalA ? (r.gramsA / totalA) * 100 : 0,
    pctB: totalB ? (r.gramsB / totalB) * 100 : 0,
  })).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
  return { rows, totalA, totalB };
}
export type ScaleTarget = { factor: number } | { totalGrams: number } | { concentratePct: number };
/** Schaal een formule op factor, totaalgewicht of doelconcentratie (totaal blijft dan gelijk, oplosmiddel past mee). */
export function scaleFormula(lines: FormulaLine[], target: ScaleTarget, decimals = 3): FormulaLine[] {
  const t = totals(lines);
  if ('factor' in target || 'totalGrams' in target) {
    const f = 'factor' in target ? target.factor : target.totalGrams / t.totalGrams;
    if (!isFinite(f) || f <= 0) throw new Error('Ongeldige schaalfactor');
    return lines.map((l) => ({ ...l, grams: round(l.grams * f, decimals) }));
  }
  const solvents = lines.filter((l) => l.isSolvent);
  if (!solvents.length || !t.aromaGrams) throw new Error('Voor een doelconcentratie is een oplosmiddelregel en aroma nodig');
  const aromaTarget = (target.concentratePct / 100) * t.totalGrams;
  const fa = aromaTarget / t.aromaGrams, solventSum = solvents.reduce((a, l) => a + l.grams, 0);
  const solventTarget = t.totalGrams - aromaTarget;
  if (solventTarget < 0) throw new Error('Doelconcentratie is hoger dan 100%');
  return lines.map((l) => ({ ...l, grams: round(l.isSolvent ? (l.grams / solventSum) * solventTarget : l.grams * fa, decimals) }));
}
