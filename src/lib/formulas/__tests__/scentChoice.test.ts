import { afterEach, describe, expect, test, vi } from 'vitest';
import type { MaterialRow } from '@/lib/types/materials';
import { resolveMaterials } from '@/lib/formulas/atelier';
import { MAX_IDEAS, chosenScents, filterWall, ideasOf, layerOf, layerToKeep, newIdeaId, photoFinder, splitIdeas, wallScents, wishPhoto, type Idea, type WallScent } from '@/lib/formulas/scentChoice';

const row = (id: string, name: string, over: Partial<MaterialRow> = {}) =>
  ({ id, name, inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, allergens: null, ...over }) as MaterialRow;

const ROWS = [
  row('berg', 'Bergamot', { cas: '8007-75-8', note_position: 'top', family: 'citrus', odor_desc: ' Fresh ' }),
  row('kid', 'House blend 10%', { parent_id: 'berg', dilution_pct: 10 }),
  row('orphan', 'Zzz', { parent_id: 'gone' }),
  row('dpg', 'DPG', { is_solvent: true, note_position: 'top' }),
];
const MATS = new Map(resolveMaterials(ROWS).map((m) => [m.id, m]));
const idea = (name: string, over: Partial<Idea> = {}): Idea => ({ id: `i-${name}`, name, position: 'heart', ...over });

afterEach(() => vi.unstubAllGlobals());

describe('ideas and layers', () => {
  test('splits what you own from what you still want, each name once', () => {
    const { owned, wants } = splitIdeas([idea('bergamot '), idea('Bergamot'), idea('Cherry'), idea('cherry')], [...MATS.values()]);
    expect(owned.map((entry) => entry.material.id)).toEqual(['berg']);
    expect(wants.map((entry) => entry.name)).toEqual(['Cherry']);
  });

  test('a layer is only kept when it differs from the material; a solvent has none', () => {
    expect([layerToKeep('top', 'top'), layerToKeep('heart', 'top'), layerToKeep(null, 'top'), layerToKeep('base', undefined)]).toEqual([null, 'heart', null, 'base']);
    const berg = MATS.get('berg')!;
    expect([layerOf({ layer: 'base' }, berg), layerOf({}, berg), layerOf({}, undefined), layerOf({ layer: 'top' }, MATS.get('dpg'))]).toEqual(['base', 'top', null, null]);
  });

  test('an id also without randomUUID', () => {
    expect(newIdeaId()).toHaveLength(36);
    vi.stubGlobal('crypto', {});
    expect(newIdeaId()).toMatch(/^s\d+/);
  });

  test('a dilution borrows the photo of its pure material', () => {
    const photo = photoFinder(ROWS);
    expect(photo('berg')).toBe('bergamot');
    expect(photo('kid')).toBe('bergamot');
    expect(photo('orphan')).toBeNull();
    expect(photo('nope')).toBeNull();
    expect(wishPhoto('Cherry')).toBe('cherry');
    expect(wishPhoto('Qqq')).toBeNull();
  });
});

describe('chosenScents and ideasOf', () => {
  const chosen = chosenScents(
    [{ key: 'a', material_id: 'berg', layer: 'heart' }, { key: 'b', material_id: 'gone' }, { key: 'c', material_id: 'dpg' }, { key: 'd', material_id: 'berg' }, { key: 'e', material_id: 'orphan' }],
    [idea('Cherry', { family: 'fruity' }), idea('Plum')],
    MATS,
    photoFinder(ROWS),
    (want) => `/new?${want.name}`,
  );

  test('rows first, then wants, without materials that are gone', () => {
    expect(chosen.map((s) => [s.key, s.tier, s.owned, s.solvent, s.href])).toEqual([
      ['a', 'heart', true, false, undefined],
      ['c', null, true, true, undefined],
      ['d', 'top', true, false, undefined],
      ['e', null, true, false, undefined],
      ['w:i-Cherry', 'heart', false, false, '/new?Cherry'],
      ['w:i-Plum', 'heart', false, false, '/new?Plum'],
    ]);
  });

  test('the idea remembers scents with a layer once, and keeps known ids', () => {
    const out = ideasOf(chosen, [idea('bergamot', { id: 'old' }), idea('Cherry')]);
    expect(out.map((i) => [i.name, i.position, i.family])).toEqual([['Bergamot', 'heart', 'citrus'], ['Cherry', 'heart', 'fruity'], ['Plum', 'heart', null]]);
    expect([out[0].id, out[1].id]).toEqual(['old', 'i-Cherry']);
    expect(ideasOf(Array.from({ length: 70 }, (_, i) => ({ ...chosen[0], name: `N${i}` })), [])).toHaveLength(MAX_IDEAS);
  });
});

describe('the photo wall', () => {
  const wall = (nl = false, rows = ROWS) => wallScents(resolveMaterials(rows), rows, { kid: 3, dpg: 0 }, [idea('Cherry cola'), idea('Bergamot')], nl);

  test('yours first with what is in stock on top, then the catalogue, then your own wishes', () => {
    const list = wall();
    expect(list.slice(0, 4).map((s) => s.name)).toEqual(['House blend 10%', 'Bergamot', 'DPG', 'Zzz']);
    expect(list[1]).toMatchObject({ key: 'm:berg', tier: 'top', odor: 'Fresh', stock: null });
    expect(list[2]).toMatchObject({ solvent: true, tier: null, stock: 0 });
    expect(list.at(-1)).toMatchObject({ key: 'n:cherry cola', tier: 'heart', family: null });
    /* Dezelfde stof onder een andere naam staat er niet nog eens. */
    const renamed = wall(false, ROWS.map((r) => (r.id === 'berg' ? { ...r, name: 'My citrus' } : r)));
    expect(renamed.filter((s) => !s.id && /^bergamot/i.test(s.name)).map((s) => s.key)).toEqual(['n:bergamot']);
    const lemon = (nl: boolean) => wall(nl).find((s) => !s.id && s.odor)!;
    expect(lemon(true).odor).not.toBe(lemon(false).odor);
  });

  test('filters on kind, stock and words, without accents; solvents only when asked', () => {
    const list = wall();
    const find = (over: object, words: (s: WallScent) => string = () => '') => filterWall(list, { q: '', group: 'all', inStock: false, ...over }, words).map((s) => s.name);
    expect(find({})).not.toContain('DPG');
    expect(find({ q: 'dpg' })).toEqual(['DPG']);
    expect(find({ group: 'solvent' })).toEqual(['DPG']);
    expect(find({ inStock: true })).toEqual(['House blend 10%']);
    const berg = list.find((s) => s.name === 'Bergamot')!;
    expect(find({ group: berg.group! })).toContain('Bergamot');
    expect(find({ q: 'FRÉSH' })).toContain('Bergamot');
    expect(find({ q: 'zonnig' }, (s) => (s.id === 'orphan' ? 'Zonnig' : ''))).toEqual(['Zzz']);
  });
});

