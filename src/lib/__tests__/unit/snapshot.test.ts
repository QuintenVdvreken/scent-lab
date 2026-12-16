import { describe, expect, test } from 'vitest';
import { asSnapshot, hasFullSnapshot, productOf, publicFromSnapshot, mergePublic, labelFromSnapshot, concText, actualByMaterial, type SnapItem, type PublicCard } from '@/lib/batches/snapshot';

const item = (over: Partial<SnapItem>): SnapItem => ({ material_id: 'm', name: 'M', inci: 'M', cas: null, dilution_pct: 100, is_solvent: false, grams: 1, planned_g: 1, ...over });

test('asSnapshot and full snapshot detection', () => {
  expect(asSnapshot(null)).toEqual({});
  expect(asSnapshot({ a: 1 })).toEqual({ a: 1 });
  expect(hasFullSnapshot({ inci_list: [], public: {} as any })).toBe(true);
  expect(hasFullSnapshot({ inci_list: [] })).toBe(false);
});

describe('productOf', () => {
  test('trial, product, old formulas with alcohol', () => {
    expect(productOf({ trial: true }).kind).toBe('trial');
    expect(productOf({ product: { kind: 'oil', pct: 20, carrier_id: 'c' } }).kind).toBe('oil');
    expect(productOf({ items: [item({ planned_g: 20 }), item({ material_id: 'e', is_solvent: true, planned_g: 80 })] })).toMatchObject({ kind: 'spray', pct: 20 });
    expect(productOf({ items: [item({ planned_g: 10, dilution_pct: undefined as any }), item({ material_id: 'e', is_solvent: true, planned_g: 10 })] }, (i) => i.planned_g * 2).kind).toBe('spray');
    expect(productOf({ items: [item({ planned_g: 0 })] }).kind).toBe('trial');
    expect(productOf({}).kind).toBe('trial');
  });
});

describe('publicFromSnapshot', () => {
  test('uses actual grams split by plan, declaration and reconstructed flag', () => {
    const snap = {
      version: 3, notes: 'private', reconstructed: true,
      product: { kind: 'spray' as const, pct: 20, carrier_id: 'e' },
      items: [
        item({ material_id: 'a', name: 'A', planned_g: 2, allergens: [{ cas: '1', pct: 10 }], note_position: 'top', strength: 2, tenacity_hours: 3 }),
        item({ material_id: 'a', name: 'A2', planned_g: 2, allergens: [{ cas: '2', pct: 1 }] }),
        item({ material_id: 'b', name: 'B', planned_g: 1, allergens: null }),
        item({ material_id: 'z', name: 'Z', planned_g: 0 }),
        item({ material_id: 'e', name: 'Eth', inci: 'ALCOHOL', is_solvent: true, planned_g: 16, carrier: true, allergens: [{ cas: '1', pct: 50 }], dilution_pct: undefined as any }),
      ],
      refs: [{ cas: '1', inci: 'L1', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }, { cas: '2', inci: 'L2', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }, { cas: '3', inci: 'L3', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }],
    };
    const r = publicFromSnapshot(snap, { actual: new Map([['a', 8], ['e', 0]]), createdOn: '2026-01-01' });
    expect(r.declaration.map((d) => d.inci)).toEqual(['L1', 'L2']);
    expect(r.card).toMatchObject({ kind: 'spray', concentrate_pct: 20, version: 3, inspiration: null, created_on: '2026-01-01', reconstructed: true });
    expect(r.missing).toEqual(['B']);
    const zero = publicFromSnapshot({ items: [item({ planned_g: 0 })], refs: [{ cas: '1', inci: 'L1', thresholdLeaveOn: -1, thresholdRinseOff: 0 }] }, { refs: [{ cas: '1', inci: 'L1', thresholdLeaveOn: -1, thresholdRinseOff: 0 }] });
    expect(zero.declaration[0].pct).toBe(0);
    expect(zero.card).toMatchObject({ concentrate_pct: null, version: null, created_on: null });
    expect('reconstructed' in zero.card).toBe(false);
    const planZero = publicFromSnapshot({ items: [item({ material_id: 'q', planned_g: 0 })] }, { actual: new Map([['q', 3]]) });
    expect(planZero.card.ingredients).toEqual(['PARFUM']);
    expect(publicFromSnapshot({}).card.ingredients).toEqual([]);
  });
});

test('mergePublic keeps edited lists', () => {
  const card = { ingredients: ['A'], allergens: ['x'] } as PublicCard;
  expect(mergePublic(card, null)).toBe(card);
  expect(mergePublic(card, { ...card, ingredients: ['B'], allergens: [], edited: true })).toMatchObject({ ingredients: ['B'], allergens: [], edited: true });
});

test('labelFromSnapshot', () => {
  expect(labelFromSnapshot({})).toEqual({ ingredients: [], allergens: [], inspiration: null, pyramid: { top: [], heart: [], base: [] }, projection: null, longevity_hours: null, conc_class: null, kind: null });
  expect(labelFromSnapshot({ inci_list: ['X'], version: 2, notes: 'n', reconstructed: true }, { finished_at: null })).toMatchObject({ ingredients: ['X'], version: 2, inspiration: 'n', finished_at: null, reconstructed: true });
  const pub: PublicCard = { ingredients: ['A'], allergens: ['B'], kind: 'spray', conc_class: 'EdP', concentrate_pct: 18, pyramid: { top: ['t'], heart: [], base: [] }, projection: 3, longevity_hours: 6, version: 4, inspiration: 'i', created_on: '2026-01-01', reconstructed: true };
  expect(labelFromSnapshot({ public: pub, version: 1 })).toMatchObject({ version: 4, concentrate_pct: 18, inspiration: 'i', created_on: '2026-01-01', conc_class: 'EdP', kind: 'spray', reconstructed: true, projection: 3, longevity_hours: 6 });
  expect(labelFromSnapshot({ public: { ...pub, version: null, inspiration: null, reconstructed: undefined } as any, notes: 'n' })).toMatchObject({ inspiration: 'n' });
});

test('concText and actual by material', () => {
  expect(concText(null, true)).toBeNull();
  expect(concText({ kind: 'trial', conc_class: null }, true)).toMatch(/^Concentraat/);
  expect(concText({ kind: 'trial', conc_class: null }, false)).toMatch(/^Concentrate/);
  expect(concText({ kind: 'spray', conc_class: 'EdT' }, false)).toBe('EdT');
  expect(actualByMaterial([{ material_id: 'a', actual_g: null }])).toBeNull();
  expect(actualByMaterial([{ material_id: 'a', actual_g: 1 }, { material_id: 'a', actual_g: 2 }, { material_id: 'b', actual_g: null }])).toEqual(new Map([['a', 3]]));
});
