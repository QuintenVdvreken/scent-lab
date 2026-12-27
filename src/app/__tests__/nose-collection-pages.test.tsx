import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';
import Link from 'next/link';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const draft = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ id: '', name: 'From batch' })) }));
vi.mock('@/lib/perfumes/fromBatch', () => ({ perfumeDraftFromBatch: draft.fn }));

import { dict } from '@/lib/i18n/dict';
import { ButtonLink, PageHeader } from '@/components/ui';
import NewFormulaForm from '@/components/NewFormulaForm';
import CollectionList from '@/components/CollectionList';
import SavedToast from '@/components/ui/SavedToast';
import CollectionTabs from '@/components/modules/CollectionTabs';
import PerfumeForm from '@/components/PerfumeForm';
import JournalBoard, { NewJournalButton } from '@/components/journal/JournalBoard';
import NoseTraining from '@/components/training/NoseTraining';
import NoseTabs from '@/components/modules/NoseTabs';
import BlindTests, { NewBlindButton } from '@/components/blind/BlindTests';
import { COLORS } from '@/lib/types';

beforeEach(() => resetPage());
const ID = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';

test('new idea page', async () => {
  const tree = await (await import('@/app/app/atelier/new/page')).default();
  expect(propsOf(tree, NewFormulaForm)).toEqual({ L: dict.en, nl: false });
  expect(propsOf(tree, PageHeader).title).toBe(dict.en.newIdeaTitle);
});

describe('collection', () => {
  test('lists your perfumes and confirms a save', async () => {
    const Page = (await import('@/app/app/collection/page')).default;
    let tree = await Page({ searchParams: sp({}) });
    expect(propsOf(tree, SavedToast).message).toBeNull();
    expect(propsOf(tree, CollectionList).rows).toEqual([]);
    expect(propsOf(propsOf(tree, CollectionTabs).header, PageHeader).actions).toBeUndefined();
    page.db.on('perfumes', 'select', { data: [{ id: 'p1' }] });
    tree = await Page({ searchParams: sp({ saved: 'Rose' }) });
    expect(propsOf(tree, SavedToast).message).toBe(dict.en.perfumeSaved.replace('{name}', 'Rose'));
    expect(propsOf(tree, CollectionList).rows).toHaveLength(1);
    expect(propsOf(propsOf(tree, CollectionTabs).header, PageHeader).actions).toBeTruthy();
  });

  test('edit: a new perfume, one from a batch, an existing one, or not found', async () => {
    const Page = (await import('@/app/app/collection/edit/[id]/page')).default;
    page.db.on('perfumes', 'select', { count: 3 });
    let tree = await Page({ params: sp({ id: 'new' }), searchParams: sp({}) });
    expect(propsOf(tree, PageHeader).title).toBe(dict.en.newPerfume);
    expect(propsOf(tree, PerfumeForm)).toMatchObject({ initial: null, defaultColor: COLORS[3 % COLORS.length] });

    page.db.reset();
    tree = await Page({ params: sp({ id: 'new' }), searchParams: sp({ fromBatch: 'b1' }) });
    expect(draft.fn).toHaveBeenCalledWith(page.db.client, 'b1', dict.en.ownStudioHouse);
    expect(propsOf(tree, PerfumeForm)).toMatchObject({ initial: { name: 'From batch' }, defaultColor: COLORS[0] });

    page.db.on('perfumes', 'select', { data: { id: ID, name: 'Mine' } }, { count: 1 });
    tree = await Page({ params: sp({ id: ID }), searchParams: sp({}) });
    expect(propsOf(tree, PageHeader).title).toBe(dict.en.editPerfume);
    expect(propsOf(tree, PerfumeForm).initial).toEqual({ id: ID, name: 'Mine' });

    await expect(Page({ params: sp({ id: 'nope' }), searchParams: sp({}) })).rejects.toBeInstanceOf(NotFoundError);
    page.db.reset();
    await expect(Page({ params: sp({ id: ID }), searchParams: sp({}) })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('nose', () => {
  test('journal signs photo links and fills gaps', async () => {
    const Page = (await import('@/app/app/journal/page')).default;
    let tree = await Page();
    expect(propsOf(tree, JournalBoard).entries).toEqual([]);
    expect(propsOf(tree, PageHeader).actions).toBeUndefined();
    expect(page.db.storage.createSignedUrls).not.toHaveBeenCalled();

    page.db.on('scent_journal', 'select', {
      data: [
        { id: 'j1', title: 'Rain', body: null, place: null, moods: null, smelled_on: '2026-12-01', photo_path: 'a.jpg', formula_id: null },
        { id: 'j2', title: 'Sea', body: 'Salt', place: 'Ostend', moods: ['calm'], smelled_on: '2026-12-02', photo_path: 'gone.jpg', formula_id: 'f1' },
        { id: 'j3', title: 'Pine', body: '', place: null, moods: [], smelled_on: '2026-12-03', photo_path: null, formula_id: null },
      ],
    });
    page.db.storage.createSignedUrls.mockResolvedValueOnce({ data: [{ path: 'a.jpg', signedUrl: 'https://s/a' }, { path: 'gone.jpg', signedUrl: null }, { path: null, signedUrl: 'x' }], error: null } as Any);
    page.locale = 'nl';
    tree = await Page();
    const entries = propsOf(tree, JournalBoard).entries;
    expect(entries.map((e: Any) => e.photo_url)).toEqual(['https://s/a', null, null]);
    expect(entries[0]).toMatchObject({ body: '', moods: [] });
    expect(propsOf(tree, PageHeader).title).toBe('Geurdagboek');
    expect(findAll(tree, NewJournalButton)).toHaveLength(1);

    page.db.on('scent_journal', 'select', { data: [{ id: 'j1', title: 'x', photo_path: 'a.jpg', smelled_on: 'd' }] });
    page.db.storage.createSignedUrls.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as Any);
    expect(propsOf(await Page(), JournalBoard).entries[0].photo_url).toBeNull();
    page.db.on('scent_journal', 'select', { data: null, error: { message: 'x' } });
    expect(propsOf(await Page(), JournalBoard).entries).toEqual([]);
  });

  test('training uses coded materials, your own words and your level', async () => {
    const Page = (await import('@/app/app/training/page')).default;
    page.user = { id: 'u', user_metadata: { experience: 'pro' } };
    page.db.on('materials', 'select', {
      data: [
        { id: 'm1', name: 'Iso E', family: ' Woody ', odor_desc: 'Velvet', blind_code: 'A1', parent_id: null, is_solvent: false },
        { id: 'm2', name: 'Hedione', family: '  ', odor_desc: null, blind_code: 'B2', parent_id: null, is_solvent: false },
        { id: 'm3', name: 'Ambrox', family: null, odor_desc: 'x'.repeat(250), blind_code: null, parent_id: null, is_solvent: false },
        { id: 'm4', name: 'Iso E 10%', family: null, odor_desc: null, blind_code: 'C', parent_id: 'm1', is_solvent: false },
        { id: 'm5', name: 'DPG', family: null, odor_desc: null, blind_code: 'D', parent_id: null, is_solvent: true },
      ],
    });
    page.db.on('nose_training', 'select', { data: [{ material_id: 'm1', correct: true }] });
    page.db.on('material_impressions', 'select', { data: [{ material_id: 'm2', words: 'newest' }, { material_id: 'm2', words: 'older' }, { material_id: 'm1', words: '  ' }, { material_id: 'mX', words: 'unknown' }] });
    let tree = await Page();
    const p = propsOf(tree, NoseTraining);
    expect(p.materials).toEqual([
      { id: 'm1', name: 'Iso E', family: 'Woody', code: 'A1' },
      { id: 'm2', name: 'Hedione', family: null, code: 'B2' },
    ]);
    expect(p.uncoded).toBe(1);
    expect(p.info).toEqual({ m1: { words: 'Velvet' }, m2: { words: 'newest' }, m3: { words: 'x'.repeat(200) } });
    expect(p).toMatchObject({ defaultMode: 'name', levelLabel: dict.en.lvlPro, answers: [{ material_id: 'm1', correct: true }], nl: false });

    page.user = null;
    page.db.reset();
    page.db.on('materials', 'select', { data: [{ id: 'm3', name: 'Ambrox', family: null, odor_desc: null, blind_code: null, parent_id: null, is_solvent: false }] });
    page.locale = 'nl';
    tree = await Page();
    expect(propsOf(tree, NoseTraining)).toMatchObject({ materials: [], answers: [], defaultMode: 'family', levelLabel: null, nl: true });
    expect(propsOf(propsOf(tree, NoseTabs).header, PageHeader).title).toBe('Neustraining');

    page.db.reset();
    tree = await Page();
    expect(findAll(tree, NoseTraining)).toHaveLength(0);
    expect(propsOf(tree, ButtonLink).href).toBe('/app/materials');
  });

  test('the nose hub counts what you saved', async () => {
    const Page = (await import('@/app/app/nose/page')).default;
    page.db.on('scent_journal', 'select', { count: 4 });
    page.db.on('blind_tests', 'select', { count: 0 });
    const tree = await Page();
    const links = findAll(tree, Link);
    expect(links.map((l) => l.props.href)).toEqual(['/app/journal', '/app/training', '/app/blind']);
    expect(textOf(links[0])).toContain(dict.en.dSaved.replace('{n}', '4'));
    expect(textOf(links[1])).not.toContain(dict.en.dSaved.replace('{n}', ''));
    expect(textOf(links[2])).toContain(dict.en.dSaved.replace('{n}', '0'));
    expect(propsOf(propsOf(tree, NoseTabs).header, PageHeader).title).toBe(dict.en.dNose);
  });

  test('blind tests list batches by name and version and open a valid test', async () => {
    const Page = (await import('@/app/app/blind/page')).default;
    page.db.on('blind_tests', 'select', { data: [{ id: 't1' }] });
    page.db.on('batches', 'select', {
      data: [
        { id: 'b1', number: 'B-1', product_name: 'Prod', snapshot: { formula_name: 'Rose', version: 2 } },
        { id: 'b2', number: 'B-2', product_name: 'Prod', snapshot: null },
        { id: 'b3', number: 'B-3', product_name: null, snapshot: {} },
      ],
    });
    let tree = await Page({ searchParams: sp({ t: ID }) });
    const p = propsOf(tree, BlindTests);
    expect(p.batches.map((b: Any) => b.label)).toEqual(['Rose v2 (B-1)', 'Prod (B-2)', 'B-3 (B-3)']);
    expect(p).toMatchObject({ tests: [{ id: 't1' }], openId: ID, nl: false });
    expect(findAll(propsOf(tree, PageHeader).actions, NewBlindButton)).toHaveLength(1);

    page.db.reset();
    page.db.on('blind_tests', 'select', { data: null, error: { message: 'x' } });
    page.locale = 'nl';
    tree = await Page({ searchParams: sp({ t: 'nope' }) });
    expect(propsOf(tree, BlindTests)).toMatchObject({ tests: [], batches: [], openId: undefined, nl: true });
    expect(propsOf(tree, PageHeader)).toMatchObject({ title: 'Blindtest', actions: undefined });
    page.db.reset();
    tree = await Page({ searchParams: sp({}) });
    expect(propsOf(tree, BlindTests).tests).toEqual([]);
  });
});
