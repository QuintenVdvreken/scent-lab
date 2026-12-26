import type { Tier } from '@/lib/types/materials';

/**
 * Vuistregel voor de verdeling over de geurpiramide, in procent van de zuivere geurstof met een positie.
 * Geen norm en zonder bron: een cologne heeft bewust meer top, een extrait meer basis. Daarom ruime grenzen,
 * en een paar procent ernaast is geen waarschuwing.
 */
export const LAYER_TARGET: Record<Tier, readonly [number, number]> = {
  top: [15, 30],
  heart: [30, 45],
  base: [30, 55],
};

/** Zoveel procentpunt naast de richtlijn telt nog als "net". */
const NEAR = 3;

export type LayerState = 'low' | 'justLow' | 'good' | 'justHigh' | 'high';

/** Aandeel per laag in hele procenten, of null zolang er niets gewogen is. */
export function layerShares(pyramid: Record<Tier, { weight: number }[]>): Record<Tier, number> | null {
  const sum = (tier: Tier) => pyramid[tier].reduce((total, note) => total + note.weight, 0);
  const total = sum('top') + sum('heart') + sum('base');
  if (total <= 0) return null;
  const pct = (tier: Tier) => Math.round((sum(tier) / total) * 100);
  return { top: pct('top'), heart: pct('heart'), base: pct('base') };
}

export function layerState(tier: Tier, share: number): LayerState {
  const [min, max] = LAYER_TARGET[tier];
  if (share < min) return min - share <= NEAR ? 'justLow' : 'low';
  if (share > max) return share - max <= NEAR ? 'justHigh' : 'high';
  return 'good';
}

/** Hoeveel een laag over de richtlijn heen gaat, van 0 (niet) tot 1 (het dubbele van de bovengrens of meer). */
export function layerOver(tier: Tier, share: number): number {
  const max = LAYER_TARGET[tier][1];
  return Math.min(1, Math.max(0, share - max) / Math.min(max, 100 - max));
}
