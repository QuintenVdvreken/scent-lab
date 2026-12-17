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
const pd = vi.hoisted(() => ({ draft: vi.fn() }));
vi.mock('@/lib/perfumes/fromBatch', () => ({ perfumeDraftFromBatch: (...a: unknown[]) => pd.draft(...a) }));

import { deleteJournalEntry, journalToIdea, saveJournalEntry } from '@/app/actions/journal';
import { deleteImpression, prepareDilution, saveImpression } from '@/app/actions/materials';
import { deleteMix, deletePerfume, patchPerfume, perfumeDraft, restoreMix, restorePerfume, saveMix, savePerfume } from '@/app/actions/perfumes';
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

const fd = (o: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const img = (type = 'image/png', size = 10) => new File([new Uint8Array(size)], 'p', { type });
const entry = { title: ' Rain ', body: 'b', place: '', moods: 'Calm, calm ,, Fresh', smelled_on: '2026-12-01' };

describe('journal', () => {
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(saveJournalEntry(fd(entry)))).toBe('/login');
  });
  test('invalid input and missing entry', async () => {
    expect(await saveJournalEntry(fd({ ...entry, title: '' }))).toEqual({ ok: false, error: 'invalid' });
    db.on('scent_journal', 'select', { data: null });
    expect(await saveJournalEntry(fd({ ...entry, id: UUID }))).toEqual({ ok: false, error: 'save' });
  });
  test('new entry with a photo', async () => {
    db.on('scent_journal', 'insert', { data: { id: 'j1' }, error: null });
    expect(await saveJournalEntry(fd({ ...entry, photo: img() }))).toEqual({ ok: true, id: 'j1' });
    const row = db.find('scent_journal', 'insert')[0].payload as any;
    expect(row).toMatchObject({ title: 'Rain', place: null, moods: ['calm', 'fresh'] });
    expect(row.photo_path).toMatch(/^user-1\/journal\/.+\.png$/);
  });
  test('photo validation and upload errors', async () => {
    expect(await saveJournalEntry(fd({ ...entry, photo: img('image/gif') }))).toEqual({ ok: false, error: 'photo' });
    expect(await saveJournalEntry(fd({ ...entry, photo: img('image/png', 6 * 1024 * 1024) }))).toEqual({ ok: false, error: 'photo' });
    db.storage.upload.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as any);
    expect(await saveJournalEntry(fd({ ...entry, photo: img() }))).toEqual({ ok: false, error: 'photo' });
  });
  test('a failed save removes the new photo', async () => {
    db.on('scent_journal', 'insert', { data: null, error: { message: 'x' } });
    expect(await saveJournalEntry(fd({ ...entry, photo: img() }))).toEqual({ ok: false, error: 'save' });
    expect(db.storage.remove).toHaveBeenCalled();
    db.storage.remove.mockClear();
    expect(await saveJournalEntry(fd(entry))).toEqual({ ok: false, error: 'save' });
    expect(db.storage.remove).not.toHaveBeenCalled();
  });
  test('update: replace, remove or keep the photo', async () => {
    db.on('scent_journal', 'select', { data: { photo_path: 'user-1/journal/old.png' } });
    db.on('scent_journal', 'update', { data: { id: UUID }, error: null });
    expect(await saveJournalEntry(fd({ ...entry, id: UUID, photo: img(), place: 'Park' }))).toEqual({ ok: true, id: UUID });
    expect(db.storage.remove).toHaveBeenCalledWith(['user-1/journal/old.png']);
    db.storage.remove.mockClear();
    expect(await saveJournalEntry(fd({ ...entry, id: UUID, remove_photo: '1' }))).toEqual({ ok: true, id: UUID });
    expect((db.find('scent_journal', 'update')[1].payload as any).photo_path).toBeNull();
    expect(db.storage.remove).toHaveBeenCalledTimes(1);
    db.storage.remove.mockClear();
    expect(await saveJournalEntry(fd({ ...entry, id: UUID }))).toEqual({ ok: true, id: UUID });
    expect(db.find('scent_journal', 'update')[2].payload).not.toHaveProperty('photo_path');
    expect(db.storage.remove).not.toHaveBeenCalled();
    db.on('scent_journal', 'select', { data: { photo_path: null } });
    expect(await saveJournalEntry(fd({ ...entry, id: UUID, remove_photo: '1' }))).toEqual({ ok: true, id: UUID });
    expect(db.storage.remove).not.toHaveBeenCalled();
  });
  test('a form without optional fields', async () => {
    db.on('scent_journal', 'insert', { data: { id: 'j' }, error: null });
    expect(await saveJournalEntry(fd({ title: 'T', smelled_on: '2026-01-01' }))).toEqual({ ok: true, id: 'j' });
    expect(db.find('scent_journal', 'insert')[0].payload).toMatchObject({ body: '', place: null, moods: [] });
  });
  test('delete', async () => {
    expect(await deleteJournalEntry('bad')).toEqual({ ok: false });
    db.on('scent_journal', 'select', { data: { photo_path: 'user-1/journal/a.png' } }, { data: { photo_path: 'other/x.png' } });
    db.on('scent_journal', 'delete', { error: null }, { error: null }, { error: { message: 'x' } });
    expect(await deleteJournalEntry(UUID)).toEqual({ ok: true });
    expect(db.storage.remove).toHaveBeenCalledWith(['user-1/journal/a.png']);
    db.storage.remove.mockClear();
    expect(await deleteJournalEntry(UUID)).toEqual({ ok: true });
    expect(await deleteJournalEntry(UUID)).toEqual({ ok: false });
    expect(db.storage.remove).not.toHaveBeenCalled();
  });
  test('to idea', async () => {
    expect(await journalToIdea('bad')).toEqual({ ok: false });
    db.on('scent_journal', 'select', { data: null }, { data: { formula_id: 'f0' } }, { data: { title: 'Rêve!', body: 'b', place: 'Park', moods: ['calm'], formula_id: null } });
    expect(await journalToIdea(UUID)).toEqual({ ok: false });
    expect(await journalToIdea(UUID)).toEqual({ ok: true, formulaId: 'f0' });
    db.on('profiles', 'select', { data: { ifra_category: '5A', solvent: 'eth' } });
    db.on('formulas', 'insert', { data: null, error: { code: '23505' } }, { data: { id: 'f1' }, error: null });
    db.on('formula_versions', 'insert', { error: null });
    expect(await journalToIdea(UUID)).toEqual({ ok: true, formulaId: 'f1' });
    expect(db.find('formulas', 'insert').map((q) => (q.payload as any).code)).toEqual(['REVE', 'REVE2']);
    expect(db.find('formula_versions', 'insert')[0].payload).toMatchObject({ ifra_category: '5A', solvent: 'eth', notes: 'Rêve! (Park)\nb\ncalm' });
    expect(db.find('scent_journal', 'update')[0].payload).toEqual({ formula_id: 'f1' });
  });
  test('to idea errors and defaults', async () => {
    db.on('scent_journal', 'select', { data: { title: '!!', body: '', place: '', moods: null, formula_id: null } });
    db.on('profiles', 'select', { data: null });
    db.on('formulas', 'insert', { data: null, error: { message: 'x' } });
    expect(await journalToIdea(UUID)).toEqual({ ok: false });
    db.on('formulas', 'insert', { data: { id: 'f' }, error: null });
    db.on('formula_versions', 'insert', { error: { message: 'x' } });
    expect(await journalToIdea(UUID)).toEqual({ ok: false });
    expect(db.find('formulas', 'insert')[0].payload).toMatchObject({ code: 'IDEE' });
    expect(db.find('formula_versions', 'insert')[0].payload).toMatchObject({ ifra_category: '4', solvent: null, notes: '!!' });
    db.on('formulas', 'insert', { data: null, error: { code: '23505' } });
    expect(await journalToIdea(UUID)).toEqual({ ok: false });
    db.on('scent_journal', 'select', { data: { title: 'A', body: '', place: '', moods: [], formula_id: null } });
    db.on('formulas', 'insert', { data: { id: 'f' }, error: null });
    db.on('formula_versions', 'insert', { error: null });
    await journalToIdea(UUID);
    expect(db.find('formulas', 'insert').at(-1)!.payload).toMatchObject({ code: 'AX' });
  });
});

describe('dilutions and impressions', () => {
  const input = { materialId: UUID, pct: 10, totalG: 10, solventId: UUID2, solventName: 'Ethanol' };
  test('signed out and invalid input', async () => {
    expect(await prepareDilution({ ...input, pct: 100 })).toEqual({ ok: false });
    db.setUser(null);
    expect(await redirectOf(prepareDilution(input))).toBe('/login');
  });
  test('root and solvent checks', async () => {
    db.on('materials', 'select', { data: null }, { data: { id: UUID, parent_id: 'p' } }, { data: { id: UUID, is_solvent: true } }, { data: { id: UUID, name: 'Amb' } }, { data: null });
    expect(await prepareDilution(input)).toEqual({ ok: false });
    expect(await prepareDilution(input)).toEqual({ ok: false });
    expect(await prepareDilution(input)).toEqual({ ok: false });
    expect(await prepareDilution(input)).toEqual({ ok: false });
  });
  test('creates a new dilution and takes stock', async () => {
    db.on('materials', 'select',
      { data: { id: UUID, name: 'Amb', parent_id: null, is_solvent: false, supplier_name: 'S' } },
      { data: { id: UUID2, name: 'Eth', is_solvent: true } },
      { data: [{ id: 'k', name: 'Amb 5%', dilution_pct: 5, solvent: 'Eth' }] },
    );
    db.on('materials', 'insert', { data: { id: 'new', name: 'Amb 10% in Eth' }, error: null });
    db.on('material_lots', 'select', { data: [{ id: 'l1', qty_g: 0.5 }] }, { data: [] });
    db.on('material_lots', 'insert', { error: null });
    expect(await prepareDilution(input)).toEqual({ ok: true, id: 'new', name: 'Amb 10% in Eth', created: true, shortPure: 0.5, shortSolvent: 0 });
    expect(db.find('materials', 'insert')[0].payload).toMatchObject({ parent_id: UUID, dilution_pct: 10, solvent: 'Eth', supplier_name: 'S' });
    expect(db.find('material_lots', 'update')[0].payload).toEqual({ qty_g: 0 });
    expect((db.find('material_lots', 'insert')[0].payload as any).lot_code).toMatch(/^VD-\d{6}$/);
  });
  test('adds to an existing dilution without a solvent material', async () => {
    db.on('materials', 'select',
      { data: { id: UUID, name: 'Amb', parent_id: null, is_solvent: false } },
      { data: [{ id: 'z', dilution_pct: 10, solvent: null }, { id: 'k', name: 'Amb 10% in ethanol', dilution_pct: 10, solvent: 'ETHANOL' }] },
    );
    db.on('material_lots', 'insert', { error: null });
    db.on('material_lots', 'select', { data: null });
    expect(await prepareDilution({ ...input, solventId: null })).toEqual({ ok: true, id: 'k', name: 'Amb 10% in ethanol', created: false, shortPure: 0, shortSolvent: 0 });
  });
  test('insert and lot errors', async () => {
    db.on('materials', 'select', { data: { id: UUID, name: 'Amb', parent_id: null, is_solvent: false } }, { data: null });
    db.on('materials', 'insert', { data: null, error: { message: 'x' } });
    expect(await prepareDilution({ ...input, solventId: null })).toEqual({ ok: false });
    db.on('materials', 'select', { data: { id: UUID, name: 'Amb', parent_id: null, is_solvent: false } }, { data: [{ id: 'k', name: null, dilution_pct: 10, solvent: 'Ethanol' }] });
    db.on('material_lots', 'insert', { error: { message: 'x' } });
    expect(await prepareDilution({ ...input, solventId: null })).toEqual({ ok: false });
  });
  test('impressions', async () => {
    const imp = { materialId: UUID, dilutionPct: 10, minutes: 5, intensity: null, words: '' };
    expect(await saveImpression(imp)).toEqual({ ok: false });
    expect(await saveImpression({ ...imp, minutes: -1, words: 'x' })).toEqual({ ok: false });
    db.on('material_impressions', 'insert', { data: { id: 'i' }, error: null }, { data: null, error: { message: 'x' } });
    expect(await saveImpression({ ...imp, intensity: 3 })).toEqual({ ok: true, id: 'i' });
    expect(await saveImpression({ ...imp, words: 'w' })).toEqual({ ok: false, id: undefined });
    expect(await deleteImpression('bad')).toEqual({ ok: false });
    db.on('material_impressions', 'delete', { error: null });
    expect(await deleteImpression(UUID)).toEqual({ ok: true });
  });
});

describe('perfumes', () => {
  let t: (k: any) => string;
  beforeEach(async () => { t = (await getT()).t; pd.draft.mockReset(); });
  const pf = (o: Record<string, string> = {}) => fd({ name: 'N', house: 'H', p0: '1', p1: '2', p2: '3', p3: '4', p4: '5', p5: '0', projection: '3', longevity: '4', ...o });
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(savePerfume({}, pf()))).toBe('/login');
  });
  test('validation', async () => {
    expect(await savePerfume({}, pf({ name: '', house: '' }))).toEqual({ errors: { name: t('errName'), house: t('errHouse') } });
    expect(await savePerfume({}, pf({ name: '' }))).toEqual({ errors: { name: t('errName'), house: undefined } });
    expect(await savePerfume({}, pf({ house: '' }))).toEqual({ errors: { name: undefined, house: t('errHouse') } });
    expect(await savePerfume({}, pf({ projection: '9' }))).toEqual({ error: t('errSave') });
  });
  test('insert, update and errors', async () => {
    db.on('perfumes', 'insert', { error: null }, { error: { message: 'x' } });
    expect(await savePerfume({}, pf({ then: 'stay', top: 'lemon, mint', is_tester: 'on' }))).toEqual({ saved: { name: 'N' } });
    expect(db.find('perfumes', 'insert')[0].payload).toMatchObject({ is_tester: true, pyramid: { top: ['lemon', 'mint'], heart: [], base: [] }, pyramid_src: 'user' });
    expect(await savePerfume({}, pf())).toEqual({ error: t('errSave') });
    db.on('perfumes', 'update', { error: null });
    expect(await redirectOf(savePerfume({}, pf({ id: 'p1', name: 'A B', pyramid_src: 'ai', color: '#112233' })))).toBe('/app/collection?saved=A%20B');
    expect(db.find('perfumes', 'update')[0].payload).toMatchObject({ note_check: false, pyramid: null, pyramid_src: 'ai', color: '#112233' });
  });
  test('draft from a batch', async () => {
    pd.draft.mockResolvedValue({ name: 'D' });
    expect(await perfumeDraft(UUID)).toEqual({ name: 'D' });
    expect(pd.draft.mock.calls[0][1]).toBe(UUID);
    expect(pd.draft.mock.calls[0][2]).toBe(t('ownStudioHouse'));
  });
  test('delete, restore, patch', async () => {
    db.on('perfumes', 'delete', { error: null });
    expect(await deletePerfume('p')).toEqual({ ok: true });
    db.on('perfumes', 'insert', { error: { message: 'x' } });
    expect(await restorePerfume({ id: 'p' } as any)).toEqual({ ok: false });
    expect(await patchPerfume('p', { projection: 9 })).toEqual({ ok: false });
    db.on('perfumes', 'select', { data: null }, { data: { name: 'Old', pyramid: null, projection: 2 } }, { data: { name: 'Old', pyramid: { top: ['a'], heart: [], base: [] } } });
    expect(await patchPerfume('p', { name: 'New' })).toEqual({ ok: false });
    db.on('perfumes', 'update', { error: null });
    expect(await patchPerfume('p', { name: 'New', pyramid: { top: [], heart: [], base: [] }, projection: 4 })).toEqual({ ok: true, before: { name: 'Old', pyramid: { top: [], heart: [], base: [] }, projection: 2 } });
    expect(await patchPerfume('p', { pyramid: { top: ['b'], heart: [], base: [] } })).toEqual({ ok: true, before: { pyramid: { top: ['a'], heart: [], base: [] } } });
  });
  test('mixes', async () => {
    expect(await saveMix(' ', [{ perfume_id: UUID, sprays: 1 }])).toEqual({ error: true });
    expect(await saveMix('M', [])).toEqual({ error: true });
    db.on('mixes', 'insert', { data: { id: 'm1' }, error: null }, { data: null, error: null });
    expect(await saveMix(' M ', [{ perfume_id: UUID, sprays: 2 }], 'p')).toEqual({ id: 'm1' });
    expect(db.find('mixes', 'insert')[0].payload).toEqual({ name: 'M', items: [{ perfume_id: UUID, sprays: 2 }], dominant: 'p' });
    expect(await saveMix('M', [{ perfume_id: UUID, sprays: 2 }])).toEqual({ error: true });
    expect((db.find('mixes', 'insert')[1].payload as any).dominant).toBeNull();
    db.on('mixes', 'delete', { error: null });
    expect(await deleteMix('m')).toEqual({ ok: true });
    db.on('mixes', 'insert', { error: null });
    expect(await restoreMix({ id: 'm', name: 'M', items: [], dominant: null })).toEqual({ ok: true });
  });
});
