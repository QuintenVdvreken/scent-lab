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
  hasTags: true,
  res: null as null | ((input: { name: string; cas?: string | null; materialType?: string | null }) => Record<string, unknown>),
  entries: null as null | unknown[],
  bytes: null as Uint8Array | null,
  standards: [] as unknown[] | Error,
  byCas: { rows: [], unsure: 0, groups: 0, byName: new Map() } as Record<string, unknown>,
}));
vi.mock('@/lib/materials/tags', async (orig) => ({ ...(await orig<typeof import('@/lib/materials/tags')>()), materialsHaveTags: async () => m.hasTags }));
vi.mock('@/lib/ifra', async (orig) => {
  const real = await orig<typeof import('@/lib/ifra')>();
  return {
    ...real,
    resolveUnifiedIfra: (input: Parameters<typeof real.resolveUnifiedIfra>[0]) => (m.res
      ? { source: 'unknown', limits: null, amendment: null, matchedName: null, matchedCas: null, isIndicative: false, constituents: [], limitingCat4: null, ...m.res(input) }
      : real.resolveUnifiedIfra(input)),
    loadIfraOverviewBytes: async () => m.bytes,
  };
});
vi.mock('@/lib/ifra/table', async (orig) => ({
  ...(await orig<typeof import('@/lib/ifra/table')>()),
  parseIfraOverview: () => { if (m.standards instanceof Error) throw m.standards; return m.standards; },
  ifraLimitsByCas: () => m.byCas,
}));
vi.mock('@/lib/materials', async (orig) => {
  const real = await orig<typeof import('@/lib/materials')>();
  return { ...real, parseMaterialEntries: (...a: Parameters<typeof real.parseMaterialEntries>) => (m.entries ?? real.parseMaterialEntries(...a)) };
});

import {
  applyIfraStandards, deleteMaterial, importAllergens, importMaterials, loadIfraTable, loadStarterAllergens, loadStarterMaterials,
  makeDilution, mergeMaterials, previewCsvIfra, restoreMaterial, saveMaterial,
} from '@/app/actions/formulas';
import { getT } from '@/lib/utils/i18n';
import { STARTER } from '@/lib/materials/starter';

let db: Db;
const UUID = '00000000-0000-4000-8000-000000000001';
const UUID2 = '00000000-0000-4000-8000-000000000002';
const redirectOf = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as RedirectError | null)?.url;
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
let t: Awaited<ReturnType<typeof getT>>['t'];
beforeEach(async () => {
  db = createDb();
  h.db = db;
  h.cookies = cookieJar({ locale: 'en' });
  h.revalidated = [];
  m.hasTags = true;
  m.res = null;
  m.entries = null;
  m.bytes = null;
  m.standards = [];
  m.byCas = { rows: [], unsure: 0, groups: 0, byName: new Map() };
  t = (await getT()).t;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const LINALOOL = { name: 'Linalool', cas: '78-70-6', pct: 10 };

describe('previewCsvIfra', () => {
  test('signed out or invalid input', async () => {
    db.setUser(null);
    expect(await previewCsvIfra([{ name: 'x' }])).toEqual([]);
    db.setUser({ id: 'user-1' });
    expect(await previewCsvIfra([{ name: 'x'.repeat(200) }])).toEqual([]);
  });

  test('CSV override and resolved statuses', async () => {
    m.res = (i) => ({
      'Over': { source: 'existing', constituents: [LINALOOL], matchedName: 'O' },
      'Rose': { source: 'annex_natural', limits: { '4': 0.5 }, amendment: '51', constituents: [LINALOOL], limitingCat4: { name: 'Geraniol', pct: 0.2 } },
      'Plain': { source: 'specification' },
    } as Record<string, Record<string, unknown>>)[i.name] ?? {};
    const out = await previewCsvIfra([
      { name: 'Over', cas: '1-1-1', cat4Override: 2, existingAllergenCas: ['5392-40-5'] },
      { name: 'Over', cat4Override: 3 },
      { name: 'Rose', cas: '8007-01-0', isSolvent: true },
      { name: 'Plain' },
    ]);
    expect(out[0]).toEqual({ status: 'restricted', cat4: 2, amendment: 'CSV', isIndicative: false, matchedName: 'O', limitingLabel: null, annexCount: 1, euAllergenCount: 2 });
    expect(out[1]).toMatchObject({ cat4: 3, euAllergenCount: 1 });
    expect(out[2]).toEqual({ status: 'annex_natural', cat4: 0.5, amendment: '51', isIndicative: false, matchedName: null, limitingLabel: 'Geraniol 0.2%', annexCount: 1, euAllergenCount: 1 });
    expect(out[3]).toEqual({ status: 'specification', cat4: null, amendment: null, isIndicative: false, matchedName: null, limitingLabel: null, annexCount: 0, euAllergenCount: 0 });
  });

  test('override without any allergens counts zero', async () => {
    m.res = () => ({});
    expect((await previewCsvIfra([{ name: 'x', cat4Override: 1 }]))[0].euAllergenCount).toBe(0);
    m.res = () => ({ limits: { '1': 1 } });
    expect((await previewCsvIfra([{ name: 'x' }]))[0].cat4).toBeNull();
  });
});

describe('saveMaterial', () => {
  const base = { name: 'Rose', new_id: UUID };
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(saveMaterial({}, fd(base)))).toBe('/login');
  });

  test('validation', async () => {
    expect(await saveMaterial({}, fd({ dilution_pct: '0', price: 'abc', density: '9', tenacity_hours: '-1' }))).toEqual({ errors: {
      name: t('errMatName'), dilution_pct: t('errMatPct'), price: t('errMatNum'), density: t('errMatNum'), tenacity_hours: t('errMatNum'),
    } });
    expect(await saveMaterial({}, fd({ name: 'x', dilution_pct: 'abc', low_stock_g: '-5' }))).toEqual({ errors: { low_stock_g: t('errMatNum') } });
  });

  test('new material: row fields, enrichment, tags, redirect', async () => {
    m.res = () => ({ source: 'direct_standard', limits: { '4': 1 }, amendment: '51', matchedCas: '8007-01-0', constituents: [LINALOOL] });
    const url = await redirectOf(saveMaterial({}, fd({
      ...base, inci: ' Rosa ', cas: '', dilution_pct: '10', is_solvent: 'on', price: '12,5', pack_g: '100', density: '0.9', note_position: 'heart',
      strength: '3.4', ifra: '', allergens: '', tags: 'a, b', tenacity_hours: '', low_stock_g: '5',
    })));
    expect(url).toBe('/app/materials?saved=Rose');
    const row = db.find('materials', 'insert')[0].payload as Record<string, unknown>;
    expect(row).toMatchObject({ id: UUID, name: 'Rose', inci: 'Rosa', cas: '8007-01-0', dilution_pct: 10, is_solvent: true, price: 12.5, pack_g: 100, density: 0.9, note_position: 'heart', strength: 3, ifra: { '4': 1 }, ifra_amendment: '51', low_stock_g: 5, tenacity_hours: null });
    expect(row.allergens).toEqual([{ name: 'Linalool', cas: '78-70-6', pct: 10 }]);
    expect(db.find('materials', 'update')[0].payload).toEqual({ tags: ['a', 'b'] });
  });

  test('strength and position outside the range; no new_id means no tag target', async () => {
    await redirectOf(saveMaterial({}, fd({ name: 'Rose', strength: '9', note_position: 'middle', tags: 'x', new_id: 'nope' })));
    const row = db.find('materials', 'insert')[0].payload as Record<string, unknown>;
    expect(row).toMatchObject({ strength: null, note_position: null, dilution_pct: 100 });
    expect(row.id).toBeUndefined();
    expect(db.find('materials', 'update')).toHaveLength(0);
    await redirectOf(saveMaterial({}, fd({ name: 'Rose', strength: '0', force: '1' })));
    expect((db.find('materials', 'insert')[1].payload as any).strength).toBeNull();
  });

  test('duplicates by CAS or name, unless forced or a dilution', async () => {
    db.on('materials', 'select', { data: [{ id: 'a', name: 'Jasmine', cas: '8022-96-6' }, { id: 'b', name: 'Rose Absolute', cas: null }] });
    expect(await saveMaterial({}, fd({ name: 'Jas', cas: '8022-96-6' }))).toEqual({ duplicate: { id: 'a', name: 'Jasmine', cas: '8022-96-6' } });
    expect(await saveMaterial({}, fd({ name: 'rose absolute' }))).toEqual({ duplicate: { id: 'b', name: 'Rose Absolute', cas: null } });
    expect(await redirectOf(saveMaterial({}, fd({ name: 'Rose absolute', force: '1' })))).toContain('saved=');
    expect(await redirectOf(saveMaterial({}, fd({ name: 'Rose absolute', parent_id: UUID2 })))).toContain('saved=');
    db.on('materials', 'select', { data: null });
    expect(await redirectOf(saveMaterial({}, fd({ name: 'New' })))).toContain('saved=New');
  });

  test('insert errors and the double-submit case', async () => {
    db.on('materials', 'insert', { error: { code: '1' } });
    expect(await saveMaterial({}, fd(base))).toEqual({ error: t('errSave') });
    db.on('materials', 'insert', { error: { code: '23505' } });
    expect(await saveMaterial({}, fd({ name: 'Rose' }))).toEqual({ error: t('errSave') });
    db.on('materials', 'select', { data: [] }, { data: null });
    expect(await saveMaterial({}, fd(base))).toEqual({ error: t('errSave') });
    db.on('materials', 'select', { data: [] }, { data: { id: UUID } });
    expect(await redirectOf(saveMaterial({}, fd(base)))).toContain('saved=Rose');
  });

  test('edit', async () => {
    expect(await saveMaterial({}, fd({ name: 'Rose', id: 'bad' }))).toEqual({ error: t('errSave') });
    db.on('materials', 'update', { error: { message: 'x' } }, { data: [] }, { data: [{ id: UUID }] });
    expect(await saveMaterial({}, fd({ name: 'Rose', id: UUID }))).toEqual({ error: t('errSave') });
    expect(await saveMaterial({}, fd({ name: 'Rose', id: UUID }))).toEqual({ error: t('errSave') });
    expect(await saveMaterial({}, fd({ name: 'Rose', id: UUID, then: 'stay', tags: 'x' }))).toEqual({ saved: { id: UUID, name: 'Rose' } });
    expect(db.find('materials', 'update').at(-1)!.payload).toEqual({ tags: ['x'] });
  });

  test('merge into an existing material', async () => {
    expect(await saveMaterial({}, fd({ name: 'Rose', merge_into: 'bad' }))).toEqual({ error: t('errSave') });
    db.on('materials', 'select', { error: { message: 'x' } }, { data: null });
    expect(await saveMaterial({}, fd({ name: 'Rose', merge_into: UUID }))).toEqual({ error: t('errSave') });
    expect(await saveMaterial({}, fd({ name: 'Rose', merge_into: UUID }))).toEqual({ error: t('errSave') });
    const target = { id: UUID, name: 'Old rose', cas: null, inci: null, dilution_pct: 100, allergens: null, ifra: null, tags: ['old'] };
    db.on('materials', 'select', { data: target });
    db.on('materials', 'update', { error: { message: 'x' } }, { data: [] }, { data: [{ id: UUID }] });
    expect(await saveMaterial({}, fd({ name: 'Rose', cas: '8007-01-0', merge_into: UUID }))).toEqual({ error: t('errSave') });
    expect(await saveMaterial({}, fd({ name: 'Rose', cas: '8007-01-0', merge_into: UUID }))).toEqual({ error: t('errSave') });
    db.on('materials', 'select', { data: target }, { data: { tags: ['old'] } });
    expect(await saveMaterial({}, fd({ name: 'Rose', cas: '8007-01-0', merge_into: UUID, then: 'open', tags: 'new' }))).toEqual({ saved: { id: UUID, name: 'Old rose' } });
    expect(db.find('materials', 'update').at(-1)!.payload).toEqual({ tags: ['old', 'new'] });
  });

  test('merge with nothing to fill, tags on a row without tags', async () => {
    m.res = () => ({ source: 'specification' });
    const target = { id: UUID, name: 'Rose', inci: 'Rosa', cas: '8007-01-0', dilution_pct: 100, ifra_amendment: 'x' };
    db.on('materials', 'select', { data: target }, { data: null });
    const url = await redirectOf(saveMaterial({}, fd({ name: 'Rose', merge_into: UUID, tags: 'new', return_to: '/app/atelier/x?tab=1' })));
    expect(url).toBe('/app/atelier/x?tab=1&saved=Rose');
    expect(db.find('materials', 'update').map((q) => q.payload)).toEqual([{ tags: ['new'] }]);
  });

  test('then=stay without an id, return_to variants, tags column missing', async () => {
    m.hasTags = false;
    expect(await redirectOf(saveMaterial({}, fd({ name: 'A&B', then: 'stay', tags: 'x', return_to: '/app/lab' })))).toBe('/app/lab?saved=A%26B');
    expect(db.find('materials', 'update')).toHaveLength(0);
    expect(await redirectOf(saveMaterial({}, fd({ name: 'A', return_to: '//evil.com/app/' })))).toBe('/app/materials?saved=A');
    expect(await saveMaterial({}, fd({ ...base, then: 'open' }))).toEqual({ saved: { id: UUID, name: 'Rose' } });
  });
});

describe('enrichment sources', () => {
  test('every resolver outcome', async () => {
    const plan: Record<string, Record<string, unknown>> = {
      direct: { source: 'direct_standard', limits: { '4': 1 }, amendment: '51', matchedCas: '1-1-1' },
      directNoLimits: { source: 'direct_standard', limits: null, amendment: 'a' },
      natural: { source: 'annex_natural', limits: { '4': 2 }, amendment: '51', matchedCas: '2-2-2', constituents: [LINALOOL] },
      schiff: { source: 'annex_schiff', limits: { '4': 3 } },
      fcr: { source: 'annex_fcr', limits: { '4': 4 } },
      fcrNoLimits: { source: 'annex_fcr', limits: null },
      none: { source: 'no_restriction', matchedCas: '3-3-3' },
      checkFcr: { source: 'check_fcr' }, checkNatural: { source: 'check_natural' }, checkSchiff: { source: 'check_schiff' },
      invalid: { source: 'invalid_cas' }, unknown: { source: 'unknown' },
      spec: { source: 'specification', amendment: 'spec' },
      existing: { source: 'existing' },
    };
    const types: unknown[] = [];
    m.res = (i) => { types.push(i.materialType); return plan[i.name]; };
    const names = Object.keys(plan);
    m.entries = names.map((name, i) => ({
      material: { name, cas: name === 'direct' ? '9-9-9' : null, allergens: name === 'schiff' ? [LINALOOL] : undefined, ifra_amendment: name === 'existing' ? 'own' : name === 'checkFcr' ? 'mine' : undefined },
      materialType: i === 0 ? 'natural' : null,
      catalogMatched: i < 2,
    }));
    db.on('materials', 'insert', { data: null });
    const res = await importMaterials('x', { skipDuplicates: false });
    expect(res).toEqual({ n: names.length, s: 0, lots: 0, ifraMatched: 1, annexMatched: 3, catalogMatched: 2, needsReview: 5 });
    expect(types[0]).toBe('natural');
    const rows = Object.fromEntries((db.find('materials', 'insert')[0].payload as Record<string, any>[]).map((r) => [r.name, r]));
    expect(rows.direct).toMatchObject({ cas: '9-9-9', ifra: { '4': 1 }, ifra_amendment: '51', allergens: null });
    expect(rows.directNoLimits).toMatchObject({ ifra_amendment: 'a' });
    expect(rows.natural).toMatchObject({ cas: '2-2-2', ifra: { '4': 2 }, allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 10 }] });
    expect(rows.schiff.allergens).toEqual([LINALOOL]);
    expect(rows.fcrNoLimits.ifra_amendment).toBeNull();
    expect(rows.none).toMatchObject({ cas: '3-3-3', ifra: null, ifra_amendment: 'none' });
    expect(rows.checkFcr.ifra_amendment).toBe('mine');
    expect(rows.unknown.ifra_amendment).toBeNull();
    expect(rows.spec.ifra_amendment).toBe('spec');
    expect(rows.existing.ifra_amendment).toBe('own');
  });
});

describe('importMaterials', () => {
  const entry = (name: string, cas: string | null = null, extra: Record<string, unknown> = {}) => ({ material: { name, cas }, ...extra });
  test('nothing parsed', async () => {
    m.entries = [];
    expect(await importMaterials('')).toEqual({ error: true });
  });

  test('skips duplicates against the library and within the file', async () => {
    m.res = () => ({});
    m.entries = [entry('Rose', '8007-01-0'), entry('Jasmine'), entry('Iris', '8002-73-0'), entry('iris dup', '8002-73-0'), entry('New', null, { stockG: 12.34567, lotCode: 'L1' }), entry('Other', null, { stockG: 0 }), entry('Third'), entry('!!', '50-00-0')];
    db.on('materials', 'select', { data: [{ cas: '8007-01-0', name: 'x' }, { cas: null, name: 'Jasmine' }] });
    db.on('materials', 'insert', { data: [{ id: 'i1' }, { id: 'n1' }, { id: 'o1' }, { id: 't1' }, { id: 'x1' }] });
    expect(await importMaterials('x')).toEqual({ n: 5, s: 3, lots: 1, ifraMatched: 0, annexMatched: 0, catalogMatched: 0, needsReview: 5 });
    expect(db.find('material_lots', 'insert')[0].payload).toEqual([{ material_id: 'n1', qty_g: 12.346, lot_code: 'L1' }]);
  });

  test('all duplicates; library unknown', async () => {
    m.entries = [entry('A'), entry('a')];
    db.on('materials', 'select', { data: null });
    db.on('materials', 'insert', { data: [] });
    expect(await importMaterials('x', { autoEnrich: false })).toEqual({ n: 0, s: 1, lots: 0, ifraMatched: 0, annexMatched: 0, catalogMatched: 0, needsReview: 0 });
    m.entries = [entry('Jasmine')];
    db.on('materials', 'select', { data: [{ cas: null, name: 'jasmine' }] });
    expect(await importMaterials('x')).toEqual({ n: 0, s: 1, lots: 0, ifraMatched: 0, annexMatched: 0, catalogMatched: 0, needsReview: 0 });
  });

  test('chunks of 200, lot errors, insert errors', async () => {
    m.entries = Array.from({ length: 201 }, (_, i) => entry(`M${i}`, null, { stockG: 1, lotCode: '' }));
    db.on('materials', 'insert', { data: [{ id: 'a' }] }, { data: [{ id: 'b' }] });
    db.on('material_lots', 'insert', { error: { message: 'x' } }, { error: null });
    expect(await importMaterials('x', { skipDuplicates: false, autoEnrich: false })).toMatchObject({ n: 2, lots: 1 });
    expect(db.find('materials', 'insert')).toHaveLength(2);
    expect((db.find('material_lots', 'insert')[1].payload as any)[0].lot_code).toBeNull();
    db.on('materials', 'insert', { error: { message: 'x' } });
    expect(await importMaterials('x', { skipDuplicates: false, autoEnrich: false })).toEqual({ error: true });
  });

  test('real parser path', async () => {
    db.on('materials', 'insert', { data: [{ id: 'a' }] });
    const res = await importMaterials('name;cas\nLinalool;78-70-6\n', { skipDuplicates: false });
    expect(res).toMatchObject({ n: 1 });
  });
});

describe('small material actions', () => {
  test('deleteMaterial and restoreMaterial', async () => {
    expect(await deleteMaterial(UUID)).toEqual({ ok: true, inUse: false });
    db.on('materials', 'delete', { error: { code: '23503' } });
    expect(await deleteMaterial(UUID)).toEqual({ ok: false, inUse: true });
    expect(await restoreMaterial({ id: UUID } as any)).toEqual({ ok: true });
    db.on('materials', 'insert', { error: { message: 'x' } });
    expect(await restoreMaterial({ id: UUID } as any)).toEqual({ ok: false });
  });

  test('makeDilution', async () => {
    expect(await makeDilution(UUID, 0)).toEqual({ ok: false });
    expect(await makeDilution(UUID, 100)).toEqual({ ok: false });
    db.on('materials', 'select', { data: null }, { data: { id: UUID, parent_id: UUID2 } }, { data: { id: UUID, name: 'Iso E', solvent: null, supplier_name: 'S' } }, { data: { id: UUID, name: 'Vanillin', solvent: 'DPG' } });
    expect(await makeDilution(UUID, 10)).toEqual({ ok: false });
    expect(await makeDilution(UUID, 10)).toEqual({ ok: false });
    expect(await makeDilution(UUID, 10)).toEqual({ ok: true, name: 'Iso E 10% in ethanol' });
    expect(db.find('materials', 'insert')[0].payload).toEqual({ name: 'Iso E 10% in ethanol', parent_id: UUID, dilution_pct: 10, solvent: 'ethanol', supplier_name: 'S' });
    db.on('materials', 'insert', { error: { message: 'x' } });
    expect(await makeDilution(UUID, 10)).toEqual({ ok: false, name: 'Vanillin 10% in DPG' });
  });

  test('allergen references', async () => {
    expect(await loadStarterAllergens()).toEqual({ n: expect.any(Number) });
    expect(db.find('allergen_refs', 'upsert')[0].options).toEqual({ onConflict: 'user_id,cas' });
    expect(await importAllergens('foo\n1')).toEqual({ error: true });
    expect(await importAllergens('inci,cas\nLinalool,78-70-6\nNo cas,\n')).toEqual({ n: 1 });
    db.on('allergen_refs', 'upsert', { error: { message: 'x' } });
    expect(await importAllergens('inci,cas\nLinalool,78-70-6\n')).toEqual({ error: true });
  });
});

describe('mergeMaterials', () => {
  const keep = { id: UUID, name: 'Rose', cas: null, parent_id: null };
  const drop = { id: UUID2, name: 'Rose 2', cas: '8007-01-0', parent_id: null };
  test('guards', async () => {
    expect(await mergeMaterials('bad', UUID2)).toEqual({ ok: false, error: 'invalid' });
    expect(await mergeMaterials(UUID, 'bad')).toEqual({ ok: false, error: 'invalid' });
    expect(await mergeMaterials(UUID, UUID)).toEqual({ ok: false, error: 'invalid' });
    db.on('materials', 'select', { data: null }, { data: [keep] }, { data: [drop] }, { data: [{ ...keep, parent_id: UUID2 }, drop] });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'missing' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'missing' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'missing' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'parent' });
  });

  test('fill step', async () => {
    db.on('materials', 'select', { data: [keep, drop] });
    db.on('materials', 'update', { error: { message: 'x' } }, { data: [] }, { data: null }, { data: [{ id: UUID }] });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'fill' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'fill' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'fill' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: true });
    expect(db.find('materials', 'update').at(-2)!.payload).toMatchObject({ cas: '8007-01-0' });
  });

  test.each(['material_lots', 'formula_items', 'batch_items'])('move step %s', async (table) => {
    db.on('materials', 'select', { data: [keep, { ...keep, id: UUID2 }] });
    db.on(table, 'update', { error: { message: 'x' } });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: table });
  });

  test('documents, children and delete', async () => {
    const same = { ...keep, id: UUID2 };
    db.on('materials', 'select', { data: [keep, same] });
    db.on('material_documents', 'select', { error: { code: 'x' } });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'material_documents' });
    db.on('material_documents', 'select', { data: [{ id: 'd1' }, { id: 'd2' }] });
    db.on('material_documents', 'update', { error: { message: 'x' } }, { data: [{ id: 'd1' }] }, { data: null }, { data: [{ id: 'd1' }, { id: 'd2' }] });
    for (let i = 0; i < 3; i++) expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'material_documents_rls' });
    db.on('materials', 'update', { error: { message: 'x' } }, { error: null });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'children' });
    db.on('materials', 'delete', { error: { message: 'x' } }, { error: null });
    db.on('material_documents', 'select', { error: { code: '42P01' } }, { error: { code: 'PGRST205' } }, { data: [] }, { data: null });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: false, error: 'delete' });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: true });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: true });
    expect(await mergeMaterials(UUID, UUID2)).toEqual({ ok: true });
  });
});

describe('loadStarterMaterials', () => {
  test('adds what is missing, in chunks, keeping built-in IFRA off the row', async () => {
    m.res = () => ({ source: 'direct_standard', limits: { '4': 9 }, constituents: [LINALOOL] });
    db.on('materials', 'select', { data: [{ cas: '78-70-6', name: 'x' }, { cas: null, name: 'Ethanol' }] });
    const res = await loadStarterMaterials();
    expect(res.ok).toBe(true);
    expect(res.n + res.s).toBe(STARTER.length);
    expect(res.s).toBeGreaterThanOrEqual(1);
    const rows = db.find('materials', 'insert').flatMap((q) => q.payload as Record<string, unknown>[]);
    expect(rows.every((r) => !r.ifra || JSON.stringify(r.ifra) !== JSON.stringify({ '4': 9 }))).toBe(true);
    expect(rows.some((r) => r.ifra_amendment === null)).toBe(true);
  });

  test('Dutch names and a failed chunk', async () => {
    h.cookies = cookieJar({ locale: 'nl' });
    db.on('materials', 'select', { data: null });
    db.on('materials', 'insert', { error: null }, { error: { message: 'x' } });
    const res = await loadStarterMaterials();
    expect(res).toEqual({ n: 50, s: 0, ok: false });
  });
});

describe('IFRA tables', () => {
  test('applyIfraStandards', async () => {
    expect(await applyIfraStandards('foo', false)).toEqual({ error: true });
    db.on('materials', 'select', { data: [
      { id: 'a', name: 'Lin', cas: ' 78-70-6 ', ifra: { '4': 1, '5A': 2 }, ifra_amendment: null },
      { id: 'b', name: 'Cou', cas: '91-64-5', ifra: null, ifra_amendment: 'old' },
      { id: 'c', name: 'NoRef', cas: '1-1-1', ifra: null, ifra_amendment: null },
      { id: 'd', name: 'Checked', cas: '2-2-2', ifra: null, ifra_amendment: 'none' },
      { id: 'e', name: 'HasIfra', cas: '3-3-3', ifra: { '4': 1 }, ifra_amendment: null },
      { id: 'f', name: 'NoCas', cas: null, ifra: null, ifra_amendment: null },
      { id: 'g', name: 'Fails', cas: '4-4-4', ifra: null, ifra_amendment: null },
    ] });
    db.on('materials', 'update', { error: null }, { error: null }, { error: null }, { error: { message: 'x' } });
    const csv = 'cas,category,limit,amendment\n78-70-6,4,3,51\n91-64-5,4,1.6,\n';
    expect(await applyIfraStandards(csv, false)).toEqual({ n: 2, matched: 2, none: 1 });
    const upd = db.find('materials', 'update').map((q) => [eqOf(q, 'id'), q.payload]);
    expect(upd).toEqual([
      ['a', { ifra: { '4': 1, '5A': 2 }, ifra_amendment: '51' }],
      ['b', { ifra: { '4': 1.6 }, ifra_amendment: 'old' }],
      ['c', { ifra_amendment: 'none' }],
      ['g', { ifra_amendment: 'none' }],
    ]);
  });

  test('overwrite, no amendment anywhere, update errors, empty library', async () => {
    db.on('materials', 'select', { data: [{ id: 'a', name: 'Lin', cas: '78-70-6', ifra: { '4': 1 }, ifra_amendment: null }] });
    db.on('materials', 'update', { error: { message: 'x' } });
    expect(await applyIfraStandards('cas,category,limit\n78-70-6,4,3\n', true)).toEqual({ n: 1, matched: 0, none: 0 });
    expect(db.find('materials', 'update')[0].payload).toEqual({ ifra: { '4': 3 }, ifra_amendment: null });
    db.on('materials', 'select', { data: null });
    expect(await applyIfraStandards('cas,category,limit\n78-70-6,4,3\n', true)).toEqual({ n: 1, matched: 0, none: 0 });
  });

  test('loadIfraTable', async () => {
    expect(await loadIfraTable(false)).toEqual({ error: true });
    m.bytes = new Uint8Array([1]);
    m.standards = new Error('bad pdf');
    expect(await loadIfraTable(false)).toEqual({ error: true });
    m.standards = [];
    expect(await loadIfraTable(false)).toEqual({ error: true });
    m.standards = [{}, {}];
    expect(await loadIfraTable(false)).toEqual({ error: true });
    const byName = new Map([['linalool', { cas: '78-70-6', limits: { '4': 2 } }], ['empty', { cas: '', limits: {} }]]);
    m.byCas = { rows: [{ cas: '9-9-9', limits: { '4': 1 } }], unsure: 3, groups: 1, byName };
    db.on('materials', 'select', { data: [{ id: 'a', name: 'Linalool', cas: '', ifra: null }, { id: 'b', name: 'Empty', cas: '5-5-5', ifra: null, ifra_amendment: null }, { id: 'c', name: null, cas: '0-0-0' }] });
    expect(await loadIfraTable(false)).toEqual({ standards: 2, n: 1, matched: 1, none: 2, unsure: 3, groups: 1 });
  });
});
