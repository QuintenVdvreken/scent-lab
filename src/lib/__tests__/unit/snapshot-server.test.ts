import { describe, expect, test } from 'vitest';
import { loadMaterialContext, snapItem, serverPreflight, refsFor, finishSnapshot, reconstructSnapshot } from '@/lib/batches/snapshotServer';
import { createDb } from '@/test/supabase';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (id: string, over: any = {}) => ({ id, name: 'M', inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: 'top', tenacity_hours: 2, strength: 2, ifra: null, ifra_amendment: null, allergens: null, low_stock_g: null, ...over });

const materials = [
  row(U(1), { name: 'Coumarin', cas: '91-64-5' }),
  row(U(2), { name: 'Lemon dilution', parent_id: U(9), dilution_pct: 10 }),
  row(U(3), { name: 'Ethanol', cas: '64-17-5', is_solvent: true, inci: 'ALCOHOL' }),
  row(U(4), { name: 'Mystery oil' }),
];
const parent = row(U(9), { name: 'Lemon oil', cas: '8008-56-8' });

function db(opts: { user?: string } = {}) {
  const d = createDb();
  d.on('materials', 'select', { data: materials }, { data: [parent] });
  d.on('material_lots', 'select', { data: [{ material_id: U(1), qty_g: 5 }, { material_id: U(1), qty_g: null }, { material_id: U(3), qty_g: 1 }] });
  d.on('allergen_refs', 'select', { data: null });
  return d;
}

describe('loadMaterialContext', () => {
  test('loads parents, IFRA, composition, stock and refs', async () => {
    const d = db();
    const ctx = await loadMaterialContext(d.client, [U(1), U(2), U(3), U(4), U(1)]);
    expect(ctx.rows.size).toBe(5);
    expect(ctx.stock.get(U(1))).toBe(5);
    expect(ctx.refs.length).toBeGreaterThan(10);
    expect(ctx.cumulative.get(U(4))).toBeNull();
    expect(ctx.composition.get(U(2))).not.toBeUndefined();
    expect(d.find('materials')[0].chain.find((c) => c[0] === 'in')![2]).toEqual([U(1), U(2), U(3), U(4)]);
  });
  test('a parent that cannot be loaded', async () => {
    const d = createDb();
    d.on('materials', 'select', { data: [row(U(2), { parent_id: U(9) })] }, { data: null });
    const ctx = await loadMaterialContext(d.client, [U(2)]);
    expect(ctx.rows.size).toBe(1);
  });
  test('scopes to a user and handles an empty list', async () => {
    const d = createDb();
    const ctx = await loadMaterialContext(d.client, [], { userId: 'u9' });
    expect(ctx.rows.size).toBe(0);
    expect(d.find('materials')[0].chain.some((c) => c[0] === 'eq' && c[2] === 'u9')).toBe(true);
    expect(d.find('materials')[0].chain.find((c) => c[0] === 'in')![2]).toEqual(['00000000-0000-0000-0000-000000000000']);
  });
});

describe('snap items and preflight', () => {
  test('items for known and unknown materials', async () => {
    const ctx = await loadMaterialContext(db().client, [U(1), U(3)]);
    const known = snapItem(ctx, { material_id: U(1), grams: 1, planned_g: 1, carrier: false }, '4');
    expect(known).toMatchObject({ name: 'Coumarin', ifra: { source: 'ifra51' } });
    expect(known.ifra!.limit).toBeGreaterThan(0);
    expect(known).not.toHaveProperty('item_id');
    expect(snapItem(ctx, { item_id: 'row1', material_id: U(1), grams: 1, planned_g: 1, carrier: false }, '4').item_id).toBe('row1');
    expect(snapItem(ctx, { material_id: U(3), grams: 1, planned_g: 1, carrier: true }, '99')).toMatchObject({ carrier: true, ifra: { limit: null } });
    expect(snapItem(ctx, { material_id: 'gone', grams: 1, planned_g: 1, carrier: false }, '4')).toMatchObject({ name: '', inci: null, cas: null, dilution_pct: 100, ifra: null, allergens: null, note_position: null, strength: null, tenacity_hours: null });
  });
  test('server preflight', async () => {
    const ctx = await loadMaterialContext(db().client, [U(1), U(3), U(4)]);
    const base = { weighFormula: 10, weighCarrier: 40, category: '4', purpose: 'me' as const, specConfirmed: [], trial: false };
    const items = [{ material_id: U(1), grams: 1, planned_g: 1, carrier: false }, { material_id: U(4), grams: 1, planned_g: 1, carrier: false }, { material_id: 'gone', grams: 1, planned_g: 1, carrier: false }, { material_id: U(3), grams: 40, planned_g: 40, carrier: true }];
    const r = serverPreflight(ctx, { ...base, items, carrierId: U(3) });
    expect(r.some((c) => c.code === 'carrier_stock')).toBe(true);
    expect(serverPreflight(ctx, { ...base, items, carrierId: U(4) }).some((c) => c.code === 'carrier_stock')).toBe(false);
    expect(serverPreflight(ctx, { ...base, items, carrierId: 'gone' }).some((c) => c.code === 'inci')).toBe(false);
    expect(serverPreflight(ctx, { ...base, items, carrierId: null }).some((c) => c.code === 'inci')).toBe(false);
  });
  test('refs and finishing', () => {
    const refs = [{ cas: '1', inci: 'A', thresholdLeaveOn: 0, thresholdRinseOff: 0 }, { cas: '2', inci: 'B', thresholdLeaveOn: 0, thresholdRinseOff: 0 }];
    expect(refsFor([{ allergens: [{ cas: '1', pct: 1 }] } as any, { allergens: null } as any], refs)).toEqual([refs[0]]);
    const trial = finishSnapshot({ trial: true, items: [] }, {});
    expect(trial.conc_label).toBe('concentrate');
    expect(finishSnapshot({ product: { kind: 'spray', pct: 18, carrier_id: 'c' }, items: [] }, { actual: null, createdOn: '2026-01-01' }).conc_label).toBe('Eau de Parfum');
  });
});

describe('reconstructSnapshot', () => {
  test('missing batch', async () => {
    const d = createDb();
    expect(await reconstructSnapshot(d.client, 'b')).toBeNull();
  });
  test('rebuilds, keeps old item data and saves unless locked', async () => {
    const d = db();
    d.on('batches', 'select', { data: { id: 'b', user_id: 'u1', snapshot: { ifra_category: '5A', product: { kind: 'spray', pct: 18, carrier_id: U(3) }, items: [{ material_id: U(1), name: 'Old name', inci: 'OLD', cas: '1-1-1', dilution_pct: 50, is_solvent: false, grams: 2, planned_g: 2 }, { material_id: U(4), name: '', inci: null, cas: null, dilution_pct: null, is_solvent: null, grams: 1, planned_g: 1 }] }, ifra_category: null, created_at: '2026-01-02T10:00:00Z', locked: false } });
    d.on('batch_items', 'select', { data: [{ material_id: U(1), planned_g: 2, actual_g: 2.1 }, { material_id: U(3), planned_g: 10, actual_g: null }, { material_id: U(4), planned_g: 0, actual_g: 1 }, { material_id: U(2), planned_g: 0, actual_g: null }, { material_id: U(2), planned_g: 0, actual_g: 0 }] });
    const next = (await reconstructSnapshot(d.client, 'b', { asService: true }))!;
    expect(next.reconstructed).toBe(true);
    expect(next.items!.map((i) => i.material_id)).toEqual([U(1), U(3), U(4)]);
    expect(next.items![0]).toMatchObject({ name: 'Old name', inci: 'OLD', cas: '1-1-1', dilution_pct: 50 });
    expect(next.items![2]).toMatchObject({ name: 'Mystery oil' });
    expect(next.product!.carrier_inci).toBe('ALCOHOL');
    expect(next.public!.created_on).toBe('2026-01-02');
    expect(d.find('batches', 'update')).toHaveLength(1);
    expect(d.find('materials')[0].chain.some((c) => c[0] === 'eq' && c[2] === 'u1')).toBe(true);
  });
  test('locked batches are not saved; defaults without snapshot data', async () => {
    const d = createDb();
    d.on('batches', 'select', { data: { id: 'b', snapshot: null, ifra_category: null, created_at: null, locked: true } });
    d.on('batch_items', 'select', { data: null });
    const next = (await reconstructSnapshot(d.client, 'b', { asService: true }))!;
    expect(next.items).toEqual([]);
    expect(next.public!.created_on).toBeNull();
    expect(d.find('batches', 'update')).toHaveLength(0);
  });
  test('product carrier_inci is kept and carrier may be unknown', async () => {
    const d = createDb();
    d.on('batches', 'select', { data: { id: 'b', snapshot: { product: { kind: 'spray', pct: 18, carrier_id: 'gone', carrier_inci: 'KEEP' } }, ifra_category: '4', created_at: '2026-01-01', locked: false } });
    expect((await reconstructSnapshot(d.client, 'b'))!.product!.carrier_inci).toBe('KEEP');
    const e = createDb();
    e.on('batches', 'select', { data: { id: 'b', snapshot: { product: { kind: 'spray', pct: 18, carrier_id: 'gone' } }, ifra_category: '4', created_at: '2026-01-01', locked: false } });
    expect((await reconstructSnapshot(e.client, 'b'))!.product!.carrier_inci).toBeNull();
  });
});
