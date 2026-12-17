import { describe, expect, test } from 'vitest';
import { buildPreflight, isPurpose, fixHref, openChecks, blockingChecks, type PreflightLine, type PreflightInput } from '@/lib/batches/preflight';

const eff = (over: any = {}) => ({ basis: 'ifra51', limits: { '4': 10 }, indicative: false, prohibited: false, specification: false, matchedName: null, matchedCas: null, fcfHint: false, constituents: [], reason: null, ...over });
const line = (over: Partial<PreflightLine>): PreflightLine => ({ materialId: 'm', name: 'M', grams: 1, dilutionPct: 100, isSolvent: false, stock: null, eff: eff() as any, composition: [], ...over });
const input = (over: Partial<PreflightInput>): PreflightInput => ({ lines: [], carrier: null, weighFormula: 10, weighCarrier: 40, category: '4', byCas: {}, purpose: 'me', specConfirmed: [], trial: false, ...over });

test('isPurpose and fix links', () => {
  expect(['me', 'gift', 'sale', 'x'].map(isPurpose)).toEqual([true, true, true, false]);
  expect(fixHref({ code: 'stock', level: 'warn', materialId: 'a', fix: 'stock' })).toBe('/app/materials/edit/a#m-stock');
  expect(fixHref({ code: 'stock', level: 'warn', materialId: 'a' })).toBeNull();
  expect(fixHref({ code: 'stock', level: 'warn', fix: 'stock' })).toBeNull();
});

describe('buildPreflight', () => {
  test('zero weight formula means no factor', () => {
    const r = buildPreflight(input({ weighFormula: 0, weighCarrier: 0, lines: [line({ stock: 0 })] }));
    expect(r.some((c) => c.code === 'stock')).toBe(false);
  });
  test('solvents, prohibited by zero limit, cumulative and duplicates', () => {
    const r = buildPreflight(input({
      purpose: 'sale',
      carrier: { materialId: 'c', name: 'Eth', stock: 100, inci: 'ALCOHOL' },
      byCas: { '1': { label: 'One', limits: { '4': 0.1 } }, '2': { label: 'G', limits: { '4': 0.1 } }, '3': { label: 'G', limits: { '4': 0.1 } }, '9': { label: 'Solo', limits: { '4': 0.1 } } },
      lines: [
        line({ materialId: 'bb', name: 'Benzyl benzoate', isSolvent: true, eff: eff({ limits: { '4': 1 } }) as any }),
        line({ materialId: 'dpg', name: 'DPG', isSolvent: true, eff: null }),
        line({ materialId: 'z', name: 'Zero', eff: eff({ limits: { '4': 0 } }) as any }),
        line({ materialId: 'a', name: 'A', composition: [{ cas: '1', pct: 5 }, { cas: '2', pct: 5 }] }),
        line({ materialId: 'b', name: 'B', composition: [{ cas: '1', pct: 5 }, { cas: '3', pct: 5 }] }),
        line({ materialId: 'a', name: 'A', composition: [{ cas: '1', pct: 5 }] }),
        line({ materialId: 'o', name: 'Over', eff: eff({ limits: { '4': 0.01 } }) as any, composition: [{ cas: '9', pct: 100 }] }),
      ],
    }));
    const codes = r.map((c) => `${c.code}:${c.name}`);
    expect(codes).toContain('ifra_over:Benzyl benzoate');
    expect(codes).toContain('ifra_prohibited:Zero');
    expect(codes).toContain('ifra_cumulative:One');
    expect(codes).toContain('ifra_cumulative:G');
    expect(codes).toContain('ifra_over:Over');
    expect(codes).not.toContain('ifra_cumulative:Solo');
    expect(codes.filter((c) => c === 'ifra_unverified:DPG')).toHaveLength(0);
    expect(blockingChecks(r).length).toBeGreaterThan(0);
    expect(openChecks(r).length).toBeGreaterThanOrEqual(blockingChecks(r).length);
  });
  test('cumulative rows under the limit are ignored', () => {
    const r = buildPreflight(input({ byCas: { '1': { label: 'One', limits: { '4': 50 } } }, lines: [line({ composition: [{ cas: '1', pct: 1 }] })] }));
    expect(r.some((c) => c.code === 'ifra_cumulative')).toBe(false);
  });
});

test('cumulative groups under the limit are ignored', () => {
  const r = buildPreflight(input({
    byCas: { '2': { label: 'G', limits: { '4': 50 } }, '3': { label: 'G', limits: { '4': 50 } } },
    lines: [line({ composition: [{ cas: '2', pct: 1 }, { cas: '3', pct: 1 }] })],
  }));
  expect(r.some((c) => c.code === 'ifra_cumulative')).toBe(false);
});
