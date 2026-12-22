import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, eqOf, type Db } from '@/test/supabase';
import { RedirectError, cookieJar } from '@/test/next';

const h = vi.hoisted(() => ({ db: null as any, cookies: null as any, headers: new Headers({ host: 'app.test' }), revalidated: [] as unknown[][] }));
vi.mock('@/lib/db/server', () => ({
  createClient: async () => h.db.client,
  getUser: async () => (await h.db.client.auth.getUser()).data.user,
}));
vi.mock('next/headers', () => ({ cookies: async () => h.cookies, headers: async () => h.headers }));
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => { h.revalidated.push(a); }, revalidateTag: () => {} }));
vi.mock('next/navigation', async () => {
  const { RedirectError, NotFoundError } = await import('@/test/next');
  return { redirect: (u: string) => { throw new RedirectError(u); }, notFound: () => { throw new NotFoundError(); } };
});
const m = vi.hoisted(() => ({
  schema: { notes: true, position: true, lotCode: true, maturationDays: true },
  checks: [] as { code: string; level: string }[],
  rows: new Map<string, { inci?: string | null }>(),
  rebuilt: null as unknown,
  throwCtx: null as unknown,
  parts: [] as unknown[],
}));
vi.mock('@/lib/batches/parts', () => ({ loadParts: async () => m.parts }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => m.schema }));
vi.mock('@/lib/batches/snapshotServer', () => ({
  loadMaterialContext: async () => { if (m.throwCtx) throw m.throwCtx; return { rows: m.rows, refs: [] }; },
  serverPreflight: () => m.checks,
  snapItem: (_c: unknown, i: { material_id: string; item_id?: string }) => ({ material_id: i.material_id, ...(i.item_id ? { item_id: i.item_id } : {}) }),
  refsFor: () => [],
  finishSnapshot: (snap: Record<string, unknown>, opts: Record<string, unknown>) => ({ ...snap, finished: opts }),
  reconstructSnapshot: async () => m.rebuilt,
}));

import {
  createBatch, createVersionFromBatchReview, moveBatch, rejectBatch, reopenBatch, saveBatchNotes, saveBatchReview,
  saveBatchWorkflowOverride, saveLabel, saveWeights,
} from '@/app/actions/batches';

let db: Db;
const UUID = '00000000-0000-4000-8000-000000000001';
const UUID2 = '00000000-0000-4000-8000-000000000002';
const V = '00000000-0000-4000-8000-0000000000a1';
const C = '00000000-0000-4000-8000-0000000000c1';
const B = '00000000-0000-4000-8000-0000000000b1';
const redirectOf = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as RedirectError | null)?.url;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.cookies = cookieJar({ locale: 'en' });
  h.revalidated = [];
  m.schema = { notes: true, position: true, lotCode: true, maturationDays: true };
  m.checks = [];
  m.rows = new Map();
  m.rebuilt = null;
  m.throwCtx = null;
  m.parts = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

type Ver = Record<string, unknown>;
const ver = (v: Ver = {}) => ({ formula_id: 'f1', version: 2, ifra_category: '4', notes: null, target_concentrate_pct: null, product_kind: null, solvent: null, locked_at: null, ...v });
/** Registers a working createBatch path; pass overrides to change one step. */
function happy(o: { version?: Ver; items?: unknown; solvents?: unknown; own?: unknown; existing?: unknown; prof?: unknown; insert?: object[] } = {}) {
  db.on('formula_versions', 'select', { data: ver(o.version) });
  db.on('formulas', 'select', { data: { code: 'ROSE', name: 'Rose' } });
  db.on('formula_items', 'select', { data: o.items === undefined ? [{ material_id: UUID, grams: 3, position: 0 }, { material_id: UUID2, grams: 1, position: null }, { material_id: 'zero', grams: 0, position: 2 }] : o.items });
  db.on('materials', 'select', { data: 'solvents' in o ? o.solvents : o.own === undefined ? { id: C } : o.own });
  db.on('batches', 'select', { data: o.existing === undefined ? [{ number: 'x' }] : o.existing });
  db.on('profiles', 'select', { data: o.prof === undefined ? { batch_format: '{CODE}-{NN}' } : o.prof });
  db.on('batches', 'insert', ...(o.insert ?? [{ data: { id: B } }]));
}
const inserted = () => db.find('batches', 'insert').at(-1)!.payload as Record<string, any>;
const itemRows = () => db.find('batch_items', 'insert').at(-1)!.payload as Record<string, any>[];

describe('createBatch', () => {
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(createBatch(V, 10))).toBe('/login');
  });

  test('rejects bad input and choices', async () => {
    expect(await createBatch('bad', 10)).toEqual({ ok: false, reason: 'db', detail: 'ongeldige invoer' });
    expect(await createBatch(V, 0)).toMatchObject({ detail: 'ongeldige invoer' });
    expect(await createBatch(V, 2_000_000)).toMatchObject({ detail: 'ongeldige invoer' });
    expect(await createBatch(V, 10, undefined, { kind: 'spray', pct: 90, carrierId: C })).toMatchObject({ detail: 'ongeldige keuze' });
  });

  test('missing version and formula', async () => {
    db.on('formula_versions', 'select', { error: { code: '42703' } }, { data: null });
    expect(await createBatch(V, 10)).toMatchObject({ detail: 'versie niet gevonden' });
    db.on('formula_versions', 'select', { error: { code: '42703' } }, { data: { formula_id: 'f1', version: 1 } });
    db.on('formulas', 'select', { data: null });
    expect(await createBatch(V, 10)).toMatchObject({ detail: 'formule niet gevonden' });
  });

  test('empty formula', async () => {
    happy({ items: null });
    expect(await createBatch(V, 10)).toEqual({ ok: false, reason: 'empty' });
    db.reset();
    happy({ items: [{ material_id: UUID, grams: 0 }] });
    expect(await createBatch(V, 10)).toEqual({ ok: false, reason: 'empty' });
  });

  test('plain batch scales the formula; defaults for pack, profile and numbers', async () => {
    happy({ existing: null, prof: null });
    expect(await createBatch(V, 8, { bottles: 0, bottle_ml: 10 })).toEqual({ ok: true, id: B });
    const p = inserted();
    expect(p).toMatchObject({ number: expect.stringMatching(/^ROSE-/), formula_version_id: V, product_name: 'Rose', target_g: 8 });
    expect(p.bottles).toBeUndefined();
    expect(p.snapshot).toMatchObject({ factor: 2, purpose: 'me', ifra_worst: 'ok', preflight: { overridden: false } });
    expect(p.snapshot.product).toBeUndefined();
    expect(p.snapshot.trial).toBeUndefined();
    expect(itemRows().map((r) => [r.planned_g, r.position])).toEqual([[6, 0], [2, 1]]);
    expect(h.revalidated).toHaveLength(1);
  });

  test('pack, position-less schema, purpose and round', async () => {
    m.schema = { ...m.schema, position: false };
    happy({ version: { ifra_category: null } });
    m.checks = [{ code: 'ifra_spec', level: 'warn' }];
    const res = await createBatch(V, 4, { bottles: 2, bottle_ml: 5.555 }, undefined, { purpose: 'gift', override: true, specConfirmed: [UUID], round: { mod: 'A' } });
    expect(res.ok).toBe(true);
    const p = inserted();
    expect(p).toMatchObject({ bottles: 2, bottle_ml: 5.56 });
    expect(p.snapshot).toMatchObject({ purpose: 'gift', ifra_worst: 'spec', round: { mod: 'A' }, ifra_category: null, preflight: { overridden: true, specConfirmed: [UUID], open: ['ifra_spec'] } });
    expect(itemRows()[0].position).toBeUndefined();
  });

  test('invalid preflight options fall back; pack without bottle size is ignored', async () => {
    happy();
    m.checks = [{ code: 'ifra_unverified', level: 'warn' }, { code: 'x', level: 'info' }];
    await createBatch(V, 4, { bottles: 1 }, undefined, { purpose: 'nope', round: 'str' });
    const p = inserted();
    expect(p.bottles).toBeUndefined();
    expect(p.snapshot).toMatchObject({ purpose: 'me', ifra_worst: 'unknown', preflight: { specConfirmed: [], overridden: false } });
    expect(p.snapshot.round).toBeUndefined();
  });

  test.each(['ifra_over', 'ifra_prohibited', 'ifra_cumulative'])('worst is over for %s', async (code) => {
    happy();
    m.checks = [{ code, level: 'warn' }];
    await createBatch(V, 4, { bottles: 1, bottle_ml: 0 });
    expect(inserted().snapshot.ifra_worst).toBe('over');
  });

  test('blocking checks stop the batch', async () => {
    happy();
    m.checks = [{ code: 'ifra_over', level: 'block' }, { code: 'ifra_over', level: 'block' }, { code: 'sds', level: 'block' }];
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'preflight', codes: ['ifra_over', 'sds'] });
  });

  test('trial', async () => {
    happy({ version: { product_kind: 'spray', target_concentrate_pct: 20 } });
    await createBatch(V, 4, undefined, { kind: 'trial' });
    expect(inserted().snapshot).toMatchObject({ trial: true, factor: 1 });
    expect(itemRows()).toHaveLength(2);
  });

  test('product choice needs an own carrier', async () => {
    happy({ own: null });
    expect(await createBatch(V, 10, undefined, { kind: 'spray', pct: 20, carrierId: C })).toEqual({ ok: false, reason: 'carrier' });
  });

  test('product choice adds the carrier and remembers the choice', async () => {
    happy();
    m.rows.set(C, { inci: 'Alcohol' });
    expect(await createBatch(V, 10, undefined, { kind: 'spray', pct: 20, carrierId: C })).toEqual({ ok: true, id: B });
    expect(db.find('formula_versions', 'update')[0].payload).toEqual({ product_kind: 'spray', target_concentrate_pct: 20, solvent: C });
    /* Elke regel van de batch is terug te vinden in de snapshot. */
    expect(inserted().snapshot.items.map((i: { item_id: string }) => i.item_id)).toEqual(itemRows().map((r) => r.id));
    expect(inserted().snapshot.product).toEqual({ kind: 'spray', pct: 20, carrier_id: C, carrier_inci: 'Alcohol' });
    expect(itemRows().map((r) => [r.material_id, r.planned_g])).toEqual([[UUID, 1.5], [UUID2, 0.5], [C, 8]]);
  });

  test('locked version keeps its defaults; carrier without row', async () => {
    happy({ version: { locked_at: '2026-01-01' } });
    await createBatch(V, 10, undefined, { kind: 'oil', pct: 20, carrierId: C });
    expect(db.find('formula_versions', 'update')).toHaveLength(0);
    expect(inserted().snapshot.product.carrier_inci).toBeNull();
  });

  test('stored product setting picks a carrier', async () => {
    happy({ version: { product_kind: 'spray', target_concentrate_pct: '25', solvent: C }, solvents: [{ id: 'other', name: 'Ethanol' }, { id: C, name: 'Perfumer alcohol' }] });
    await createBatch(V, 8);
    expect(inserted().snapshot.product).toMatchObject({ kind: 'spray', pct: 25, carrier_id: C });
  });

  test('stored product setting without a fitting carrier', async () => {
    happy({ version: { product_kind: 'oil', target_concentrate_pct: 20 }, solvents: null });
    expect(await createBatch(V, 8)).toEqual({ ok: false, reason: 'carrier' });
  });

  test.each([[0], [100], ['x']])('stored pct %s is not a product', async (pct) => {
    happy({ version: { product_kind: pct === 'x' ? 'candle' : 'spray', target_concentrate_pct: pct === 'x' ? 20 : pct } });
    await createBatch(V, 8);
    expect(inserted().snapshot.product).toBeUndefined();
  });

  test('retries on a taken number, then gives up', async () => {
    happy({ insert: [{ error: { code: '23505' } }, { data: { id: B } }] });
    expect(await createBatch(V, 4)).toEqual({ ok: true, id: B });
    const numbers = db.find('batches', 'insert').map((q) => (q.payload as any).number);
    expect(new Set(numbers).size).toBe(2);
    db.reset();
    happy({ insert: [{ error: { code: '23505' } }] });
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'db', detail: 'geen vrij batchnummer' });
  });

  test('insert errors', async () => {
    happy({ insert: [{ error: { code: '500', message: 'boom' } }] });
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'db', detail: '500 boom' });
    db.on('batches', 'insert', { data: null });
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'db', detail: '' });
    db.on('batches', 'insert', { data: { id: B } });
    db.on('batch_items', 'insert', { error: { message: 'cols' } }, { error: { code: '1', message: 'm' } });
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'schema', detail: 'cols' });
    expect(db.find('batches', 'delete')).toHaveLength(1);
    expect(await createBatch(V, 4)).toMatchObject({ detail: '1 m' });
    db.on('batch_items', 'insert', { error: { code: '2' } });
    expect(await createBatch(V, 4)).toMatchObject({ detail: '2' });
  });

  test('thrown errors become a db result', async () => {
    happy();
    m.throwCtx = new Error('kapot');
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'db', detail: 'kapot' });
    m.throwCtx = 'str';
    expect(await createBatch(V, 4)).toEqual({ ok: false, reason: 'db', detail: 'onbekende fout' });
  });
});

const I1 = '00000000-0000-4000-8000-0000000000e1';
const I2 = '00000000-0000-4000-8000-0000000000e2';
describe('saveWeights', () => {
  const items = [{ id: I1, actual_g: 1.23456, lot_code: ' L1 ' }, { id: I2, actual_g: null, lot_code: '' }];
  test('validation and locks', async () => {
    expect(await saveWeights('bad', { items })).toEqual({ ok: false });
    expect(await saveWeights(B, { items: [{ id: 'x' } as any] })).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { status: 'planned', locked: true } }, { data: { status: 'bottled', locked: false } });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'vergrendeld' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'vergrendeld' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'vergrendeld' });
    db.on('batches', 'select', { data: { status: 'planned' } });
    db.on('batch_items', 'select', { data: null }, { data: [] });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'geen regels' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'geen regels' });
  });

  test('saves weights, lot codes, status, notes and unmeasured; books stock', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: 'old' } });
    db.on('batch_items', 'select',
      { data: [{ id: I1, material_id: 'm1', actual_g: null }, { id: I2, material_id: 'm2', actual_g: 2 }] },
      { data: [{ id: I1, actual_g: 1, planned_g: 1 }, { id: I2, actual_g: null, planned_g: 0 }] });
    db.on('material_lots', 'select', { data: [{ id: 'l1', material_id: 'm1', qty_g: 0.5 }, { id: 'l0', material_id: 'm1', qty_g: 0 }, { id: 'l2', material_id: 'm1', qty_g: null }, { id: 'l3', material_id: 'm2', qty_g: 10 }] });
    const res = await saveWeights(B, { items: [...items, { id: UUID, actual_g: 5, lot_code: '' }], notes: 'n', unmeasured: [I2, UUID] });
    expect(res).toEqual({ ok: true, status: 'weighed', short: 1 });
    const upd = db.find('batch_items', 'update').map((q) => q.payload);
    expect(upd).toEqual([{ actual_g: 1.235, lot_code: 'L1' }, { actual_g: null, lot_code: null }]);
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'weighed', notes: 'n', label: { unmeasured: [I2] } });
    const lots = db.find('material_lots', 'update').map((q) => [eqOf(q, 'id'), (q.payload as any).qty_g]);
    expect(lots).toEqual([['l1', 0], ['l3', 12]]);
  });

  test('weighed batch keeps measured lines; old schema; nothing to book', async () => {
    m.schema = { notes: false, position: false, lotCode: false, maturationDays: false };
    db.on('batches', 'select', { data: { status: 'weighed', label: { a: 1 } } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 1.235 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: null });
    expect(await saveWeights(B, { items: [{ id: I1, actual_g: 1.235, lot_code: 'L' }, items[1]], notes: 'n', unmeasured: [] })).toEqual({ ok: true, status: 'weighed', short: 0 });
    expect(db.find('batch_items', 'update').map((q) => q.payload)).toEqual([{ actual_g: 1.235 }, { actual_g: null }]);
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'weighed', label: { a: 1, unmeasured: [] } });
    expect(db.find('material_lots')).toHaveLength(0);
  });

  test('a weighed line cannot go back to empty; label that is not an object', async () => {
    db.on('batches', 'select', { data: { status: 'weighed', label: 'x' } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 2 }] }, { data: [] });
    await saveWeights(B, { items: [{ id: I1, actual_g: null, lot_code: '' }], unmeasured: [I1] });
    expect(db.find('batch_items', 'update')[0].payload).toEqual({ actual_g: 2, lot_code: null });
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'weighed', label: { unmeasured: [I1] } });
  });

  test('lots: none tracked, first-expiring credit, untracked material', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 3 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: [{ id: I1, actual_g: 1, planned_g: 1 }, { id: I2, actual_g: null, planned_g: 2 }] });
    db.on('material_lots', 'select', { data: [] });
    expect(await saveWeights(B, { items: [{ id: I1, actual_g: 1, lot_code: '' }] })).toEqual({ ok: true, status: 'planned', short: 0 });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 3 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: [] });
    db.on('material_lots', 'select', { data: [{ id: 'l1', material_id: 'm1', qty_g: null }] });
    await saveWeights(B, { items: [{ id: I1, actual_g: 1, lot_code: '' }, { id: I2, actual_g: 4, lot_code: '' }] });
    expect(db.find('material_lots', 'update').map((q) => (q.payload as any).qty_g)).toEqual([2]);
  });

  test('stock update errors leave a shortage; big take stops early', async () => {
    db.on('batches', 'select', { data: { status: 'planned' } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: null }] }, { data: [] });
    db.on('material_lots', 'select', { data: [{ id: 'l1', material_id: 'm1', qty_g: 5 }, { id: 'l2', material_id: 'm1', qty_g: 5 }] });
    db.on('material_lots', 'update', { error: { message: 'x' } }, { error: null });
    expect(await saveWeights(B, { items: [{ id: I1, actual_g: 4, lot_code: '' }] })).toMatchObject({ short: 0 });
    db.on('material_lots', 'update', { error: null });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: null }] }, { data: [] });
    await saveWeights(B, { items: [{ id: I1, actual_g: 4, lot_code: '' }] });
    expect(db.find('material_lots', 'update').at(-1)!.payload).toEqual({ qty_g: 1 });
  });

  test('update errors', async () => {
    db.on('batches', 'select', { data: { status: 'planned' } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: null }] });
    db.on('batch_items', 'update', { error: { code: 'E', message: 'bad' } }, { error: { code: 'E' } }, { error: { message: 'bad' } });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'E bad' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'E' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'bad' });
    db.on('batch_items', 'update', { error: null });
    db.on('batches', 'update', { error: { code: 'B', message: 'x' } }, { error: { code: 'B' } }, { error: { message: 'y' } });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'B x' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'B' });
    expect(await saveWeights(B, { items })).toEqual({ ok: false, detail: 'y' });
  });
});

describe('saveWeights: strict null, clear, optional lot and the weigh patch', () => {
  const W = { tare: 'cumulative' as const, rescales: [{ after: I1, factor: 1.1, at: 't' }, { after: UUID, factor: 1.2, at: 't' }], skips: { [I2]: 'stock' as const, [UUID]: 'omit' as const }, tol: { [I1]: 2, [UUID]: 3 }, topups: [{ id: I1, g: 0.1, at: 't' }, { id: UUID, g: 1, at: 't' }], events: [{ type: 'confirm', id: I1, at: 't' }, { type: 'tare', at: 't' }, { type: 'skip', id: UUID, at: 't' }] };
  const two = () => db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 2 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: [{ id: I1, actual_g: 2, planned_g: 2 }, { id: I2, actual_g: null, planned_g: 1 }] });

  test('strict null keeps a stored value; clear: true clears it while planned', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    two();
    db.on('material_lots', 'select', { data: [] });
    await saveWeights(B, { items: [{ id: I1, actual_g: null, lot_code: '' }], strictNull: true });
    expect(db.find('batch_items', 'update')[0].payload).toEqual({ actual_g: 2, lot_code: null });
    two();
    await saveWeights(B, { items: [{ id: I1, actual_g: null, clear: true }], strictNull: true });
    expect(db.find('batch_items', 'update')[1].payload).toEqual({ actual_g: null });
    /* Without strictNull the old rule: null overwrites while planned. */
    two();
    await saveWeights(B, { items: [{ id: I1, actual_g: null, lot_code: '' }] });
    expect(db.find('batch_items', 'update')[2].payload).toEqual({ actual_g: null, lot_code: null });
  });

  test('clear: true is refused once the batch is weighed (reopen path)', async () => {
    db.on('batches', 'select', { data: { status: 'weighed', label: null } });
    two();
    expect(await saveWeights(B, { items: [{ id: I1, actual_g: null, clear: true }], strictNull: true })).toEqual({ ok: true, status: 'weighed', short: 0 });
    expect(db.find('batch_items', 'update')[0].payload).toEqual({ actual_g: 2 });
  });

  test('an omitted lot code is not written', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    two();
    db.on('material_lots', 'select', { data: [] });
    await saveWeights(B, { items: [{ id: I2, actual_g: 0.5 }], strictNull: true });
    expect(db.find('batch_items', 'update')[0].payload).toEqual({ actual_g: 0.5 });
  });

  test('the weigh patch replaces label.weigh, keeps the other keys and drops unknown ids', async () => {
    const label = { workflow: { x: 1 }, review: { verdict: 'keep' }, unmeasured: [I2], ingredients: ['A'], allergens: [], finished_at: null, weigh: { tare: 'line', events: [{ type: 'old', at: 'x' }] } };
    db.on('batches', 'select', { data: { status: 'planned', label } });
    two();
    expect(await saveWeights(B, { items: [], strictNull: true, weigh: W })).toEqual({ ok: true, status: 'planned', short: 0 });
    expect(db.find('batches', 'update')[0].payload).toEqual({
      status: 'planned',
      label: {
        ...label,
        weigh: { tare: 'cumulative', rescales: [W.rescales[0]], skips: { [I2]: 'stock' }, tol: { [I1]: 2 }, topups: [W.topups[0]], events: [W.events[0], W.events[1]] },
      },
    });
    /* An empty patch gets the defaults; unmeasured and weigh together. */
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    two();
    await saveWeights(B, { items: [], weigh: {}, unmeasured: [I1, UUID] });
    expect(db.find('batches', 'update')[1].payload).toEqual({ status: 'planned', label: { unmeasured: [I1], weigh: { tare: 'line', rescales: [], skips: {}, tol: {}, topups: [], events: [] } } });
  });

  test('zod refuses 81 rescales and a tolerance of 60', async () => {
    const r = Array.from({ length: 81 }, () => ({ after: I1, factor: 1.1, at: 't' }));
    expect(await saveWeights(B, { items: [], weigh: { rescales: r } })).toEqual({ ok: false });
    expect(await saveWeights(B, { items: [], weigh: { tol: { [I1]: 60 } } })).toEqual({ ok: false });
    expect(await saveWeights(B, { items: [], weigh: { rescales: [{ after: I1, factor: 5, at: 't' }] } })).toEqual({ ok: false });
    expect(db.find('batches')).toHaveLength(0);
  });

  test('a single-line save auto-promotes when the last open line is filled', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 2 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: [{ id: I1, actual_g: 2, planned_g: 2 }, { id: I2, actual_g: 1, planned_g: 1 }] });
    db.on('material_lots', 'select', { data: [] });
    expect(await saveWeights(B, { items: [{ id: I2, actual_g: 1 }], strictNull: true })).toEqual({ ok: true, status: 'weighed', short: 0 });
    expect(db.find('batch_items', 'update')).toHaveLength(1);
  });
});

describe('saveBatchNotes', () => {
  test('all paths', async () => {
    expect(await saveBatchNotes('bad', 'x')).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { locked: true } }, { data: { locked: false } });
    expect(await saveBatchNotes(B, 'x')).toEqual({ ok: false });
    expect(await saveBatchNotes(B, 'x')).toEqual({ ok: false });
    expect(await saveBatchNotes(B, null as any)).toEqual({ ok: true });
    expect(db.find('batches', 'update')[0].payload).toEqual({ notes: '' });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await saveBatchNotes(B, 'y'.repeat(3000))).toEqual({ ok: false });
    expect((db.find('batches', 'update')[1].payload as any).notes).toHaveLength(2000);
    m.schema = { ...m.schema, notes: false };
    expect(await saveBatchNotes(B, 'x')).toEqual({ ok: true });
    expect(db.find('batches', 'update')).toHaveLength(2);
  });
});

describe('saveBatchWorkflowOverride', () => {
  const wf = { stages: [{ key: 'planned' as const }, { key: 'weighed' as const, label: 'Weigh', hidden: true }], modules: { planned: ['weighTable' as const] } };
  test('all paths', async () => {
    expect(await saveBatchWorkflowOverride('bad', null)).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { locked: true } }, { data: { label: { workflow: 1, x: 1 } } }, { data: { label: null } });
    expect(await saveBatchWorkflowOverride(B, null)).toEqual({ ok: false });
    expect(await saveBatchWorkflowOverride(B, null)).toEqual({ ok: false });
    expect(await saveBatchWorkflowOverride(B, null)).toEqual({ ok: true });
    expect(db.find('batches', 'update')[0].payload).toEqual({ label: { x: 1 } });
    expect(await saveBatchWorkflowOverride(B, { stages: [] } as any)).toEqual({ ok: false });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await saveBatchWorkflowOverride(B, wf)).toEqual({ ok: false });
    const label = (db.find('batches', 'update')[1].payload as any).label;
    expect(label.workflow.stages[0].key).toBe('planned');
    expect(label.workflow.modules).toBeTruthy();
  });
});

describe('saveBatchReview', () => {
  test('all paths', async () => {
    expect(await saveBatchReview('bad', {})).toEqual({ ok: false });
    expect(await saveBatchReview(B, { verdict: 'meh' } as any)).toEqual({ ok: false });
    db.on('batches', 'select', { data: { locked: true } }, { data: { label: 'x' } }, { data: { label: { a: 1 } } });
    expect(await saveBatchReview(B, {})).toEqual({ ok: false });
    expect(await saveBatchReview(B, {})).toEqual({ ok: true });
    expect((db.find('batches', 'update')[0].payload as any).label).toEqual({ review: { verdict: null, summary: '', items: {}, updated_at: expect.any(String) } });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await saveBatchReview(B, {
      verdict: 'keep', summary: ' good ',
      items: { a: { balance: 'too_strong', note: ' loud ' }, b: { balance: null, note: '  ' }, c: { note: 'n' }, d: { balance: 'balanced' } },
    })).toEqual({ ok: false });
    expect((db.find('batches', 'update')[1].payload as any).label).toMatchObject({
      a: 1, review: { verdict: 'keep', summary: 'good', items: { a: { balance: 'too_strong', note: 'loud' }, c: { note: 'n' }, d: { balance: 'balanced' } } },
    });
  });
});

describe('createVersionFromBatchReview', () => {
  test('guards', async () => {
    expect(await createVersionFromBatchReview('bad')).toEqual({ ok: false });
    expect(await createVersionFromBatchReview(B, { items: [{ material_id: 'x', grams: 1 }] })).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { formula_version_id: V } });
    expect(await createVersionFromBatchReview(B)).toEqual({ ok: false });
    db.on('rpc:clone_formula_version', 'rpc', { error: { message: 'x' } }, { data: null }, { data: 'nv' });
    expect(await createVersionFromBatchReview(B)).toEqual({ ok: false });
    expect(await createVersionFromBatchReview(B)).toEqual({ ok: false });
    db.on('formula_versions', 'select', { data: null });
    expect(await createVersionFromBatchReview(B)).toEqual({ ok: false });
  });

  test('flags lines without a plan', async () => {
    db.on('batches', 'select', { data: { number: 'N1', formula_version_id: V, label: null } });
    db.on('rpc:clone_formula_version', 'rpc', { data: 'nv' });
    db.on('formula_versions', 'select', { data: { id: 'nv', formula_id: 'f1', version: 3, notes: null } });
    db.on('batch_items', 'select', { data: null });
    expect(await createVersionFromBatchReview(B)).toEqual({ ok: true, formulaId: 'f1', version: 3 });
    expect(db.find('formula_items', 'update')).toHaveLength(0);
    expect(db.find('formula_versions', 'update')).toHaveLength(0);
  });

  test('flags, plan and notes', async () => {
    db.on('batches', 'select', { data: { number: 'N1', formula_version_id: V, label: { review: { summary: ' too sweet ', items: {
      m1: { balance: 'too_strong' }, i2: { balance: 'too_weak' }, m3: { balance: 'balanced' }, m4: { note: 'x' },
    } } } } });
    db.on('rpc:clone_formula_version', 'rpc', { data: 'nv' });
    db.on('formula_versions', 'select', { data: { id: 'nv', formula_id: 'f1', version: 3, notes: ' old ' } });
    db.on('batch_items', 'select', { data: [{ id: 'i1', material_id: 'm1' }, { id: 'i2', material_id: 'm2' }, { id: 'i3', material_id: 'm3' }, { id: 'i4', material_id: 'm4' }] });
    db.on('materials', 'select', { data: [{ id: UUID }, { id: UUID2 }, { id: V }, { id: C }] });
    db.on('formula_items', 'select', { data: [{ id: 'l1', material_id: UUID, position: 4 }, { id: 'l2', material_id: UUID2, position: null }, { id: 'l3', material_id: B, position: 1 }] });
    const res = await createVersionFromBatchReview(B, { note: ' ai says ', items: [
      { material_id: UUID, grams: 0 }, { material_id: UUID2, grams: 2.0004 }, { material_id: V, grams: 1 }, { material_id: C, grams: 0 },
      { material_id: '00000000-0000-4000-8000-0000000000f1', grams: 1 },
    ] });
    expect(res.ok).toBe(true);
    const flags = db.find('formula_items', 'update').filter((q) => 'flag' in (q.payload as object)).map((q) => [eqOf(q, 'material_id'), (q.payload as any).flag]);
    expect(flags).toEqual([['m1', 'strong'], ['m2', 'weak'], ['m3', null]]);
    expect(db.find('formula_items', 'delete').map((q) => eqOf(q, 'id'))).toEqual(['l1']);
    expect(db.find('formula_items', 'update').filter((q) => 'grams' in (q.payload as object))[0].payload).toEqual({ grams: 2 });
    expect(db.find('formula_items', 'insert')[0].payload).toMatchObject({ material_id: V, grams: 1, position: 5 });
    expect((db.find('formula_versions', 'update')[0].payload as any).notes).toBe('old\n\n[Review N1]: too sweet\n\n[AI N1]: ai says');
  });

  test('empty plan, AI note without summary, non-owned materials', async () => {
    db.on('batches', 'select', { data: { number: 'N1', formula_version_id: V, label: { review: {} } } });
    db.on('rpc:clone_formula_version', 'rpc', { data: 'nv' });
    db.on('formula_versions', 'select', { data: { id: 'nv', formula_id: 'f1', version: 3, notes: null } });
    expect((await createVersionFromBatchReview(B, { items: [], note: 'n' })).ok).toBe(true);
    expect((db.find('formula_versions', 'update')[0].payload as any).notes).toBe('[AI N1]: n');
    db.on('materials', 'select', { data: null });
    db.on('formula_items', 'select', { data: null });
    expect((await createVersionFromBatchReview(B, { items: [{ material_id: UUID, grams: 1 }] })).ok).toBe(true);
    expect(db.find('formula_items', 'insert')).toHaveLength(0);
    expect(db.find('formula_versions', 'update')).toHaveLength(1);
  });
});

describe('a batch that comes from, or went into, another one', () => {
  const base = (poured_at: string | null) => ({ base: { batch_id: 'p', number: 'N', taken_g: 1, poured_at, item_ids: [I1] } });
  const part = { taken_g: 1, status: 'planned', poured_at: null, poured_g: 0 };
  test('weights: not before pouring, not after splitting, and never what is already mixed', async () => {
    db.on('batches', 'select', { data: { status: 'planned', snapshot: base(null) } });
    expect(await saveWeights(B, { items: [] })).toEqual({ ok: false, detail: 'split' });
    m.parts = [part];
    db.on('batches', 'select', { data: { status: 'weighed' } });
    expect(await saveWeights(B, { items: [] })).toEqual({ ok: false, detail: 'split' });
    m.parts = [];
    db.on('batches', 'select', { data: { status: 'planned', snapshot: { adds: [{ id: 'a', done_at: null, item_ids: [I2], mixed_ids: [I1], before: { status: 'weighed' } }] } } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', actual_g: 2 }, { id: I2, material_id: 'm2', actual_g: null }] }, { data: [{ id: I1, actual_g: 2, planned_g: 2 }, { id: I2, actual_g: 1, planned_g: 1 }] });
    expect(await saveWeights(B, { items: [{ id: I1, actual_g: 9 }, { id: I2, actual_g: 1 }] })).toMatchObject({ ok: true, status: 'weighed' });
    expect(db.find('batch_items', 'update').map((q) => eqOf(q, 'id'))).toEqual([I2]);
    const saved = (db.find('batches', 'update')[0].payload as any).snapshot.adds[0];
    expect(saved.done_at).toBeTypeOf('string');
    expect(saved).not.toHaveProperty('before');
  });
  test('moving: pour first, no way back after splitting, and moving on closes an addition', async () => {
    db.on('batches', 'select', { data: { status: 'planned', snapshot: base(null) } });
    expect(await moveBatch(B, 'weighed')).toEqual({ ok: false, reason: 'unpoured' });
    m.parts = [part];
    db.on('batches', 'select', { data: { status: 'weighed' } });
    expect(await moveBatch(B, 'planned')).toEqual({ ok: false, reason: 'split' });
    m.parts = [];
    db.on('batches', 'select', { data: { status: 'planned', snapshot: { adds: [{ id: 'a', done_at: null, item_ids: [I2], mixed_ids: [I1] }] } } });
    db.on('batch_items', 'select', { data: [{ id: I2, material_id: 'm2', planned_g: 1, actual_g: 1 }] });
    expect(await moveBatch(B, 'weighed')).toMatchObject({ ok: true });
    expect((db.find('batches', 'update')[0].payload as any).snapshot.adds[0].done_at).toBeTypeOf('string');
  });
});

describe('moveBatch', () => {
  const full = { inci_list: ['A'], public: { created_on: '2026-01-02', ingredients: ['A'], allergens: [] } };
  test('guards', async () => {
    expect(await moveBatch('bad', 'weighed')).toEqual({ ok: false, reason: 'db' });
    expect(await moveBatch(B, 'nope')).toEqual({ ok: false, reason: 'db' });
    db.on('batches', 'select', { data: null }, { data: { locked: true } }, { data: { status: 'rejected' } });
    for (let i = 0; i < 3; i++) expect(await moveBatch(B, 'weighed')).toEqual({ ok: false, reason: 'locked' });
  });

  test('to weighed fills missing lines with the plan and books stock', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: { unmeasured: ['old'], finished_at: 'x' } } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', planned_g: 2, actual_g: null }, { id: I2, material_id: 'm2', planned_g: 1, actual_g: 1 }] });
    db.on('material_lots', 'select', { data: [{ id: 'l1', material_id: 'm1', qty_g: 1 }] });
    expect(await moveBatch(B, 'weighed')).toEqual({ ok: true, filled: 1, short: 1 });
    expect(db.find('batch_items', 'update')[0].payload).toEqual({ actual_g: 2 });
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'weighed', label: { unmeasured: ['old', I1] }, maturation_until: null });
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', planned_g: 2, actual_g: null }] });
    await moveBatch(B, 'weighed');
    expect((db.find('batches', 'update')[1].payload as any).label).toEqual({ unmeasured: [I1] });
    db.on('batches', 'select', { data: { status: 'weighed', label: { a: 1 } } });
    db.on('batch_items', 'select', { data: [] });
    await moveBatch(B, 'planned');
    expect((db.find('batches', 'update')[2].payload as any).label).toBeUndefined();
  });

  test('fill error; nothing to fill; no rows', async () => {
    db.on('batches', 'select', { data: { status: 'planned', label: null } });
    db.on('batch_items', 'select', { data: [{ id: I1, material_id: 'm1', planned_g: 2, actual_g: null }] });
    db.on('batch_items', 'update', { error: { message: 'x' } });
    expect(await moveBatch(B, 'weighed')).toEqual({ ok: false, reason: 'db' });
    db.on('batch_items', 'select', { data: null });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await moveBatch(B, 'weighed')).toEqual({ ok: false, reason: 'db' });
    db.on('batches', 'update', { error: null });
    expect(await moveBatch(B, 'planned')).toEqual({ ok: true, filled: 0, short: 0 });
    expect(db.find('batches', 'update').at(-1)!.payload).toEqual({ status: 'planned', maturation_until: null });
  });

  test('to bottled rebuilds a full snapshot and picks bottles', async () => {
    db.on('batches', 'select', { data: { status: 'weighed', label: 'x', snapshot: full, bottles: null, bottle_ml: 30 } });
    db.on('batch_items', 'select', { data: [] }, { data: [{ material_id: 'm1', planned_g: 8, actual_g: 7.9 }, { material_id: 'm2', planned_g: 2, actual_g: null }, { material_id: 'm3', planned_g: null, actual_g: null }] });
    expect(await moveBatch(B, 'bottled')).toEqual({ ok: true, filled: 0, short: 0 });
    const p = db.find('batches', 'update')[0].payload as any;
    expect(p.snapshot.finished.createdOn).toBe('2026-01-02');
    expect(p).toMatchObject({ status: 'bottled', bottles: 1, bottle_ml: 30 });
    expect(p.label).toBeUndefined();
    expect('maturation_until' in p).toBe(false);
  });

  test('full snapshot without created_on uses created_at or nothing', async () => {
    const snap = { inci_list: [], public: {} };
    db.on('batches', 'select', { data: { status: 'weighed', snapshot: snap, bottles: 2, bottle_ml: null, created_at: '2026-03-04T10:00:00Z' } }, { data: { status: 'weighed', snapshot: snap, bottles: 1, bottle_ml: 5 } });
    db.on('batch_items', 'select', { data: [{ material_id: 'm1', planned_g: 8, actual_g: 8 }] });
    await moveBatch(B, 'bottled');
    expect((db.find('batches', 'update')[0].payload as any).snapshot.finished.createdOn).toBe('2026-03-04');
    expect(db.find('batches', 'update')[0].payload).toMatchObject({ bottles: 2, bottle_ml: 9 });
    await moveBatch(B, 'bottled');
    expect((db.find('batches', 'update')[1].payload as any).snapshot.finished.createdOn).toBeNull();
  });

  test('old batch is reconstructed once, or left alone', async () => {
    db.on('batches', 'select', { data: { status: 'weighed', snapshot: null, bottles: 1, bottle_ml: 5 } });
    m.rebuilt = { rebuilt: true };
    await moveBatch(B, 'bottled');
    expect((db.find('batches', 'update')[0].payload as any).snapshot).toEqual({ rebuilt: true });
    m.rebuilt = null;
    await moveBatch(B, 'bottled');
    expect('snapshot' in (db.find('batches', 'update')[1].payload as object)).toBe(false);
  });

  test('macerating sets the end date and days', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
    try {
      db.on('batches', 'select', { data: { status: 'bottled', snapshot: null, bottles: 1, bottle_ml: 5 } });
      await moveBatch(B, 'macerating', 10);
      expect(db.find('batches', 'update')[0].payload).toMatchObject({ status: 'maturing', maturation_until: '2026-01-11', maturation_days: 10 });
      m.schema = { ...m.schema, maturationDays: false };
      await moveBatch(B, 'macerating', 999);
      const p = db.find('batches', 'update')[1].payload as any;
      expect(p.maturation_until).toBe('2026-01-29');
      expect(p.maturation_days).toBeUndefined();
      await moveBatch(B, 'macerating');
      expect((db.find('batches', 'update')[2].payload as any).maturation_until).toBe('2026-01-29');
    } finally { vi.useRealTimers(); }
  });

  test('undoing a step back to macerating (restore) keeps the end date and days', async () => {
    db.on('batches', 'select', { data: { status: 'bottled', snapshot: null, bottles: 1, bottle_ml: 5, maturation_until: '2026-02-01' } });
    await moveBatch(B, 'macerating', undefined, { restore: true });
    const p = db.find('batches', 'update')[0].payload as any;
    expect(p).toMatchObject({ status: 'maturing' });
    expect('maturation_until' in p).toBe(false);
    expect('maturation_days' in p).toBe(false);
    /* Without an end date to restore, it starts maturing as usual. */
    db.on('batches', 'select', { data: { status: 'bottled', snapshot: null, bottles: 1, bottle_ml: 5, maturation_until: null } });
    await moveBatch(B, 'macerating', 14, { restore: true });
    expect((db.find('batches', 'update')[1].payload as any).maturation_until).toEqual(expect.any(String));
  });

  test('R2-D9: with `from` the move only happens when the server stage still matches; without it nothing changes', async () => {
    /* A stale Undo from another tab: the page thinks bottled, the server is already maturing. */
    db.on('batches', 'select', { data: { status: 'maturing', snapshot: null, bottles: 1, bottle_ml: 5, label: null } });
    expect(await moveBatch(B, 'weighed', undefined, { from: 'bottled' })).toEqual({ ok: false, reason: 'changed' });
    expect(db.find('batches', 'update')).toHaveLength(0);
    expect(db.find('batch_items', 'update')).toHaveLength(0);
    /* A finished batch counts as finished (label.finished_at), not review. */
    db.on('batches', 'select', { data: { status: 'released', snapshot: null, bottles: 1, bottle_ml: 5, label: { finished_at: 'x' } } });
    expect(await moveBatch(B, 'macerating', undefined, { from: 'review' })).toEqual({ ok: false, reason: 'changed' });
    /* Matching stage: moves as usual. */
    db.on('batches', 'select', { data: { status: 'maturing', snapshot: null, bottles: 1, bottle_ml: 5, label: null, maturation_until: '2026-02-01' } });
    expect(await moveBatch(B, 'bottled', undefined, { from: 'macerating' })).toMatchObject({ ok: true });
    expect(db.find('batches', 'update')[0].payload).toMatchObject({ status: 'bottled' });
  });

  test('review releases; finished stamps; going back clears the stamp', async () => {
    db.on('batches', 'select', { data: { status: 'maturing', snapshot: null, bottles: 1, bottle_ml: 5, label: null } });
    await moveBatch(B, 'review');
    expect(db.find('batches', 'update')[0].payload).toMatchObject({ status: 'released', released_at: expect.any(String) });
    expect((db.find('batches', 'update')[0].payload as any).label).toBeUndefined();
    db.on('batches', 'select', { data: { status: 'released', snapshot: null, bottles: 1, bottle_ml: 5, label: null, released_at: 'r' } });
    await moveBatch(B, 'finished');
    const fin = db.find('batches', 'update')[1].payload as any;
    expect(fin.label).toEqual({ finished_at: expect.any(String) });
    expect(fin.released_at).toBeUndefined();
    db.on('batches', 'select', { data: { status: 'released', snapshot: null, bottles: 1, bottle_ml: 5, label: { finished_at: 'x', a: 1 }, released_at: 'r' } });
    await moveBatch(B, 'review');
    expect((db.find('batches', 'update')[2].payload as any).label).toEqual({ a: 1 });
  });
});

describe('reopen and reject', () => {
  test('reopenBatch', async () => {
    expect(await reopenBatch('bad')).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { locked: true } }, { data: { status: 'rejected' } }, { data: { status: 'released', label: { finished_at: 'x', a: 1 } } });
    for (let i = 0; i < 3; i++) expect(await reopenBatch(B)).toEqual({ ok: false });
    expect(await reopenBatch(B)).toEqual({ ok: true });
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'released', label: { a: 1 } });
    db.on('batches', 'select', { data: { status: 'released', label: null } });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await reopenBatch(B)).toEqual({ ok: false });
    expect(db.find('batches', 'update')[1].payload).toEqual({ status: 'released', label: {} });
  });

  test('R2-D9: reopenBatch with `from` refuses when the batch is no longer finished', async () => {
    db.on('batches', 'select', { data: { status: 'released', label: null } }, { data: { status: 'released', label: { finished_at: 'x' } } });
    expect(await reopenBatch(B, { from: 'finished' })).toEqual({ ok: false, changed: true });
    expect(db.find('batches', 'update')).toHaveLength(0);
    expect(await reopenBatch(B, { from: 'finished' })).toEqual({ ok: true });
  });

  test('rejectBatch', async () => {
    expect(await rejectBatch('bad')).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { locked: true } }, { data: { status: 'rejected' } }, { data: { status: 'planned' } });
    for (let i = 0; i < 3; i++) expect(await rejectBatch(B)).toEqual({ ok: false });
    expect(await rejectBatch(B)).toEqual({ ok: true });
    expect(db.find('batches', 'update')[0].payload).toEqual({ status: 'rejected' });
    db.on('batches', 'update', { error: { message: 'x' } });
    expect(await rejectBatch(B)).toEqual({ ok: false });
  });
});

describe('saveLabel', () => {
  const label = { bottles: 2, bottle_ml: 30.04, ingredients: ['A', 'B'], allergens: ['Linalool'] };
  test('guards', async () => {
    expect(await saveLabel('bad', label)).toEqual({ ok: false });
    expect(await saveLabel(B, { ...label, ingredients: [] })).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { locked: true, status: 'bottled' } }, { data: { status: 'weighed' } });
    for (let i = 0; i < 3; i++) expect(await saveLabel(B, label)).toEqual({ ok: false });
  });

  test('changed list marks the public card as edited and releases', async () => {
    db.on('batches', 'select', { data: { status: 'bottled', label: { a: 1 }, snapshot: { inci_list: ['A'], public: { ingredients: ['A'], allergens: [] } } } });
    expect(await saveLabel(B, label)).toEqual({ ok: true });
    const p = db.find('batches', 'update')[0].payload as any;
    expect(p).toMatchObject({ bottles: 2, bottle_ml: 30, label: { a: 1, ingredients: ['A', 'B'], allergens: ['Linalool'] }, released_at: expect.any(String) });
    expect(p.snapshot).toEqual({ inci_list: ['A', 'B'], public: { ingredients: ['A', 'B'], allergens: ['Linalool'], edited: true } });
  });

  test('same list stays unedited; already edited stays edited', async () => {
    db.on('batches', 'select',
      { data: { status: 'bottled', released_at: 'r', snapshot: { inci_list: [], public: { ingredients: ['A', 'B'] } } } },
      { data: { status: 'bottled', released_at: 'r', snapshot: { inci_list: [], public: { ingredients: ['A', 'B'], edited: true } } } });
    db.on('batches', 'update', { error: null }, { error: { message: 'x' } });
    expect(await saveLabel(B, label)).toEqual({ ok: true });
    const p = db.find('batches', 'update')[0].payload as any;
    expect(p.snapshot.public.edited).toBeUndefined();
    expect(p.released_at).toBeUndefined();
    expect(await saveLabel(B, label)).toEqual({ ok: false });
    expect((db.find('batches', 'update')[1].payload as any).snapshot.public.edited).toBe(true);
  });

  test('old batch: reconstructed snapshot, or none at all', async () => {
    db.on('batches', 'select', { data: { status: 'bottled', label: 'x', snapshot: null } });
    m.rebuilt = { inci_list: ['A'], public: { ingredients: ['A'] } };
    await saveLabel(B, label);
    expect((db.find('batches', 'update')[0].payload as any).snapshot.public.edited).toBe(true);
    m.rebuilt = null;
    await saveLabel(B, label);
    const p = db.find('batches', 'update')[1].payload as any;
    expect(p.snapshot).toBeUndefined();
    expect(p.label).toEqual({ ingredients: ['A', 'B'], allergens: ['Linalool'] });
  });
});
