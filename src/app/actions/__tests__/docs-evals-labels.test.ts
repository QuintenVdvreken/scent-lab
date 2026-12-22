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
const ext = vi.hoisted(() => ({ parse: vi.fn(), review: vi.fn() }));
vi.mock('@/app/actions/lookup', () => ({ parseMaterialPdfs: (...a: unknown[]) => ext.parse(...a) }));
vi.mock('@/app/actions/batches', () => ({ createVersionFromBatchReview: (...a: unknown[]) => ext.review(...a) }));

import { getMaterialDocuments, uploadMaterialDocuments } from '@/app/actions/documents';
import { addDrydown, addEvaluation, createVersionFromDrydown, deleteEvaluation } from '@/app/actions/evaluations';
import { loadLabelStudio, saveBatchLabelDesign, saveLabelStudio } from '@/app/actions/labels';
import { autoDesign } from '@/lib/batches/labelDesign';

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

const pdf = (name = 'a.pdf', size = 3, type = 'application/pdf') => new File([new Uint8Array(size)], name, { type });
const form = (...files: File[]) => { const f = new FormData(); for (const x of files) f.append('files', x); return f; };

describe('material documents', () => {
  beforeEach(() => { ext.parse.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
  test('guards', async () => {
    db.setUser(null);
    expect(await uploadMaterialDocuments(form(pdf()))).toEqual({ ok: false, reason: 'auth' });
    db.setUser({ id: 'u1' });
    expect(await uploadMaterialDocuments(form(pdf('e', 0)))).toEqual({ ok: false, reason: 'empty' });
    expect(await uploadMaterialDocuments(form({ size: 9 * 1024 * 1024, name: 'big' } as File))).toEqual({ ok: false, reason: 'empty' });
    const big = pdf('big', 9 * 1024 * 1024);
    expect(await uploadMaterialDocuments(form(big))).toEqual({ ok: false, reason: 'size' });
    ext.parse.mockResolvedValue({ ok: false, reason: 'parse' });
    expect(await uploadMaterialDocuments(form(pdf()))).toEqual({ ok: false, reason: 'parse' });
  });
  test('stores new files, reuses duplicates, and lists filled fields', async () => {
    ext.parse.mockResolvedValue({ ok: true, hit: { docType: 'sds', name: 'X', cas: null, allergens: [], constituents: [{}] } });
    db.on('material_documents', 'select', { data: { id: 'dup' } }, { data: null });
    db.on('material_documents', 'insert', { data: { id: 'new' }, error: null });
    db.storage.upload.mockResolvedValueOnce({ data: {}, error: { message: 'The resource already exists' } } as any);
    const r = await uploadMaterialDocuments(form(pdf('a.pdf'), pdf('b.pdf', 4, '')), 'm1');
    expect(r).toEqual({ ok: true, docId: 'dup', duplicate: true, filled: ['docType', 'name', 'constituents'] });
    expect(db.find('material_documents', 'insert')[0].payload).toMatchObject({ user_id: 'user-1', material_id: 'm1', filename: 'b.pdf', mime_type: 'application/pdf', doc_type: 'sds' });
    expect(db.storage.upload.mock.calls[0][0]).toMatch(/^user-1\/m1\/[0-9a-f]{64}\.pdf$/);
  });
  test('first file new, unknown doc type, no material', async () => {
    ext.parse.mockResolvedValue({ ok: true, hit: { name: 'X' } });
    db.on('material_documents', 'select', { data: null });
    db.on('material_documents', 'insert', { data: { id: 'n1' }, error: null });
    expect(await uploadMaterialDocuments(form(pdf()))).toEqual({ ok: true, docId: 'n1', duplicate: false, filled: ['name'] });
    expect(db.find('material_documents', 'insert')[0].payload).toMatchObject({ material_id: null, doc_type: 'unknown' });
    expect(db.storage.upload.mock.calls[0][0]).toContain('/new/');
  });
  test('storage and database errors', async () => {
    ext.parse.mockResolvedValue({ ok: true, hit: {} });
    db.on('material_documents', 'select', { data: null });
    db.storage.upload.mockResolvedValueOnce({ data: null, error: { message: 'denied' } } as any);
    expect(await uploadMaterialDocuments(form(pdf()))).toEqual({ ok: false, reason: 'db' });
    db.on('material_documents', 'insert', { data: null, error: { message: 'x' } });
    expect(await uploadMaterialDocuments(form(pdf()))).toEqual({ ok: false, reason: 'db' });
  });
  test('list documents', async () => {
    db.setUser(null);
    expect(await getMaterialDocuments('m')).toEqual([]);
    db.setUser({ id: 'u' });
    db.on('material_documents', 'select', { data: null }, { data: [{ id: 'd' }] });
    expect(await getMaterialDocuments('m')).toEqual([]);
    expect(await getMaterialDocuments('m')).toEqual([{ id: 'd' }]);
  });
});

describe('evaluations', () => {
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(addEvaluation(UUID, { timepoint_min: 0, intensity: null, notes: '' }))).toBe('/login');
  });
  test('add and delete', async () => {
    expect(await addEvaluation('bad', { timepoint_min: 0, intensity: null, notes: '' })).toEqual({ ok: false });
    expect(await addEvaluation(UUID, { timepoint_min: -1, intensity: null, notes: '' })).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { formula_version_id: 'v' } });
    expect(await addEvaluation(UUID, { timepoint_min: 5, intensity: 3, notes: '' })).toEqual({ ok: false });
    db.on('evaluations', 'insert', { error: null }, { error: { message: 'x' } });
    expect(await addEvaluation(UUID, { timepoint_min: 5, intensity: 3, notes: '' })).toEqual({ ok: true });
    expect(db.find('evaluations', 'insert')[0].payload).toMatchObject({ formula_version_id: 'v', notes: null });
    expect(await addEvaluation(UUID, { timepoint_min: 5, intensity: 3, notes: ' n ' })).toEqual({ ok: false });
    expect(db.find('evaluations', 'insert')[1].payload).toMatchObject({ notes: 'n' });
    expect(await deleteEvaluation('bad')).toEqual({ ok: false });
    db.on('evaluations', 'delete', { error: null });
    expect(await deleteEvaluation(UUID)).toEqual({ ok: true });
  });

  const dd = (over: any = {}) => ({ day: 3, medium: 'blotter' as const, opening: [], heart: [], drydown: [], longevityH: null, projection: null, rating: null, items: {}, offNotes: '', verdict: null, ...over });
  test('drydown notes', async () => {
    expect(await addDrydown(UUID, dd({ day: -5 }))).toEqual({ ok: false });
    expect(await addDrydown('bad', dd())).toEqual({ ok: false });
    db.on('batches', 'select', { data: null }, { data: { formula_version_id: 'v' } });
    expect(await addDrydown(UUID, dd())).toEqual({ ok: false });
    db.on('evaluations', 'insert', { data: { id: 7 }, error: null }, { data: null, error: null });
    const full = dd({ opening: ['citrus'], heart: ['rose'], drydown: ['musk'], longevityH: 8, projection: 3, rating: 4, items: { a: { balance: 'too_strong' }, b: { balance: null }, c: {} }, offNotes: 'sour', verdict: 'adjust' });
    expect(await addDrydown(UUID, full)).toEqual({ ok: true, id: '7' });
    const row = db.find('evaluations', 'insert')[0].payload as any;
    expect(row).toMatchObject({ timepoint_min: 3 * 1440, intensity: 3 });
    expect(row.notes).toBe('Opening: citrus · Heart: rose · Drydown: musk · Longevity 8 h · Rating 4/5 · Off-notes: sour · Verdict: adjust');
    expect(row.drydown.items).toEqual({ a: { balance: 'too_strong' } });
    expect(await addDrydown(UUID, dd())).toEqual({ ok: false });
    expect((db.find('evaluations', 'insert')[1].payload as any).notes).toBeNull();
  });

  test('a drydown is kept as text while the database misses the drydown column', async () => {
    db.on('batches', 'select', { data: { formula_version_id: 'v' } });
    db.on('evaluations', 'insert', { data: null, error: { code: 'PGRST204' } }, { data: { id: 8 }, error: null });
    expect(await addDrydown(UUID, dd({ offNotes: 'sour' }))).toEqual({ ok: true, id: '8' });
    const [first, second] = db.find('evaluations', 'insert').map((q) => q.payload as any);
    expect(first.drydown).toBeTruthy();
    expect(second).toMatchObject({ notes: 'Off-notes: sour' });
    expect(second).not.toHaveProperty('drydown');
  });

  test('new version from a drydown', async () => {
    ext.review.mockReset();
    expect(await createVersionFromDrydown('bad')).toEqual({ ok: false });
    db.on('evaluations', 'select', { data: null });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: false });
    db.reset();
    const drydown = { day: 2, medium: 'skin', opening: [], heart: [], drydown: [], longevityH: null, projection: null, rating: null, items: { m1: { balance: 'too_weak' } }, offNotes: 'sour', verdict: 'adjust' };
    db.on('evaluations', 'select', { data: { batch_id: 'b1', drydown } });
    ext.review.mockResolvedValueOnce({ ok: false });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: false });
    ext.review.mockResolvedValue({ ok: true, formulaId: 'f', version: 2 });
    db.on('formula_versions', 'select', { data: null }, { data: { id: 'v2', notes: ' old ' } }, { data: { id: 'v3', notes: null } });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: true, formulaId: 'f', version: 2 });
    db.on('batches', 'select', { data: { number: 'B-1' } }, { data: null });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: true, formulaId: 'f', version: 2 });
    expect(db.find('formula_items', 'update')[0].payload).toEqual({ flag: 'weak' });
    expect(db.find('formula_versions', 'update')[0].payload).toEqual({ notes: 'old\n\n[Drydown B-1 day 2]: Off-notes: sour · Verdict: adjust' });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: true, formulaId: 'f', version: 2 });
    expect(db.find('formula_versions', 'update')[1].payload).toEqual({ notes: '[Drydown  day 2]: Off-notes: sour · Verdict: adjust' });
  });

  test('a drydown without notes or verdict only sets flags', async () => {
    const drydown = { day: 2, medium: 'skin', opening: [], heart: [], drydown: [], longevityH: null, projection: null, rating: null, items: {}, offNotes: '', verdict: null };
    db.on('evaluations', 'select', { data: { batch_id: 'b1', drydown } });
    ext.review.mockResolvedValue({ ok: true, formulaId: 'f', version: 2 });
    db.on('formula_versions', 'select', { data: { id: 'v2', notes: null } });
    db.on('batches', 'select', { data: { number: 'B' } });
    await createVersionFromDrydown(UUID);
    expect(db.find('formula_versions', 'update')).toHaveLength(0);
    ext.review.mockResolvedValue({ ok: true, formulaId: 'f', version: null });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: true, formulaId: 'f', version: null });
    ext.review.mockResolvedValue({ ok: true });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: true });
    db.reset();
    db.on('evaluations', 'select', { data: { batch_id: null, drydown } });
    expect(await createVersionFromDrydown(UUID)).toEqual({ ok: false });
  });
});

describe('label studio', () => {
  const design = autoDesign(50, 30, { name: 'N', conc: 'EDP', ml: '50 ml', batch: 'B1' } as any);
  test('signed out', async () => {
    db.setUser(null);
    expect(await redirectOf(loadLabelStudio(UUID))).toBe('/login');
  });
  test('load', async () => {
    const empty = { design: null, template: null, logo: null, mode: null, synced: false };
    expect(await loadLabelStudio('bad')).toEqual(empty);
    db.on('batch_label_designs', 'select', { data: null, error: { message: 'x' } }, { data: { design }, error: null }, { data: null, error: null });
    db.on('label_studio', 'select', { data: null, error: null });
    expect(await loadLabelStudio(UUID)).toEqual(empty);
    db.on('label_studio', 'select', { data: { template: design, logo: 'data:image/png;base64,x', print_mode: 'roll' }, error: null }, { data: { template: null, logo: 'http://x', print_mode: 'weird' }, error: null }, { data: null, error: { message: 'x' } });
    expect(await loadLabelStudio(UUID)).toMatchObject({ logo: 'data:image/png;base64,x', mode: 'roll', synced: true });
    expect(await loadLabelStudio(UUID)).toEqual({ design: null, template: null, logo: null, mode: null, synced: true });
    expect(await loadLabelStudio(UUID)).toEqual(empty);
  });
  test('save a batch design', async () => {
    expect(await saveBatchLabelDesign('bad', design)).toEqual({ ok: false });
    expect(await saveBatchLabelDesign(UUID, 'junk')).toEqual({ ok: false });
    db.on('batch_label_designs', 'upsert', { error: null }, { error: { message: 'x' } });
    expect(await saveBatchLabelDesign(UUID, design)).toEqual({ ok: true });
    expect(await saveBatchLabelDesign(UUID, design)).toEqual({ ok: false });
  });
  test('save studio settings', async () => {
    expect(await saveLabelStudio({ template: 'junk' })).toEqual({ ok: false });
    expect(await saveLabelStudio({ logo: 'http://x' })).toEqual({ ok: false });
    expect(await saveLabelStudio({ logo: `data:image/png;${'x'.repeat(1_500_001)}` })).toEqual({ ok: false });
    expect(await saveLabelStudio({ mode: 'a4' as any })).toEqual({ ok: false });
    db.on('label_studio', 'upsert', { error: null }, { error: null }, { error: { message: 'x' } });
    expect(await saveLabelStudio({ template: design, logo: 'data:image/png;x', mode: 'sheet' })).toEqual({ ok: true });
    expect(db.find('label_studio', 'upsert')[0].payload).toMatchObject({ user_id: 'user-1', logo: 'data:image/png;x', print_mode: 'sheet' });
    expect(await saveLabelStudio({ logo: null })).toEqual({ ok: true });
    expect(db.find('label_studio', 'upsert')[1].payload).toMatchObject({ logo: null });
    expect(await saveLabelStudio({})).toEqual({ ok: false });
  });
});
