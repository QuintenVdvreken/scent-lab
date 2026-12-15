import type { AllergenRef } from '@/lib/formulas/allergens';
import { suggestLabel, type BoardStage, type LabelItem, type StageModules } from '@/lib/batches/calc';
import { estimateSkinLongevity, FINISHED_DENSITY, STRENGTH_FACTOR } from '@/lib/formulas/atelier';

export type BatchVerdict = 'keep' | 'adjust' | 'reject';
export type ScentBalance = 'too_strong' | 'balanced' | 'too_weak';

export interface BatchReviewItemNote {
  balance?: ScentBalance | null;
  note?: string;
}

export interface BatchReviewPayload {
  verdict?: BatchVerdict | null;
  summary?: string;
  items?: Record<string, BatchReviewItemNote>;
  updated_at?: string;
}

export interface BatchLabelPayload {
  ingredients?: string[];
  allergens?: string[];
  version?: number;
  concentrate_pct?: number;
  inspiration?: string | null;
  pyramid?: {
    top: string[];
    heart: string[];
    base: string[];
  };
  projection?: number | null;
  longevity_hours?: number | null;
  created_on?: string;
  finished_at?: string | null;
  review?: BatchReviewPayload | null;
  workflow?: {
    stages: BoardStage[];
    modules: StageModules;
  } | null;
}

export interface EnrichedLabelMaterial extends LabelItem {
  notePosition?: 'top' | 'heart' | 'base' | null;
  strength?: number | null;
  tenacityHours?: number | null;
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export function estimatedMlFromGrams(grams: number, density = FINISHED_DENSITY) {
  if (!(grams > 0)) return 0;
  return round1(grams / density);
}

export function defaultBottleSplitFromGrams(grams: number, density = FINISHED_DENSITY) {
  const ml = estimatedMlFromGrams(grams, density);
  return {
    bottles: 1,
    bottle_ml: Math.max(1, Math.round(ml)),
  };
}

/** Wat de batch is, zoals in de snapshot: een product met een sterkte, of een proefje van alleen het concentraat. */
export type SnapProductKind = 'spray' | 'oil' | 'home' | 'trial';

/**
 * De klasse op het etiket komt uit wat je maakte, niet uit een berekening op de regels.
 * Alleen een spray met een sterkte krijgt een klasse (EdT, EdP, Extrait). Olie en iets voor in huis krijgen
 * geen parfumklasse. Een proefje of concentraat is "niet voor de huid" en krijgt ook geen klasse.
 */
export function concentrationFor(product: { kind?: string | null; pct?: number | null } | null | undefined): {
  kind: SnapProductKind | null;
  cls: string | null;
  pct: number | null;
  concentrate: boolean;
} {
  const kind = product?.kind;
  if (!product || kind === 'trial' || kind == null) return { kind: kind === 'trial' ? 'trial' : null, cls: null, pct: null, concentrate: true };
  const pct = product.pct != null && Number(product.pct) > 0 ? Number(product.pct) : null;
  if (kind === 'spray') return { kind: 'spray', cls: pct != null ? concentrationClass(pct) : null, pct, concentrate: false };
  if (kind === 'oil' || kind === 'home') return { kind, cls: null, pct, concentrate: false };
  return { kind: null, cls: null, pct: null, concentrate: true };
}

export function concentrationClass(pct: number): string {
  if (pct >= 20) return 'Extrait de Parfum';
  if (pct >= 15) return 'Eau de Parfum';
  if (pct >= 5) return 'Eau de Toilette';
  if (pct >= 2) return 'Eau de Cologne';
  return 'Eau Fraîche';
}

/**
 * Berekent automatisch alle veilige publieke gegevens voor etiket en QR-kaart:
 * INCI-ingrediënten, allergenen, concentratie, geurpiramide en draagprofiel (zonder grammen te tonen).
 */
export function buildBatchLabelSummary(
  items: EnrichedLabelMaterial[],
  refs: AllergenRef[],
  meta?: { version?: number; inspiration?: string | null; created_on?: string },
) {
  const { ingredients, allergens, missing } = suggestLabel(items, refs);

  const totalGrams = items.reduce((sum, i) => sum + Math.max(0, i.grams), 0);
  /* Zuivere geurstof: een grondstof op 10% telt voor een tiende, net als in The Lab. */
  const aromaGrams = items.filter((i) => !i.isSolvent).reduce((sum, i) => sum + (Math.max(0, i.grams) * (i.dilutionPct ?? 100)) / 100, 0);
  const concentratePct = totalGrams > 0 ? round1((aromaGrams / totalGrams) * 100) : 0;

  const pyramid: { top: string[]; heart: string[]; base: string[] } = { top: [], heart: [], base: [] };
  const buckets: Record<'top' | 'heart' | 'base', { name: string; w: number }[]> = { top: [], heart: [], base: [] };

  let pg = 0;
  let ps = 0;
  let lg = 0;
  let lh = 0;

  for (const item of items) {
    if (item.isSolvent || item.grams <= 0) continue;
    const pureG = (item.grams * item.dilutionPct) / 100;
    if (item.notePosition) {
      buckets[item.notePosition].push({ name: item.name, w: pureG });
    }
    if (item.strength) {
      pg += pureG;
      ps += pureG * item.strength;
      void STRENGTH_FACTOR;
    }
    if (item.tenacityHours != null) {
      lg += pureG;
      lh += pureG * item.tenacityHours;
    }
  }

  for (const tier of ['top', 'heart', 'base'] as const) {
    const seen = new Set<string>();
    pyramid[tier] = buckets[tier]
      .sort((a, b) => b.w - a.w)
      .map((entry) => entry.name)
      .filter((name) => {
        const key = name.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  const projection = pg > 0 ? round1(1 + ((ps / pg - 1) / 3) * 4) : null;
  const longevityHours = lg > 0 ? round1(estimateSkinLongevity(lh / lg, concentratePct)) : null;

  const payload: BatchLabelPayload = {
    ingredients,
    allergens,
    ...(meta?.version != null ? { version: meta.version } : {}),
    concentrate_pct: concentratePct,
    ...(meta?.inspiration !== undefined ? { inspiration: meta.inspiration } : {}),
    pyramid,
    projection,
    longevity_hours: longevityHours,
    ...(meta?.created_on ? { created_on: meta.created_on } : {}),
  };

  return {
    payload,
    ingredients,
    allergens,
    missing,
    totalGrams,
    estimatedMl: estimatedMlFromGrams(totalGrams),
    concentratePct,
    pyramid,
    projection,
    longevityHours,
  };
}
