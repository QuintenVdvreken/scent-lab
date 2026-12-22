/*
 * Iets toevoegen aan een batch die al gemengd is. De toevoeging staat in batches.snapshot.adds, niet in label:
 * het label is via de publieke kaart te lezen.
 */
import type { BatchSnapshot } from '@/lib/batches/snapshot';
import { makeFormat } from '@/lib/utils/format';

/** Hoe de batch was voor de toevoeging, om te annuleren. Weg zodra ze gewogen is. */
export interface AddBefore {
  status: string;
  formula_version_id: string | null;
  snapshot: Omit<BatchSnapshot, 'adds'>;
  weigh: unknown;
  unmeasured: string[];
  finished_at: string | null;
  maturation_until: string | null;
  maturation_days: number | null;
  bottles: number | null;
  bottle_ml: number | null;
  target_g: number | null;
}
export interface BatchAdd {
  id: string;
  at: string;
  done_at: string | null;
  /** De nieuwe regels. */
  item_ids: string[];
  /** Regels die al in het glas zaten: die veranderen nooit meer. */
  mixed_ids: string[];
  /** De formuleversie die voor deze toevoeging gemaakt is. */
  version_id: string | null;
  /** Waarom: wat je rook of wilde. */
  why?: string;
  before?: AddBefore;
}
export const MAX_ADDS = 10;

const ids = (raw: unknown) => (Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []);
const text = (raw: unknown) => (typeof raw === 'string' ? raw : null);

export function readAdds(snapshot: unknown): BatchAdd[] {
  const raw = (snapshot as { adds?: unknown } | null | undefined)?.adds;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry: Record<string, unknown> | null) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') return [];
    const before = entry.before && typeof entry.before === 'object' ? (entry.before as AddBefore) : undefined;
    return [{ id: entry.id, at: text(entry.at) ?? '', done_at: text(entry.done_at), item_ids: ids(entry.item_ids), mixed_ids: ids(entry.mixed_ids), version_id: text(entry.version_id), ...(text(entry.why) ? { why: text(entry.why)! } : {}), ...(before ? { before } : {}) }];
  });
}

/** Een toevoeging in één regel: "Zoeter: 0,05 g Vanilline". */
export function addText(add: Pick<BatchAdd, 'item_ids' | 'why'>, rows: ReadonlyMap<string, { material_id: string; planned_g: number; actual_g: number | null }>, nameOf: (materialId: string) => string, locale: 'nl' | 'en') {
  const f = makeFormat(locale);
  const what = add.item_ids.flatMap((id) => {
    const row = rows.get(id);
    return row ? [`${f.g(Number(row.actual_g ?? row.planned_g), { dp: 3 })} ${nameOf(row.material_id)}`] : [];
  });
  return [add.why, what.join(', ')].filter(Boolean).join(': ');
}

/** De toevoeging die nog gewogen moet worden. */
export const openAdd = (snapshot: unknown): BatchAdd | null => readAdds(snapshot).find((add) => !add.done_at) ?? null;

/** De snapshot met de open toevoeging afgesloten, of null als er geen open is. */
export function closeAdd<T extends BatchSnapshot>(snapshot: T, at: string): T | null {
  if (!openAdd(snapshot)) return null;
  return {
    ...snapshot,
    adds: readAdds(snapshot).map((add) => {
      if (add.done_at) return add;
      const rest = { ...add, done_at: at };
      delete rest.before;
      return rest;
    }),
  };
}

/** Regels die al in het glas zitten: gemengd voor een toevoeging, of overgegoten uit een andere batch. */
export const mixedIds = (snapshot: BatchSnapshot) => new Set([...(readBase(snapshot)?.item_ids ?? []), ...readAdds(snapshot).flatMap((add) => add.mixed_ids)]);

/** Waar deze batch van afgesplitst is. */
export interface SnapBase {
  batch_id: string;
  /** Het nummer blijft leesbaar als de batch zelf weg is. */
  number: string;
  /** Het geplande deel uit het glas. */
  taken_g: number;
  /** Pas gezet als alle regels hun gewicht hebben. */
  poured_at: string | null;
  item_ids: string[];
}
export function readBase(snapshot: unknown): SnapBase | null {
  const raw = (snapshot as { base?: Record<string, unknown> } | null | undefined)?.base;
  if (!raw || typeof raw !== 'object' || typeof raw.batch_id !== 'string') return null;
  return { batch_id: raw.batch_id, number: text(raw.number) ?? '', taken_g: Number(raw.taken_g) || 0, poured_at: text(raw.poured_at), item_ids: ids(raw.item_ids) };
}

/** De regels van deze batches die uit een andere batch komen: die gaan niet (nog eens) van je voorraad af. */
export const baseIds = (batches: { snapshot?: unknown; base?: unknown }[]) => new Set(batches.flatMap((batch) => readBase('base' in batch ? { base: batch.base } : batch.snapshot)?.item_ids ?? []));
