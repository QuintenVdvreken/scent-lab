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
const mods = vi.hoisted(() => ({ current: { nose: false, collection: false, mixlab: false } as any }));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => mods.current }));

import { createBlindTest, deleteBlindTest, saveBlindRatings } from '@/app/actions/blind';
import { deleteFeedback, saveBatchCard, sendFeedback } from '@/app/actions/cards';
import { turnOnModule } from '@/app/actions/modules';
import { searchAll } from '@/app/actions/search';
import { assignBlindCodes, saveTrainingAnswer } from '@/app/actions/training';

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

describe('signed-out users are sent to login', () => {
  test.each([
    () => createBlindTest({ title: '', samples: [] }),
    () => saveBatchCard(UUID, { story: '', maker: '', feedbackOpen: false }),
    () => assignBlindCodes(),
  ])('%#', async (fn) => {
    db.setUser(null);
    expect(await redirectOf(fn())).toBe('/login');
  });
});

describe('blind tests', () => {
  const samples = [{ label: 'A', kind: 'free' as const }, { label: 'B', kind: 'batch' as const, ref: UUID }];
  test('create', async () => {
    expect(await createBlindTest({ title: 'T', samples: samples.slice(0, 1) })).toEqual({ ok: false });
    db.on('blind_tests', 'insert', { data: { id: 'b1' }, error: null }, { data: null, error: { message: 'x' } });
    expect(await createBlindTest({ title: 'T', samples })).toEqual({ ok: true, id: 'b1' });
    expect(db.find('blind_tests', 'insert')[0].payload).toMatchObject({ title: 'T' });
    expect(await createBlindTest({ title: 'T', samples })).toEqual({ ok: false, id: undefined });
    expect(h.revalidated).toContainEqual(['/app/blind']);
  });
  test('ratings', async () => {
    const ratings = { '123': { score: 4, words: 'nice' } };
    expect(await saveBlindRatings(UUID, { x: { score: 1, words: '' } } as any, null, false)).toEqual({ ok: false });
    expect(await saveBlindRatings('bad', ratings, null, false)).toEqual({ ok: false });
    expect(await saveBlindRatings(UUID, ratings, '12', false)).toEqual({ ok: false });
    db.on('blind_tests', 'select', { data: null }, { data: { revealed_at: 'yes' } }, { data: { revealed_at: null } });
    expect(await saveBlindRatings(UUID, ratings, null, false)).toEqual({ ok: false });
    expect(await saveBlindRatings(UUID, ratings, null, false)).toEqual({ ok: false });
    db.on('blind_tests', 'update', { error: null }, { error: { message: 'x' } });
    expect(await saveBlindRatings(UUID, ratings, '123', true)).toEqual({ ok: true });
    expect(db.find('blind_tests', 'update')[0].payload).toMatchObject({ winner: '123', revealed_at: expect.any(String) });
    expect(await saveBlindRatings(UUID, ratings, null, false)).toEqual({ ok: false });
    expect(db.find('blind_tests', 'update')[1].payload).not.toHaveProperty('revealed_at');
  });
  test('delete', async () => {
    expect(await deleteBlindTest('bad')).toEqual({ ok: false });
    db.on('blind_tests', 'delete', { error: null }, { error: { message: 'x' } });
    expect(await deleteBlindTest(UUID)).toEqual({ ok: true });
    expect(await deleteBlindTest(UUID)).toEqual({ ok: false });
  });
});

describe('scent cards', () => {
  test('save card', async () => {
    const card = { story: ' story ', maker: '', feedbackOpen: true };
    expect(await saveBatchCard('bad', card)).toEqual({ ok: false });
    expect(await saveBatchCard(UUID, { ...card, story: 'x'.repeat(2000) })).toEqual({ ok: false });
    db.on('batch_cards', 'upsert', { error: { message: 'x' } }, { error: null });
    expect(await saveBatchCard(UUID, card)).toEqual({ ok: false });
    expect(await saveBatchCard(UUID, { ...card, maker: 'Me' })).toEqual({ ok: true });
    expect(db.find('batch_cards', 'upsert')[0].payload).toMatchObject({ story: 'story', maker: null, feedback_open: true, user_id: 'user-1' });
    expect(db.find('batch_cards', 'upsert')[1].payload).toMatchObject({ maker: 'Me' });
    expect(h.revalidated).toContainEqual([`/app/batches/${UUID}`]);
  });
  test('delete feedback', async () => {
    expect(await deleteFeedback('bad', UUID)).toEqual({ ok: false });
    db.on('batch_feedback', 'delete', { error: { message: 'x' } }, { error: null });
    expect(await deleteFeedback(UUID, UUID2)).toEqual({ ok: false });
    expect(await deleteFeedback(UUID, UUID2)).toEqual({ ok: true });
  });
  test('public feedback', async () => {
    const fb = { token: UUID, name: 'N', rating: 4, words: 'w', website: '' };
    expect(await sendFeedback({ ...fb, rating: 9 })).toEqual({ ok: false });
    expect(await sendFeedback({ ...fb, website: 'spam' })).toEqual({ ok: true });
    expect(db.find('rpc:submit_batch_feedback')).toHaveLength(0);
    db.on('rpc:submit_batch_feedback', 'rpc', { data: true, error: null }, { data: false, error: null }, { data: null, error: { message: 'x' } });
    expect(await sendFeedback(fb)).toEqual({ ok: true });
    expect(await sendFeedback(fb)).toEqual({ ok: false });
    expect(await sendFeedback(fb)).toEqual({ ok: false });
    expect(db.find('rpc:submit_batch_feedback')[0].payload).toEqual({ p_token: UUID, p_name: 'N', p_rating: 4, p_words: 'w' });
  });
});

describe('turnOnModule', () => {
  test('guards', async () => {
    expect(await turnOnModule('settings' as any)).toEqual({ ok: false });
    db.setUser(null);
    expect(await turnOnModule('nose')).toEqual({ ok: false });
  });
  test('read and write errors', async () => {
    db.on('profiles', 'select', { data: null, error: { message: 'x' } }, { data: null, error: null });
    expect(await turnOnModule('nose')).toEqual({ ok: false });
    db.on('profiles', 'update', { error: { message: 'x' } }, { error: null });
    expect(await turnOnModule('collection')).toEqual({ ok: false });
  });
  test('writes the module and mixlab flag', async () => {
    db.on('profiles', 'select', { data: { layout: { theme: 'x' } }, error: null });
    db.on('profiles', 'update', { error: null });
    expect(await turnOnModule('mixlab')).toEqual({ ok: true });
    expect(db.find('profiles', 'update')[0].payload).toEqual({ layout: { theme: 'x', app_modules: expect.objectContaining({ mixlab: true }), mixlab: true } });
    expect(h.revalidated).toContainEqual(['/app', 'layout']);
  });
});

describe('searchAll', () => {
  test('guards', async () => {
    expect(await searchAll('a')).toEqual([]);
    db.setUser(null);
    expect(await searchAll('linalool')).toEqual([]);
  });
  test('maps hits from all three tables', async () => {
    db.on('materials', 'select', { data: [{ id: 1, name: 'Linalool', cas: null }, { id: 2, name: 'L2', cas: '78-70-6' }] });
    db.on('formulas', 'select', { data: [{ id: 'f', name: 'F', code: null }, { id: 'g', name: 'G', code: 'C1' }] });
    db.on('batches', 'select', { data: null });
    const r = await searchAll(' Lin%a"lo ');
    expect(r.map((x) => [x.kind, x.title, x.sub, x.href])).toEqual([
      ['material', 'Linalool', '', '/app/materials/edit/1'],
      ['material', 'L2', '78-70-6', '/app/materials/edit/2'],
      ['formula', 'F', '', '/app/atelier/f'],
      ['formula', 'G', 'C1', '/app/atelier/g'],
    ]);
    expect(db.find('materials')[0].chain).toContainEqual(['or', 'name.ilike.%Linalo%,cas.ilike.%Linalo%']);
    db.reset();
    db.on('materials', 'select', { data: null });
    db.on('formulas', 'select', { data: null });
    db.on('batches', 'select', { data: [{ id: 'b', number: 'B1', product_name: null }, { id: 'c', number: 'B2', product_name: 'P' }] });
    expect((await searchAll('bb')).map((x) => x.sub)).toEqual(['', 'P']);
  });
});

describe('nose training', () => {
  test('assign codes', async () => {
    db.on('materials', 'select', { data: null, error: { message: 'x' } });
    expect(await assignBlindCodes()).toEqual({ ok: false });
    db.reset();
    db.on('materials', 'select', { data: [
      { id: 'a', blind_code: null, parent_id: null, is_solvent: false },
      { id: 'b', blind_code: 'K7', parent_id: null, is_solvent: false },
      { id: 'c', blind_code: null, parent_id: 'a', is_solvent: false },
      { id: 'd', blind_code: null, parent_id: null, is_solvent: true },
    ] });
    db.on('materials', 'update', { error: null });
    expect(await assignBlindCodes()).toEqual({ ok: true, n: 1 });
    expect(db.find('materials', 'update')[0].payload).toEqual({ blind_code: expect.stringMatching(/^[A-Z][2-9]$/) });
    expect(await assignBlindCodes(true)).toEqual({ ok: true, n: 2 });
    expect(db.find('materials', 'update')[1].payload).toEqual({ blind_code: null });
  });
  test('assign code errors', async () => {
    db.on('materials', 'select', { data: null });
    db.on('materials', 'update', { error: { message: 'x' } });
    expect(await assignBlindCodes(true)).toEqual({ ok: false });
    db.reset();
    db.on('materials', 'select', { data: [{ id: 'a', blind_code: null, parent_id: null, is_solvent: false }] });
    db.on('materials', 'update', { error: { message: 'x' } });
    expect(await assignBlindCodes()).toEqual({ ok: false });
  });
  test('answers', async () => {
    expect(await saveTrainingAnswer({ materialId: 'x', mode: 'name', answer: '', correct: true })).toEqual({ ok: false });
    db.on('nose_training', 'insert', { error: null }, { error: { message: 'x' } });
    const a = { materialId: UUID, mode: 'name' as const, answer: ' lin ', correct: true };
    expect(await saveTrainingAnswer(a)).toEqual({ ok: true });
    expect(db.find('nose_training', 'insert')[0].payload).toEqual({ material_id: UUID, mode: 'name', answer: 'lin', correct: true });
    expect(await saveTrainingAnswer(a)).toEqual({ ok: false });
  });
});
