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
  /** Wat verandert, voor de voorvertoning: naam, formulegram en nieuwe gram, en in de batch het doel en het gewogen gewicht (C7). */
  changes: { name: string; from: number; to: number; batchFrom?: number; batchTo?: number }[];
  /** Grondstoffen die wel verschillen maar binnen de marge bleven en dus blijven zoals ze waren (met `only`). */
  kept: number;
}

/**
 * @param actual   gewogen gram per material_id (`actualByMaterial`), of null als niets gewogen is
 * @param skips    material_ids van overgeslagen regels
 * @param unmeasured material_ids van regels die niet gemeten zijn
 * @param only     alleen deze material_ids veranderen (buiten de marge, B15); zonder: elke gewogen grondstof
 * @param factor   het product van alle herschalingen (C1): gewogen / factor, zodat meeschalen de formule niet verandert
 * @returns null als de snapshot te oud is (geen regels met formulegram): dan verschijnt de knop niet.
 */
export function nextVersionFromActuals(
  snapshot: BatchSnapshot,
  actual: Map<string, number> | null,
  skips: string[],
  unmeasured: string[],
  only?: string[],
  factor = 1,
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
  const changes: FromActuals['changes'] = [];
  const allowed = only ? new Set(only) : null;
  let kept = 0;
  for (const [id, line] of byMaterial) {
    if (skip.has(id)) {
      skipped.push(line.name);
      continue;
    }
    const weighed = actual?.get(id);
    if (leaveOut.has(id) || weighed == null || line.planned <= 0) continue;
    const grams = Math.round(((line.grams * weighed) / factor / line.planned) * 1000) / 1000;
    if (Math.abs(grams - line.grams) < MIN_CHANGE_G) continue;
    /* Binnen de marge is pipetruis: die regel blijft zoals in de formule. */
    if (allowed && !allowed.has(id)) {
      kept += 1;
      continue;
    }
    items.push({ material_id: id, grams });
    changes.push({ name: line.name, from: Math.round(line.grams * 1000) / 1000, to: grams, batchFrom: line.planned * factor, batchTo: weighed });
  }
  return { items, skipped, changes, kept };
}

/**
 * E1: het volgende vrije versienummer van de formule (niet de versie van de batch + 1) en de eerste versie die al
 * uit de gewogen gewichten van deze batch werd gemaakt. Die herkennen we aan de notitie die de knop meegeeft
 * ("[AI {nummer}]: Made from the actual weights of batch {nummer}."), in elke taal (`notes`).
 * Een latere kloon neemt de notitie over, dus telt de laagste versie.
 */
export function versionsFromBatch(
  versions: { version: number | null; notes: string | null }[],
  fallback: number,
  batchNumber: string,
  notes: string[],
): { next: number; made: number | null } {
  const top = versions.reduce((max, v) => Math.max(max, Number(v.version) || 0), fallback);
  const marks = notes.map((note) => `[AI ${batchNumber}]: ${note.replace('{number}', batchNumber)}`);
  const made = versions
    .filter((v) => v.version != null && marks.some((mark) => (v.notes ?? '').includes(mark)))
    .reduce<number | null>((min, v) => (min == null || v.version! < min ? v.version! : min), null);
  return { next: top + 1, made };
}
