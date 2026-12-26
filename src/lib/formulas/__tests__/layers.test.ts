import { expect, test } from 'vitest';
import { LAYER_TARGET, layerShares, layerState } from '@/lib/formulas/layers';

const w = (...weights: number[]) => weights.map((weight) => ({ weight }));

test('shares are whole percents of what has a layer; nothing weighed gives null', () => {
  expect(layerShares({ top: w(1, 1), heart: w(4), base: w(4) })).toEqual({ top: 20, heart: 40, base: 40 });
  expect(layerShares({ top: [], heart: [], base: w(0) })).toBeNull();
});

test('a layer is low, good or high against its guide, limits included', () => {
  const [min, max] = LAYER_TARGET.top;
  expect([min - 1, min, max, max + 1].map((share) => layerState('top', share))).toEqual(['low', 'good', 'good', 'high']);
});
