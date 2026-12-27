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
const m = vi.hoisted(() => ({ hasTags: true }));
vi.mock('@/lib/materials/tags', async (orig) => ({ ...(await orig<typeof import('@/lib/materials/tags')>()), materialsHaveTags: async () => m.hasTags }));

import {
  addLot, createFormula, deleteLot, ensureAlcohol, labVersionState, newVersion, patchMaterialMeta, removeBoardImage, saveBoard,
  saveIdeaBoard, saveIdeaSettings, saveScentIdeas, saveUserAccords, saveVersion, saveVersionNotes, setFormulaStatus,
  signBoardImages, uploadBoardImage,
} from '@/app/actions/formulas';
import { getT } from '@/lib/utils/i18n';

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
  t = (await getT()).t;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('createFormula', () => {
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(createFormula({}, fd({ name: 'x' })))).toBe('/login');
  });

  test('validation', async () => {
    expect(await createFormula({}, fd({}))).toEqual({ errors: { name: t('kIdeaEmpty') } });
    expect(await createFormula({}, fd({ code: 'x', name: 'Rose' }))).toEqual({ errors: { code: t('errFCode') } });
  });

  test('auto code from the name, profile defaults, inspiration', async () => {
    db.on('profiles', 'select', { data: { ifra_category: '5A', solvent: 'eth' } });
    db.on('formulas', 'insert', { data: { id: 'f1' } });
    expect(await redirectOf(createFormula({}, fd({ scent: 'Rosé noir', inspiration: ' sea ' })))).toBe('/app/atelier/f1');
    expect(db.find('formulas', 'insert')[0].payload).toEqual({ code: 'ROSEN', name: 'Rosé noir' });
    expect(db.find('formula_versions', 'insert')[0].payload).toEqual({ formula_id: 'f1', version: 1, ifra_category: '5A', solvent: 'eth', notes: 'sea' });
  });

  test('auto code retries on collisions, defaults without profile', async () => {
    db.on('formulas', 'insert', { error: { code: '23505' } }, { data: { id: 'f2' } });
    expect(await redirectOf(createFormula({}, fd({ name: '!!' })))).toBe('/app/atelier/f2');
    expect(db.find('formulas', 'insert').map((q) => (q.payload as any).code)).toEqual(['FORM', 'FORM2']);
    expect(db.find('formula_versions', 'insert')[0].payload).toMatchObject({ ifra_category: '4', solvent: null, notes: null });
  });

  test('own code collision is an error; running out of codes; db errors', async () => {
    db.on('formulas', 'insert', { error: { code: '23505' } });
    expect(await createFormula({}, fd({ code: 'ab', name: 'Rose' }))).toEqual({ errors: { code: t('errFExists') } });
    expect(await createFormula({}, fd({ name: 'Rose' }))).toEqual({ errors: { code: t('errFExists') } });
    expect(db.find('formulas', 'insert')).toHaveLength(9);
    db.on('formulas', 'insert', { error: { code: '1' } }, { data: null }, { data: { id: 'f' } });
    expect(await createFormula({}, fd({ name: 'Rose' }))).toEqual({ error: t('kIdeaError') });
    expect(await createFormula({}, fd({ name: 'Rose' }))).toEqual({ error: t('kIdeaError') });
    db.on('formula_versions', 'insert', { error: { code: '1' } });
    expect(await createFormula({}, fd({ name: 'Rose' }))).toEqual({ error: t('kIdeaError') });
  });

  test('without a name the first words of the text become the name', async () => {
    db.on('formulas', 'insert', { data: { id: 'f3' } });
    expect(await redirectOf(createFormula({}, fd({ inspiration: '\n  Salt on warm skin\nDriftwood' })))).toBe('/app/atelier/f3');
    expect(db.find('formulas', 'insert')[0].payload).toEqual({ code: 'SALTO', name: 'Salt on warm skin' });
    expect(db.find('formula_versions', 'insert')[0].payload).toMatchObject({ notes: 'Salt on warm skin\nDriftwood' });
  });

  test('scents picked by photo start the pyramid, with your own material if you have one', async () => {
    db.on('materials', 'select', { data: [{ id: 'm1', name: 'Rose absolute', note_position: 'heart', family: 'bloemig' }] });
    db.on('formulas', 'insert', { data: { id: 'f5' } }, { data: { id: 'f6' } });
    expect(await redirectOf(createFormula({}, fd({ scents: 'rose,rosemary,bogus' })))).toBe('/app/atelier/f5');
    expect(db.find('formulas', 'insert')[0].payload).toEqual({
      code: 'ROSER',
      name: 'Rose, rosemary',
      scent_ideas: {
        items: [
          { id: expect.any(String), name: 'Rose absolute', position: 'heart', family: 'bloemig' },
          { id: expect.any(String), name: 'Rosemary oil', position: 'top', family: 'aromatisch' },
        ],
      },
    });
    db.on('materials', 'select', { data: null });
    expect(await redirectOf(createFormula({}, fd({ name: 'Garden', scents: 'rosemary' })))).toBe('/app/atelier/f6');
    expect(db.find('formulas', 'insert')[1].payload).toMatchObject({ name: 'Garden', scent_ideas: { items: [{ name: 'Rosemary oil' }] } });
  });

  test('no half idea stays behind when the version fails', async () => {
    db.on('formulas', 'insert', { data: { id: 'f4' } });
    db.on('formula_versions', 'insert', { error: { code: '1' } });
    expect(await createFormula({}, fd({ name: 'Rose' }))).toEqual({ error: t('kIdeaError') });
    expect(db.find('formulas', 'delete')).toHaveLength(1);
  });
});

describe('saveVersion and version state', () => {
  const payload = { notes: 'n', ifra_category: '4', items: [{ material_id: UUID, grams: 1.23456, flag: null }, { material_id: UUID2, grams: 2, flag: 'weak' as const }] };
  test('validation and locks', async () => {
    expect(await saveVersion('bad', payload)).toEqual({ ok: false });
    expect(await saveVersion(UUID, { ...payload, ifra_category: 'zz' })).toEqual({ ok: false });
    db.on('formula_versions', 'select', { data: { locked_at: 'x' } });
    expect(await saveVersion(UUID, payload)).toEqual({ ok: false, locked: true });
  });

  test('saves items and product', async () => {
    db.on('formula_versions', 'select', { error: { code: '42703' } });
    expect(await saveVersion(UUID, payload)).toEqual({ ok: true });
    expect((db.find('rpc:replace_formula_items')[0].payload as any).p_items).toEqual([
      { material_id: UUID, grams: 1.235, flag: '', layer: '', position: 0 }, { material_id: UUID2, grams: 2, flag: 'weak', layer: '', position: 1 },
    ]);
    db.on('formula_versions', 'select', { data: null });
    expect(await saveVersion(UUID, { ...payload, product: { kind: 'spray', pct: 18.04, carrierId: null } })).toEqual({ ok: true });
    expect(db.find('formula_versions', 'update')[0].payload).toEqual({ target_concentrate_pct: 18, product_kind: 'spray', solvent: null });
  });

  test('errors', async () => {
    db.on('rpc:replace_formula_items', 'rpc', { error: { message: 'x' } }, { error: null });
    expect(await saveVersion(UUID, payload)).toEqual({ ok: false });
    db.on('formula_versions', 'update', { error: { message: 'x' } });
    expect(await saveVersion(UUID, { ...payload, product: { kind: 'oil', pct: 20, carrierId: UUID } })).toEqual({ ok: false });
  });

  test('labVersionState', async () => {
    expect(await labVersionState('bad')).toEqual({ lockedAt: null, reason: null });
    db.on('formula_versions', 'select', { data: { locked_at: 'l', locked_reason: 'approved' } }, { data: { locked_at: 'l', locked_reason: 'batch' } }, { data: { locked_at: null, locked_reason: 'weird' } }, { data: null });
    expect(await labVersionState(UUID)).toEqual({ lockedAt: 'l', reason: 'approved' });
    expect(await labVersionState(UUID)).toEqual({ lockedAt: 'l', reason: 'batch' });
    expect(await labVersionState(UUID)).toEqual({ lockedAt: null, reason: null });
    expect(await labVersionState(UUID)).toEqual({ lockedAt: null, reason: null });
  });

  test('newVersion and setFormulaStatus', async () => {
    expect(await newVersion('bad')).toEqual({ ok: false });
    db.on('rpc:clone_formula_version', 'rpc', { error: { message: 'x' } }, { data: null }, { data: 'nv' });
    expect(await newVersion(UUID)).toEqual({ ok: false });
    expect(await newVersion(UUID)).toEqual({ ok: false });
    db.on('formula_versions', 'select', { data: { version: 4 } }, { data: null });
    expect(await newVersion(UUID)).toEqual({ ok: true, id: 'nv', version: 4 });
    expect(await newVersion(UUID)).toEqual({ ok: true, id: 'nv', version: undefined });
    expect(await setFormulaStatus(UUID, 'nope')).toEqual({ ok: false });
    expect(await setFormulaStatus(UUID, 'approved')).toEqual({ ok: true });
    db.on('formulas', 'update', { error: { message: 'x' } });
    expect(await setFormulaStatus(UUID, 'draft')).toEqual({ ok: false });
  });

  test('saveVersionNotes', async () => {
    expect(await saveVersionNotes('bad', 'x')).toEqual({ ok: false });
    expect(await saveVersionNotes(UUID, 'x'.repeat(2100))).toEqual({ ok: true });
    expect((db.find('formula_versions', 'update')[0].payload as any).notes).toHaveLength(2000);
    db.on('formula_versions', 'update', { error: { message: 'x' } });
    expect(await saveVersionNotes(UUID, 'x')).toEqual({ ok: false });
  });
});

describe('ensureAlcohol', () => {
  test('existing alcohol, inserted starter alcohol, errors', async () => {
    db.on('materials', 'select', { data: [{ id: 'j', name: 'Jojoba' }, { id: 'a', name: 'Perfumer alcohol' }] });
    expect(await ensureAlcohol()).toEqual({ ok: true, id: 'a', name: 'Perfumer alcohol' });
    db.on('materials', 'select', { data: null });
    db.on('materials', 'insert', { data: { id: 'n', name: 'Ethanol' } }, { error: { message: 'x' } }, { data: null });
    expect(await ensureAlcohol()).toEqual({ ok: true, id: 'n', name: 'Ethanol' });
    expect((db.find('materials', 'insert')[0].payload as any).cas).toBe('64-17-5');
    expect(await ensureAlcohol()).toEqual({ ok: false });
    expect(await ensureAlcohol()).toEqual({ ok: false });
  });
});

describe('idea board', () => {
  const note = { id: 'n1', text: 'hi', x: 1, y: 2, color: 'sun' as const };
  test('saveBoard', async () => {
    expect(await saveBoard('bad', { notes: [] })).toEqual({ ok: false });
    expect(await saveBoard(UUID, { notes: [{ ...note, color: 'red' as any }] })).toEqual({ ok: false });
    expect(await saveBoard(UUID, { notes: [note] })).toEqual({ ok: true });
    expect(db.find('formulas', 'update')[0].payload).toEqual({ board: { notes: [note] } });
    expect(await saveBoard(UUID, { notes: [{ ...note, img: 'user-1/board/a.jpg' }] })).toEqual({ ok: true });
    expect(await saveBoard(UUID, { notes: [{ ...note, kind: 'link', url: '' }, { ...note, id: 'n2', url: 'https://example.com/' }] })).toEqual({ ok: true });
    expect(await saveBoard(UUID, { notes: [{ ...note, url: 'javascript:alert(1)' }] })).toEqual({ ok: false });
    expect(await saveBoard(UUID, { notes: [], why: { a: 'b' } })).toEqual({ ok: true });
    expect(await saveBoard(UUID, { notes: [], why: Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`k${i}`, 'x'])) })).toEqual({ ok: false });
    expect(await saveBoard(UUID, { notes: [{ ...note, img: 'user-1/journal/a.jpg' }] })).toEqual({ ok: false });
    expect(await saveBoard(UUID, { notes: [{ ...note, img: 'other/board/a.jpg' }] })).toEqual({ ok: false });
    db.setUser(null);
    db.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'user-1' } }, error: null } as any);
    expect(await saveBoard(UUID, { notes: [{ ...note, img: 'user-1/board/a.jpg' }] })).toEqual({ ok: false });
    db.setUser({ id: 'user-1' });
    db.on('formulas', 'update', { error: { message: 'x' } });
    expect(await saveBoard(UUID, {} as any)).toEqual({ ok: false });
  });

  test('uploadBoardImage', async () => {
    const photo = (type = 'image/png', size = 10) => { const f = new FormData(); f.set('photo', new File([new Uint8Array(size)], 'a', { type })); return f; };
    expect(await uploadBoardImage(new FormData())).toEqual({ ok: false });
    expect(await uploadBoardImage(photo('text/plain'))).toEqual({ ok: false });
    expect(await uploadBoardImage(photo('image/png', 6 * 1024 * 1024))).toEqual({ ok: false });
    const ok = await uploadBoardImage(photo());
    expect(ok).toEqual({ ok: true, path: expect.stringMatching(/^user-1\/board\/.+\.png$/), url: expect.stringContaining('https://signed/') });
    db.storage.createSignedUrl.mockResolvedValueOnce({ data: null, error: null } as any);
    expect((await uploadBoardImage(photo())).url).toBeUndefined();
    db.storage.upload.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as any);
    expect(await uploadBoardImage(photo())).toEqual({ ok: false });
    db.setUser(null);
    db.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'user-1' } }, error: null } as any);
    expect(await uploadBoardImage(photo())).toEqual({ ok: false });
  });

  test('signBoardImages', async () => {
    expect(await signBoardImages(['other/x'])).toEqual({});
    expect(await signBoardImages(['user-1/board/a', 'user-1/board/a', 'user-1/board/b'])).toEqual({ 'user-1/board/a': 'https://signed/user-1/board/a', 'user-1/board/b': 'https://signed/user-1/board/b' });
    db.storage.createSignedUrls.mockResolvedValueOnce({ data: [{ path: 'user-1/a', signedUrl: null }, { path: null, signedUrl: 'u' }], error: null } as any);
    expect(await signBoardImages(['user-1/a'])).toEqual({});
    db.storage.createSignedUrls.mockResolvedValueOnce({ data: null, error: null } as any);
    expect(await signBoardImages(['user-1/a'])).toEqual({});
    db.setUser(null);
    db.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'user-1' } }, error: null } as any);
    expect(await signBoardImages(['user-1/a'])).toEqual({});
  });

  test('removeBoardImage', async () => {
    expect(await removeBoardImage('user-1/journal/a')).toEqual({ ok: false });
    expect(await removeBoardImage('other/board/a')).toEqual({ ok: false });
    expect(await removeBoardImage('user-1/board/a')).toEqual({ ok: true });
    db.storage.remove.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as any);
    expect(await removeBoardImage('user-1/board/a')).toEqual({ ok: false });
    db.setUser(null);
    db.auth.getUser.mockResolvedValueOnce({ data: { user: { id: 'user-1' } }, error: null } as any);
    expect(await removeBoardImage('user-1/board/a')).toEqual({ ok: false });
  });

  test('saveIdeaBoard', async () => {
    expect(await saveIdeaBoard('bad', null)).toEqual({ ok: false });
    db.on('formulas', 'select', { data: { board_stages: { inheritWorkflow: false, prefs: { defaultTargetG: 50 } } } }, { data: null });
    expect(await saveIdeaBoard(UUID, null)).toEqual({ ok: true });
    expect((db.find('formulas', 'update')[0].payload as any).board_stages).toMatchObject({ inheritWorkflow: true, stages: null, modules: null, prefs: { defaultTargetG: 50 } });
    expect(await saveIdeaBoard(UUID, [] as any)).toEqual({ ok: false });
    expect(await saveIdeaBoard(UUID, [{ key: 'planned' }, { key: 'planned' }])).toEqual({ ok: false });
    db.on('formulas', 'update', { error: { message: 'x' } });
    expect(await saveIdeaBoard(UUID, [{ key: 'planned', label: ' P ' }, { key: 'weighed', hidden: true }])).toEqual({ ok: false });
    const cfg = (db.find('formulas', 'update')[1].payload as any).board_stages;
    expect(cfg.inheritWorkflow).toBe(false);
    expect(cfg.stages[0]).toMatchObject({ key: 'planned' });
    expect(await saveIdeaBoard(UUID, null)).toEqual({ ok: false });
  });

  test('saveIdeaSettings', async () => {
    const base = { name: ' Rose ', code: 'ro1', status: 'draft' as const, inheritWorkflow: true, stages: [{ key: 'planned' as const }], modules: {}, prefs: {} };
    expect(await saveIdeaSettings('bad', base)).toEqual({ ok: false, reason: 'invalid' });
    expect(await saveIdeaSettings(UUID, { ...base, code: 'x' })).toEqual({ ok: false, reason: 'invalid' });
    expect(await saveIdeaSettings(UUID, base)).toEqual({ ok: true });
    expect(db.find('formulas', 'update')[0].payload).toEqual({
      name: 'Rose', code: 'RO1', status: 'draft',
      board_stages: { inheritWorkflow: true, stages: null, modules: null, prefs: { defaultTargetG: null, targetConcentratePct: null, defaultMaturationDays: null, defaultBottleMl: null, tolerancePct: null } },
    });
    const prefs = { defaultTargetG: 50, targetConcentratePct: 20, defaultMaturationDays: 30, defaultBottleMl: 30, tolerancePct: 2 };
    await saveIdeaSettings(UUID, { ...base, inheritWorkflow: false, modules: { planned: ['weighTable'] }, prefs });
    const cfg = (db.find('formulas', 'update')[1].payload as any).board_stages;
    expect(cfg.prefs).toEqual(prefs);
    expect(cfg.stages[0].key).toBe('planned');
    expect(cfg.modules).toBeTruthy();
    db.on('formulas', 'update', { error: { code: '23505' } }, { error: { code: '1' } });
    expect(await saveIdeaSettings(UUID, base)).toEqual({ ok: false, reason: 'code_taken' });
    expect(await saveIdeaSettings(UUID, base)).toEqual({ ok: false, reason: 'db' });
  });

  test('saveScentIdeas', async () => {
    const items = [{ id: 'a', name: ' Rose ', position: 'heart' as const }];
    expect(await saveScentIdeas('bad', { items })).toEqual({ ok: false });
    expect(await saveScentIdeas(UUID, { items: [{ ...items[0], position: 'x' as any }] })).toEqual({ ok: false });
    expect(await saveScentIdeas(UUID, { items })).toEqual({ ok: true });
    expect(db.find('formulas', 'update')[0].payload).toEqual({ scent_ideas: { items: [{ id: 'a', name: 'Rose', position: 'heart' }] } });
    db.on('formulas', 'update', { error: { message: 'x' } });
    expect(await saveScentIdeas(UUID, { items })).toEqual({ ok: false });
  });
});

describe('lots', () => {
  const lot = { qty_g: 10.12345, lot_code: '', received_on: '2026-01-01', opened_on: null, expires_on: null };
  test('addLot', async () => {
    expect(await addLot('bad', lot)).toEqual({ ok: false });
    expect(await addLot(UUID, { ...lot, qty_g: -1 })).toEqual({ ok: false });
    expect(await addLot(UUID, lot)).toEqual({ ok: true });
    expect(db.find('material_lots', 'insert')[0].payload).toEqual({ material_id: UUID, qty_g: 10.123, lot_code: null, received_on: '2026-01-01', opened_on: null, expires_on: null });
    db.on('material_lots', 'insert', { error: { message: 'x' } });
    expect(await addLot(UUID, { ...lot, lot_code: ' L ' })).toEqual({ ok: false });
    expect((db.find('material_lots', 'insert')[1].payload as any).lot_code).toBe('L');
  });
  test('deleteLot', async () => {
    expect(await deleteLot('bad')).toEqual({ ok: false });
    expect(await deleteLot(UUID)).toEqual({ ok: true });
    db.on('material_lots', 'delete', { error: { message: 'x' } });
    expect(await deleteLot(UUID)).toEqual({ ok: false });
  });
});

describe('saveUserAccords', () => {
  const accords = [{ id: 'a', name: 'Base', items: [{ material_id: UUID, grams: 1 }], created_at: '2026' }];
  test('all paths', async () => {
    expect(await saveUserAccords([{ ...accords[0], items: [] }])).toEqual({ ok: false });
    db.on('profiles', 'select', { data: { layout: { x: 1 } } }, { data: null });
    expect(await saveUserAccords(accords)).toEqual({ ok: true });
    expect(db.find('profiles', 'update')[0].payload).toEqual({ layout: { x: 1, accords } });
    db.on('profiles', 'update', { error: { message: 'x' } });
    expect(await saveUserAccords(accords)).toEqual({ ok: false });
    expect(db.find('profiles', 'update')[1].payload).toEqual({ layout: { accords } });
    expect(h.revalidated).toHaveLength(1);
    db.setUser(null);
    expect(await saveUserAccords(accords)).toEqual({ ok: false });
  });
});

describe('patchMaterialMeta', () => {
  test('all paths', async () => {
    expect(await patchMaterialMeta('bad', {})).toEqual({ ok: false });
    expect(await patchMaterialMeta(UUID, { strength: 9 })).toEqual({ ok: false });
    expect(await patchMaterialMeta(UUID, { family: undefined })).toEqual({ ok: true });
    expect(db.find('materials')).toHaveLength(0);
    db.on('materials', 'select', { data: null }, { data: { note_position: 'top', family: 'f', odor_desc: 'o', strength: '2', tenacity_hours: '3' } }, { data: {} });
    expect(await patchMaterialMeta(UUID, { family: 'Floral' })).toEqual({ ok: false });
    expect(await patchMaterialMeta(UUID, { family: 'Floral', strength: null })).toEqual({ ok: true, before: { note_position: 'top', family: 'f', odor_desc: 'o', strength: 2, tenacity_hours: 3 } });
    expect(db.find('materials', 'update')[0].payload).toEqual({ family: 'Floral', strength: null });
    expect(await patchMaterialMeta(UUID, { family: 'x' })).toEqual({ ok: true, before: { note_position: null, family: null, odor_desc: null, strength: null, tenacity_hours: null } });
    db.on('materials', 'update', { error: { message: 'x' } });
    expect(await patchMaterialMeta(UUID, { family: 'x' })).toEqual({ ok: false });
  });
});
