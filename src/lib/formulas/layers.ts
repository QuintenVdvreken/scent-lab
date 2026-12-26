import type { Tier } from '@/lib/types/materials';

/**
 * Vuistregel voor de verdeling over de geurpiramide, in procent van de zuivere geurstof met een positie.
 * Geen norm: een cologne heeft bewust meer top, een extrait meer basis. Daarom ruime grenzen.
 */
export const LAYER_TARGET: Record<Tier, readonly [number, number]> = {
  top: [15, 30],
  heart: [30, 45],
  base: [30, 55],
};

export type LayerState = 'low' | 'good' | 'high';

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
  return share < min ? 'low' : share > max ? 'high' : 'good';
}
