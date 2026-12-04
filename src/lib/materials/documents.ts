/** Combineert geëxtraheerde velden uit meerdere document-hits (bijv. los IFRA-certificaat + SDS). */
export function mergeDocumentHits(hits: Record<string, unknown>[]): Record<string, unknown> {
  if (!hits.length) return {};
  if (hits.length === 1) return hits[0];

  const merged: Record<string, unknown> = { ...hits[0] };

  for (const key of ['name', 'inci', 'cas', 'supplier', 'ufi', 'family', 'odor_desc', 'solvent', 'ifra_amendment']) {
    if (!merged[key]) {
      for (const h of hits.slice(1)) {
        if (h[key]) {
          merged[key] = h[key];
          break;
        }
      }
    }
  }

  for (const key of ['density', 'dilution_pct', 'strength', 'tenacity_hours', 'molWeight']) {
    if (merged[key] == null) {
      for (const h of hits.slice(1)) {
        if (h[key] != null) {
          merged[key] = h[key];
          break;
        }
      }
    }
  }

  const ifraMap: Record<string, number> = {};
  for (const h of hits) {
    const ifra = h.ifra as Record<string, number> | null;
    if (ifra) Object.assign(ifraMap, ifra);
  }
  if (Object.keys(ifraMap).length) merged.ifra = ifraMap;

  const allergenMap = new Map<string, { name: string; cas: string; pct: number }>();
  for (const h of hits) {
    const allergens = h.allergens as { name: string; cas: string; pct: number }[] | null;
    if (allergens) {
      for (const a of allergens) {
        const prev = allergenMap.get(a.cas);
        if (!prev || a.pct > prev.pct) allergenMap.set(a.cas, a);
      }
    }
  }
  if (allergenMap.size) merged.allergens = [...allergenMap.values()];

  const constituentMap = new Map<string, { name: string; cas: string; pct: number; isAllergen: boolean }>();
  for (const h of hits) {
    const constituents = h.constituents as { name: string; cas: string; pct: number; isAllergen: boolean }[] | null;
    if (constituents) {
      for (const c of constituents) {
        const prev = constituentMap.get(c.cas);
        if (!prev || c.pct > prev.pct) constituentMap.set(c.cas, c);
      }
    }
  }
  if (constituentMap.size) merged.constituents = [...constituentMap.values()];

  if (!merged.note_position) {
    for (const h of hits.slice(1)) {
      if (h.note_position) {
        merged.note_position = h.note_position;
        break;
      }
    }
  }

  const sources = new Set<string>();
  for (const h of hits) {
    const s = h.sources as string[] | undefined;
    if (s) s.forEach((src) => sources.add(src));
  }
  merged.sources = [...sources];

  return merged;
}
