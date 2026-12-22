import { describe, expect, test } from 'vitest';
import { baseIds, closeAdd, mixedIds, openAdd, readAdds, readBase } from '@/lib/batches/add';
import { carrierNeed, carrierTarget, defaultPart, foldBase, glassOf, leftOf, matchItems, spread, stillToWeigh, strengthOf, versionLines } from '@/lib/batches/mix';
import { lookupIn, type MixMaterial } from '@/lib/batches/mixMaterials';
import { checkGlass, type GlassInput } from '@/lib/batches/preflight';
import type { SnapItem } from '@/lib/batches/snapshot';

const item = (o: Partial<SnapItem>): SnapItem => ({ material_id: 'm1', name: 'M', inci: null, cas: null, dilution_pct: 100, is_solvent: false, grams: 1, planned_g: 1, ...o });
const row = (id: string, material_id: string, actual_g: number | null, planned_g = 1) => ({ id, material_id, planned_g, actual_g });

describe('what is in the glass', () => {
  test('lines match on id first, then per material in order', () => {
    const items = [item({ name: 'first' }), item({ name: 'second' }), item({ name: 'byId', item_id: 'r3' })];
    const hit = matchItems([row('r1', 'm1', 1), row('r3', 'm1', 1), row('r2', 'm1', 1), row('r4', 'm1', 1), row('r5', 'zz', 1)], items);
    expect([...hit].map(([id, it]) => [id, it.name])).toEqual([['r1', 'first'], ['r3', 'byId'], ['r2', 'second']]);
  });
  test('oil and alcohol apart; an unweighed line does not count', () => {
    const snapshot = { product: { kind: 'spray' as const, pct: 18, carrier_id: 'alc' }, items: [item({ item_id: 'a' }), item({ item_id: 'c', material_id: 'alc', is_solvent: true, carrier: true })] };
    const glass = glassOf([row('a', 'm1', 2), row('b', 'm2', null), row('c', 'alc', 8), row('d', 'alc', 1)], snapshot);
    expect(glass).toMatchObject({ oil: 2, carrier: 9, total: 11 });
    expect(glassOf([row('a', 'm1', 2)], {}).oil).toBe(2);
  });
  test('the carrier can also be a formula line: only the poured line is alcohol', () => {
    const snapshot = { product: { kind: 'spray' as const, pct: 18, carrier_id: 'alc' }, items: [item({ item_id: 'x', material_id: 'alc', is_solvent: true }), item({ item_id: 'c', material_id: 'alc', is_solvent: true, carrier: true })] };
    expect(glassOf([row('x', 'alc', 0.5), row('c', 'alc', 8)], snapshot)).toMatchObject({ oil: 0.5, carrier: 8 });
  });
  test('an old spray with the alcohol in the formula', () => {
    const snapshot = { items: [item({ planned_g: 2 }), item({ material_id: 'alc', is_solvent: true, planned_g: 8 })] };
    expect(glassOf([row('a', 'm1', 2), row('b', 'alc', 8)], snapshot)).toMatchObject({ oil: 2, carrier: 8 });
  });
});

describe('dividing', () => {
  test('spread adds up exactly and keeps traces', () => {
    const parts = spread(1.25, [1.286, 0.965, 0.442, 0.362, 0.482, 0.161, 0.322]);
    expect(Math.round(parts.reduce((a, v) => a + v, 0) * 1000)).toBe(1250);
    expect(spread(1, [1000, 0.001, 0])).toEqual([0.999, 0.001, 0]);
    expect(spread(0.001, [1, 1])).toEqual([0.001, 0]);
    expect(spread(1, [0, 0])).toEqual([0, 0]);
  });
  test('4.02 g in three: 1.25 g each and 0.27 g left', () => {
    expect(defaultPart(4.02, 3)).toBe(1.25);
    const part = (taken_g: number) => ({ status: 'planned', taken_g, poured_at: null, poured_g: 0 });
    expect(leftOf(4.02, [part(1.25), part(1.25), part(1.25)])).toBe(0.27);
    expect(defaultPart(0.1, 3)).toBe(0.031);
  });
  test('a rejected part that was never poured gives its grams back; a poured one does not', () => {
    expect(leftOf(4, [{ status: 'rejected', taken_g: 1, poured_at: null, poured_g: 0 }, { status: 'rejected', taken_g: 1, poured_at: 'x', poured_g: 1.1 }])).toBe(2.9);
    expect(leftOf(1, [{ status: 'planned', taken_g: 2, poured_at: null, poured_g: 0 }])).toBe(0);
  });
  test('alcohol follows the oil that is really there', () => {
    expect(carrierNeed(1.8, 0, 18)).toBe(8.2);
    expect(carrierNeed(1.8, 9, 18)).toBeLessThan(0);
    expect(carrierTarget([{ planned_g: 1.7, actual_g: 1.8, carrier: false }, { planned_g: 5, actual_g: null, carrier: true }], 18)).toBe(8.2);
    expect(carrierTarget([{ planned_g: 1.8, actual_g: null, carrier: false }], 18)).toBe(8.2);
    expect(strengthOf(1.8, 8.2)).toBe(18);
    expect(strengthOf(0, 0)).toBe(0);
  });
  test('a version keeps its size, and repeated materials become one line', () => {
    const v = versionLines([{ material_id: 'a', grams: 1 }, { material_id: 'b', grams: 2 }, { material_id: 'a', grams: 1 }], 10);
    expect(v.rows).toEqual([2.5, 5, 2.5]);
    expect(v.items).toEqual([{ material_id: 'a', grams: 5 }, { material_id: 'b', grams: 5 }]);
  });
  test('stock and progress: poured lines are not weighed again', () => {
    const rows = [{ ...row('a', 'm1', null), id: 'a' }, row('b', 'm2', null, 2), row('c', 'm3', 1)];
    expect(stillToWeigh(rows, new Set(['a']))).toEqual([{ material_id: 'm2', grams: 2 }]);
    expect(foldBase(rows, new Set())).toBe(rows);
    expect(foldBase(rows, new Set(['a', 'b']))).toEqual([{ planned_g: 3, actual_g: null }, rows[2]]);
    expect(foldBase([{ id: 'a', planned_g: null, actual_g: 2 }], new Set(['a']))).toEqual([{ planned_g: 0, actual_g: 2 }]);
  });
});

describe('additions and origin in the snapshot', () => {
  const before = { status: 'weighed' } as never;
  const snapshot = { adds: [{ id: 'a1', at: 't', done_at: 'd', item_ids: ['x'], mixed_ids: ['m'], version_id: null }, { id: 'a2', at: 't', done_at: null, item_ids: ['y', 3], mixed_ids: ['m', 'x'], version_id: 'v', before }] } as never;
  test('junk is skipped', () => {
    expect(readAdds(null)).toEqual([]);
    expect(readAdds({ adds: 'x' })).toEqual([]);
    expect(readAdds({ adds: [null, 4, { id: 2 }, { id: 'ok' }] })).toEqual([{ id: 'ok', at: '', done_at: null, item_ids: [], mixed_ids: [], version_id: null }]);
    expect(readBase({})).toBeNull();
    expect(readBase({ base: { batch_id: 'p' } })).toEqual({ batch_id: 'p', number: '', taken_g: 0, poured_at: null, item_ids: [] });
  });
  test('closing keeps the lines and forgets how to undo', () => {
    expect(openAdd(snapshot)).toMatchObject({ id: 'a2', item_ids: ['y'] });
    const closed = closeAdd(snapshot, 'now')!;
    expect(openAdd(closed)).toBeNull();
    expect(readAdds(closed)[1]).toMatchObject({ done_at: 'now' });
    expect(readAdds(closed)[1]).not.toHaveProperty('before');
    expect(closeAdd(closed, 'later')).toBeNull();
    expect([...mixedIds(snapshot)]).toEqual(['m', 'x']);
    expect([...mixedIds({ base: { batch_id: 'p', number: '', taken_g: 1, poured_at: null, item_ids: ['q'] } })]).toEqual(['q']);
  });
  test('base ids from a snapshot or from the column', () => {
    expect([...baseIds([{ snapshot: { base: { batch_id: 'p', item_ids: ['a'] } } }, { base: { batch_id: 'p', item_ids: ['b'] } }, { base: null }, {}])]).toEqual(['a', 'b']);
  });
});

describe('checks on a glass', () => {
  const mat = (id: string, o: Partial<MixMaterial> = {}): MixMaterial => ({ id, name: id, dilutionPct: 100, isSolvent: false, stock: 5, inci: 'X', cas: null, odor: null, family: null, position: null, eff: null, composition: [], ...o });
  const look = lookupIn([mat('a', { stock: 1 }), mat('b', { stock: 0.5 }), mat('alc', { isSolvent: true, stock: 3 })]);
  const input = (o: Partial<GlassInput>): GlassInput => ({ lines: [], carrierId: null, added: [], category: '4', byCas: {}, purpose: 'me', specConfirmed: [], ...o });
  const line = (material_id: string, grams: number, carrier = false) => ({ material_id, grams, carrier });
  const codes = (o: Partial<GlassInput>) => checkGlass(input(o), look).filter((c) => c.level !== 'info').map((c) => [c.code, c.name]);
  test('only what is added has to be in stock', () => {
    expect(codes({ lines: [line('a', 4)] })).not.toContainEqual(['stock', 'a']);
    const added = [line('b', 0.3), line('b', 0.3)];
    expect(codes({ lines: [line('a', 4), ...added], added })).toContainEqual(['stock', 'b']);
    const pour = [line('alc', 10, true)];
    expect(codes({ lines: [line('a', 1), ...pour], added: pour, carrierId: 'alc' })).toContainEqual(['carrier_stock', 'alc']);
    expect(codes({ lines: [line('a', 1), ...pour], added: [], carrierId: 'alc' })).not.toContainEqual(['carrier_stock', 'alc']);
  });
  test('unknown materials do not break the lookup', () => {
    expect(look.line('zz', 1)).toEqual({ materialId: 'zz', name: '', grams: 1, dilutionPct: 100, isSolvent: false, stock: null, eff: null, composition: null });
    expect(look.carrier('zz')).toBeNull();
    expect(look.carrier(null)).toBeNull();
  });
});
