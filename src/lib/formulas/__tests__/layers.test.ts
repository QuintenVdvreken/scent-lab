import { expect, test } from 'vitest';
import { LAYER_TARGET, layerOver, layerShares, layerState } from '@/lib/formulas/layers';

const w = (...weights: number[]) => weights.map((weight) => ({ weight }));

test('shares are whole percents of what has a layer; nothing weighed gives null', () => {
  expect(layerShares({ top: w(1, 1), heart: w(4), base: w(4) })).toEqual({ top: 20, heart: 40, base: 40 });
  expect(layerShares({ top: [], heart: [], base: w(0) })).toBeNull();
});

test('a layer is below, within or above its guide, limits included; a few percent off is only just off', () => {
  const [min, max] = LAYER_TARGET.top;
  expect([min - 4, min - 3, min, max, max + 3, max + 4].map((share) => layerState('top', share))).toEqual(['low', 'justLow', 'good', 'good', 'justHigh', 'high']);
});

test('how far over the guide, from 0 to 1', () => {
  expect([10, 30, 45, 60, 90].map((share) => layerOver('top', share))).toEqual([0, 0, 0.5, 1, 1]);
});
