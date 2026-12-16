import { beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ res: null as any, contrib: null as any }));
vi.mock('@/lib/ifra', async (orig) => {
  const real = await orig<typeof import('@/lib/ifra')>();
  return {
    ...real,
    resolveUnifiedIfra: (input: any) => (h.res ? h.res(input) : real.resolveUnifiedIfra(input)),
    findIfraContribution: (input: any) => (h.contrib ? h.contrib(input) : real.findIfraContribution(input)),
  };
});

import { effectiveIfra, withEffectiveIfra, effectiveComposition } from '@/lib/ifra/effective';

const res = (over: any) => ({ source: 'none', limits: null, amendment: null, matchedName: null, botanicalName: null, matchedCas: null, isIndicative: false, constituents: [], limitingCat4: null, ...over });
const m = (over: any = {}) => ({ name: 'X', cas: null, ifra: null, is_solvent: false, ...over });

beforeEach(() => { h.res = null; h.contrib = null; });

describe('effectiveIfra with controlled resolutions', () => {
  test('direct standard without a standard type', () => {
    h.res = () => res({ source: 'direct_standard', limits: { '4': 1 }, standardType: undefined });
    expect(effectiveIfra(m({ cas: '1-1-1' }))).toMatchObject({ basis: 'ifra51', specification: false });
  });
  test('check_fcr, unknown sources with and without a CAS', () => {
    h.res = () => res({ source: 'check_fcr' });
    expect(effectiveIfra(m())).toMatchObject({ basis: 'not_verified', reason: 'no_match', fcfHint: true });
    h.res = () => res({ source: 'weird' });
    expect(effectiveIfra(m({ cas: '50-00-0' })).reason).toBe('no_match');
    expect(effectiveIfra(m()).reason).toBe('no_cas');
  });
  test('user values for categories IFRA does not list are kept', () => {
    h.res = () => res({ source: 'direct_standard', limits: { '4': 1 } });
    expect(effectiveIfra(m({ ifra: { '4': 0.5, '11A': 2 } })).limits).toEqual({ '4': 0.5, '11A': 2 });
  });
  test('parent user limits are used for a dilution', () => {
    h.res = () => res({ source: 'none' });
    expect(effectiveIfra(m({ name: 'Child' }), m({ name: 'Parent', ifra: { '4': 3 } }))).toMatchObject({ basis: 'yours', limits: { '4': 3 } });
  });
  test('an old annex copy stays the fresh annex estimate', () => {
    h.res = () => res({ source: 'annex_natural', limits: { '4': 2 } });
    expect(effectiveIfra(m({ ifra: { '4': 9 }, ifra_amendment: '51-annex' }))).toMatchObject({ basis: 'ifra51_annex', limits: { '4': 2 } });
    h.res = () => res({ source: 'none' });
    expect(effectiveIfra(m({ ifra: { '4': 9 }, ifra_amendment: '51-annex' }))).toMatchObject({ basis: 'ifra51_annex', limits: { '4': 9 }, indicative: true });
  });
  test('withEffectiveIfra with an unknown parent', () => {
    h.res = () => res({ source: 'none' });
    const [r] = withEffectiveIfra([{ id: 'c', parent_id: 'missing', ...m() }]);
    expect(r.eff_ifra.basis).toBe('not_verified');
  });
  test('composition: annex constituents that merge to nothing', () => {
    h.contrib = () => ({ constituents: [{ cas: '', name: 'x', pct: 0 }] });
    expect(effectiveComposition({ name: 'Oil', cas: null, allergens: null })).toEqual([]);
  });
});

test('a user value equal to IFRA is neither stricter nor looser', () => {
  h.res = () => res({ source: 'direct_standard', limits: { '4': 1 } });
  expect(effectiveIfra(m({ ifra: { '4': 1 } })).limits).toEqual({ '4': 1 });
});
