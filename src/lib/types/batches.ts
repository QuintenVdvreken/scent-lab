/** Fasen zoals een parfum echt gemaakt wordt. */
export const STAGES = ['planned', 'weighed', 'bottled', 'macerating', 'review', 'finished'] as const;
export type Stage = (typeof STAGES)[number];

export interface BoardStage {
  key: Stage;
  label?: string;
  hidden?: boolean;
}

export interface LabelItem {
  name: string;
  inci: string | null;
  dilutionPct: number;
  isSolvent: boolean;
  grams: number;
  composition: { cas: string; pct: number }[] | null;
}

/** Ruwe rij uit de `batches`-tabel. */
export interface BatchRow {
  id: string;
  number: string;
  formula_version_id: string;
  product_name: string;
  status: string;
  target_g: number | null;
  created_at: string;
  snapshot: unknown;
  locked: boolean;
  maturation_until: string | null;
  released_at: string | null;
  bottles?: number;
  bottle_ml?: number;
  label?: { ingredients?: string[]; allergens?: string[]; finished_at?: string | null } | null;
  notes?: string | null;
}

/** Ruwe rij uit de `batch_items`-tabel. */
export interface BatchItemRow {
  id: string;
  batch_id: string;
  material_id: string;
  planned_g: number;
  actual_g: number | null;
  lot_code: string | null;
  position: number | null;
}

/** Voorstel voor de etiketlijst. */
export interface LabelSuggestion {
  ingredients: string[];
  allergens: string[];
  missing: string[];
}