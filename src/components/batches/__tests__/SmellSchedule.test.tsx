// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const smell = vi.hoisted(() => ({ points: [] as unknown[], schedule: vi.fn() }));
vi.mock('@/lib/smell', async (orig) => ({
  ...(await orig<object>()),
  smellSchedule: (...args: unknown[]) => {
    smell.schedule(...args);
    return smell.points;
  },
}));

import SmellSchedule from '@/components/batches/SmellSchedule';
import { LOG_SMELL_EVENT, brusselsDay } from '@/lib/smell';

const L = {
  fRowD1: 'Day 1 · {date}',
  fRowD7: 'Day 7 · {date}',
  fRowD14: 'Day 14 · {date}',
  fRowEnd: 'End · {date}',
  fStUpcoming: 'Upcoming',
  fStDue: 'Due',
  fStDone: 'Done',
  fStLate: 'Late',
  fErrDay: 'Day 0 to 365',
  fErrLongevity: 'Hours 0 to 48',
  fSaved: 'Smell saved',
  fTooStrong: 'Too strong',
  fBalanced: 'Balanced',
  fTooWeak: 'Too weak',
  fSchedTitle: 'Smell schedule',
  fSchedEmpty: 'Starts when it matures',
  fLogSmell: 'Log smell',
  fDrawerTitle: 'Log a smell',
  fDrawerDesc: 'What you notice',
  fDay: 'Day',
  fDayHelp: 'Days since maturing',
  fMedium: 'On',
  fBlotter: 'Blotter',
  fSkin: 'Skin',
  fDescriptors: 'Descriptors',
  fOpening: 'Opening',
  fHeart: 'Heart',
  fDrydown: 'Drydown',
  fLongevity: 'Longevity (h)',
  fProjection: 'Projection',
  fRating: 'Rating',
  fPerMaterial: 'Per material',
  fOffNotes: 'Off notes',
  fOffNotesPh: 'Sour?',
  fVerdict: 'Verdict',
  fKeep: 'Keep',
  fAdjust: 'Adjust',
  fReject: 'Reject',
  fErrSave: 'Not saved',
  fRetry: 'Retry',
  fCancel: 'Cancel',
  fSave: 'Save',
};
const iso = (offset: number) => {
  const d = new Date(`${brusselsDay(new Date())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const base = { maturationUntil: iso(21), maturationDays: 28, items: [{ id: 'm1', name: 'Iso E Super' }, { id: 'm2', name: 'Rose' }, { id: 'm1', name: 'Iso E Super' }], nextVersion: 2 };

beforeEach(() => {
  smell.points = [];
});

describe('SmellSchedule', () => {
  test('points with their state; only open points get a button, upcoming only when first', () => {
    smell.points = [
      { key: 'd1', day: 1, date: '2026-12-01', state: 'done', remind: false },
      { key: 'd7', day: 7, date: '2026-12-07', state: 'late', remind: true },
      { key: 'end', day: 28, date: '2026-12-28', state: 'upcoming', remind: false },
    ];
    const { rerender } = render(<SmellSchedule schedule={base} evals={[]} L={L} locale="en" />);
    expect(smell.schedule).toHaveBeenCalledWith({ maturation_until: base.maturationUntil, maturation_days: 28 }, [], expect.any(Date), undefined);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Day 1 · 1 Dec 2026Done');
    expect(within(items[0]).queryByRole('button')).toBeNull();
    expect(within(items[1]).getByRole('button', { name: 'Log smell' })).toBeInTheDocument();
    expect(items[1]).toHaveTextContent('Late');
    expect(within(items[2]).queryByRole('button')).toBeNull();
    smell.points = [
      { key: 'd1', day: 1, date: '2026-12-01', state: 'due', remind: true },
      { key: 'end', day: 28, date: '2026-12-28', state: 'upcoming', remind: false },
    ];
    rerender(<SmellSchedule schedule={{ ...base, defaultDays: 14 }} evals={[]} L={L} locale="en" />);
    expect(screen.getAllByRole('button', { name: 'Log smell' })).toHaveLength(1);
    smell.points = [{ key: 'end', day: 28, date: '2026-12-28', state: 'upcoming', remind: false }];
    rerender(<SmellSchedule schedule={{ ...base, defaultDays: null }} evals={[]} L={L} locale="en" />);
    expect(screen.getAllByRole('button', { name: 'Log smell' })).toHaveLength(1);
  });

  test('day 14 has its own row; a row button opens the one evaluation drawer at that point', async () => {
    const user = userEvent.setup();
    smell.points = [
      { key: 'd7', day: 7, date: '2026-12-07', state: 'done', remind: false },
      { key: 'd14', day: 14, date: '2026-12-14', state: 'due', remind: true },
    ];
    render(<SmellSchedule schedule={base} evals={[]} L={L} locale="en" />);
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Day 14 · 14 Dec 2026Due');
    const heard: unknown[] = [];
    const on = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(LOG_SMELL_EVENT, on);
    await user.click(screen.getByRole('button', { name: 'Log smell' }));
    window.removeEventListener(LOG_SMELL_EVENT, on);
    expect(heard).toEqual(['d14']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('C8: from review on a missed point is "Missed" without a button; the end point keeps its button', () => {
    smell.points = [
      { key: 'd1', day: 1, date: '2026-12-01', state: 'late', remind: false },
      { key: 'd7', day: 7, date: '2026-12-07', state: 'done', remind: false },
      { key: 'end', day: 28, date: '2026-12-28', state: 'late', remind: true },
    ];
    render(<SmellSchedule schedule={{ ...base, pastMaturing: true }} evals={[]} L={{ ...L, r2Missed: 'Missed' }} locale="en" />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Missed');
    expect(within(items[0]).queryByRole('button')).toBeNull();
    expect(items[2]).toHaveTextContent('Late');
    expect(within(items[2]).getByRole('button', { name: 'Log smell' })).toBeInTheDocument();
  });

  test('no maturing date: the empty text', () => {
    render(<SmellSchedule schedule={{ ...base, maturationUntil: null }} evals={[]} L={L} locale="en" />);
    expect(screen.getByText('Starts when it matures')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
