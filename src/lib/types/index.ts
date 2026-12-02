/** Gecentraliseerde domein-types. Alle domein-specifieke types leven hier. */

export type { MaterialRow, Mat, MaterialInsert, MATERIAL_COLS, Tier } from './materials';
export type { FormulaLine, Line, ScaleTarget, DiffRow, FormulaTotals } from './formulas';
export type {
  STAGES,
  Stage,
  BoardStage,
  LabelItem,
  BatchRow,
  BatchItemRow,
  LabelSuggestion,
} from './batches';
export type { PerfumeRow } from './perfumes';
export { PERFUME_COLS, COLORS } from './perfumes';
