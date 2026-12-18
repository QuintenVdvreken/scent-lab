/*
 * "Maak v{n} van de gewogen gewichten": de volgende versie krijgt wat je echt woog, niet het plan.
 * Puur: per grondstof grams_nieuw = formulegram × gewogen / gepland. Draagstof, niet gemeten en overgeslagen
 * regels blijven in de nieuwe versie zoals ze waren; alleen regels die echt verschillen gaan mee.
 */
import type { BatchSnapshot } from '@/lib/batches/snapshot';

/** Kleiner verschil dan dit telt niet (de formule rondt af op 0,001 g). */
export const MIN_CHANGE_G = 0.0005;

export interface FromActuals {
  items: { material_id: string; grams: number }[];
  /** Namen van overgeslagen regels die ongewijzigd blijven (voor de notitie). */
  skipped: string[];
}

/**
 * @param actual   gewogen gram per material_id (`actualByMaterial`), of null als niets gewogen is
 * @param skips    material_ids van overgeslagen regels
 * @param unmeasured material_ids van regels die niet gemeten zijn
 * @returns null als de snapshot te oud is (geen regels met formulegram): dan verschijnt de knop niet.
 */
export function nextVersionFromActuals(
  snapshot: BatchSnapshot,
  actual: Map<string, number> | null,
  skips: string[],
  unmeasured: string[],
): FromActuals | null {
  const snapItems = snapshot.items ?? [];
  if (!snapItems.length || snapItems.some((i) => !Number.isFinite(i.grams) || !Number.isFinite(i.planned_g))) return null;
  const carrierId = snapshot.product?.carrier_id ?? null;
  const skip = new Set(skips);
  const leaveOut = new Set(unmeasured);

  /* Een grondstof kan twee keer in de formule staan: samen rekenen, want de nieuwe versie past per grondstof aan. */
  const byMaterial = new Map<string, { name: string; grams: number; planned: number }>();
  for (const item of snapItems) {
    if (item.carrier || item.material_id === carrierId) continue;
    const cur = byMaterial.get(item.material_id) ?? { name: item.name, grams: 0, planned: 0 };
    cur.grams += item.grams;
    cur.planned += item.planned_g;
    byMaterial.set(item.material_id, cur);
  }

  const items: FromActuals['items'] = [];
  const skipped: string[] = [];
  for (const [id, line] of byMaterial) {
    if (skip.has(id)) {
      skipped.push(line.name);
      continue;
    }
    const weighed = actual?.get(id);
    if (leaveOut.has(id) || weighed == null || line.planned <= 0) continue;
    const grams = Math.round(((line.grams * weighed) / line.planned) * 1000) / 1000;
    if (Math.abs(grams - line.grams) >= MIN_CHANGE_G) items.push({ material_id: id, grams });
  }
  return { items, skipped };
}
