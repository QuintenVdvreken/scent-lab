export interface SavedAccordItem {
  material_id: string;
  /** Relatieve gewichtsdelen (worden bij laden geschaald naar het gekozen totaalgewicht). */
  grams: number;
}

export interface SavedAccord {
  id: string;
  name: string;
  items: SavedAccordItem[];
  created_at: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Leest opgeslagen akkoorden veilig uit `profiles.layout.accords`. */
export function parseSavedAccords(layout: Record<string, unknown> | null | undefined): SavedAccord[] {
  const raw = layout?.accords;
  if (!Array.isArray(raw)) return [];
  const out: SavedAccord[] = [];
  for (const entry of raw.slice(0, 40)) {
    if (!entry || typeof entry !== 'object') continue;
    const x = entry as Record<string, unknown>;
    const id = typeof x.id === 'string' && x.id.trim() ? x.id.trim().slice(0, 64) : '';
    const name = typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 80) : '';
    if (!id || !name || !Array.isArray(x.items)) continue;
    const items: SavedAccordItem[] = [];
    for (const line of x.items.slice(0, 40)) {
      if (!line || typeof line !== 'object') continue;
      const r = line as Record<string, unknown>;
      const mid = typeof r.material_id === 'string' ? r.material_id : '';
      const g = Number(r.grams);
      if (UUID_RE.test(mid) && Number.isFinite(g) && g > 0 && g <= 100_000) {
        items.push({ material_id: mid, grams: g });
      }
    }
    if (!items.length) continue;
    out.push({
      id,
      name,
      items,
      created_at: typeof x.created_at === 'string' ? x.created_at : new Date(0).toISOString(),
    });
  }
  return out;
}
