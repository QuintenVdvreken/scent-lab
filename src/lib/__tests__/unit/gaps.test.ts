import { describe, expect, test } from 'vitest';
import { suggestChanges } from '@/lib/rounds';
import { autoDesign } from '@/lib/batches/labelDesign';
import { blindCodes, ranking, type BlindItem } from '@/lib/blind/codes';
import { blendMix, type Perfume } from '@/lib/perfumes/blend';
import { buildMaterialEntryFromCells } from '@/lib/materials/csv';
import { drydownFlags } from '@/lib/smell';

describe('rounds without a top or base', () => {
  test('no tier lines means no tier suggestions; few lines means no removal', () => {
    const s = suggestChanges([
      { material_id: 'a', name: 'A', grams: 10, tier: 'heart' },
      { material_id: 'b', name: 'B', grams: 0.1, tier: null },
    ]);
    expect(s.some((x) => x.change.kind === 'tier')).toBe(false);
    expect(s.some((x) => x.change.kind === 'remove')).toBe(false);
  });
});

describe('autoDesign on a label too narrow for text', () => {
  test('no QR, ml or batch lines', () => {
    const d = autoDesign(2.8, 10, { name: 'X', conc: '', ml: '', batch: '' } as any);
    expect(d.els.map((e) => e.id)).toEqual(['name']);
  });
});

describe('blind codes', () => {
  test('easy codes are skipped', () => {
    const seq = [11 / 900 + 0.0001, 0.5];
    let i = 0;
    expect(blindCodes(1, () => seq[i++])).toEqual(['550']);
  });
  test('ranking puts unscored last and the winner first among equals', () => {
    const items: BlindItem[] = ['a', 'b', 'c', 'd'].map((code) => ({ code, label: code, kind: 'free' }));
    const r = ranking(items, { a: { score: 3, words: '' }, c: { score: 3, words: '' } }, 'c');
    expect(r.map((x) => x.code)).toEqual(['c', 'a', 'b', 'd']);
    const r2 = ranking(items, {}, 'b');
    expect(r2[0].code).toBe('b');
    expect(ranking(items, {}, null).map((x) => x.code)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('blendMix with sparse data', () => {
  test('short profiles count as zero and missing pyramids add no notes', () => {
    const p: Perfume = { id: 'p', name: 'P', house: 'H', color: '#000', profile: [5], projection: 2, longevity: 3, pyramid: null };
    const b = blendMix([{ perfume: p, sprays: 2 }])!;
    expect(b.profile).toEqual([5, 0, 0, 0, 0, 0]);
    expect(b.notes.top).toEqual([]);
  });
});

describe('csv duplicate mapping', () => {
  test('the first value wins for a field mapped twice', () => {
    const e = buildMaterialEntryFromCells(['A', 'B'], ['name', 'naam'], ['name', 'name'], { autoEnrich: false })!;
    expect(e.material.name).toBe('A');
  });
});

test('drydownFlags skips items without a balance', () => {
  expect(drydownFlags({ items: { a: {}, b: { balance: 'balanced' } } } as any)).toEqual({ b: null });
});
