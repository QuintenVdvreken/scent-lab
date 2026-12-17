// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import IdeaGrid, { type IdeaCard } from '@/components/atelier/IdeaGrid';
import { AccordStrip, accordShare } from '@/components/atelier/AccordStrip';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const before = (ms: number) => new Date(NOW - ms).toISOString();
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

const card = (id: string, name: string, over: Partial<IdeaCard> = {}): IdeaCard => ({
  id,
  name,
  code: `F-${id}`,
  status: 'draft',
  statusLabel: 'Draft',
  version: 1,
  notes: 3,
  batches: 0,
  share: { top: 1, heart: 1, base: 2 },
  createdAt: before(DAY),
  editedAt: before(10_000),
  next: { label: 'Weigh it', href: `/app/atelier/${id}?tab=lab` },
  ...over,
});
const cards = [
  card('1', 'Rain', { editedAt: before(10_000), createdAt: before(3 * DAY) }),
  card('2', 'Amber Night', { status: 'testing', editedAt: before(5 * MIN), createdAt: before(1 * DAY) }),
  card('3', 'Citrus', { status: 'approved', editedAt: before(3 * 60 * MIN), createdAt: before(2 * DAY), next: null }),
  card('4', 'Musk', { status: 'odd', editedAt: before(3 * DAY), createdAt: before(4 * DAY), share: { top: 0, heart: 0, base: 0 } }),
  card('5', 'Old', { editedAt: before(60 * DAY), createdAt: before(400 * DAY) }),
  card('6', 'Ancient', { editedAt: before(400 * DAY), createdAt: before(500 * DAY) }),
];
const names = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear();
});

describe('IdeaGrid', () => {
  test('sorts, searches, remembers the sort and shows relative times (English)', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<IdeaGrid cards={cards} nl={false} emptyLabel="No ideas" />);
    expect(names()).toEqual(['Rain', 'Amber Night', 'Citrus', 'Musk', 'Old', 'Ancient']);
    const times = screen.getAllByRole('listitem').map((li) => li.querySelector('time')!.textContent);
    expect(times[0]).toBe('just now');
    expect(times[1]).toBe('5 minutes ago');
    expect(times[2]).toBe('3 hours ago');
    expect(times[3]).toBe('3 days ago');
    expect(times[4]).toMatch(/^\d+ \w+$/);
    expect(times[5]).toMatch(/2025/);
    const citrus = screen.getByRole('heading', { name: 'Citrus' }).closest('li')!;
    expect(within(citrus).getByText('Finished')).toBeInTheDocument();
    expect(within(screen.getByRole('heading', { name: 'Rain' }).closest('li')!).getByRole('link', { name: 'Weigh it' })).toHaveAttribute('href', '/app/atelier/1?tab=lab');
    expect(screen.getAllByRole('img')[0]).toHaveAttribute('aria-label', 'Top 25%, hart 25%, basis 50%');
    expect(within(screen.getByRole('heading', { name: 'Musk' }).closest('li')!).getByRole('img')).toHaveAttribute('aria-label', 'Nog geen noten');

    await user.selectOptions(screen.getByRole('combobox'), 'name');
    expect(names()).toEqual(['Amber Night', 'Ancient', 'Citrus', 'Musk', 'Old', 'Rain']);
    expect(localStorage.getItem('scentlab:atelier-sort')).toBe('name');
    await user.selectOptions(screen.getByRole('combobox'), 'created');
    expect(names()).toEqual(['Amber Night', 'Citrus', 'Rain', 'Musk', 'Old', 'Ancient']);

    await user.type(screen.getByRole('searchbox'), 'f-2');
    expect(names()).toEqual(['Amber Night']);
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(screen.getByText('No idea found for “zzz”.')).toBeInTheDocument();
    unmount();

    render(<IdeaGrid cards={cards} nl={false} emptyLabel="No ideas" />);
    expect(screen.getByRole('combobox')).toHaveValue('created');
  });

  test('Dutch labels, ignores an unknown saved sort, few cards hide the toolbar, empty label', async () => {
    const user = userEvent.setup();
    localStorage.setItem('scentlab:atelier-sort', 'weird');
    const { unmount } = render(<IdeaGrid cards={cards} nl emptyLabel="Nog niets" />);
    expect(screen.getByRole('combobox')).toHaveValue('edited');
    expect(screen.getAllByText('Versie')).toHaveLength(6);
    expect(screen.getByText('Afgerond')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0].querySelector('time')!.textContent).toBe('zonet');
    await user.type(screen.getByRole('searchbox'), 'qq');
    expect(screen.getByText('Geen idee gevonden voor “qq”.')).toBeInTheDocument();
    unmount();
    const few = render(<IdeaGrid cards={cards.slice(0, 2)} nl emptyLabel="Nog niets" />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    few.unmount();
    render(<IdeaGrid cards={[]} nl={false} emptyLabel="No ideas" />);
    expect(screen.getByText('No ideas')).toBeInTheDocument();
  });
});

describe('AccordStrip', () => {
  test('share from lines, custom label', () => {
    expect(accordShare([{ grams: 2, position: 'top' }, { grams: -1, position: 'heart' }, { grams: 3, position: null }, { grams: 1, position: 'base' }])).toEqual({ top: 2, heart: 0, base: 1 });
    render(<AccordStrip share={{ top: 1, heart: 0, base: 0 }} label="Mostly top" className="x" />);
    expect(screen.getByRole('img', { name: 'Mostly top' }).className).toContain('x');
  });
});
