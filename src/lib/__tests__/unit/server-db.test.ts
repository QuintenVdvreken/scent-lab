import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';

const h = vi.hoisted(() => ({ db: null as any, ssr: null as any }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: (fn: any) => fn }));
vi.mock('@supabase/ssr', () => ({ createServerClient: (...args: any[]) => h.ssr(...args) }));

import { loadModules } from '@/lib/modules-server';
import { MaterialService, materialService } from '@/lib/services/materials';
import { updateSession } from '@/lib/db/middleware';
import { middleware, config } from '@/middleware';
import { NextRequest } from 'next/server';

let db: Db;
beforeEach(() => { db = createDb(); h.db = db; });

describe('loadModules', () => {
  test('uses an explicit choice without counting', async () => {
    db.on('profiles', 'select', { data: { layout: { app_modules: { nose: true, collection: false } } } });
    expect(await loadModules()).toEqual({ nose: true, collection: false, mixlab: false });
    expect(db.queries).toHaveLength(1);
  });
  test('falls back to usage counts', async () => {
    db.on('profiles', 'select', { data: null });
    db.on('scent_journal', 'select', { count: 0 });
    db.on('blind_tests', 'select', { count: null });
    db.on('nose_training', 'select', { count: 2 });
    db.on('perfumes', 'select', { count: 1 });
    expect(await loadModules()).toEqual({ nose: true, collection: true, mixlab: false });
  });
  test('no usage at all', async () => {
    db.on('profiles', 'select', { data: { layout: {} } });
    expect(await loadModules()).toEqual({ nose: false, collection: false, mixlab: false });
  });
});

const U = '11111111-1111-4111-8111-111111111111';
describe('MaterialService', () => {
  const svc = new MaterialService();
  test('requires a user', async () => {
    db.setUser(null);
    expect(await svc.list()).toEqual({ ok: false, error: 'Niet ingelogd' });
    expect(await svc.get('x')).toMatchObject({ ok: false });
    expect(await svc.save({ name: 'x' })).toMatchObject({ ok: false });
    expect(await svc.delete('x')).toMatchObject({ ok: false });
    expect(await svc.restore({} as any)).toMatchObject({ ok: false });
    expect(await svc.makeDilution('x', 10)).toMatchObject({ ok: false });
    expect(await svc.importCsv('a')).toMatchObject({ ok: false });
    expect(await svc.loadStarterAllergens()).toMatchObject({ ok: false });
    expect(await svc.applyIfraStandards([], false)).toMatchObject({ ok: false });
  });
  test('non-Error throws become a generic message', async () => {
    db.auth.getUser.mockImplementation(async () => { throw 'boom'; });
    for (const r of [await svc.list(), await svc.get('x'), await svc.save({}), await svc.delete('x'), await svc.restore({} as any), await svc.makeDilution('x', 1), await svc.importCsv(''), await svc.loadStarterAllergens(), await svc.applyIfraStandards([], true)])
      expect(r).toEqual({ ok: false, error: 'onbekende fout' });
  });
  test('list and get', async () => {
    db.on('materials', 'select', { data: null }, { error: { message: 'bad' } }, { data: { id: 'a' } }, { error: { message: 'nope' } }, { data: null });
    expect(await svc.list()).toEqual({ ok: true, data: [] });
    expect(await svc.list()).toEqual({ ok: false, error: 'bad' });
    expect(await svc.get('a')).toEqual({ ok: true, data: { id: 'a' } });
    expect(await svc.get('a')).toEqual({ ok: false, error: 'nope' });
    expect(await svc.get('a')).toEqual({ ok: true, data: null });
  });
  test('save validates, inserts and updates', async () => {
    expect(await svc.save({ name: '' })).toMatchObject({ ok: false, field: 'name' });
    db.on('materials', 'insert', { data: { id: 'n' } }, { error: { message: 'ins' } });
    db.on('materials', 'update', { data: { id: 'u' } }, { error: { message: 'upd' } });
    expect(await svc.save({ name: 'A' })).toEqual({ ok: true, data: { id: 'n' } });
    expect(db.find('materials', 'insert')[0].payload).toMatchObject({ name: 'A', dilution_pct: 100, is_solvent: false });
    expect(await svc.save({ name: 'A' })).toEqual({ ok: false, error: 'ins' });
    expect(await svc.save({ id: 'u', name: 'B' })).toEqual({ ok: true, data: { id: 'u' } });
    expect(await svc.save({ id: 'u', name: 'B' })).toEqual({ ok: false, error: 'upd' });
  });
  test('delete reports in-use materials', async () => {
    db.on('materials', 'delete', { error: null }, { error: { code: '23503', message: 'fk' } }, { error: { message: 'x' } });
    expect(await svc.delete('a')).toEqual({ ok: true, data: { inUse: false } });
    expect(await svc.delete('a')).toEqual({ ok: true, data: { inUse: true } });
    expect(await svc.delete('a')).toEqual({ ok: false, error: 'x' });
  });
  test('restore', async () => {
    db.on('materials', 'insert', { error: null }, { error: { message: 'r' } });
    expect(await svc.restore({ id: 'a' } as any)).toEqual({ ok: true, data: null });
    expect(await svc.restore({ id: 'a' } as any)).toEqual({ ok: false, error: 'r' });
  });
  test('makeDilution', async () => {
    expect(await svc.makeDilution('a', 0)).toMatchObject({ ok: false });
    expect(await svc.makeDilution('a', 100)).toMatchObject({ ok: false });
    db.on('materials', 'select', { error: { message: 'x' } }, { data: null }, { data: { id: 'a', parent_id: 'p' } }, { data: { id: U, name: 'Amb', solvent: null, supplier_name: 'S' } }, { data: { id: U, name: 'Amb', solvent: 'DPG' } });
    expect(await svc.makeDilution('a', 10)).toEqual({ ok: false, error: 'Grondstof niet gevonden' });
    expect(await svc.makeDilution('a', 10)).toEqual({ ok: false, error: 'Grondstof niet gevonden' });
    expect(await svc.makeDilution('a', 10)).toMatchObject({ ok: false, error: expect.stringContaining('verdunning') });
    db.on('materials', 'insert', { data: { name: 'Amb 10% in ethanol' } }, { error: { message: 'dup' } });
    expect(await svc.makeDilution('a', 10)).toEqual({ ok: true, data: { name: 'Amb 10% in ethanol' } });
    expect(db.find('materials', 'insert')[0].payload).toMatchObject({ parent_id: U, solvent: 'ethanol', dilution_pct: 10, supplier_name: 'S' });
    expect(await svc.makeDilution('a', 10)).toEqual({ ok: false, error: 'dup' });
  });
  test('importCsv', async () => {
    expect(await svc.importCsv('')).toMatchObject({ ok: false });
    const csv = 'name,cas\n' + Array.from({ length: 250 }, (_, i) => `Mat ${i},${i}`).join('\n');
    db.on('materials', 'insert', { error: null });
    const r = await svc.importCsv(csv);
    expect(r).toMatchObject({ ok: true, data: { imported: 250 } });
    expect(db.find('materials', 'insert')).toHaveLength(2);
    db.reset();
    db.on('materials', 'insert', { error: { message: 'boom' } });
    expect(await svc.importCsv(csv)).toEqual({ ok: false, error: 'boom' });
  });
  test('loadStarterAllergens', async () => {
    const r = await svc.loadStarterAllergens();
    expect(r.ok && r.data.count).toBeGreaterThan(10);
    expect(db.find('allergen_refs', 'upsert')[0].options).toEqual({ onConflict: 'user_id, cas' });
  });
  test('applyIfraStandards matches by CAS and name, marks unknowns', async () => {
    db.on('materials', 'select', { data: [
      { id: '1', name: 'Lim', cas: '5989-27-5', ifra: null, ifra_amendment: null },
      { id: '2', name: 'Coumarin', cas: '', ifra: { '4': 9 }, ifra_amendment: '50' },
      { id: '3', name: 'Water', cas: '7732-18-5', ifra: null, ifra_amendment: null },
      { id: '4', name: 'Old', cas: '1-1-1', ifra: null, ifra_amendment: 'none' },
      { id: '5', name: 'NoCas', cas: null, ifra: null, ifra_amendment: null },
      { id: '6', name: 'Empty', cas: '2-2-2', ifra: null, ifra_amendment: null },
      { id: '7', name: 'Err', cas: '3-3-3', ifra: null, ifra_amendment: null },
      { id: '8', name: 'Err2', cas: '5989-27-5', ifra: null, ifra_amendment: null },
      { id: '9', name: null, cas: '4-4-4', ifra: { '4': 1 }, ifra_amendment: null },
    ] });
    db.on('materials', 'update', { error: null }, { error: null }, { error: null }, { error: null }, { error: { message: 'x' } }, { error: { message: 'x' } });
    const rows: { cas: string; name?: string; amendment?: string; limits: Record<string, number> }[] = [
      { cas: '5989-27-5 ', amendment: '51', limits: { '4': 2 } },
      { cas: '91-64-5', name: 'coumarin', limits: { '4': 1.6, '5A': 0.5 } },
      { cas: '2-2-2', limits: {} },
      { cas: '9-9-9', limits: { '4': 1 } },
    ];
    const r = await svc.applyIfraStandards(rows, false);
    expect(r).toEqual({ ok: true, data: { matched: 2, none: 2 } });
    const ups = db.find('materials', 'update');
    expect(ups[0].payload).toEqual({ ifra: { '4': 2 }, ifra_amendment: '51' });
    expect(ups[1].payload).toEqual({ ifra: { '4': 9, '5A': 0.5 }, ifra_amendment: '50' });
    expect(ups[2].payload).toEqual({ ifra_amendment: 'none' });
    db.reset();
    db.on('materials', 'select', { data: [{ id: '2', name: 'Coumarin', cas: '', ifra: { '4': 9 }, ifra_amendment: null }] });
    await svc.applyIfraStandards([{ cas: '91-64-5', name: 'Coumarin', limits: { '4': 1.6 } }], true);
    expect(db.find('materials', 'update')[0].payload).toEqual({ ifra: { '4': 1.6 }, ifra_amendment: null });
    db.reset();
    expect(await svc.applyIfraStandards([], true)).toEqual({ ok: true, data: { matched: 0, none: 0 } });
    expect(materialService).toBeInstanceOf(MaterialService);
  });
});

describe('middleware', () => {
  let user: any;
  let setAllArgs: any;
  beforeEach(() => {
    user = null;
    setAllArgs = null;
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'k');
    h.ssr = (_u: string, _k: string, opts: any) => ({
      auth: { getUser: async () => { opts.cookies.getAll(); if (setAllArgs) opts.cookies.setAll(setAllArgs); return { data: { user } }; } },
    });
  });
  afterEach(() => vi.unstubAllEnvs());
  const req = (path: string) => new NextRequest(new URL(path, 'https://app.test'), { headers: { host: 'app.test' } });

  test('passes through without env', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const res = await updateSession(req('/app'));
    expect(res.headers.get('location')).toBeNull();
  });
  test('sends logged-out users to login with next', async () => {
    const res = await middleware(req('/app/materials?x=1'));
    expect(res.headers.get('location')).toBe('https://app.test/login?next=%2Fapp%2Fmaterials%3Fx%3D1');
  });
  test('sends logged-in users away from auth pages, keeping refreshed cookies', async () => {
    user = { id: 'u' };
    setAllArgs = [{ name: 'sb', value: 'v', options: { path: '/' } }];
    const res = await updateSession(req('/login'));
    expect(res.headers.get('location')).toBe('https://app.test/app');
    expect(res.cookies.get('sb')?.value).toBe('v');
  });
  test('lets other pages through', async () => {
    user = { id: 'u' };
    expect((await updateSession(req('/app'))).headers.get('location')).toBeNull();
    user = null;
    expect((await updateSession(req('/privacy'))).headers.get('location')).toBeNull();
    expect(config.matcher[0]).toContain('_next/static');
  });
});
