import { describe, expect, test } from 'vitest';
import { applyLabActions, describeLabAction, sanitizeLabActions, type LabJarvisAction, type SimpleLabState } from '@/lib/ai/labJarvis';
import type { Mat } from '@/lib/types/materials';

const ids = new Set(['a', 'b', 'c', 'eth']);
const solv = new Set(['eth']);
const byName = new Map([['amber', 'a'], ['ghost', 'zzz']]);

describe('sanitizeLabActions', () => {
  test('non-arrays and junk entries', () => {
    expect(sanitizeLabActions({}, ids, solv)).toEqual([]);
    expect(sanitizeLabActions([null, 'x', { t: 5 }, { type: 'nope' }], ids, solv)).toEqual([]);
  });

  test('formula, lines and replacements', () => {
    const r = sanitizeLabActions([
      { t: 'set_formula', items: [null, { material_id: 'a', grams: 1 }, { id: 'a', g: 0.5 }, { name: 'Amber', grams: 1 }, { materialId: 'zzz', grams: 1 }, { material: 'b', grams: -1 }], target_g: 50 },
      { t: 'set_formula', items: [{ material_id: 'b', grams: 1 }], target_g: 0 },
      { t: 'set_formula', items: [{ material_id: 'q', grams: 1 }] },
      { type: 'UPSERT_LINE', material_id: 'b', g: 2 },
      { action: 'upsert_line', material_id: 'b' },
      { t: 'adjust_line', id: 'a', factor: 1.5 },
      { t: 'adjust_line', materialId: 'a', delta_g: -2 },
      { t: 'adjust_line', material: 'a', delta_g: 0 },
      { t: 'adjust_line', name: 'nope', factor: 2 },
      { t: 'remove', material_id: 'a' },
      { t: 'delete_line', material_id: 'x' },
      { t: 'replace_line', from_id: 'a', to_id: 'b', grams: 3 },
      { t: 'replace_line', fromId: 'a', toId: 'c' },
      { t: 'replace_line', from: 'a', to: 'a' },
      { t: 'replace_line', from: 'a', to: 'b', grams: -1 },
    ], ids, solv, byName);
    expect(r).toEqual([
      { t: 'set_formula', items: [{ material_id: 'a', grams: 2.5 }], target_g: 50 },
      { t: 'set_formula', items: [{ material_id: 'b', grams: 1 }] },
      { t: 'upsert_line', material_id: 'b', grams: 2 },
      { t: 'adjust_line', material_id: 'a', factor: 1.5 },
      { t: 'adjust_line', material_id: 'a', delta_g: -2 },
      { t: 'remove_line', material_id: 'a' },
      { t: 'replace_line', from_id: 'a', to_id: 'b', grams: 3 },
      { t: 'replace_line', from_id: 'a', to_id: 'c' },
      { t: 'replace_line', from_id: 'a', to_id: 'b' },
    ]);
  });

  test('scaling, concentrate, solvent, ifra, flags and material patches', () => {
    const r = sanitizeLabActions([
      { t: 'scale_target', target_g: 100 },
      { t: 'scale_target', target_g: 0 },
      { t: 'set_concentrate', concentrate_pct: 20, target_g: 50 },
      { t: 'set_concentrate', concentrate_pct: 20, target_g: 0 },
      { t: 'set_concentrate', concentrate_pct: 0 },
      { t: 'fill_solvent', target_g: 30, solvent_id: 'eth' },
      { t: 'fill_solvent', solventId: 'a', target_g: 0 },
      { t: 'fill_solvent' },
      { t: 'clamp_ifra' },
      { t: 'set_category', category: '4' },
      { t: 'set_category', category: 'x' },
      { t: 'set_category', category: 4 },
      { t: 'set_flag', material_id: 'a', flag: 'strong' },
      { t: 'set_flag', material_id: 'a', flag: null },
      { t: 'set_flag', material_id: 'a', flag: 'meh' },
      { t: 'clear' },
    ], ids, solv);
    expect(r).toEqual([
      { t: 'scale_target', target_g: 100 },
      { t: 'set_concentrate', concentrate_pct: 20, target_g: 50 },
      { t: 'set_concentrate', concentrate_pct: 20 },
      { t: 'fill_solvent', target_g: 30, solvent_id: 'eth' },
      { t: 'fill_solvent' },
      { t: 'fill_solvent' },
      { t: 'clamp_ifra' },
      { t: 'set_category', category: '4' },
      { t: 'set_flag', material_id: 'a', flag: 'strong' },
      { t: 'set_flag', material_id: 'a', flag: null },
      { t: 'clear' },
    ]);
    const p = sanitizeLabActions([
      { t: 'update_material', material_id: 'a', patch: { note_position: 'base', family: 'Woody', odor_desc: ' dry ', strength: 3.4, tenacity_hours: 12.34 } },
      { t: 'update_material', material_id: 'a', patch: { note_position: 'side', family: 'Space', odor_desc: ' ', strength: 9, tenacity_hours: 0 } },
      { t: 'update_material', material_id: 'a', patch: { family: ' ', strength: null } },
      { t: 'update_material', material_id: 'a', patch: 'x' },
      { t: 'update_material', material_id: 'q', patch: { strength: 2 } },
    ], ids, solv);
    expect(p).toEqual([{ t: 'update_material', material_id: 'a', patch: { note_position: 'base', family: 'houtig', odor_desc: 'dry', strength: 3, tenacity_hours: 12.3 } }]);
  });

  test('a name map pointing at an unknown id is ignored', () => {
    expect(sanitizeLabActions([{ t: 'remove_line', name: 'ghost' }, { t: 'remove_line', name: '  ' }, { t: 'remove_line', material_id: 7 }], ids, solv, byName)).toEqual([]);
  });
});

const mat = (over: Partial<Mat>): Mat => ({ id: 'm', name: 'M', dilutionPct: 100, isSolvent: false, pricePerG: null, density: null, notePosition: null, strength: null, tenacityHours: null, ifra: null, noStandard: false, allergens: null, ...over });
const byId = new Map<string, Mat>([
  ['a', mat({ id: 'a', name: 'A', ifra: { '4': 1 } })],
  ['b', mat({ id: 'b', name: 'B', dilutionPct: 10 })],
  ['c', mat({ id: 'c', name: 'C' })],
  ['eth', mat({ id: 'eth', name: 'Eth', isSolvent: true })],
]);
const st = (lines: [string, number][], targetGrams: number | null = null): SimpleLabState => ({
  lines: lines.map(([material_id, grams]) => ({ material_id, grams, flag: null })),
  category: '4',
  targetGrams,
});
const run = (s: SimpleLabState, acts: LabJarvisAction[], solvent: string | null = 'eth') => applyLabActions(s, acts, byId, solvent);
const grams = (s: SimpleLabState) => Object.fromEntries(s.lines.map((l) => [l.material_id, l.grams]));

describe('applyLabActions', () => {
  test('clear, category, formula and flags', () => {
    const r = run(st([['a', 1]]), [
      { t: 'clear' },
      { t: 'set_category', category: '5A' },
      { t: 'set_formula', items: [{ material_id: 'a', grams: 2 }, { material_id: 'zz', grams: 1 }, { material_id: 'b', grams: 0 }], target_g: 20 },
      { t: 'set_flag', material_id: 'a', flag: 'weak' },
      { t: 'set_flag', material_id: 'q', flag: 'weak' },
      { t: 'update_material', material_id: 'a', patch: {} },
    ]);
    expect(r.state).toEqual({ lines: [{ material_id: 'a', grams: 2, flag: 'weak' }], category: '5A', targetGrams: 20 });
    expect(run(st([]), [{ t: 'set_formula', items: [{ material_id: 'a', grams: 1 }] }]).state.targetGrams).toBeNull();
  });

  test('upsert, adjust, remove and replace', () => {
    const r = run(st([['a', 1], ['b', 2]]), [
      { t: 'upsert_line', material_id: 'zz', grams: 1 },
      { t: 'upsert_line', material_id: 'a', grams: 3 },
      { t: 'upsert_line', material_id: 'c', grams: 1 },
      { t: 'upsert_line', material_id: 'c', grams: 0 },
      { t: 'upsert_line', material_id: 'c', grams: 0 },
      { t: 'adjust_line', material_id: 'a', factor: 2 },
      { t: 'adjust_line', material_id: 'b', delta_g: -5 },
      { t: 'adjust_line', material_id: 'b' } as LabJarvisAction,
      { t: 'adjust_line', material_id: 'q', factor: 2 },
      { t: 'replace_line', from_id: 'a', to_id: 'zz' },
      { t: 'replace_line', from_id: 'q', to_id: 'c' },
      { t: 'replace_line', from_id: 'a', to_id: 'c', grams: 4 },
      { t: 'replace_line', from_id: 'b', to_id: 'c' },
      { t: 'remove_line', material_id: 'q' },
    ]);
    expect(grams(r.state)).toEqual({ c: 4 });
  });

  test('scale to a target', () => {
    expect(run(st([]), [{ t: 'scale_target', target_g: 10 }]).state.targetGrams).toBe(10);
    const r = run(st([['a', 1], ['zz', 1], ['b', 0], ['eth', 1]]), [{ t: 'scale_target', target_g: 6 }]);
    expect(r.state.lines.find((l) => l.material_id === 'zz')!.grams).toBe(1);
    expect(r.state.lines.find((l) => l.material_id === 'b')!.grams).toBe(0);
    expect(r.state.targetGrams).toBe(6);
  });

  test('set concentrate', () => {
    expect(grams(run(st([['a', 1], ['eth', 1]]), [{ t: 'set_concentrate', concentrate_pct: 20, target_g: 10 }]).state)).toEqual({ a: 2, eth: 8 });
    expect(grams(run(st([['a', 1]]), [{ t: 'set_concentrate', concentrate_pct: 50 }]).state)).toEqual({ a: 0.5, eth: 0.5 });
    expect(grams(run(st([['a', 1]], 4), [{ t: 'set_concentrate', concentrate_pct: 100 }], null).state)).toEqual({ a: 4 });
    expect(run(st([]), [{ t: 'set_concentrate', concentrate_pct: 20 }]).state.targetGrams).toBe(10);
    expect(grams(run(st([['eth', 1], ['zz', 1], ['b', 0]]), [{ t: 'set_concentrate', concentrate_pct: 20 }]).state)).toEqual({ eth: 1, zz: 1, b: 0 });
    expect(grams(run(st([['a', 1]]), [{ t: 'set_concentrate', concentrate_pct: 100, target_g: 1 }]).state)).toEqual({ a: 1 });
  });

  test('fill solvent', () => {
    expect(run(st([['a', 1]]), [{ t: 'fill_solvent' }], null).state.lines).toHaveLength(1);
    expect(run(st([['a', 1]]), [{ t: 'fill_solvent', solvent_id: 'zz' }]).state.lines).toHaveLength(1);
    expect(grams(run(st([['a', 1]]), [{ t: 'fill_solvent' }]).state)).toEqual({ a: 1, eth: 9 });
    expect(grams(run(st([['a', 1], ['eth', 1]], 5), [{ t: 'fill_solvent' }]).state)).toEqual({ a: 1, eth: 4 });
    expect(grams(run(st([['a', 12]]), [{ t: 'fill_solvent', target_g: 10 }]).state)).toEqual({ a: 12 });
  });

  test('clamp to IFRA', () => {
    const r = run(st([['a', 1], ['c', 1], ['eth', 97], ['zz', 1], ['b', 0]], 100), [{ t: 'clamp_ifra' }]);
    expect(r.clampedNames).toEqual([]);
    const over = run(st([['a', 5], ['eth', 5]]), [{ t: 'clamp_ifra' }]);
    expect(over.clampedNames).toEqual(['A']);
    expect(grams(over.state).a).toBe(0.1);
    expect(run(st([], null), [{ t: 'clamp_ifra' }]).state.lines).toEqual([]);
    expect(grams(run(st([['a', 5], ['eth', 5]], 2), [{ t: 'clamp_ifra' }]).state).a).toBe(0.1);
  });
});

describe.each([true, false])('describeLabAction (nl=%s)', (nl) => {
  const nameOf = (id: string) => id.toUpperCase();
  const fmt = (v: number, d = 2) => v.toFixed(d);
  const d = (a: LabJarvisAction) => describeLabAction(a, nameOf, fmt, 1, nl);
  test('every action has a line', () => {
    expect(d({ t: 'set_formula', items: [{ material_id: 'a', grams: 1 }] })).toBe(nl ? 'Formule ingesteld (1 stoffen)' : 'Formula set (1 materials)');
    expect(d({ t: 'upsert_line', material_id: 'a', grams: 2 })).toBe('A → 2.0g');
    expect(d({ t: 'adjust_line', material_id: 'a', factor: 1.5 })).toBe('A +50%');
    expect(d({ t: 'adjust_line', material_id: 'a', factor: 0.5 })).toBe('A -50%');
    expect(d({ t: 'adjust_line', material_id: 'a', delta_g: 1 })).toBe('A +1.0g');
    expect(d({ t: 'adjust_line', material_id: 'a', delta_g: -1 })).toBe('A -1.0g');
    expect(d({ t: 'adjust_line', material_id: 'a' })).toBe('A +0.0g');
    expect(d({ t: 'remove_line', material_id: 'a' })).toBe(nl ? 'Verwijderd: A' : 'Removed: A');
    expect(d({ t: 'replace_line', from_id: 'a', to_id: 'b' })).toBe('A → B');
    expect(d({ t: 'scale_target', target_g: 10 })).toBe(nl ? 'Geschaald naar 10.0g' : 'Scaled to 10.0g');
    expect(d({ t: 'set_concentrate', concentrate_pct: 20 })).toContain('20.0%');
    expect(d({ t: 'fill_solvent' })).toBe(nl ? 'Aangevuld met oplosmiddel' : 'Topped up with solvent');
    expect(d({ t: 'clamp_ifra' })).toBe(nl ? 'IFRA-limieten begrensd' : 'Clamped to IFRA limits');
    expect(d({ t: 'set_category', category: '4' })).toBe('IFRA cat. 4');
    expect(d({ t: 'set_flag', material_id: 'a', flag: 'strong' })).toBe(nl ? 'A: te sterk' : 'A: too strong');
    expect(d({ t: 'set_flag', material_id: 'a', flag: 'weak' })).toBe(nl ? 'A: te zwak' : 'A: too weak');
    expect(d({ t: 'set_flag', material_id: 'a', flag: null })).toBe(nl ? 'A: markering gewist' : 'A: flag cleared');
    expect(d({ t: 'clear' })).toBe(nl ? 'Weegschaal leeggemaakt' : 'Scale cleared');
    expect(d({ t: 'update_material', material_id: 'a', patch: {} })).toBe(nl ? 'Profiel aangevuld: A' : 'Profile updated: A');
  });
});
