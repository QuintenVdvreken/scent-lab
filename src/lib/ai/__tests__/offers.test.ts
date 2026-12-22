import { describe, expect, test } from 'vitest';
import { offerFromHash, offerHref, resolveOffers, type Offer, type Refs } from '@/lib/ai/offers';

const M = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const F = '33333333-3333-4333-8333-333333333333';
const refs: Refs = new Map([
  ['m1', { kind: 'material', id: M }],
  ['b1', { kind: 'batch', id: B }],
  ['f1', { kind: 'formula', id: F }],
]);

describe('resolveOffers', () => {
  test('turns short names into ids, keeps at most three', () => {
    expect(resolveOffers([
      { kind: 'new_idea', name: ' Fig ', notes: 'a\nb' },
      { kind: 'make_batch', formula: 'f1' },
      { kind: 'make_dilution', material: 'm1', pct: '10', g: 5 },
      { kind: 'open', page: '/app' },
    ], refs)).toEqual([
      { kind: 'new_idea', name: 'Fig', notes: 'a\nb' },
      { kind: 'make_batch', formulaId: F },
      { kind: 'make_dilution', materialId: M, pct: 10, g: 5 },
    ]);
    expect(resolveOffers([
      { kind: 'add_to_batch', batch: 'b1', lines: [{ material: 'm1', g: 0.05149 }] },
      { kind: 'split_batch', batch: 'b1', variants: [{ g: 1.25, label: 'B', add: [{ material: 'm1', g: 0.05 }] }, { g: 1 }] },
      { kind: 'open', page: 'b1' },
    ], refs)).toEqual([
      { kind: 'add_to_batch', batchId: B, lines: [{ materialId: M, g: 0.051 }] },
      { kind: 'split_batch', batchId: B, variants: [{ g: 1.25, label: 'B', add: [{ materialId: M, g: 0.05 }] }, { g: 1, label: '', add: [] }] },
      { kind: 'open', path: `/app/batches/${B}` },
    ]);
  });

  test('drops what is unknown, the wrong kind or invalid', () => {
    expect(resolveOffers('nope', refs)).toEqual([]);
    expect(resolveOffers([
      null,
      { kind: 'wipe' },
      { kind: 'make_batch', formula: 'm1' },
      { kind: 'make_batch', formula: F },
      { kind: 'add_to_batch', batch: 'b1', lines: 'all' },
      { kind: 'add_to_batch', batch: 'b1', lines: [null] },
      { kind: 'split_batch', batch: 'b1', variants: [null] },
      { kind: 'split_batch', batch: 'b1' },
      { kind: 'make_dilution', material: 'm1', pct: 100, g: 5 },
      { kind: 'open', page: 'https://evil.test' },
    ], refs)).toEqual([]);
    expect(resolveOffers([{ kind: 'open', page: '/app/stock' }], refs)).toEqual([{ kind: 'open', path: '/app/stock' }]);
  });
});

test('an offer survives the trip through the address', () => {
  const dilution: Offer = { kind: 'make_dilution', materialId: M, pct: 10, g: 5 };
  const add: Offer = { kind: 'add_to_batch', batchId: B, lines: [{ materialId: M, g: 1 }] };
  expect(offerHref({ kind: 'open', path: '/app' })).toBe('/app');
  expect(offerHref({ kind: 'make_batch', formulaId: F })).toBe(`/app/atelier/${F}?tab=lab#make-batch`);
  for (const offer of [dilution, add] as const) {
    const href = offerHref(offer as Exclude<Offer, { kind: 'new_idea' }>);
    expect(offerFromHash(href.slice(href.indexOf('#')))).toEqual(offer);
  }
  expect(offerHref(dilution)).toMatch(`/app/materials/edit/${M}#lumen=`);
  expect(offerHref(add)).toMatch(`/app/batches/${B}#lumen=`);
  for (const bad of ['', '#dilutions', '#lumen=%', '#lumen=%7B%7D']) expect(offerFromHash(bad)).toBeNull();
});
