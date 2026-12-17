import { describe, expect, test } from 'vitest';
import { checkIfra } from '@/lib/ifra/check';
import { ifraStatusFor, ifraPct, ifraStatusCopy, ifraNotes } from '@/lib/ifra/effectiveTypes';
import { makeFormat } from '@/lib/utils/format';

const f = makeFormat('en');
const eff = (over: any = {}) => ({ basis: 'ifra51', limits: { '4': 1 }, indicative: false, prohibited: false, specification: false, matchedName: null, matchedCas: null, fcfHint: false, constituents: [], reason: null, ...over });

test('checkIfra: solvent with limit in an empty formula, prohibited by own limit', () => {
  const r = checkIfra([
    { id: 's', grams: 0, dilutionPct: 100, isSolvent: true, name: 'BB', limits: null, eff: eff({ limits: { '4': 5 } }) as any },
    { id: 'p', grams: 0, dilutionPct: 100, name: 'P', limits: { '4': 0 } },
  ], '4');
  expect(r.results[0].actualPct).toBe(0);
  expect(r.results[1]).toMatchObject({ status: 'over', prohibited: true });
});

describe('effectiveTypes', () => {
  test('reference mode keeps spec', () => {
    expect(ifraStatusFor(eff({ specification: true }) as any, '4', null)).toEqual({ status: 'spec', limitPct: 1 });
    expect(ifraStatusFor(eff() as any, '4', null)).toEqual({ status: 'ok', limitPct: 1 });
  });
  test('source chip for unverified', async () => {
    const { ifraSourceChip } = await import('@/lib/ifra/effectiveTypes');
    expect(ifraSourceChip(eff({ basis: 'not_verified' }) as any, 'en')).toBeNull();
  });
  test('pct decimals', () => {
    expect(ifraPct(f, 0.005)).toBe(f.pct(0.005, 4));
    expect(ifraPct(f, 0.05)).toBe(f.pct(0.05, 3));
    expect(ifraPct(f, 0)).toBe(f.pct(0, 3));
  });
  test.each(['nl', 'en'] as const)('copy (%s)', (loc) => {
    const c = (r: any) => ifraStatusCopy({ actualPct: null, limitPct: null, ...r }, '4', f, loc);
    expect(c({ status: 'warn', limitPct: 1, actualPct: 0.95 }).tone).toBe('warn');
    expect(c({ status: 'ok', limitPct: 100 }).label).toBeTruthy();
    expect(c({ status: 'ok', limitPct: null }).tone).toBe('neutral');
    expect(c({ status: 'spec', limitPct: 1, actualPct: 0.5 }).detail).toContain('·');
    expect(c({ status: 'spec', limitPct: 1 }).detail).toContain('·');
    expect(c({ status: 'spec' }).detail).not.toContain(' · ');
    expect(c({ status: 'unknown', reason: 'schiff_base' }).detail).not.toBe(c({ status: 'unknown', reason: 'natural_needs_constituents' }).detail);
  });
  test('notes', () => {
    expect(ifraNotes(eff({ matchedName: 'Rose', userAboveIfra: true, fcfHint: true }) as any, 'en')).toHaveLength(3);
    expect(ifraNotes(eff() as any, 'nl')).toEqual([]);
  });
});
