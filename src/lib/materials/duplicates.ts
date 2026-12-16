import type { MaterialRow } from '@/lib/types/materials';

/**
 * Normaliseert een materiaalnaam zonder accenten, hoofdletters en leestekens,
 * zodat bv. "Benzoë Siam" en "benzoe-siam" als dezelfde naam worden herkend.
 */
export function materialDupKey(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/** Normaliseert een CAS-nummer door spaties te strippen. */
export function normalizeCasKey(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

export function hasIfraLimits(ifra: Record<string, number> | null | undefined): boolean {
  return ifra != null && Object.keys(ifra).length > 0;
}

export function materialFilledCount(row: MaterialRow): number {
  const fields: unknown[] = [
    row.inci,
    row.cas,
    row.supplier_name,
    row.price,
    row.pack_g,
    row.density,
    row.odor_desc,
    row.family,
    row.note_position,
    row.tenacity_hours,
    row.strength,
    hasIfraLimits(row.ifra) || row.ifra_amendment === 'none' ? true : null,
    row.allergens && row.allergens.length > 0 ? true : null,
  ];
  return fields.filter((v) => v != null && v !== '').length;
}

/** Rangorde voor hoe gezaghebbend een IFRA-bron is (hoger = betrouwbaarder). */
function ifraAuthority(ifra: Record<string, number> | null | undefined, amendment: string | null | undefined): number {
  if (hasIfraLimits(ifra)) {
    return amendment === '51-annex' ? 2 : 3;
  }
  if (amendment === 'none') return 1;
  return 0;
}

/**
 * Berekent een veilige update-patch om `incoming` (bv. een dubbel record of nieuw formulier)
 * samen te voegen in `target` (de te bewaren grondstof):
 * - lege velden van `target` worden aangevuld vanuit `incoming`
 * - bij IFRA wint een sterkere bron (PDF/directe standaard > 51-annex > 'none' > leeg),
 *   of `incoming` wanneer `preferIncomingSafety` aan staat (bv. bij "Bestaande bijwerken")
 * - allergenen worden per CAS samengevoegd zonder verlies
 */
export function computeMergedMaterialPatch(
  target: Partial<MaterialRow>,
  incoming: Partial<MaterialRow>,
  options?: { preferIncomingSafety?: boolean },
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const scalarKeys = [
    'inci',
    'cas',
    'supplier_name',
    'price',
    'pack_g',
    'density',
    'odor_desc',
    'family',
    'note_position',
    'tenacity_hours',
    'strength',
    'low_stock_g',
    'solvent',
  ] as const;

  for (const key of scalarKeys) {
    const cur = target[key];
    const next = incoming[key];
    if ((cur == null || cur === '') && next != null && next !== '') {
      patch[key] = next;
    }
  }

  const targetAuth = ifraAuthority(target.ifra, target.ifra_amendment);
  const incomingAuth = ifraAuthority(incoming.ifra, incoming.ifra_amendment);
  const preferSafety = Boolean(options?.preferIncomingSafety);

  if (incomingAuth > 0 && (incomingAuth > targetAuth || (preferSafety && hasIfraLimits(incoming.ifra)))) {
    if (hasIfraLimits(incoming.ifra)) {
      patch.ifra = preferSafety && hasIfraLimits(target.ifra) && targetAuth >= incomingAuth
        ? { ...target.ifra, ...incoming.ifra }
        : incoming.ifra;
      patch.ifra_amendment = incoming.ifra_amendment ?? target.ifra_amendment ?? null;
    } else {
      /* Only 'none' can outrank an empty target without limits of its own. */
      patch.ifra = null;
      patch.ifra_amendment = 'none';
    }
  } else if (!target.ifra_amendment && incoming.ifra_amendment && hasIfraLimits(target.ifra)) {
    patch.ifra_amendment = incoming.ifra_amendment;
  }

  const targetAllergens = target.allergens ?? [];
  const incomingAllergens = incoming.allergens ?? [];
  if (incomingAllergens.length > 0) {
    const byCas = new Map<string, { name: string; cas: string; pct: number }>();
    if (preferSafety) {
      for (const a of targetAllergens) if (a.cas?.trim()) byCas.set(a.cas.trim(), a);
      for (const a of incomingAllergens) if (a.cas?.trim()) byCas.set(a.cas.trim(), a);
    } else {
      for (const a of incomingAllergens) if (a.cas?.trim()) byCas.set(a.cas.trim(), a);
      for (const a of targetAllergens) if (a.cas?.trim()) byCas.set(a.cas.trim(), a);
    }
    const merged = [...byCas.values()];
    const changed =
      merged.length !== targetAllergens.length ||
      merged.some((a) => {
        const old = targetAllergens.find((o) => o.cas?.trim() === a.cas.trim());
        return !old || old.pct !== a.pct;
      });
    if (changed) patch.allergens = merged;
  }

  return patch;
}

export interface DupItem {
  id: string;
  name: string;
  cas: string | null;
  stock: number | null;
  ifraLabel: string | null;
  ifraIsDirect: boolean;
  filled: number;
  recommended: boolean;
}

export interface DupGroup {
  key: string;
  reason: 'cas' | 'name' | 'both';
  sharedValue: string;
  items: DupItem[];
}

/**
 * Groepeert mogelijke dubbele moedermaterialen via connected components (zelfde CAS of zelfde genormaliseerde naam),
 * zodat overlappende matches één nette groep vormen zonder dubbele kaarten.
 */
export function findDuplicateGroups(
  rows: MaterialRow[],
  stock: Record<string, number>,
  category: string,
  locale: 'nl' | 'en',
): DupGroup[] {
  const parents = rows.filter((r) => !r.parent_id);
  const n = parents.length;
  if (n < 2) return [];

  const uf = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (uf[x] === x ? x : (uf[x] = find(uf[x])));
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) uf[rb] = ra;
  };

  const byCas = new Map<string, number[]>();
  const byName = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const cas = normalizeCasKey(parents[i].cas);
    if (cas) {
      const list = byCas.get(cas) ?? [];
      list.push(i);
      byCas.set(cas, list);
    }
    const nk = materialDupKey(parents[i].name);
    if (nk) {
      const list = byName.get(nk) ?? [];
      list.push(i);
      byName.set(nk, list);
    }
  }

  for (const list of byCas.values()) {
    for (let i = 1; i < list.length; i++) unite(list[0], list[i]);
  }
  for (const list of byName.values()) {
    for (let i = 1; i < list.length; i++) unite(list[0], list[i]);
  }

  const components = new Map<number, MaterialRow[]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const list = components.get(root) ?? [];
    list.push(parents[i]);
    components.set(root, list);
  }

  const groups: DupGroup[] = [];
  for (const list of components.values()) {
    if (list.length < 2) continue;

    const casCounts = new Map<string, number>();
    const nameCounts = new Map<string, number>();
    for (const r of list) {
      const c = normalizeCasKey(r.cas);
      if (c) casCounts.set(c, (casCounts.get(c) ?? 0) + 1);
      const nk = materialDupKey(r.name);
      if (nk) nameCounts.set(nk, (nameCounts.get(nk) ?? 0) + 1);
    }
    const sharedCas = [...casCounts.entries()].find(([, count]) => count >= 2)?.[0] ?? '';
    const sharedName = [...nameCounts.entries()].find(([, count]) => count >= 2)?.[0] ?? '';
    const reason: DupGroup['reason'] = sharedCas && sharedName ? 'both' : sharedCas ? 'cas' : 'name';

    const scored = list.map((r) => {
      const filled = materialFilledCount(r);
      const auth = ifraAuthority(r.ifra, r.ifra_amendment);
      const limit = r.ifra?.[category];
      const ifraLabel =
        limit != null
          ? `${r.ifra_amendment === '51-annex' ? '~' : ''}${limit}%`
          : !hasIfraLimits(r.ifra) && (r.ifra_amendment === 'none' || r.is_solvent)
            ? locale === 'nl'
              ? 'Geen limiet'
              : 'No limit'
            : null;
      return {
        row: r,
        filled,
        score: auth * 100 + filled * 10 + (stock[r.id] != null ? 1 : 0),
        ifraLabel,
        ifraIsDirect: auth === 3,
      };
    });
    scored.sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name));
    const bestId = scored[0].row.id;

    groups.push({
      key: list.map((r) => r.id).sort().join('|'),
      reason,
      sharedValue: sharedCas || list[0].name,
      items: scored.map((entry) => ({
        id: entry.row.id,
        name: entry.row.name,
        cas: entry.row.cas,
        stock: stock[entry.row.id] ?? null,
        ifraLabel: entry.ifraLabel,
        ifraIsDirect: entry.ifraIsDirect,
        filled: entry.filled,
        recommended: entry.row.id === bestId,
      })),
    });
  }

  return groups.sort((a, b) => a.items[0].name.localeCompare(b.items[0].name));
}
