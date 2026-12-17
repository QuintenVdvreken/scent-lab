import { describe, expect, test } from 'vitest';
import {
  computeMergedMaterialPatch,
  findDuplicateGroups,
  hasIfraLimits,
  materialDupKey,
  materialFilledCount,
  normalizeCasKey,
} from '@/lib/materials/duplicates';
import type { MaterialRow } from '@/lib/types/materials';

const row = (over: Partial<MaterialRow>): MaterialRow => ({
  id: 'x', name: 'X', parent_id: null, inci: null, cas: null, supplier_name: null, dilution_pct: 100, solvent: null, is_solvent: false,
  price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null,
  ifra: null, ifra_amendment: null, allergens: null, ...over,
} as MaterialRow);

describe('keys and counts', () => {
  test('normalizers', () => {
    expect(materialDupKey('Benzoë Siam')).toBe(materialDupKey('benzoe-siam'));
    expect(materialDupKey(null)).toBe('');
    expect(normalizeCasKey(' 1-1-1 ')).toBe('1-1-1');
    expect(normalizeCasKey(undefined)).toBe('');
    expect(hasIfraLimits({})).toBe(false);
    expect(hasIfraLimits(null)).toBe(false);
    expect(hasIfraLimits({ '4': 1 })).toBe(true);
  });
  test('filled count', () => {
    expect(materialFilledCount(row({}))).toBe(0);
    expect(materialFilledCount(row({ inci: '', cas: '1', ifra_amendment: 'none', allergens: [] }))).toBe(2);
    expect(materialFilledCount(row({ ifra: { '4': 1 }, allergens: [{ name: 'a', cas: '1', pct: 1 }] }))).toBe(2);
  });
});

describe('computeMergedMaterialPatch', () => {
  test('fills empty scalars only', () => {
    expect(computeMergedMaterialPatch({ inci: '', cas: '1', price: null }, { inci: 'I', cas: '2', price: 3, density: '' as any })).toEqual({ inci: 'I', price: 3 });
  });
  test('a stronger IFRA source wins', () => {
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 }, ifra_amendment: '51-annex' }, { ifra: { '4': 2 }, ifra_amendment: '51' })).toEqual({ ifra: { '4': 2 }, ifra_amendment: '51' });
    expect(computeMergedMaterialPatch({}, { ifra: { '4': 2 } })).toEqual({ ifra: { '4': 2 }, ifra_amendment: null });
    expect(computeMergedMaterialPatch({ ifra_amendment: 'x' }, { ifra: { '4': 2 } })).toEqual({ ifra: { '4': 2 }, ifra_amendment: 'x' });
    expect(computeMergedMaterialPatch({}, { ifra_amendment: 'none' })).toEqual({ ifra: null, ifra_amendment: 'none' });
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 }, ifra_amendment: '51-annex' }, { ifra_amendment: 'none' })).toEqual({});
  });
  test('preferring incoming safety merges limits', () => {
    expect(computeMergedMaterialPatch({ ifra: { '4': 1, '5A': 1 }, ifra_amendment: '51' }, { ifra: { '4': 0.5 }, ifra_amendment: '51' }, { preferIncomingSafety: true }))
      .toEqual({ ifra: { '4': 0.5, '5A': 1 }, ifra_amendment: '51' });
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 }, ifra_amendment: '51-annex' }, { ifra: { '4': 0.5 }, ifra_amendment: '51-annex' }, { preferIncomingSafety: true }))
      .toEqual({ ifra: { '4': 0.5 }, ifra_amendment: '51-annex' });
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 }, ifra_amendment: '51' }, { ifra_amendment: 'none' }, { preferIncomingSafety: true })).toEqual({});
  });
  test('an amendment is added to limits that lack one', () => {
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 } }, { ifra_amendment: 'none' })).toEqual({ ifra_amendment: 'none' });
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 } }, { ifra: { '4': 2 }, ifra_amendment: '51' })).toEqual({ ifra_amendment: '51' });
    expect(computeMergedMaterialPatch({ ifra: { '4': 1 }, ifra_amendment: '50' }, { ifra: { '4': 2 }, ifra_amendment: '51' })).toEqual({});
    expect(computeMergedMaterialPatch({}, {})).toEqual({});
  });
  test('allergens merge per CAS', () => {
    const a = (cas: any, pct: number) => ({ name: `A${cas}`, cas, pct });
    expect(computeMergedMaterialPatch({ allergens: [a('1', 1)] }, { allergens: [a('1', 2), a('2', 1), a(undefined, 3), a(' ', 3)] }))
      .toEqual({ allergens: [a('1', 1), a('2', 1)] });
    expect(computeMergedMaterialPatch({ allergens: [a('1', 1), a(undefined, 1)] }, { allergens: [a('1', 2)] }, { preferIncomingSafety: true }))
      .toEqual({ allergens: [a('1', 2)] });
    expect(computeMergedMaterialPatch({ allergens: [a('1', 1)] }, { allergens: [a('1', 1)] })).toEqual({});
    // A stored allergen without a CAS no longer crashes the merge.
    expect(computeMergedMaterialPatch({ allergens: [a(undefined, 1)] }, { allergens: [a('1', 1)] })).toEqual({ allergens: [a('1', 1)] });
    expect(computeMergedMaterialPatch({}, { allergens: [a('1', 1)] })).toEqual({ allergens: [a('1', 1)] });
    expect(computeMergedMaterialPatch({ allergens: [a('1', 1)] }, { allergens: [a(null, 1)] }, { preferIncomingSafety: true })).toEqual({});
  });
});

describe('findDuplicateGroups', () => {
  test('fewer than two parents', () => {
    expect(findDuplicateGroups([row({ id: 'a' }), row({ id: 'b', parent_id: 'a' })], {}, '4', 'en')).toEqual([]);
  });
  test.each(['nl', 'en'] as const)('groups by CAS, name or both (%s)', (locale) => {
    const rows = [
      row({ id: 'a1', name: 'Linalool', cas: '78-70-6', ifra: { '4': 5 }, ifra_amendment: '51' }),
      row({ id: 'a2', name: 'Linalool nat', cas: '78-70-6', ifra: { '4': 4 }, ifra_amendment: '51-annex' }),
      row({ id: 'b1', name: 'Benzoë Siam', cas: null, ifra_amendment: 'none' }),
      row({ id: 'b2', name: 'benzoe-siam', cas: '', is_solvent: true }),
      row({ id: 'c1', name: 'Coumarin', cas: '91-64-5' }),
      row({ id: 'c2', name: 'Coumarin', cas: '91-64-5' }),
      row({ id: 'd', name: '', cas: '' }),
      row({ id: 'e', name: 'Solo', cas: '1-1-1' }),
      row({ id: 'f', name: 'Fixed', cas: null, ifra: { '5A': 1 } }),
      row({ id: 'f2', name: 'fixed', cas: null }),
      row({ id: 'g1', name: '', cas: '5-5-5' }),
      row({ id: 'g2', name: 'Beta', cas: '5-5-5' }),
      row({ id: 'g0', name: 'Alpha', cas: '5-5-5' }),
    ];
    const g = findDuplicateGroups(rows, { c2: 10 }, '4', locale);
    expect(g.map((x) => [x.reason, x.sharedValue, x.items.map((i) => i.id)])).toEqual([
      ['cas', '5-5-5', ['g1', 'g0', 'g2']],
      ['name', 'Benzoë Siam', ['b1', 'b2']],
      ['both', '91-64-5', ['c2', 'c1']],
      ['name', 'Fixed', ['f', 'f2']],
      ['cas', '78-70-6', ['a1', 'a2']],
    ]);
    const lin = g[4].items;
    expect(lin[0]).toMatchObject({ ifraLabel: '5%', ifraIsDirect: true, recommended: true, stock: null });
    expect(lin[1]).toMatchObject({ ifraLabel: '~4%', ifraIsDirect: false, recommended: false });
    expect(g[1].items.map((i) => i.ifraLabel)).toEqual(Array(2).fill(locale === 'nl' ? 'Geen limiet' : 'No limit'));
    expect(g[2].items[0].stock).toBe(10);
    expect(g[3].items.map((i) => i.ifraLabel)).toEqual([null, null]);
  });
});
