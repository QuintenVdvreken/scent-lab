/**
 * Concentraat en eindproduct.
 *
 * Een formule is het concentraat: alleen wat je componeert (geurstoffen, eventueel verdund).
 * Wat het wordt (een spray, een olie, een geurstokje) kies je apart: dat bepaalt hoeveel
 * concentraat er in het eindproduct gaat en welke drager de rest vult. IFRA geldt voor het eindproduct.
 */
import { maxSafeGrams } from '@/lib/formulas/knowledge';
import type { Mat } from '@/lib/types/materials';

export const PRODUCT_KINDS = ['spray', 'oil', 'home'] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export interface ProductSpec {
  kind: ProductKind;
  /** Gewichtsprocent concentraat (zoals je het weegt) in het eindproduct. */
  pct: number;
  /** De drager uit je grondstoffen: parfumalcohol, een olie, DPG… */
  carrierId: string | null;
}

export const PCT_RANGE = [0.5, 60] as const;
export const DEFAULT_PCT: Record<ProductKind, number> = { spray: 18, oil: 20, home: 20 };

export const isProductKind = (value: unknown): value is ProductKind =>
  typeof value === 'string' && (PRODUCT_KINDS as readonly string[]).includes(value);

const ALCOHOL_RE = /(ethanol|alcohol|alcool|parfumalcohol|sda ?40)/i;
const OIL_RE = /(jojoba|olie|\boil\b|fractionated|\bmct\b|caprylic|squala|kokos|coconut|amandel|almond|myristaat|myristate|\bipm\b)/i;

/** Welke soort drager is dit, afgaand op de naam? */
export function carrierKind(name: string): ProductKind | null {
  if (ALCOHOL_RE.test(name)) return 'spray';
  if (OIL_RE.test(name)) return 'oil';
  return null;
}

/**
 * Dragers die bij een soort product passen. Een spray draagt alcohol, een olieparfum een olie.
 * Een geurstokje of kamerspray mag elk oplosmiddel (DPG, IPM, TEC, alcohol…).
 */
export function carrierOptions<T extends { id: string; name: string }>(kind: ProductKind, solvents: T[]): T[] {
  if (kind === 'home') return solvents;
  return solvents.filter((s) => carrierKind(s.name) === kind);
}

export function pickCarrier<T extends { id: string; name: string }>(kind: ProductKind, solvents: T[], preferredId?: string | null): string | null {
  const options = carrierOptions(kind, solvents);
  if (preferredId && options.some((s) => s.id === preferredId)) return preferredId;
  return options[0]?.id ?? null;
}

export const clampPct = (pct: number) => Math.min(PCT_RANGE[1], Math.max(PCT_RANGE[0], pct));
export const round1 = (value: number) => Math.round(value * 10) / 10;

/** Hoeveel drager er bij een hoeveelheid concentraat hoort. */
export const carrierGrams = (concentrateG: number, pct: number) => (pct > 0 ? (concentrateG * (100 - pct)) / pct : 0);
/** Hoeveel eindproduct je krijgt uit een hoeveelheid concentraat. */
export const productGrams = (concentrateG: number, pct: number) => (pct > 0 ? (concentrateG * 100) / pct : 0);
/** Hoeveel concentraat je nodig hebt voor een hoeveelheid eindproduct. */
export const concentrateFor = (productG: number, pct: number) => (productG * pct) / 100;

export interface SplitItem {
  material_id: string;
  grams: number;
}

export interface SplitResult<T extends SplitItem> {
  concentrate: T[];
  product: ProductSpec;
  /** Ingevuld als een oude formule een drager tussen de geurstoffen had: die is eruit gehaald. */
  converted: { name: string; grams: number; swapped: boolean } | null;
}

/**
 * Leest een versie als concentraat plus product.
 * Oudere versies hadden de drager (alcohol, soms DPG) als gewone regel in de formule: die regel
 * wordt de keuze "wat wordt het", met dezelfde concentratie. Er gaat niets verloren.
 */
export function splitFormula<T extends SplitItem>(
  items: T[],
  materials: ReadonlyMap<string, { id: string; name: string; isSolvent: boolean }>,
  stored: { pct: number | null; kind: string | null; carrier: string | null },
  fallbackPct: number,
): SplitResult<T> {
  const solvents = [...materials.values()].filter((m) => m.isSolvent);

  // Alleen een versie met een bewaarde soort is al een concentraat; oudere versies kunnen wel een percentage hebben.
  if (isProductKind(stored.kind) && stored.pct != null && stored.pct > 0) {
    const kind = stored.kind;
    return {
      concentrate: items,
      product: { kind, pct: clampPct(Number(stored.pct)), carrierId: pickCarrier(kind, solvents, stored.carrier) },
      converted: null,
    };
  }

  const solventItems = items.filter((item) => materials.get(item.material_id)?.isSolvent && item.grams > 0);
  if (!solventItems.length) {
    return {
      concentrate: items,
      product: { kind: 'spray', pct: clampPct(fallbackPct), carrierId: pickCarrier('spray', solvents) },
      converted: null,
    };
  }

  // De drager is de grootste oplosmiddelregel; alcohol gaat voor bij gelijke stand.
  const score = (item: T) => item.grams * (carrierKind(materials.get(item.material_id)?.name ?? '') === 'spray' ? 1.0001 : 1);
  const carrierItem = [...solventItems].sort((a, b) => score(b) - score(a))[0];
  const concentrate = items.filter((item) => item !== carrierItem);
  const concentrateG = concentrate.reduce((sum, item) => sum + Math.max(0, item.grams), 0);
  const total = concentrateG + carrierItem.grams;
  const name = materials.get(carrierItem.material_id)?.name ?? '';
  const ownKind = carrierKind(name);
  // Aangevuld met DPG of een ander oplosmiddel: voor een parfum hoort daar alcohol.
  const kind: ProductKind = ownKind ?? 'spray';
  const carrierId = ownKind ? carrierItem.material_id : pickCarrier('spray', solvents);
  const pct = total > 0 && concentrateG > 0 ? clampPct(round1((concentrateG / total) * 100)) : clampPct(fallbackPct);
  return {
    concentrate,
    product: { kind, pct, carrierId },
    converted: { name, grams: carrierItem.grams, swapped: !ownKind },
  };
}

/**
 * Hoeveel gram van een grondstof er in je concentraat mag, zodat het eindproduct op `pct` %
 * onder de IFRA-limiet blijft. Een limiet L in het product is L·100/pct in het concentraat.
 */
export function maxSafeInConcentrate(
  material: Pick<Mat, 'isSolvent' | 'dilutionPct' | 'ifra'>,
  category: string,
  concentrateOthersG: number,
  pct: number,
  decimals = 3,
): { limitPct: number; maxGrams: number } | null {
  const limit = material.ifra?.[category];
  if (limit == null || !Number.isFinite(limit) || pct <= 0) return null;
  const inConcentrate = (limit * 100) / pct;
  const info = maxSafeGrams({ ...material, ifra: { [category]: inConcentrate } }, category, concentrateOthersG, null, decimals);
  return info ? { limitPct: limit, maxGrams: info.maxGrams } : null;
}

/**
 * De hoogste concentratie waarbij `isSafe` nog klopt (bv. geen IFRA-overschrijding).
 * Geeft `hi` terug als zelfs dat veilig is, 0 als zelfs `lo` te veel is.
 */
export function maxSafePct(isSafe: (pct: number) => boolean, lo: number = PCT_RANGE[0], hi = 40): number {
  if (isSafe(hi)) return hi;
  if (!isSafe(lo)) return 0;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 18; i++) {
    const mid = (a + b) / 2;
    if (isSafe(mid)) a = mid;
    else b = mid;
  }
  return Math.floor(a * 10) / 10;
}
