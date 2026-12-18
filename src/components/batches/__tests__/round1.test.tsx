// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
vi.mock('@/app/actions/batches', () => ({ createVersionFromBatchReview: vi.fn() }));

import { previewText } from '@/components/batches/now/fromActuals';
import { PackWarning, packFit } from '@/components/batches/PackWarning';
import { dict } from '@/lib/i18n/dict';
import { makeFormat } from '@/lib/utils/format';

const L = dict.en as unknown as Record<string, string>;
const f = makeFormat('en');
const change = (n: number) => ({ name: `M${n}`, from: 1, to: 1.25 });

describe('previewText (B15)', () => {
  test('at most four changes, the rest counted; kept lines named', () => {
    const text = previewText({ items: [], changes: [1, 2, 3, 4, 5, 6].map(change), kept: 1, allWithin: false }, L, f);
    expect(text).toContain('M1 1.000 → 1.250 g; M2');
    expect(text).toContain('M4 1.000 → 1.250 g (+2)');
    expect(text).not.toContain('M5');
    expect(text).toContain(L.hFromActualKept1 ?? L.hFromActualKept);
  });

  test('nothing changes, or everything was within tolerance', () => {
    expect(previewText({ items: [], changes: [], kept: 0, allWithin: false }, L, f)).toBe(L.hFromActualNoChange);
    expect(previewText({ items: [], changes: [change(1)], kept: 3, allWithin: true }, L, f)).toBe(`${L.hFromActualChanges.replace('{list}', 'M1 1.000 → 1.250 g')} ${L.hFromActualAllWithin}`);
  });
});

describe('previewText in batch terms (C7)', () => {
  test('the change in % with the batch target and the weighed grams', () => {
    const text = previewText({ items: [], changes: [{ name: 'Iso E Super', from: 2.4, to: 2.544, batchFrom: 2.16, batchTo: 2.29 }], kept: 5, allWithin: false }, L, f);
    expect(text).toContain('Iso E Super +6.0% (batch 2.160 → 2.290 g)');
  });
});

describe('PackWarning (B13)', () => {
  const show = (bottles: string, ml: string, estimatedMl: number) => render(<PackWarning bottles={bottles} ml={ml} estimatedMl={estimatedMl} f={f} L={L} />);

  test('packFit: full bottles and one smaller for the rest', () => {
    expect(packFit(31, 10)).toEqual({ full: 3, rest: 1 });
    expect(packFit(5, 10)).toEqual({ full: 0, rest: 5 });
  });

  test('nothing for invalid fields, no estimate or a plan that fits (with rounding slack)', () => {
    for (const [b, m, e] of [['', '10', 30], ['x', '10', 30], ['1.5', '10', 30], ['0', '10', 30], ['2', '', 30], ['2', '0', 30], ['2', '20', 0], ['3', '10.2', 31]] as const) {
      const { unmount } = show(b, m, e);
      expect(screen.queryByTestId('pack-warning')).not.toBeInTheDocument();
      unmount();
    }
  });

  test('says what fits: only a smaller bottle, only full bottles, or both', () => {
    let r = show('1', '50', 12.5);
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('50 ml planned, about 12.5 ml available. Fits: 1 × 12 ml');
    r.unmount();
    r = show('3', '10', 20);
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('Fits: 2 × 10 ml');
    r.unmount();
    show('2', '30', 0.5);
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('60 ml planned, about 0.5 ml available.');
    expect(screen.getByTestId('pack-warning')).not.toHaveTextContent('Fits');
  });
});
