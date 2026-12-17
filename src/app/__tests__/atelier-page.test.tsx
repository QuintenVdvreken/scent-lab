import { beforeEach, describe, expect, test, vi } from 'vitest';
import Link from 'next/link';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);

import { Empty, PageHeader } from '@/components/ui';
import IdeaGrid from '@/components/atelier/IdeaGrid';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';

beforeEach(() => resetPage());
const Page = async () => (await import('@/app/app/atelier/page')).default;
const v = (id: string, version: number, notes: string | null = null, created_at = '2026-01-01T10:00:00Z') => ({ id, version, notes, created_at });

describe('atelier', () => {
  test('no ideas yet: one way to start', async () => {
    const tree = await (await Page())({ searchParams: sp({}) });
    expect(findAll(tree, Empty)).toHaveLength(1);
    expect(propsOf(tree, PageHeader).actions).toBeUndefined();
    expect(findAll(tree, NewIdeaLink)).toHaveLength(1);
  });

  test('every idea gets its next step, counts and last change', async () => {
    page.headers = new Headers({ 'x-vercel-ip-timezone': 'Europe/Brussels' });
    page.db.on('formulas', 'select', {
      data: [
        /* Only a name: describe the idea. */
        { id: 'f1', code: 'A', name: 'Bare', status: 'draft', created_at: '2026-01-01T00:00:00Z', updated_at: null, board: null, scent_ideas: null, formula_versions: [] },
        /* An idea in the board answers and notes; lines in grams; a weighed batch with an evaluation by batch. */
        {
          id: 'f2', code: 'B', name: 'Busy', status: 'testing', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
          board: { notes: [{ text: '  ' }, { q: 'why' }], answers: { a: ' rain ' } }, scent_ideas: { items: [1, 2] },
          formula_versions: [v('v1', 1, ' first '), v('v2', 2, null, '2026-12-01T00:00:00Z')],
        },
        /* Archived: no next step. */
        { id: 'f3', code: 'C', name: 'Old', status: 'archived', created_at: '2025-01-01T00:00:00Z', board: { answers: { a: 5 } }, scent_ideas: { items: [] }, formula_versions: [v('v3', 1)] },
        /* Approved: done. */
        { id: 'f4', code: 'D', name: 'Done', status: 'approved', created_at: '2025-01-01T00:00:00Z', board: {}, scent_ideas: null, formula_versions: [v('v4', 1, 'x')] },
        /* Unknown status keeps its own label. */
        { id: 'f5', code: 'E', name: 'Odd', status: 'mystery', created_at: '2025-01-01T00:00:00Z', board: { notes: [{}], answers: { a: 5, b: ' ' } }, scent_ideas: null, formula_versions: [] },
        { id: 'f6', code: 'F', name: 'Answered', status: 'draft', created_at: '2025-01-01T00:00:00Z', board: { answers: { a: ' rain ' } }, scent_ideas: null, formula_versions: [] },
      ],
    });
    page.db.on('formula_items', 'select', { data: [{ version_id: 'v2', material_id: 'm1', grams: '2' }, { version_id: 'v2', material_id: 'm2', grams: null }, { version_id: 'v2', material_id: 'mX', grams: 1 }, { version_id: 'v3', material_id: 'm1', grams: 1 }] });
    page.db.on('batches', 'select', { data: [{ id: 'b1', formula_version_id: 'v2', status: 'weighed', created_at: '2026-12-05T00:00:00Z', maturation_until: null }, { id: 'b2', formula_version_id: 'v1', status: 'finished', created_at: '2026-02-01T00:00:00Z', maturation_until: '2026-03-01' }, { id: 'b3', formula_version_id: null, status: 'planned', created_at: 'x' }] });
    page.db.on('materials', 'select', { data: [{ id: 'm1', note_position: 'top' }, { id: 'm2', note_position: null }] });
    page.db.on('evaluations', 'select', { data: [{ formula_version_id: null, batch_id: 'b1', created_at: '2026-12-10T00:00:00Z' }, { formula_version_id: 'v1', batch_id: null, created_at: '2026-02-10T00:00:00Z' }, { formula_version_id: null, batch_id: 'nope', created_at: '2026-01-01T00:00:00Z' }] });
    const tree = await (await Page())({ searchParams: sp({}) });
    const cards = propsOf(tree, IdeaGrid).cards as Any[];
    expect(cards.map((c) => c.id)).toEqual(['f1', 'f2', 'f4', 'f5', 'f6']);
    expect(cards[4].next.href).toBe('/app/atelier/f6?tab=inspiration&v=1');
    expect(cards[3].next.href).toBe('/app/atelier/f5?tab=inspiration&v=1');
    const [bare, busy, done, odd] = cards;
    expect(bare).toMatchObject({ version: 1, notes: 0, batches: 0, editedAt: '2026-01-01T00:00:00Z', statusLabel: expect.any(String) });
    expect(bare.next.href).toBe('/app/atelier/f1?tab=inspiration&v=1');
    expect(busy).toMatchObject({ version: 2, notes: 1, batches: 2, editedAt: '2026-12-10T00:00:00Z' });
    expect(busy.next.href).toMatch(/^\/app\/atelier\/f2\?tab=\w+&v=2$/);
    expect(done.next).toBeNull();
    expect(odd.statusLabel).toBe('mystery');
    expect(findAll(propsOf(tree, PageHeader).actions, NewIdeaLink)).toHaveLength(1);
    /* Filters: active plus each status that has ideas. */
    const links = findAll(tree, Link);
    expect(links.map((l) => l.props.href)).toEqual(['/app/atelier', '/app/atelier?s=draft', '/app/atelier?s=testing', '/app/atelier?s=approved', '/app/atelier?s=archived']);
    expect(links[0].props['aria-current']).toBe('page');
  });

  test('filters by status, also an empty one, in Dutch', async () => {
    page.locale = 'nl';
    page.db.on('formulas', 'select', { data: [{ id: 'f3', code: 'C', name: 'Old', status: 'archived', created_at: '2025-01-01T00:00:00Z', board: null, scent_ideas: null, formula_versions: [v('v3', 1)] }] });
    let tree = await (await Page())({ searchParams: sp({ s: 'archived' }) });
    expect((propsOf(tree, IdeaGrid).cards as Any[]).map((c) => [c.id, c.next])).toEqual([['f3', null]]);
    expect(propsOf(tree, IdeaGrid).nl).toBe(true);
    tree = await (await Page())({ searchParams: sp({ s: 'testing' }) });
    expect(propsOf(tree, IdeaGrid).cards).toEqual([]);
    expect(findAll(tree, Link).map((l) => l.props.href)).toEqual(['/app/atelier', '/app/atelier?s=testing', '/app/atelier?s=archived']);
    tree = await (await Page())({ searchParams: sp({ s: 'bogus' }) });
    expect(findAll(tree, Link)[0].props['aria-current']).toBe('page');
    page.db.on('formulas', 'select', { data: [{ id: 'f1', code: 'A', name: 'New', status: 'draft', created_at: '2026-01-01T00:00:00Z', board: null, scent_ideas: null, formula_versions: [] }] });
    expect((propsOf(await (await Page())({ searchParams: sp({}) }), IdeaGrid).cards as Any[])[0].next.label).toBe('Beschrijf je idee');
  });
});
