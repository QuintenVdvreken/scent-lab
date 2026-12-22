import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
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
const ext = vi.hoisted(() => ({ deleteUser: vi.fn(), adminArgs: [] as unknown[], createBatch: vi.fn(), saveWeights: vi.fn(), hasTags: true }));
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => { ext.adminArgs = a; return { auth: { admin: { deleteUser: ext.deleteUser } } }; } }));
vi.mock('@/app/actions/batches', () => ({ createBatch: (...a: unknown[]) => ext.createBatch(...a), saveWeights: (...a: unknown[]) => ext.saveWeights(...a) }));
vi.mock('@/lib/materials/tags', async (orig) => ({ ...(await orig<typeof import('@/lib/materials/tags')>()), materialsHaveTags: async () => ext.hasTags }));

import {
  deleteAccount, importLegacy, markAiNoticeSeen, renameTag, saveBatchWorkflow, saveBoardQuestions, saveDashboard, saveFamilies,
  saveSettings, setLocale, turnOffLumenFromNotice, updatePassword,
} from '@/app/actions/prefs';
import { dipRound, pickWinner, saveMoment, startRound, weighRound } from '@/app/actions/rounds';
import { getT } from '@/lib/utils/i18n';

let db: Db;
const UUID = '00000000-0000-4000-8000-000000000001';
const UUID2 = '00000000-0000-4000-8000-000000000002';
const redirectOf = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as RedirectError | null)?.url;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.cookies = cookieJar({ locale: 'en' });
  h.revalidated = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
void RedirectError; void redirectOf; void UUID2; void expect; void describe; void test;

const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
let t: (k: any) => string;
beforeEach(async () => { t = (await getT()).t; ext.deleteUser.mockReset(); ext.createBatch.mockReset(); ext.saveWeights.mockReset(); ext.hasTags = true; });

describe('setLocale', () => {
  test('sets the cookie and the profile', async () => {
    await setLocale(fd({ locale: 'nl' }));
    expect(h.cookies.sets.at(-1)).toMatchObject({ name: 'locale', value: 'nl' });
    expect(db.find('profiles', 'update')[0].payload).toEqual({ locale: 'nl' });
    db.setUser(null);
    await setLocale(fd({ locale: 'xx' }));
    expect(h.cookies.sets.at(-1)).toMatchObject({ value: 'en' });
    expect(db.find('profiles', 'update')).toHaveLength(1);
    db.auth.getUser.mockRejectedValueOnce(new Error('no session'));
    await setLocale(fd({}));
    expect(h.revalidated).toContainEqual(['/', 'layout']);
  });
});

describe('saveSettings', () => {
  const base = { locale: 'en', theme: 'dark', weigh_mode: 'g3', currency: 'usd', ifra_category: '4', solvent: 'Ethanol', drops_per_ml: '20', ml_per_spray: '0.1', low_stock_g: '5', batch_format: 'B-{NN}' };
  test('signed out and invalid', async () => {
    expect(await saveSettings({}, fd({ ...base, batch_format: 'none' }))).toEqual({ error: t('errSettings') });
    db.setUser(null);
    expect(await redirectOf(saveSettings({}, fd(base)))).toBe('/login');
  });
  test('saves the profile, layout, cookies and experience', async () => {
    db.on('profiles', 'select', { data: { layout: { keep: 1 } } });
    db.on('profiles', 'update', { error: null });
    const r = await saveSettings({}, fd({ ...base, mixlab: 'on', module_collection: 'on', ai_model: 'gemini:gemini-2.5-flash', ai_enabled: 'on', experience: 'pro', board_0_key: 'planned', board_0_label: 'Plan', board_1_key: 'weighed' }));
    expect(r).toEqual({ info: t('saved') });
    const row = db.find('profiles', 'update')[0].payload as any;
    expect(row).toMatchObject({ currency: 'USD', ai_enabled: true, ai_voice: false });
    expect(row.layout).toMatchObject({ keep: 1, mixlab: true, app_modules: { nose: false, collection: true, mixlab: true }, ai_model: 'gemini:gemini-2.5-flash' });
    expect(row.layout.board).toBeDefined();
    expect(db.auth.updateUser).toHaveBeenCalledWith({ data: { experience: 'pro' } });
    expect(h.cookies.sets.map((c: any) => c.name)).toEqual(['locale', 'theme', 'accent', 'density', 'look', 'glass']);
  });
  test('minimal form and a failed update', async () => {
    db.on('profiles', 'select', { data: null });
    db.on('profiles', 'update', { error: null }, { error: { message: 'x' } });
    expect(await saveSettings({}, fd({ ...base, ai_model: 'nope' }))).toEqual({ info: t('saved') });
    const row = db.find('profiles', 'update')[0].payload as any;
    expect(row.layout).not.toHaveProperty('ai_model');
    expect(row.layout).not.toHaveProperty('board');
    expect(db.auth.updateUser).not.toHaveBeenCalled();
    expect(await saveSettings({}, fd(base))).toEqual({ error: t('errSettings') });
  });
});

describe('workflow, password, layout lists', () => {
  test('batch workflow', async () => {
    expect(await saveBatchWorkflow({ stages: [], modules: {} } as any)).toEqual({ ok: false });
    db.on('profiles', 'select', { data: { layout: { a: 1 } } }, { data: null });
    db.on('profiles', 'update', { error: null }, { error: { message: 'x' } });
    expect(await saveBatchWorkflow({ stages: [{ key: 'planned' }], modules: {} })).toEqual({ ok: true });
    expect((db.find('profiles', 'update')[0].payload as any).layout).toMatchObject({ a: 1, board: expect.any(Array), batch_modules: expect.any(Object) });
    expect(await saveBatchWorkflow({ stages: [{ key: 'planned' }], modules: {} })).toEqual({ ok: false });
  });
  test('password', async () => {
    expect(await updatePassword({}, fd({ password: 'x' }))).toEqual({ error: t('errPassword') });
    expect(await updatePassword({}, fd({ password: 'longenough' }))).toEqual({ info: t('passwordDone') });
    db.auth.updateUser.mockResolvedValueOnce({ data: {}, error: { message: 'x' } } as any);
    expect(await updatePassword({}, fd({ password: 'longenough' }))).toEqual({ error: t('errGeneric') });
  });
  test('questions, families, dashboard, notice', async () => {
    db.on('profiles', 'select', { data: { layout: { x: 1 } } }, { data: null });
    db.on('profiles', 'update', { error: null });
    expect(await saveBoardQuestions({ hidden: ['nope'] } as any)).toEqual({ ok: false });
    expect(await saveBoardQuestions({ hidden: ['goal'], custom: [{ id: 'c1', label: 'L', question: 'Q?' }] })).toEqual({ ok: true });
    expect((db.find('profiles', 'update')[0].payload as any).layout).toMatchObject({ x: 1, questions: expect.any(Object) });
    expect(await saveFamilies([{ label: 'L', color: 'red' }])).toEqual({ ok: false });
    expect(await saveFamilies([{ label: 'Tea', color: '#112233' }])).toEqual({ ok: true });
    expect(await saveDashboard([{ key: 'nope' }] as any)).toEqual({ ok: false });
    expect(await saveDashboard([{ key: 'kpis', col: 'top', hidden: false }])).toEqual({ ok: true });
    expect(await markAiNoticeSeen()).toEqual({ ok: true });
    db.on('profiles', 'update', { error: { message: 'x' } });
    expect(await markAiNoticeSeen()).toEqual({ ok: false });
  });
  test('turn off Lumen from the notice', async () => {
    db.on('profiles', 'select', { data: { layout: { y: 2 } } }, { data: null });
    db.on('profiles', 'update', { error: null }, { error: { message: 'x' } });
    expect(await turnOffLumenFromNotice()).toEqual({ ok: true });
    expect(db.find('profiles', 'update')[0].payload).toEqual({ ai_enabled: false, layout: { y: 2, ai_notice_v2: true } });
    expect(await turnOffLumenFromNotice()).toEqual({ ok: false });
  });
});

describe('renameTag', () => {
  test('guards', async () => {
    expect(await renameTag(' ', 'x')).toEqual({ ok: false, changed: 0 });
    ext.hasTags = false;
    expect(await renameTag('a', 'b')).toEqual({ ok: false, changed: 0 });
    ext.hasTags = true;
    db.on('materials', 'select', { data: null, error: { message: 'x' } });
    expect(await renameTag('a', 'b')).toEqual({ ok: false, changed: 0 });
  });
  test('renames and removes', async () => {
    db.on('materials', 'select', { data: [{ id: '1', tags: ['A', 'keep'] }, { id: '2', tags: null }] }, { data: null });
    db.on('materials', 'update', { error: null }, { error: { message: 'x' } });
    expect(await renameTag('a', 'B')).toEqual({ ok: true, changed: 1 });
    expect(db.find('materials', 'update').map((q) => q.payload)).toEqual([{ tags: ['B', 'keep'] }, { tags: [] }]);
    expect(await renameTag('a', ' ')).toEqual({ ok: true, changed: 0 });
    db.on('materials', 'select', { data: [{ id: '1', tags: ['a', 'b'] }] });
    db.on('materials', 'update', { error: null });
    await renameTag('a', '');
    expect(db.find('materials', 'update').at(-1)!.payload).toEqual({ tags: ['b'] });
  });
});

describe('legacy import', () => {
  const legacy = { p: [{ id: 'x', name: 'P', v: [9, -1, 2, 3, 4, 5], proj: 9, lon: 0 }, { id: 'y', name: 'Q', house: 'H', color: '#000', tester: 1, v: [1, 1, 1, 1, 1, 1], proj: 3, lon: 3, pyr: { top: ['a'], heart: [], base: [] }, pyrSrc: 'ai', chk: true }], log: [{ name: 'M', mix: { x: 2, gone: 1 }, dom: 'x' }, { name: 'N', mix: {} }] };
  test('bad input', async () => {
    expect(await importLegacy({}, fd({ json: '' }))).toEqual({ error: t('errImport') });
    expect(await importLegacy({}, fd({ json: 'x'.repeat(1_000_001) }))).toEqual({ error: t('errImport') });
    expect(await importLegacy({}, fd({ json: '{bad' }))).toEqual({ error: t('errImport') });
    expect(await importLegacy({}, fd({}))).toEqual({ error: t('errImport') });
  });
  test('existing collection blocks the import', async () => {
    db.on('perfumes', 'select', { data: null, count: 3 });
    expect(await importLegacy({}, fd({ json: JSON.stringify(legacy) }))).toEqual({ error: t('errImportExists') });
  });
  test('imports perfumes and mixes', async () => {
    db.on('perfumes', 'select', { data: null, count: 0 });
    db.on('perfumes', 'insert', { error: null }, { error: { message: 'x' } });
    const r = await importLegacy({}, fd({ json: JSON.stringify(legacy) }));
    expect(r).toEqual({ info: t('importDone').replace('{n}', '2') });
    const rows = db.find('perfumes', 'insert')[0].payload as any[];
    expect(rows[0]).toMatchObject({ house: '', color: '#62E0F0', is_tester: false, profile: [5, 0, 2, 3, 4, 5], projection: 5, longevity: 1, pyramid: null, pyramid_src: null, note_check: false });
    expect(rows[1]).toMatchObject({ house: 'H', is_tester: true, pyramid_src: 'ai', note_check: true });
    const mixes = db.find('mixes', 'insert')[0].payload as any[];
    expect(mixes[0]).toEqual({ name: 'M', dominant: 'x', items: [{ perfume_id: rows[0].id, sprays: 2 }] });
    expect(mixes[1].dominant).toBeNull();
    expect(await importLegacy({}, fd({ json: JSON.stringify(legacy) }))).toEqual({ error: t('errImport') });
  });
  test('an empty export', async () => {
    db.on('perfumes', 'select', { data: null, count: null });
    expect(await importLegacy({}, fd({ json: JSON.stringify({ p: [] }) }))).toEqual({ info: t('importDone').replace('{n}', '0') });
    expect(db.find('perfumes', 'insert')).toHaveLength(0);
    expect(db.find('mixes', 'insert')).toHaveLength(0);
  });
});

describe('deleteAccount', () => {
  test('confirmation word, config and errors', async () => {
    expect(await deleteAccount({}, fd({ confirm: 'nope' }))).toEqual({ error: t('errDelete') });
    expect(await deleteAccount({}, fd({}))).toEqual({ error: t('errDelete') });
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(await deleteAccount({}, fd({ confirm: t('deleteWord') }))).toEqual({ error: t('errGeneric') });
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service');
    ext.deleteUser.mockResolvedValueOnce({ error: { message: 'x' } });
    expect(await deleteAccount({}, fd({ confirm: t('deleteWord') }))).toEqual({ error: t('errGeneric') });
    ext.deleteUser.mockResolvedValueOnce({ error: null });
    expect(await redirectOf(deleteAccount({}, fd({ confirm: ` ${t('deleteWord')} ` })))).toBe('/');
    expect(ext.deleteUser).toHaveBeenLastCalledWith('user-1');
    expect(ext.adminArgs.slice(0, 2)).toEqual(['https://sb', 'service']);
    expect(db.auth.signOut).toHaveBeenCalled();
  });
});

describe('trial rounds', () => {
  const M1 = '00000000-0000-4000-8000-0000000000a1';
  const M2 = '00000000-0000-4000-8000-0000000000a2';
  const M3 = '00000000-0000-4000-8000-0000000000a3';
  const changes = [{ kind: 'scale', material_id: M1, factor: 1.25 }, { kind: 'add', material_id: M3, grams: 0.5 }] as any;

  test('start: validation and missing data', async () => {
    expect(await startRound('bad', changes, 5, true)).toEqual({ ok: false, detail: 'invalid' });
    expect(await startRound(UUID, [], 5, true)).toEqual({ ok: false, detail: 'invalid' });
    expect(await startRound(UUID, changes, 0.1, true)).toEqual({ ok: false, detail: 'invalid' });
    db.on('formula_versions', 'select', { data: null }, { data: { id: UUID, formula_id: 'f', version: 3, ifra_category: '4' } });
    expect(await startRound(UUID, changes, 5, true)).toEqual({ ok: false, detail: 'version' });
    db.on('formula_items', 'select', { data: null });
    expect(await startRound(UUID, changes, 5, true)).toEqual({ ok: false, detail: 'empty' });
  });

  const setupRound = () => {
    db.on('formula_versions', 'select', { data: { id: UUID, formula_id: 'f', version: 3, ifra_category: '4' } });
    db.on('formula_items', 'select', { data: [{ material_id: M1, grams: 2, position: 0, flag: null }, { material_id: M2, grams: 1, position: 1, flag: 'strong' }] });
    db.on('materials', 'select', { data: [{ id: M1, name: 'Iso', note_position: 'base' }] });
  };

  test.each([true, false])('start: clones, writes items and makes three batches (nl=%s)', async (nl) => {
    setupRound();
    db.on('rpc:clone_formula_version', 'rpc', { data: 'vB', error: null }, { data: 'vC', error: null });
    db.on('rpc:replace_formula_items', 'rpc', { error: null });
    ext.createBatch.mockResolvedValue({ ok: true });
    const r = await startRound(UUID, changes, 5, nl);
    expect(r.ok).toBe(true);
    const calls = db.find('rpc:replace_formula_items');
    expect((calls[0].payload as any).p_notes).toContain(nl ? 'Variant B van de proefronde op versie 3' : 'Variant B of the trial round on version 3');
    expect((calls[1].payload as any).p_items.find((i: any) => i.material_id === M3)).toMatchObject({ flag: '' });
    expect(ext.createBatch.mock.calls.map((c) => [c[0], c[4].round.mod])).toEqual([[UUID, 'A'], ['vB', 'B'], ['vC', 'C']]);
  });

  test('start: clone, item and batch errors', async () => {
    setupRound();
    db.on('rpc:clone_formula_version', 'rpc', { data: null, error: { message: 'x' } });
    expect(await startRound(UUID, changes.slice(0, 1), 5, true)).toEqual({ ok: false, detail: 'clone' });
    db.on('rpc:clone_formula_version', 'rpc', { data: 'vB', error: null });
    db.on('rpc:replace_formula_items', 'rpc', { error: { message: 'x' } });
    expect(await startRound(UUID, changes.slice(0, 1), 5, true)).toEqual({ ok: false, detail: 'items' });
    db.on('rpc:replace_formula_items', 'rpc', { error: null });
    ext.createBatch.mockResolvedValue({ ok: false, reason: 'stock' });
    expect(await startRound(UUID, [{ kind: 'tier', tier: 'top', factor: 2 }], 5, true)).toEqual({ ok: false, detail: 'stock' });
  });

  test('start: unknown materials get a placeholder name', async () => {
    db.on('formula_versions', 'select', { data: { id: UUID, formula_id: 'f', version: 1, ifra_category: '4' } });
    db.on('formula_items', 'select', { data: [{ material_id: M1, grams: 2, position: 0, flag: null }] });
    db.on('materials', 'select', { data: null });
    db.on('rpc:clone_formula_version', 'rpc', { data: 'vB', error: null });
    db.on('rpc:replace_formula_items', 'rpc', { error: null });
    ext.createBatch.mockResolvedValue({ ok: true });
    await startRound(UUID, [{ kind: 'remove', material_id: M1 }], 5, false);
    expect((db.find('rpc:replace_formula_items')[0].payload as any).p_notes).toContain('?');
  });

  const R = '00000000-0000-4000-8000-0000000000r1'.replace('r1', 'b1');
  const B1 = '00000000-0000-4000-8000-0000000000c1';
  const B2 = '00000000-0000-4000-8000-0000000000c2';
  const B3 = '00000000-0000-4000-8000-0000000000c3';
  const round = (mod: string, change = '') => ({ round: { id: R, mod, change, started_at: 'x' }, kept: 1 });
  const batchRows = () => [
    { id: B2, status: 'trial', snapshot: round('B', 'Iso +25%'), formula_version_id: 'vB' },
    { id: B1, status: 'trial', snapshot: round('A'), formula_version_id: 'vA' },
    { id: B3, status: 'rejected', snapshot: round('C'), formula_version_id: null },
    { id: 'other', status: 'trial', snapshot: { round: { id: 'else', mod: 'A' } }, formula_version_id: 'v' },
  ];

  test('weigh', async () => {
    expect(await weighRound('bad', [])).toEqual({ ok: false });
    db.on('batches', 'select', { data: batchRows() });
    expect(await weighRound(R, ['00000000-0000-4000-8000-000000000099'])).toEqual({ ok: false });
    db.on('batch_items', 'select', { data: [{ id: 1, planned_g: 2, actual_g: null }, { id: 2, planned_g: 1, actual_g: 0.9 }] }, { data: null });
    ext.saveWeights.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    expect(await weighRound(R, [B1, B2])).toEqual({ ok: false });
    expect(ext.saveWeights.mock.calls[0]).toEqual([B1, { items: [{ id: '1', actual_g: 2, lot_code: '' }, { id: '2', actual_g: 0.9, lot_code: '' }] }]);
    ext.saveWeights.mockResolvedValue({ ok: true });
    expect(await weighRound(R, [B1])).toEqual({ ok: true });
  });

  test('variants from a mixed batch are poured one by one, not weighed at once', async () => {
    db.on('batches', 'select', { data: batchRows().map((row) => ({ ...row, snapshot: { round: { ...(row.snapshot as any).round, split: true } } })) });
    expect(await weighRound(R, [B1])).toEqual({ ok: false });
    expect(ext.saveWeights).not.toHaveBeenCalled();
  });

  test('dip', async () => {
    expect(await dipRound('bad')).toEqual({ ok: false });
    db.setUser(null);
    expect(await redirectOf(dipRound(R))).toBe('/login');
    db.setUser({ id: 'user-1' } as any);
    db.on('batches', 'select', { data: null }, { data: batchRows() });
    expect(await dipRound(R)).toEqual({ ok: true });
    db.on('batches', 'update', { error: null }, { error: { message: 'x' } });
    expect(await dipRound(R)).toEqual({ ok: false });
    expect((db.find('batches', 'update')[0].payload as any).snapshot).toMatchObject({ kept: 1, round: { mod: 'A', dipped_at: expect.any(String) } });
  });

  test('moments', async () => {
    expect(await saveMoment('bad', { minutes: 0, strips: [], favourite: null })).toEqual({ ok: false });
    db.on('batches', 'select', { data: batchRows() });
    expect(await saveMoment(R, { minutes: 5, strips: [{ batchId: UUID, intensity: 3, notes: '' }], favourite: null })).toEqual({ ok: false });
    db.on('evaluations', 'insert', { error: null });
    expect(await saveMoment(R, { minutes: 5, strips: [
      { batchId: B1, intensity: null, notes: '' },
      { batchId: B2, intensity: 4, notes: 'nice' },
      { batchId: B3, intensity: null, notes: '' },
    ], favourite: B3 })).toEqual({ ok: true });
    expect(db.find('evaluations', 'insert').map((q) => (q.payload as any).notes)).toEqual(['nice', '♥']);
    db.on('evaluations', 'insert', { error: { message: 'x' } });
    expect(await saveMoment(R, { minutes: 5, strips: [{ batchId: B2, intensity: 2, notes: '' }], favourite: null })).toEqual({ ok: false });
    expect((db.find('evaluations', 'insert').at(-1)!.payload as any).notes).toBeNull();
  });

  test.each([true, false])('pick a winner (nl=%s)', async (nl) => {
    expect(await pickWinner('bad', B1, nl)).toEqual({ ok: false });
    db.on('batches', 'select', { data: batchRows() });
    expect(await pickWinner(R, B3, nl)).toEqual({ ok: false });
    const ver = (own: unknown, top: unknown, cloned?: unknown) => (q: { chain: unknown[][] }) =>
      q.chain.some((c) => c[0] === 'order') ? { data: top } : q.chain.some((c) => c[2] === 'win') ? { data: cloned } : { data: own };
    expect(await pickWinner(R, B1, nl)).toEqual({ ok: false });
    /* A newer version exists: the winner is copied to the top. */
    db.on('formula_versions', 'select', ver({ formula_id: 'f', version: 2 }, { version: 3 }, { formula_id: 'f', version: 4 }) as any);
    db.on('rpc:clone_formula_version', 'rpc', { data: null, error: null }, { data: 'win', error: null });
    expect(await pickWinner(R, B1, nl)).toEqual({ ok: false });
    expect(await pickWinner(R, B1, nl)).toEqual({ ok: true, formulaId: 'f', version: 4 });
    expect((db.find('formula_versions', 'update')[0].payload as any).notes).toBe(nl ? 'Winnaar van de proefronde: A, de formule zoals ze was.' : 'Winner of the trial round: A, the formula as it was.');
    expect(db.find('batches', 'update').filter((q) => (q.payload as any).status === 'rejected')).toHaveLength(1);
    /* The copy cannot be read back: the original version is reported. */
    db.on('formula_versions', 'select', ver({ formula_id: 'f', version: 2 }, { version: 3 }, null) as any);
    expect(await pickWinner(R, B2, nl)).toEqual({ ok: true, formulaId: 'f', version: 2 });
    expect((db.find('formula_versions', 'update')[1].payload as any).notes).toContain('Iso +25%');
    /* Already the newest version: no copy. */
    const copies = db.find('rpc:clone_formula_version').length;
    db.on('formula_versions', 'select', ver({ formula_id: 'f', version: 5 }, null) as any);
    expect(await pickWinner(R, B2, nl)).toEqual({ ok: true, formulaId: 'f', version: 5 });
    expect(db.find('rpc:clone_formula_version')).toHaveLength(copies);
    /* Variants from one mixed batch: a pick is only a mark, the others go on. */
    const rejected = () => db.find('batches', 'update').filter((q) => (q.payload as any).status === 'rejected').length;
    const before = rejected();
    db.on('batches', 'select', { data: batchRows().map((row: any) => ({ ...row, snapshot: { ...row.snapshot, round: { ...row.snapshot.round, split: true } } })) });
    expect(await pickWinner(R, B2, nl)).toMatchObject({ ok: true });
    expect(rejected()).toBe(before);
  });
});
