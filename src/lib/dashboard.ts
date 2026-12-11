/*
 * Het dashboard als blokken die je toont, verbergt en verplaatst. De volgorde staat in profiles.layout.dashboard.
 */

export const DASHBOARD_BLOCKS = ['kpis', 'today', 'maturation', 'evals', 'continue', 'milestones', 'stock', 'recent'] as const;
export type DashboardBlock = (typeof DASHBOARD_BLOCKS)[number];
export type DashboardColumn = 'top' | 'main' | 'side';

export interface DashboardSlot {
  key: DashboardBlock;
  col: DashboardColumn;
  hidden: boolean;
}

export const DEFAULT_DASHBOARD: DashboardSlot[] = [
  { key: 'kpis', col: 'top', hidden: false },
  { key: 'today', col: 'main', hidden: false },
  { key: 'maturation', col: 'main', hidden: false },
  { key: 'evals', col: 'main', hidden: false },
  { key: 'continue', col: 'side', hidden: false },
  { key: 'milestones', col: 'side', hidden: false },
  { key: 'stock', col: 'side', hidden: false },
  { key: 'recent', col: 'side', hidden: false },
];

const isBlock = (v: unknown): v is DashboardBlock => typeof v === 'string' && (DASHBOARD_BLOCKS as readonly string[]).includes(v);

/** Leest je indeling; blokken die er later bijkomen, verschijnen op hun standaardplek. De cijfers blijven bovenaan. */
export function parseDashboard(layout: unknown): DashboardSlot[] {
  const raw = layout && typeof layout === 'object' ? (layout as Record<string, unknown>).dashboard : null;
  const out: DashboardSlot[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (!isBlock(r.key) || out.some((slot) => slot.key === r.key)) continue;
    const col: DashboardColumn = r.key === 'kpis' ? 'top' : r.col === 'side' ? 'side' : 'main';
    out.push({ key: r.key, col, hidden: r.hidden === true });
  }
  for (const slot of DEFAULT_DASHBOARD) if (!out.some((s) => s.key === slot.key)) out.push({ ...slot });
  return out;
}

/** Verschuift een blok binnen zijn kolom (richting -1 of 1). */
export function moveSlot(slots: DashboardSlot[], key: DashboardBlock, direction: -1 | 1): DashboardSlot[] {
  const slot = slots.find((s) => s.key === key);
  if (!slot) return slots;
  const column = slots.filter((s) => s.col === slot.col);
  const index = column.findIndex((s) => s.key === key);
  const target = column[index + direction];
  if (!target) return slots;
  const a = slots.indexOf(slot);
  const b = slots.indexOf(target);
  const next = slots.slice();
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** Zet een blok onderaan de andere kolom. */
export function switchColumn(slots: DashboardSlot[], key: DashboardBlock): DashboardSlot[] {
  const slot = slots.find((s) => s.key === key);
  if (!slot || slot.col === 'top') return slots;
  const moved = { ...slot, col: (slot.col === 'main' ? 'side' : 'main') as DashboardColumn };
  return [...slots.filter((s) => s.key !== key), moved];
}
