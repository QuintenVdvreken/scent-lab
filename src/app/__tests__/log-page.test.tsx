import { beforeEach, describe, expect, test, vi } from 'vitest';
import Link from 'next/link';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const h = vi.hoisted(() => ({ events: [] as Any[], source: null as Any, run: 0, best: 0, modules: { collection: true, mixlab: true } }));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/lib/activity', async (orig) => {
  const real = await orig<typeof import('@/lib/activity')>();
  return {
    ...real,
    buildActivity: (source: Any) => {
      h.source = source;
      return h.events;
    },
    streak: () => h.run,
    bestStreak: () => h.best,
  };
});

beforeEach(() => {
  resetPage();
  h.events = [];
  h.run = 0;
  h.best = 0;
  h.modules = { collection: true, mixlab: true };
});
const Page = async () => (await import('@/app/app/log/page')).default;
const iso = (daysAgo: number, time = 'T10:30:00Z') => new Date(Date.now() - daysAgo * 864e5).toISOString().slice(0, 10) + time;
const sections = (tree: Any) => findAll(tree, 'section').filter((s) => s.props['aria-label'] !== 'Your activity' && s.props['aria-label'] !== 'Je activiteit');

describe('logbook', () => {
  test('nothing yet', async () => {
    h.best = 1;
    const tree = await (await Page())({ searchParams: sp({}) });
    const text = textOf(tree);
    expect(text).toContain('Nothing yet.');
    expect(text).toContain('Best streak');
    expect(text).toContain('1day');
    expect(text).toContain('One action today starts a new streak.');
    expect(h.source).toEqual({ formulas: [], versions: [], batches: [], evaluations: [], materials: [], perfumes: [], mixes: [] });
  });

  test('groups events per day with icons, details and times', async () => {
    h.run = 3;
    page.db.on('perfumes', 'select', { data: [{ id: 'p1' }] });
    page.db.on('mixes', 'select', { data: [{ id: 'x1' }] });
    h.events = [
      { id: 'e1', kind: 'idea', title: 'Rose', detail: 'New idea', at: iso(0), href: '/app/atelier/f1' },
      { id: 'e2', kind: 'batch', title: 'B-1', detail: null, at: iso(0, 'T00:00:00Z'), href: null },
      { id: 'e3', kind: 'evaluation', title: 'Eval', at: iso(1) },
      { id: 'e4', kind: 'material', title: 'Iso E', at: iso(1), href: '/app/materials/edit/m1' },
      { id: 'e5', kind: 'release', title: 'Old', at: iso(10).slice(0, 10) },
      { id: 'e6', kind: 'version', title: 'v2', at: iso(20) },
      { id: 'e7', kind: 'perfume', title: 'P', at: iso(30) },
      { id: 'e8', kind: 'mix', title: 'M', at: iso(40) },
    ];
    let tree = await (await Page())({ searchParams: sp({}) });
    expect(h.source.perfumes).toEqual([{ id: 'p1' }]);
    expect(h.source.mixes).toEqual([{ id: 'x1' }]);
    const days = sections(tree);
    expect(days.map((d) => d.props['aria-label']).slice(0, 2)).toEqual(['Today', 'Yesterday']);
    expect(days).toHaveLength(6);
    expect(findAll(days[0], 'time')).toHaveLength(1);
    expect(textOf(days[0])).toContain('New idea');
    const text = textOf(tree);
    expect(text).toContain('Streak');
    expect(text).toContain('3days');
    expect(text).not.toContain('One action today');
    expect(findAll(tree, Link).filter((l) => l.props.href.startsWith('/app/log'))[0].props['aria-current']).toBe('page');

    tree = await (await Page())({ searchParams: sp({ f: 'library' }) });
    expect(sections(tree).flatMap((s) => findAll(s, 'li')).length).toBe(3);
    expect(findAll(tree, Link).find((l) => l.props.href === '/app/log?f=library')!.props['aria-current']).toBe('page');
  });

  test('in Dutch, with modules off and a busy calendar', async () => {
    page.locale = 'nl';
    h.modules = { collection: false, mixlab: false };
    h.run = 1;
    h.events = [
      ...Array.from({ length: 5 }, (_, i) => ({ id: `a${i}`, kind: 'idea', title: 'x', at: iso(0) })),
      { id: 'c', kind: 'idea', title: 'x', at: iso(1) },
      ...Array.from({ length: 3 }, (_, i) => ({ id: `b${i}`, kind: 'idea', title: 'x', at: iso(2) })),
    ];
    let tree = await (await Page())({ searchParams: sp({ f: 'nope' }) });
    expect(h.source.perfumes).toEqual([]);
    expect(h.source.mixes).toEqual([]);
    expect(sections(tree).map((d) => d.props['aria-label']).slice(0, 2)).toEqual(['Vandaag', 'Gisteren']);
    const text = textOf(tree);
    expect(text).toContain('Reeks');
    expect(text).toContain('1dag');
    expect(text).toContain('Deze maand');
    h.run = 0;
    h.best = 4;
    h.events = [];
    tree = await (await Page())({ searchParams: sp({}) });
    expect(textOf(tree)).toContain('Beste reeks');
    expect(textOf(tree)).toContain('4dagen');
    expect(textOf(tree)).toContain('Eén actie vandaag start een nieuwe reeks.');
    expect(textOf(tree)).toContain('Nog niets te zien.');
  });
});
