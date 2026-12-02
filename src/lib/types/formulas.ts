import type { Mat } from './materials';

/** Een lijn in een formule/recept. */
export interface FormulaLine {
  id: string;
  grams: number;
  dilutionPct: number;
  isSolvent?: boolean;
}

/** Een regel met bijbehorende domein-materiaalgegevens (gebruikt door de editor/analyse). */
export interface Line {
  key: string;
  material: Mat;
  grams: number;
  flag?: 'strong' | 'weak' | null;
}

/** Tier in de geurpiramide. */
export type Tier = 'top' | 'heart' | 'base';

/** Resultaat van `scaleFormula`. */
export type ScaleTarget =
  | { factor: number }
  | { totalGrams: number }
  | { concentratePct: number };

/** Vergelijkingsrij tussen twee formuleversies. */
export interface DiffRow {
  id: string;
  gramsA: number;
  gramsB: number;
  delta: number;
  pctA: number;
  pctB: number;
}

/** Totale berekening voor een reeks formulelijnen. */
export interface FormulaTotals {
  totalGrams: number;
  aromaGrams: number;
  concentratePct: number;
  perLine: { id: string; pureGrams: number; purePct: number }[];
}