import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';

/** Tier in de geurpiramide. */
export type Tier = 'top' | 'heart' | 'base';

/** Ruwe rij uit de `materials`-tabel (Supabase). */
export interface MaterialRow {
  id: string;
  name: string;
  inci: string | null;
  cas: string | null;
  supplier_name: string | null;
  parent_id: string | null;
  dilution_pct: number;
  solvent: string | null;
  is_solvent: boolean;
  price: number | null;
  pack_g: number | null;
  density: number | null;
  odor_desc: string | null;
  family: string | null;
  note_position: Tier | null;
  tenacity_hours: number | null;
  strength: number | null;
  ifra: Record<string, number> | null;
  ifra_amendment?: string | null;
  allergens: { cas: string; name: string; pct: number }[] | null;
  /** Eigen drempel voor “bijna op”; leeg = de drempel uit de instellingen. */
  low_stock_g?: number | null;
  /** Effectieve IFRA, op de server berekend (withEffectiveIfra). */
  eff_ifra?: EffectiveIfra;
}

/** Domein-object voor een grondstof, met vererfde eigenschappen van het moedermateriaal. */
export interface Mat {
  id: string;
  name: string;
  dilutionPct: number;
  isSolvent: boolean;
  pricePerG: number | null;
  density: number | null;
  notePosition: Tier | null;
  family?: string | null;
  odorDesc?: string | null;
  strength: number | null;
  tenacityHours: number | null;
  ifra: Record<string, number> | null;
  noStandard: boolean;
  /** Effectieve IFRA van de server, als die er is. */
  eff?: EffectiveIfra;
  allergens: { cas: string; name: string; pct: number }[] | null;
}

export interface MaterialInsert {
  name: string;
  inci: string | null;
  cas: string | null;
  supplier_name: string | null;
  parent_id: string | null;
  dilution_pct: number;
  solvent: string | null;
  is_solvent: boolean;
  price: number | null;
  pack_g: number | null;
  density: number | null;
  odor_desc: string | null;
  family: string | null;
  note_position: Tier | null;
  tenacity_hours: number | null;
  strength: number | null;
  ifra: Record<string, number> | null;
  ifra_amendment?: string | null;
  allergens: { cas: string; name: string; pct: number }[] | null;
  low_stock_g?: number | null;
}

export const MATERIAL_COLS =
  'id,name,inci,cas,supplier_name,parent_id,dilution_pct,solvent,is_solvent,price,pack_g,density,odor_desc,family,note_position,tenacity_hours,strength,ifra,ifra_amendment,allergens,low_stock_g';