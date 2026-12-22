import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
import { RedirectError } from '@/test/next';
import { useTables, type Row, type Tables } from '@/test/tables';

const h = vi.hoisted(() => ({ db: null as any, schema: { notes: true, position: true, lotCode: true, maturationDays: true }, rebuilt: null as unknown }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/navigation', async () => {
  const { RedirectError } = await import('@/test/next');
  return { redirect: (u: string) => { throw new RedirectError(u); } };
});
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => h.schema }));
vi.mock('@/lib/batches/snapshotServer', async (orig) => ({ ...(await orig<object>()), reconstructSnapshot: async () => h.rebuilt }));

import { addToBatch, cancelAddition, loadMixMaterials, saveSplitCell, splitBatch } from '@/app/actions/mix';
import { insertBatch } from '@/lib/batches/insert';
import { loadParts } from '@/lib/batches/parts';
import { publicFromSnapshot } from '@/lib/batches/snapshot';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ISO, HED, BERG, ALC, BATCH, V1, ROUND, R1, R2, R3, GONE] = [1, 2, 3, 4, 10, 20, 30, 41, 42, 43, 99].map(U);
const material = (id: string, name: string, o: Row = {}) => ({ id, name, inci: name.toUpperCase(), cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: 'base', tenacity_hours: 2, strength: 2, ifra: null, ifra_amendment: null, allergens: [], low_stock_g: null, ...o });
const item = (item_id: string, material_id: string, g: number, o: Row = {}) => ({ item_id, material_id, name: 'M', inci: 'M', cas: null, dilution_pct: 100, is_solvent: false, grams: g, planned_g: g, allergens: [], ifra: null, ...o });

let db: Db;
let t: ReturnType<typeof useTables>;
/** 4.02 g of mixed oil: Iso 2.68 g and Hedione 1.34 g, from a formula of 10 g. */
function seed(over: { batch?: Row; snapshot?: Row; rows?: Row[]; tables?: Partial<Tables> } = {}) {
  db = createDb();
  h.db = db;
  t = useTables(db, {
    batches: [
      {
        id: BATCH, number: 'FIG-01', status: 'weighed', locked: false, formula_version_id: V1, product_name: 'Fig', ifra_category: '4', target_g: 4.02, label: { unmeasured: [R1] }, created_at: '2026-12-01T10:00:00Z', maturation_until: null, maturation_days: null, bottles: null, bottle_ml: null,
        snapshot: { formula_code: 'FIG', formula_name: 'Fig', version: 1, trial: true, ifra_category: '4', items: [item(R1, ISO, 2.68), item(R2, HED, 1.34)], inci_list: ['X'], public: { created_on: '2026-12-01', edited: true }, ...over.snapshot },
        ...over.batch,
      },
    ],
    batch_items: over.rows ?? [{ id: R1, batch_id: BATCH, material_id: ISO, planned_g: 2.68, actual_g: 2.68, position: 0 }, { id: R2, batch_id: BATCH, material_id: HED, planned_g: 1.34, actual_g: 1.34, position: 1 }],
    formula_versions: [{ id: V1, version: 1, formula_id: 'f' }],
    formula_items: [{ version_id: V1, material_id: ISO, grams: 6.667, flag: 'strong' }, { version_id: V1, material_id: HED, grams: 3.333, flag: null }],
    materials: [material(ISO, 'Iso'), material(HED, 'Hedione'), material(BERG, 'Bergamot'), material(ALC, 'Alcohol', { is_solvent: true })],
    material_lots: [{ id: 'lot-b', material_id: BERG, qty_g: 10 }, { id: 'lot-a', material_id: ALC, qty_g: 500 }],
    allergen_refs: [],
    profiles: [{ batch_format: '{CODE}-{NN}' }],
    ...over.tables,
  });
}
const batch = (id = BATCH) => t.tables.batches.find((row) => row.id === id)!;
const rowsOf = (id: string) => t.tables.batch_items.filter((row) => row.batch_id === id);
const oilOf = (id: string) => rowsOf(id).reduce((sum, row) => sum + row.planned_g, 0);
const lot = (id: string) => t.tables.material_lots.find((row) => row.id === id)!.qty_g;
beforeEach(() => {
  h.schema = { notes: true, position: true, lotCode: true, maturationDays: true };
  h.rebuilt = null;
  seed();
});

const add = (o: Row = {}) => ({ lines: [], alcohol: null, override: true, specConfirmed: [], expect: { status: 'weighed', items: 2 }, ...o }) as Parameters<typeof addToBatch>[1];
const edp = { kind: 'spray' as const, pct: 18, carrierId: ALC };

test('needs a login', async () => {
  db.setUser(null);
  await expect(addToBatch(BATCH, add())).rejects.toBeInstanceOf(RedirectError);
});

test('why you added it stays with the addition', async () => {
  expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }], why: 'fresher' }))).toMatchObject({ ok: true });
  expect(batch().snapshot.adds[0].why).toBe('fresher');
});

test('materials for the panels', async () => {
  const { materials, byCas } = await loadMixMaterials();
  expect(materials.map((m) => [m.name, m.stock, m.isSolvent])).toEqual([['Alcohol', 500, true], ['Bergamot', 10, false], ['Hedione', null, false], ['Iso', null, false]]);
  expect(byCas).toBeTypeOf('object');
  t.tables.materials[0] = material(ISO, 'Iso', { dilution_pct: null, inci: null });
  expect((await loadMixMaterials()).materials.at(-1)).toMatchObject({ dilutionPct: 100, inci: null });
  t.tables.materials[0] = material(ISO, 'Iso', { note_position: null, allergens: null, odor_desc: 'warm', family: 'wood', cas: '1-1-1' });
  expect((await loadMixMaterials()).materials.at(-1)).toMatchObject({ position: null, composition: null, odor: 'warm', family: 'wood', cas: '1-1-1' });
});

describe('adding to a batch', () => {
  test('alcohol: only the alcohol is left to weigh, the oil stays', async () => {
    const res = await addToBatch(BATCH, add({ alcohol: edp }));
    expect(res).toMatchObject({ ok: true });
    const fresh = rowsOf(BATCH).find((row) => row.material_id === ALC)!;
    expect(fresh).toMatchObject({ planned_g: 18.313, position: 2 });
    expect(rowsOf(BATCH).filter((row) => row.actual_g != null)).toHaveLength(2);
    const now = batch();
    expect(now).toMatchObject({ status: 'planned', target_g: 22.333, formula_version_id: V1 });
    expect(now.snapshot.trial).toBeUndefined();
    expect(now.snapshot.product).toMatchObject({ kind: 'spray', pct: 18, carrier_id: ALC });
    expect(now.snapshot.items.find((i: Row) => i.item_id === fresh.id)).toMatchObject({ carrier: true, grams: 0 });
    expect(now.snapshot.adds[0]).toMatchObject({ item_ids: [fresh.id], mixed_ids: [R1, R2], done_at: null, version_id: null });
    expect(JSON.stringify(now.label)).not.toContain('mixed_ids');
    expect(JSON.stringify(publicFromSnapshot(now.snapshot).card)).not.toMatch(/adds|mixed|batch_id/);
  });

  test('a material gets its own formula version; cancelling puts everything back', async () => {
    seed({ batch: { label: { unmeasured: [R1], weigh: { tare: 'cumulative' }, finished_at: 'f' }, maturation_until: '2027-01-01', maturation_days: 14, bottles: 2, bottle_ml: 2 } });
    const was = structuredClone(batch());
    const rows = structuredClone(rowsOf(BATCH));
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }, { materialId: ISO, g: 0.05 }] }))).toMatchObject({ ok: true });
    const now = batch();
    expect(now.formula_version_id).not.toBe(V1);
    expect(now).toMatchObject({ bottles: null, maturation_until: null, maturation_days: null, snapshot: { version: 2 } });
    expect(now.snapshot.public.edited).toBeFalsy();
    expect(now.label).not.toHaveProperty('finished_at');
    const lines = t.tables.formula_items.filter((row) => row.version_id === now.formula_version_id);
    /* Iso is in the glass and added again: one formula line, as large as before. */
    expect(lines.map((row) => row.material_id)).toEqual([ISO, HED, BERG]);
    expect(lines[0].flag).toBe('strong');
    expect(lines.reduce((sum, row) => sum + row.grams, 0)).toBeCloseTo(10, 3);
    expect(now.snapshot.items.reduce((sum: number, i: Row) => sum + i.grams, 0)).toBeCloseTo(10, 3);
    expect(t.tables.formula_items.filter((row) => row.version_id === V1)).toHaveLength(2);
    expect(await cancelAddition(BATCH)).toEqual({ ok: true });
    expect(batch()).toEqual(was);
    expect(rowsOf(BATCH)).toEqual(rows);
    expect(t.tables.formula_versions).toHaveLength(1);
  });

  test('a batch that already has alcohol keeps the same one; more strength is not possible by adding', async () => {
    const rows = [{ id: R1, batch_id: BATCH, material_id: ISO, planned_g: 1.8, actual_g: 1.8 }, { id: R3, batch_id: BATCH, material_id: ALC, planned_g: 8.2, actual_g: 8.2 }];
    const snapshot = { trial: undefined, product: { kind: 'oil', pct: 18, carrier_id: ALC }, items: [item(R1, ISO, 1.8), item(R3, ALC, 8.2, { grams: 0, is_solvent: true, carrier: true })] };
    h.schema = { notes: true, position: false, lotCode: true, maturationDays: false };
    seed({ rows, snapshot });
    expect(await addToBatch(BATCH, add({ alcohol: { ...edp, pct: 25 } }))).toEqual({ ok: false, reason: 'strength' });
    expect(await addToBatch(BATCH, add({ alcohol: { ...edp, pct: 10 } }))).toMatchObject({ ok: true });
    expect(batch().snapshot.product).toMatchObject({ kind: 'oil', pct: 10 });
    expect(rowsOf(BATCH).at(-1)).toMatchObject({ planned_g: 8 });
    expect(rowsOf(BATCH).at(-1)).not.toHaveProperty('position');
    seed({ rows, snapshot });
    /* Only a material: the strength follows what is in the glass. */
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.2 }] }))).toMatchObject({ ok: true });
    expect(batch().snapshot.product.pct).toBe(19.6);
    expect(batch().snapshot.items.find((i: Row) => i.item_id === R3)).toMatchObject({ carrier: true, grams: 0 });
    expect(await cancelAddition(BATCH)).toEqual({ ok: true });
  });

  test('an old batch: no items in the snapshot, no formula, no label', async () => {
    seed({ batch: { label: null, formula_version_id: null, ifra_category: null, snapshot: null }, rows: [{ id: R1, batch_id: BATCH, material_id: ISO, planned_g: 1, actual_g: 1 }, { id: R2, batch_id: BATCH, material_id: HED, planned_g: 0, actual_g: null }] });
    h.rebuilt = { inci_list: [], public: {} };
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }], alcohol: edp }))).toMatchObject({ ok: true });
    expect(batch().formula_version_id).toBeNull();
    expect(batch().snapshot.items).toHaveLength(4);
    expect(batch().snapshot.public.created_on).toBe('2026-12-01');
    seed({ batch: { snapshot: null, formula_version_id: null } });
    h.rebuilt = null;
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }] }))).toMatchObject({ ok: true });
  });

  test('an old spray, with the alcohol as a formula line', async () => {
    seed({
      snapshot: { trial: undefined, items: [item(R1, ISO, 2), item(R3, ALC, 8, { is_solvent: true })] },
      rows: [{ id: R1, batch_id: BATCH, material_id: ISO, planned_g: 2, actual_g: 2 }, { id: R3, batch_id: BATCH, material_id: ALC, planned_g: 8, actual_g: 8 }, { id: R2, batch_id: BATCH, material_id: HED, planned_g: 0, actual_g: null }],
      tables: { materials: [material(ISO, 'Iso'), material(HED, 'Hedione'), material(BERG, 'Bergamot'), material(ALC, 'Alcohol', { is_solvent: true, inci: null })], formula_items: [{ version_id: V1, material_id: ISO, grams: 2, flag: null }, { version_id: V1, material_id: ALC, grams: 8, flag: null }] },
    });
    const other = structuredClone(t.tables);
    const berg = [{ materialId: BERG, g: 0.5 }];
    expect(await addToBatch(BATCH, add({ lines: berg, expect: { status: 'weighed', items: 3 } }))).toMatchObject({ ok: true });
    expect(batch().snapshot.product).toMatchObject({ kind: 'spray', carrier_id: ALC, pct: 23.8 });
    /* The new version holds the oil only. */
    expect(t.tables.formula_items.filter((row) => row.version_id === batch().formula_version_id).map((row) => row.material_id)).toEqual([ISO, BERG]);
    seed({ tables: other });
    const res = (await splitBatch(BATCH, split([variant({ g: 5, add: berg })], { expect: { left_g: 10 } }))) as { batchIds: string[] };
    expect(batch(res.batchIds[0]).snapshot.product).toMatchObject({ kind: 'spray', carrier_id: ALC });
  });

  test('the snapshot remembers how bad the IFRA checks were', async () => {
    const worst = async (o: Row) => {
      seed({ snapshot: { items: [item(R1, ISO, 2.68), item(R2, HED, 1.34)] }, tables: { materials: [material(ISO, 'Iso', { cas: '54464-57-2' }), material(HED, 'Hedione', { cas: '24851-98-7' }), material(BERG, 'X', o), material(ALC, 'Alcohol', { is_solvent: true, cas: '64-17-5' })] } });
      expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 1 }], alcohol: edp }))).toMatchObject({ ok: true });
      return batch().snapshot.ifra_worst;
    };
    expect(await worst({ name: 'Coumarin', cas: '91-64-5' })).toBe('over');
    expect(await worst({ name: 'Linalool', cas: '78-70-6' })).toBe('spec');
    expect(await worst({ name: 'Hedione', cas: '24851-98-7' })).toBe('ok');
  });

  test('formula or lines that cannot be read', async () => {
    t.fail('formula_items:select');
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }] }))).toMatchObject({ ok: true });
    seed();
    t.fail('batch_items:select');
    expect(await addToBatch(BATCH, add({ alcohol: edp, expect: { status: 'weighed', items: 0 } }))).toEqual({ ok: false, reason: 'open' });
  });

  test('refusals', async () => {
    const reason = async (o: Row = {}) => ((await addToBatch(BATCH, add(o))) as Row).reason;
    const berg = [{ materialId: BERG, g: 0.1 }];
    expect(await reason()).toBe('invalid');
    expect(((await addToBatch('nope', add({ lines: berg }))) as Row).reason).toBe('invalid');
    expect(((await addToBatch(U(77), add({ lines: berg }))) as Row).reason).toBe('locked');
    expect(await reason({ lines: berg, expect: { status: 'bottled', items: 2 } })).toBe('changed');
    expect(await reason({ lines: berg, expect: { status: 'weighed', items: 3 } })).toBe('changed');
    expect(await reason({ lines: [{ materialId: GONE, g: 1 }] })).toBe('invalid');
    expect(await reason({ alcohol: { ...edp, carrierId: BERG } })).toBe('carrier');
    expect(await reason({ alcohol: { ...edp, carrierId: GONE } })).toBe('carrier');
    expect(await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 50 }], override: false }))).toMatchObject({ reason: 'preflight', codes: expect.arrayContaining(['stock']) });
    batch().status = 'planned';
    expect(await reason({ lines: berg, expect: { status: 'planned', items: 2 } })).toBe('open');
    batch().status = 'rejected';
    expect(await reason({ lines: berg })).toBe('locked');
  });

  test('nothing is left behind when saving fails', async () => {
    const berg = add({ lines: [{ materialId: BERG, g: 0.1 }] });
    const clean = () => {
      expect(t.tables.formula_versions).toHaveLength(1);
      expect(rowsOf(BATCH)).toHaveLength(2);
      expect(batch().status).toBe('weighed');
    };
    for (const key of ['clone', 'items', 'batch_items:insert', 'batches:update']) {
      seed();
      t.fail(key);
      expect(await addToBatch(BATCH, berg)).toEqual({ ok: false, reason: 'db' });
      clean();
    }
    seed();
    t.fail('batches:update', { error: null });
    expect(await addToBatch(BATCH, berg)).toEqual({ ok: false, reason: 'changed' });
    clean();
    seed();
    t.fail('batch_items:insert');
    expect(await addToBatch(BATCH, add({ alcohol: edp }))).toEqual({ ok: false, reason: 'db' });
  });

  test('cancelling: only an open addition that nothing was weighed for', async () => {
    expect(await cancelAddition('nope')).toEqual({ ok: false, reason: 'invalid' });
    expect(await cancelAddition(U(77))).toEqual({ ok: false, reason: 'locked' });
    expect(await cancelAddition(BATCH)).toEqual({ ok: false, reason: 'none' });
    /* An earlier, finished addition stays in the history. */
    batch().snapshot.adds = [{ id: 'old', at: 'x', done_at: 'y', item_ids: [], mixed_ids: [], version_id: null }];
    await addToBatch(BATCH, add({ alcohol: edp }));
    t.fail('batches:update');
    expect(await cancelAddition(BATCH)).toEqual({ ok: false, reason: 'db' });
    t.heal();
    rowsOf(BATCH).at(-1)!.actual_g = 3;
    expect(await cancelAddition(BATCH)).toEqual({ ok: false, reason: 'started' });
    rowsOf(BATCH).at(-1)!.actual_g = null;
    expect(await cancelAddition(BATCH)).toEqual({ ok: true });
    expect(batch().snapshot.adds).toHaveLength(1);
  });

  test('a version that another batch uses survives the cancel', async () => {
    await addToBatch(BATCH, add({ lines: [{ materialId: BERG, g: 0.1 }] }));
    t.tables.batches.push({ id: U(11), number: 'X', status: 'planned', snapshot: {}, formula_version_id: batch().formula_version_id });
    expect(await cancelAddition(BATCH)).toEqual({ ok: true });
    expect(t.tables.formula_versions).toHaveLength(2);
  });
});

const variant = (o: Row = {}) => ({ g: 1.25, label: '', add: [], alcohol: null, ...o });
const split = (variants: Row[], o: Row = {}) => ({ roundId: ROUND, variants, override: true, specConfirmed: [], expect: { left_g: 4.02 }, ...o }) as unknown as Parameters<typeof splitBatch>[1];

describe('splitting', () => {
  const three: Row[] = [variant(), variant({ label: '+0.05 g Bergamot', add: [{ materialId: BERG, g: 0.05 }] }), variant({ alcohol: edp })];
  test('4.02 g becomes three variants of 1.25 g, and a double click makes nothing twice', async () => {
    const was = structuredClone(batch());
    const res = (await splitBatch(BATCH, split(three))) as { ok: true; batchIds: string[] };
    expect(res).toMatchObject({ ok: true, roundId: ROUND });
    expect(res.batchIds).toHaveLength(3);
    const [a, b, c] = res.batchIds;
    expect([a, b].map((id) => Math.round(oilOf(id) * 1000))).toEqual([1250, 1300]);
    expect(batch(a).snapshot).toMatchObject({ trial: true, round: { mod: 'A', split: true }, base: { batch_id: BATCH, number: 'FIG-01', taken_g: 1.25, poured_at: null } });
    expect(batch(a).formula_version_id).toBe(V1);
    expect(batch(b).formula_version_id).not.toBe(V1);
    expect(batch(c).snapshot.product).toMatchObject({ pct: 18, carrier_id: ALC });
    expect(batch(a).snapshot.round).not.toHaveProperty('solo');
    expect(batch()).toEqual(was);
    expect(await splitBatch(BATCH, split(three))).toEqual({ ok: true, roundId: ROUND, batchIds: res.batchIds });
    t.tables.batches.reverse();
    expect(await splitBatch(BATCH, split(three))).toMatchObject({ batchIds: res.batchIds });
    t.tables.batches.reverse();
    expect(t.tables.batches).toHaveLength(4);
    const parts = await loadParts(db.client, BATCH);
    expect(parts.map((part) => [part.taken_g, part.poured_g, part.round?.mod])).toEqual([[1.25, 0, 'A'], [1.25, 0, 'B'], [1.25, 0, 'C']]);
    /* The parent cannot get anything added any more. */
    expect(await addToBatch(BATCH, add({ alcohol: edp }))).toEqual({ ok: false, reason: 'split' });
  });

  test('a batch with alcohol, without version or items', async () => {
    seed({ batch: { formula_version_id: null, snapshot: { inci_list: [], public: {}, product: { kind: 'spray', pct: 18, carrier_id: ALC } } }, rows: [{ id: R1, batch_id: BATCH, material_id: ISO, planned_g: 1.8, actual_g: 1.8 }, { id: R3, batch_id: BATCH, material_id: ALC, planned_g: 8.2, actual_g: 8.2 }] });
    const res = (await splitBatch(BATCH, split([variant({ g: 5, add: [{ materialId: BERG, g: 0.1 }], alcohol: edp })], { expect: { left_g: 10 } }))) as { batchIds: string[] };
    expect(res.batchIds).toHaveLength(1);
    const made = batch(res.batchIds[0]);
    expect(made.snapshot).toMatchObject({ round: { solo: true }, factor: 1 });
    expect(made.snapshot.product.pct).toBeCloseTo(19.6, 1);
    expect(rowsOf(made.id)).toHaveLength(3);
  });

  test('a very small part leaves out lines that round to nothing', async () => {
    const res = (await splitBatch(BATCH, split([variant({ g: 0.001 })]))) as { batchIds: string[] };
    expect(rowsOf(res.batchIds[0])).toHaveLength(1);
  });

  test('refusals', async () => {
    const reason = async (variants: Row[] = [variant()], o: Row = {}, id = BATCH) => ((await splitBatch(id, split(variants, o))) as Row).reason;
    expect(await reason([])).toBe('invalid');
    expect(await reason([variant()], {}, 'nope')).toBe('invalid');
    expect(await reason([variant()], {}, U(77))).toBe('locked');
    expect(await reason([variant()], { expect: { left_g: 5 } })).toBe('changed');
    expect(await reason([variant({ g: 3 }), variant({ g: 3 })])).toBe('short');
    expect(await reason([variant({ add: [{ materialId: GONE, g: 1 }] })])).toBe('invalid');
    expect(await reason([variant({ alcohol: { ...edp, carrierId: BERG } })])).toBe('carrier');
    expect(await splitBatch(BATCH, split([variant({ add: [{ materialId: BERG, g: 6 }] }), variant({ add: [{ materialId: BERG, g: 6 }] })], { override: false }))).toMatchObject({ reason: 'preflight', codes: expect.arrayContaining(['stock']) });
    batch().status = 'planned';
    expect(await reason()).toBe('open');
  });

  test('when the variants cannot be looked up, nothing is made', async () => {
    t.fail('batches:select');
    expect(await splitBatch(BATCH, split(three))).toEqual({ ok: false, reason: 'locked' });
  });

  test('one that fails takes the others with it', async () => {
    for (const [key, from] of [['batches:insert', 1], ['batches:insert', 2], ['batch_items:insert', 3], ['clone', 1]] as const) {
      seed();
      t.fail(key, { from });
      expect(await splitBatch(BATCH, split(three))).toEqual({ ok: false, reason: 'db' });
      expect(t.tables.batches).toHaveLength(1);
      expect(t.tables.formula_versions).toHaveLength(1);
    }
  });
});

describe('weighing the variants', () => {
  let ids: string[];
  const berg = [{ materialId: BERG, g: 0.05 }];
  beforeEach(async () => {
    ids = ((await splitBatch(BATCH, split([variant({ label: 'B', add: berg, alcohol: edp }), variant()]))) as { batchIds: string[] }).batchIds;
  });
  const cell = (cell: Row, g: number, expect: number | null = null, batchId = ids[0], round = ROUND) => saveSplitCell(round, { batchId, cell, g, expect } as Parameters<typeof saveSplitCell>[1]);
  const lineOf = (material_id: string) => rowsOf(ids[0]).find((row) => row.material_id === material_id && !batch(ids[0]).snapshot.base.item_ids.includes(row.id))!;

  test('pour, add, then the alcohol for what is really there', async () => {
    const line = (id: string) => ({ kind: 'line', itemId: id });
    expect(await cell(line(lineOf(BERG).id), 0.05)).toEqual({ ok: false, reason: 'order' });
    expect(await cell({ kind: 'pour' }, 1.3)).toEqual({ ok: true, status: 'planned', left_g: 1.47, short: 0 });
    /* Pouring takes nothing from stock. */
    expect([lot('lot-b'), lot('lot-a')]).toEqual([10, 500]);
    expect(await cell(line(lineOf(ALC).id), 6)).toEqual({ ok: false, reason: 'order' });
    expect(await cell(line(lineOf(BERG).id), 0.05)).toMatchObject({ ok: true, status: 'planned' });
    expect(lot('lot-b')).toBe(9.95);
    delete batch(ids[0]).snapshot.public.created_on;
    expect(await cell(line(lineOf(ALC).id), 6.5)).toMatchObject({ ok: true, status: 'weighed' });
    expect(lineOf(ALC)).toMatchObject({ planned_g: 6.15, actual_g: 6.5 });
    expect(batch(ids[0]).snapshot.product.pct).toBe(17.2);
    /* Weighing the alcohol again keeps the target it had. */
    expect(await cell(line(lineOf(ALC).id), 6.15, 6.5)).toMatchObject({ ok: true });
    expect(lineOf(ALC)).toMatchObject({ planned_g: 6.15, actual_g: 6.15 });
    expect(batch(ids[0]).snapshot.product.pct).toBe(18);
    expect(lot('lot-a')).toBe(493.85);
    /* Pouring again gives back its own part first. */
    expect(await cell({ kind: 'pour' }, 1.25, 1.3)).toMatchObject({ ok: true, left_g: 1.52 });
    expect(await cell({ kind: 'pour' }, 1.25, 1.3)).toEqual({ ok: false, reason: 'changed' });
    expect((await loadParts(db.client, BATCH))[0].poured_g).toBe(1.25);
  });

  test('refusals', async () => {
    expect(await cell({ kind: 'pour' }, 1, null, 'nope')).toEqual({ ok: false, reason: 'invalid' });
    expect(await cell({ kind: 'pour' }, 1, null, ids[0], U(31))).toEqual({ ok: false, reason: 'locked' });
    expect(await cell({ kind: 'pour' }, 1, null, U(77))).toEqual({ ok: false, reason: 'locked' });
    expect(await cell({ kind: 'pour' }, 0)).toEqual({ ok: false, reason: 'invalid' });
    expect(await cell({ kind: 'pour' }, 3)).toEqual({ ok: false, reason: 'short' });
    expect(await cell({ kind: 'line', itemId: U(98) }, 1)).toEqual({ ok: false, reason: 'invalid' });
    t.fail('batch_items:update');
    expect(await cell({ kind: 'pour' }, 1.25)).toEqual({ ok: false, reason: 'db' });
    t.heal();
    t.fail('batches:update');
    expect(await cell({ kind: 'pour' }, 1.25)).toEqual({ ok: false, reason: 'db' });
    t.heal();
    await cell({ kind: 'pour' }, 1.25);
    expect(await cell({ kind: 'line', itemId: lineOf(BERG).id }, 0.05, 0.04)).toEqual({ ok: false, reason: 'changed' });
    t.fail('batch_items:update');
    expect(await cell({ kind: 'line', itemId: lineOf(BERG).id }, 0.05)).toEqual({ ok: false, reason: 'db' });
  });

  test('the parent is gone: pouring still works', async () => {
    t.tables.batches = t.tables.batches.filter((row) => row.id !== BATCH);
    expect(await cell({ kind: 'pour' }, 1.25, null, ids[1])).toEqual({ ok: true, status: 'weighed', left_g: 0, short: 0 });
    delete batch(ids[0]).snapshot.public;
    delete batch(ids[0]).snapshot.items;
    batch(ids[0]).snapshot.inci_list = null;
    expect(await cell({ kind: 'pour' }, 1.25)).toMatchObject({ ok: true });
  });
});

test('a batch number that was just taken is skipped, three times at most', async () => {
  const input = { code: 'FIG', row: {}, items: [] };
  t.fail('batches:insert', { error: { code: '23505', message: 'dup' } });
  expect(await insertBatch(db.client, input)).toEqual({ ok: false, reason: 'db', detail: 'geen vrij batchnummer' });
  t.fail('batches:insert', { error: null });
  expect(await insertBatch(db.client, input)).toEqual({ ok: false, reason: 'db', detail: '' });
  seed({ tables: { profiles: [] } });
  db.on('batches', 'select', { data: null });
  expect(await insertBatch(db.client, input)).toMatchObject({ ok: true });
  t.fail('batch_items:insert', { error: {} as never });
  expect(await insertBatch(db.client, input)).toEqual({ ok: false, reason: 'schema', detail: '' });
});

test('parts without readable lines count as not poured yet', async () => {
  expect(await loadParts(createDb().client, BATCH)).toEqual([]);
  seed();
  t.tables.batches.push({ id: U(12), number: 'N', status: 'planned', created_at: '1', snapshot: { base: { batch_id: BATCH, item_ids: ['q'], taken_g: 1 } } });
  /* A row that only looks like a part is left out. */
  t.tables.batches.push({ id: U(13), number: 'M', status: 'planned', created_at: '2', snapshot: { base: { batch_id: BATCH } } });
  t.fail('batch_items:select');
  expect((await loadParts(db.client, BATCH))[0]).toMatchObject({ poured_g: 0, round: null });

  /* The database filter is not trusted blindly: a part of another batch stays out. */
  const other = createDb();
  other.on('batches', 'select', { data: [{ id: U(14), snapshot: { base: { batch_id: U(99), item_ids: ['q'], taken_g: 1 } } }] });
  expect(await loadParts(other.client, BATCH)).toEqual([]);
});
