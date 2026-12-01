import { totals, pureGrams, type FormulaLine } from './formula';
import { checkIfra, type IfraLine } from './ifra';
import { allergenDeclaration, type AllergenRef, type AllergenLine } from './allergens';
export type Tier = 'top' | 'heart' | 'base';
export interface MaterialRow {
  id: string; name: string; inci: string | null; cas: string | null; supplier_name: string | null; parent_id: string | null; dilution_pct: number; solvent: string | null; is_solvent: boolean;
  price: number | null; pack_g: number | null; density: number | null; odor_desc: string | null; family: string | null; note_position: Tier | null; tenacity_hours: number | null; strength: number | null;
  ifra: Record<string, number> | null; ifra_amendment?: string | null; allergens: { cas: string; name: string; pct: number }[] | null;
  /** Eigen drempel voor “bijna op”; leeg = de drempel uit de instellingen. */
  low_stock_g?: number | null;
}
export const MATERIAL_COLS = 'id,name,inci,cas,supplier_name,parent_id,dilution_pct,solvent,is_solvent,price,pack_g,density,odor_desc,family,note_position,tenacity_hours,strength,ifra,ifra_amendment,allergens,low_stock_g';
export interface Mat { id: string; name: string; dilutionPct: number; isSolvent: boolean; pricePerG: number | null; density: number | null; notePosition: Tier | null; strength: number | null; tenacityHours: number | null; ifra: Record<string, number> | null; noStandard: boolean; allergens: { cas: string; name: string; pct: number }[] | null }
/** Een verdunning erft beperkingen, allergenen, positie en sterkte van het moedermateriaal. IFRA en allergenen gaan over de pure stof. */
export function resolveMaterials(rows: MaterialRow[]): Mat[] {
  const by = new Map(rows.map((r) => [r.id, r]));
  const ppg = (r: MaterialRow) => (r.price != null && r.pack_g ? r.price / r.pack_g : null);
  return rows.map((r) => {
    const p = r.parent_id ? by.get(r.parent_id) : undefined;
    const parentPpg = p ? ppg(p) : null;
    return {
      id: r.id, name: r.name, dilutionPct: r.dilution_pct, isSolvent: r.is_solvent, pricePerG: ppg(r) ?? (parentPpg != null ? (parentPpg * r.dilution_pct) / 100 : null), density: r.density ?? p?.density ?? null,
      notePosition: r.note_position ?? p?.note_position ?? null, strength: r.strength ?? p?.strength ?? null, tenacityHours: r.tenacity_hours ?? p?.tenacity_hours ?? null,
      ifra: r.ifra ?? p?.ifra ?? null, allergens: r.allergens ?? p?.allergens ?? null,
      noStandard: (r.ifra ?? p?.ifra) == null && (r.ifra_amendment ?? p?.ifra_amendment) === 'none',
    };
  });
}
export interface Line { key: string; material: Mat; grams: number; flag?: 'strong' | 'weak' | null }
export const STRENGTH_FACTOR: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8 };
export const FINISHED_DENSITY = 0.9;
export function analyse(lines: Line[], category: string, refs: AllergenRef[]) {
  const fl: FormulaLine[] = lines.map((l) => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent }));
  const t = totals(fl);
  const pure = new Map(t.perLine.map((p) => [p.id, p]));
  const aroma = lines.filter((l) => !l.material.isSolvent && l.grams > 0);
  const pyramid: Record<Tier, { key: string; name: string; weight: number }[]> = { top: [], heart: [], base: [] };
  const unplaced: string[] = [], missingStrength: string[] = [];
  for (const l of aroma) { const pos = l.material.notePosition; if (pos) pyramid[pos].push({ key: l.key, name: l.material.name, weight: pure.get(l.key)!.purePct }); else unplaced.push(l.material.name); }
  for (const k of Object.keys(pyramid) as Tier[]) pyramid[k].sort((a, b) => b.weight - a.weight);
  const infl: { key: string; name: string; score: number }[] = [];
  let pg = 0, ps = 0, lg = 0, lh = 0;
  for (const l of aroma) {
    const pgm = pureGrams(fl.find((f) => f.id === l.key)!);
    const s = l.material.strength;
    if (!s) missingStrength.push(l.material.name); else { infl.push({ key: l.key, name: l.material.name, score: pgm * STRENGTH_FACTOR[s] }); pg += pgm; ps += pgm * s; }
    if (l.material.tenacityHours != null) { lg += pgm; lh += pgm * l.material.tenacityHours; }
  }
  const sum = infl.reduce((a, x) => a + x.score, 0);
  const influence = infl.map((x) => ({ ...x, share: sum ? x.score / sum : 0 })).sort((a, b) => b.share - a.share);
  const projection = pg ? 1 + ((ps / pg - 1) / 3) * 4 : null;
  const longevityHours = lg ? lh / lg : null;
  const ifra = checkIfra(lines.map((l): IfraLine => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent, name: l.material.name, limits: l.material.ifra, noStandard: l.material.noStandard })), category);
  const allergens = allergenDeclaration(lines.map((l): AllergenLine => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent, name: l.material.name, composition: l.material.allergens ? l.material.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null })), refs);
  let cost = 0; const missingPrice: string[] = [];
  for (const l of lines) { if (l.grams <= 0) continue; const p = l.material.pricePerG; if (p == null) { if (!l.material.isSolvent) missingPrice.push(l.material.name); continue; } cost += l.grams * p; }
  return { totals: t, pyramid, unplaced, influence, missingStrength, projection, longevityHours, ifra, allergens, cost: { total: cost, perMl: t.totalGrams > 0 ? cost / (t.totalGrams / FINISHED_DENSITY) : null, missingPrice } };
}
