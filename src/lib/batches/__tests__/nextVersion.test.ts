import { describe, expect, test } from 'vitest';
import { nextVersionFromActuals, versionsFromBatch } from '@/lib/batches/nextVersion';
import type { BatchSnapshot, SnapItem } from '@/lib/batches/snapshot';

const item = (material_id: string, grams: number, planned_g: number, over: Partial<SnapItem> = {}): SnapItem => ({
  material_id,
  name: material_id.toUpperCase(),
  inci: null,
  cas: null,
  dilution_pct: 100,
  is_solvent: false,
  grams,
  planned_g,
  ...over,
});
const snap = (items: SnapItem[], over: Partial<BatchSnapshot> = {}): BatchSnapshot => ({ items, inci_list: [], public: {} as never, ...over });

describe('nextVersionFromActuals', () => {
  test('the factor actual / planned is applied to the formula grams', () => {
    /* Formule 2 g, gepland 4 g (factor 2), gewogen 5 g: de nieuwe versie krijgt 2,5 g. */
    const out = nextVersionFromActuals(snap([item('a', 2, 4)]), new Map([['a', 5]]), [], []);
    expect(out).toEqual({ items: [{ material_id: 'a', grams: 2.5 }], skipped: [], changes: [{ name: 'A', from: 2, to: 2.5, batchFrom: 4, batchTo: 5 }], kept: 0 });
  });

  test('carrier lines (flag or product carrier), unmeasured and unweighed lines are left out', () => {
    const out = nextVersionFromActuals(
      snap([item('a', 1, 1), item('alc', 5, 5, { carrier: true }), item('oil', 3, 3), item('u', 1, 1), item('n', 1, 1)], { product: { kind: 'oil', pct: 20, carrier_id: 'oil' } }),
      new Map([
        ['a', 1.2],
        ['alc', 9],
        ['oil', 9],
        ['u', 4],
      ]),
      [],
      ['u'],
    );
    expect(out!.items).toEqual([{ material_id: 'a', grams: 1.2 }]);
  });

  test('skipped lines are left out and named for the note', () => {
    const out = nextVersionFromActuals(snap([item('a', 1, 1), item('s', 1, 1)]), new Map([['a', 1.1]]), ['s'], []);
    expect(out).toEqual({ items: [{ material_id: 'a', grams: 1.1 }], skipped: ['S'], changes: [{ name: 'A', from: 1, to: 1.1, batchFrom: 1, batchTo: 1.1 }], kept: 0 });
  });

  test('unchanged lines are omitted; a material on two lines is summed', () => {
    const out = nextVersionFromActuals(snap([item('a', 1, 2), item('a', 1, 2), item('b', 1, 1), item('z', 1, 0)]), new Map([['a', 4.0004], ['b', 1.0004], ['z', 1]]), [], []);
    expect(out!.items).toEqual([]);
    const moved = nextVersionFromActuals(snap([item('a', 1, 2), item('a', 1, 2)]), new Map([['a', 5]]), [], []);
    expect(moved!.items).toEqual([{ material_id: 'a', grams: 2.5 }]);
  });

  test('nothing weighed: no lines; an old snapshot without formula grams: no button', () => {
    expect(nextVersionFromActuals(snap([item('a', 1, 1)]), null, [], [])).toEqual({ items: [], skipped: [], changes: [], kept: 0 });
    expect(nextVersionFromActuals(snap([]), null, [], [])).toBeNull();
    expect(nextVersionFromActuals({}, null, [], [])).toBeNull();
    expect(nextVersionFromActuals(snap([item('a', undefined as never, 1)]), new Map([['a', 1]]), [], [])).toBeNull();
  });

  test('only: lines within tolerance stay as in the formula and are counted (B15)', () => {
    const out = nextVersionFromActuals(snap([item('a', 1, 1), item('b', 2, 2), item('c', 1, 1)]), new Map([['a', 1.003], ['b', 2.4], ['c', 1]]), [], [], ['b']);
    expect(out).toEqual({ items: [{ material_id: 'b', grams: 2.4 }], skipped: [], changes: [{ name: 'B', from: 2, to: 2.4, batchFrom: 2, batchTo: 2.4 }], kept: 1 });
  });

  test('C1: the overall rescale factor comes off first, so a rescale keeps the formula and only real shifts change it', () => {
    /* Rescaled ×1.25 and topped up: A and B are at plan × 1.25 → no change. C was not topped up: −20 % in the new version. */
    const out = nextVersionFromActuals(snap([item('a', 1, 2), item('b', 2, 4), item('c', 1, 2)]), new Map([['a', 2.5], ['b', 5], ['c', 2]]), [], [], undefined, 1.25);
    expect(out).toEqual({ items: [{ material_id: 'c', grams: 0.8 }], skipped: [], changes: [{ name: 'C', from: 1, to: 0.8, batchFrom: 2.5, batchTo: 2 }], kept: 0 });
  });
});

describe('versionsFromBatch (E1)', () => {
  const notes = ['Made from the actual weights of batch {number}.', 'Gemaakt van de gewogen gewichten van batch {number}.'];
  test('the next number is the highest version of the formula + 1, never below the batch version + 1', () => {
    expect(versionsFromBatch([], 3, 'B-1', notes)).toEqual({ next: 4, made: null });
    expect(versionsFromBatch([{ version: 3, notes: null }, { version: 5, notes: '' }, { version: null, notes: null }], 3, 'B-1', notes)).toEqual({ next: 6, made: null });
  });
  test('a version made from this batch is found by its note in either language; the lowest wins (later clones copy the note)', () => {
    const v = (version: number, note: string) => ({ version, notes: note });
    expect(versionsFromBatch([v(4, '[AI B-2]: Made from the actual weights of batch B-2.')], 3, 'B-1', notes).made).toBeNull();
    expect(versionsFromBatch([v(6, 'a\n\n[AI B-1]: Made from the actual weights of batch B-1.'), v(4, '[AI B-1]: Gemaakt van de gewogen gewichten van batch B-1.')], 3, 'B-1', notes)).toEqual({ next: 7, made: 4 });
    expect(versionsFromBatch([v(4, '[AI B-1]: Made from the actual weights of batch B-1.'), v(6, '[AI B-1]: Made from the actual weights of batch B-1.')], 3, 'B-1', notes).made).toBe(4);
    /* A review note from the same batch is not a version from the actual weights. */
    expect(versionsFromBatch([v(4, '[Review B-1]: softer')], 3, 'B-1', notes).made).toBeNull();
  });
});
