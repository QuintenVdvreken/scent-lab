import { totals, pureGrams, type FormulaLine } from '@/lib/formulas/calc';
import { checkIfra, type IfraLine } from '@/lib/ifra/check';
import { allergenDeclaration, type AllergenRef, type AllergenLine } from '@/lib/formulas/allergens';
import type { MaterialRow, Mat, MATERIAL_COLS, Tier } from '@/lib/types/materials';

/** Een verdunning erft beperkingen, allergenen, positie en sterkte van het moedermateriaal. IFRA en allergenen gaan over de pure stof. */
export function resolveMaterials(rows: MaterialRow[]): Mat[] {
  const by = new Map(rows.map((r) => [r.id, r]));
  const ppg = (r: MaterialRow) => (r.price != null && r.pack_g ? r.price / r.pack_g : null);
  return rows.map((r) => {
    const p = r.parent_id ? by.get(r.parent_id) : undefined;
    const parentPpg = p ? ppg(p) : null;
    /* Met `eff_ifra` van de server (withEffectiveIfra) is die de bron; anders het oude gedrag: eigen of moederwaarde. */
    const eff = r.eff_ifra;
    const effIfra = eff ? eff.limits : r.ifra ?? p?.ifra ?? null;
    const hasLimits = effIfra != null && Object.keys(effIfra).length > 0;
    return {
      id: r.id, name: r.name, dilutionPct: r.dilution_pct, isSolvent: r.is_solvent, pricePerG: ppg(r) ?? (parentPpg != null ? (parentPpg * r.dilution_pct) / 100 : null), density: r.density ?? p?.density ?? null,
      notePosition: r.note_position ?? p?.note_position ?? null,
      family: r.family || p?.family || null,
      odorDesc: r.odor_desc || p?.odor_desc || null,
      strength: r.strength ?? p?.strength ?? null, tenacityHours: r.tenacity_hours ?? p?.tenacity_hours ?? null,
      ifra: hasLimits ? effIfra : null, allergens: r.allergens ?? p?.allergens ?? null,
      noStandard: eff ? eff.basis === 'no_standard' : !hasLimits && (r.ifra_amendment ?? p?.ifra_amendment) === 'none',
      ...(eff ? { eff } : {}),
    };
  });
}
export interface Line { key: string; material: Mat; grams: number; flag?: 'strong' | 'weak' | null; /** De laag die je zelf koos; leeg = die van de grondstof. */ layer?: Tier | null }
export const STRENGTH_FACTOR: Record<number, number> = { 1: 1, 2: 2, 3: 4, 4: 8 };
export const FINISHED_DENSITY = 0.9;

/**
 * Zet de gewogen teststrip-houdbaarheid (uren op mouillette) + concentraat-% om
 * naar een realistische draagtijd op de huid (typisch ~1,5 tot 14 uur).
 */
export function estimateSkinLongevity(avgBlotterHours: number, concentratePct: number): number {
  if (!(avgBlotterHours > 0)) return 0;
  const base = 1.1 + 1.9 * Math.log(1 + avgBlotterHours / 3);
  const concFactor =
    concentratePct > 0
      ? Math.min(1.35, Math.max(0.65, Math.pow(concentratePct / 15, 0.22)))
      : 1;
  return Math.min(16, Math.max(0.5, base * concFactor));
}

export function analyse(lines: Line[], category: string, refs: AllergenRef[]) {
  const fl: FormulaLine[] = lines.map((l) => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent }));
  const t = totals(fl);
  const pure = new Map(t.perLine.map((p) => [p.id, p]));
  const aroma = lines.filter((l) => !l.material.isSolvent && l.grams > 0);
  const pyramid: Record<Tier, { key: string; name: string; weight: number }[]> = { top: [], heart: [], base: [] };
  const unplaced: string[] = [], missingStrength: string[] = [];
  for (const l of aroma) { const pos = l.layer ?? l.material.notePosition; if (pos) pyramid[pos].push({ key: l.key, name: l.material.name, weight: pure.get(l.key)!.purePct }); else unplaced.push(l.material.name); }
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
  const longevityHours = lg ? estimateSkinLongevity(lh / lg, t.concentratePct) : null;
  const ifra = checkIfra(lines.map((l): IfraLine => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent, name: l.material.name, limits: l.material.ifra, noStandard: l.material.noStandard, eff: l.material.eff })), category);
  const allergens = allergenDeclaration(lines.map((l): AllergenLine => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent, name: l.material.name, composition: l.material.allergens ? l.material.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null })), refs);
  let cost = 0; const missingPrice: string[] = [];
  for (const l of lines) { if (l.grams <= 0) continue; const p = l.material.pricePerG; if (p == null) { if (!l.material.isSolvent) missingPrice.push(l.material.name); continue; } cost += l.grams * p; }
  return { totals: t, pyramid, unplaced, influence, missingStrength, projection, longevityHours, ifra, allergens, cost: { total: cost, perMl: t.totalGrams > 0 ? cost / (t.totalGrams / FINISHED_DENSITY) : null, missingPrice } };
}
