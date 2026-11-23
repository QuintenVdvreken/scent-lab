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
