// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ addDrydown: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/evaluations', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const smell = vi.hoisted(() => ({ points: [] as unknown[], schedule: vi.fn() }));
vi.mock('@/lib/smell', async (orig) => ({
  ...(await orig<object>()),
  smellSchedule: (...args: unknown[]) => {
    smell.schedule(...args);
    return smell.points;
  },
}));

import SmellSchedule from '@/components/batches/SmellSchedule';
import { EVALUATE_EVENT, LOG_SMELL_EVENT, brusselsDay } from '@/lib/smell';
import { scentChoices } from '@/lib/materials/families';

const L = {
  fRowD1: 'Day 1 · {date}',
  fRowD7: 'Day 7 · {date}',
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
const C = scentChoices('en');

beforeEach(() => {
  nav.reset();
  smell.points = [];
});

describe('SmellSchedule', () => {
  test('points with their state; only open points get a button, upcoming only when first', () => {
    smell.points = [
      { key: 'd1', day: 1, date: '2026-12-01', state: 'done', remind: false },
      { key: 'd7', day: 7, date: '2026-12-07', state: 'late', remind: true },
      { key: 'end', day: 28, date: '2026-12-28', state: 'upcoming', remind: false },
    ];
    const { rerender } = render(<SmellSchedule batchId="b1" schedule={base} evals={[]} L={L} locale="en" />);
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
    rerender(<SmellSchedule batchId="b1" schedule={{ ...base, defaultDays: 14 }} evals={[]} L={L} locale="en" />);
    expect(screen.getAllByRole('button', { name: 'Log smell' })).toHaveLength(1);
    smell.points = [{ key: 'end', day: 28, date: '2026-12-28', state: 'upcoming', remind: false }];
    rerender(<SmellSchedule batchId="b1" schedule={{ ...base, defaultDays: null }} evals={[]} L={L} locale="en" />);
    expect(screen.getAllByRole('button', { name: 'Log smell' })).toHaveLength(1);
  });

  test('log a full drydown: day from today, medium, descriptors per tier, scales, materials, verdict', async () => {
    const user = userEvent.setup();
    smell.points = [{ key: 'd7', day: 7, date: '2026-12-07', state: 'due', remind: true }];
    render(<SmellSchedule batchId="b1" schedule={base} evals={[]} L={L} locale="en" />);
    await user.click(screen.getByRole('button', { name: 'Log smell' }));
    const dialog = screen.getByRole('dialog', { name: 'Log a smell' });
    expect(within(dialog).getByRole('textbox', { name: 'Day' })).toHaveValue('7');
    await user.click(within(dialog).getByRole('button', { name: 'Skin' }));
    // descriptors: toggle on and off, per tier, with counts
    const words = () => within(dialog).getByRole('group', { name: /^(Opening|Heart|Drydown)$/ });
    await user.click(within(words()).getByRole('button', { name: C[0].label }));
    await user.click(within(words()).getByRole('button', { name: C[1].label }));
    await user.click(within(words()).getByRole('button', { name: C[1].label }));
    expect(within(dialog).getByRole('button', { name: 'Opening · 1' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Heart' }));
    expect(words()).toHaveAccessibleName('Heart');
    await user.click(within(words()).getByRole('button', { name: C[2].label }));
    await user.click(within(dialog).getByRole('button', { name: 'Drydown' }));
    expect(words()).toHaveAccessibleName('Drydown');
    await user.click(within(words()).getByRole('button', { name: C[3].label }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Longevity (h)' }), '6,5');
    const projection = within(dialog).getByRole('group', { name: 'Projection' });
    await user.click(within(projection).getByRole('button', { name: '2' }));
    await user.click(within(projection).getByRole('button', { name: '2' }));
    await user.click(within(projection).getByRole('button', { name: '4' }));
    await user.click(within(within(dialog).getByRole('group', { name: 'Rating' })).getByRole('button', { name: '5' }));
    expect(within(dialog).getAllByRole('group', { name: 'Iso E Super' })).toHaveLength(1);
    const iso = within(dialog).getByRole('group', { name: 'Iso E Super' });
    await user.click(within(iso).getByRole('button', { name: 'Too weak' }));
    await user.click(within(iso).getByRole('button', { name: 'Too weak' }));
    await user.click(within(iso).getByRole('button', { name: 'Too strong' }));
    await user.click(within(within(dialog).getByRole('group', { name: 'Rose' })).getByRole('button', { name: 'Balanced' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Off notes' }), '  sour  ');
    const verdict = within(dialog).getByRole('group', { name: 'Verdict' });
    await user.click(within(verdict).getByRole('button', { name: 'Keep' }));
    await user.click(within(verdict).getByRole('button', { name: 'Keep' }));
    await user.click(within(verdict).getByRole('button', { name: 'Reject' }));
    await user.click(within(verdict).getByRole('button', { name: 'Adjust' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(acts.addDrydown).toHaveBeenCalled());
    expect(acts.addDrydown).toHaveBeenCalledWith('b1', {
      day: 7,
      medium: 'skin',
      opening: [C[0].key],
      heart: [C[2].key],
      drydown: [C[3].key],
      longevityH: 6.5,
      projection: 4,
      rating: 5,
      items: { m1: { balance: 'too_strong' }, m2: { balance: 'balanced' } },
      offNotes: 'sour',
      verdict: 'adjust',
    });
    expect(toast.flash).toHaveBeenCalledWith('Smell saved');
    expect(nav.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('validation focuses the wrong field and clears on typing; a failed save retries', async () => {
    const user = userEvent.setup();
    acts.addDrydown.mockResolvedValueOnce({ ok: false });
    render(<SmellSchedule batchId="b1" schedule={{ ...base, items: [] }} evals={[]} L={L} locale="en" />);
    expect(screen.getByText('Starts when it matures')).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event(LOG_SMELL_EVENT)));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByText('Per material')).not.toBeInTheDocument();
    const day = within(dialog).getByRole('textbox', { name: 'Day' });
    const long = within(dialog).getByRole('textbox', { name: 'Longevity (h)' });
    await user.clear(day);
    await user.type(day, '400');
    await user.type(long, '99');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Day 0 to 365')).toBeInTheDocument();
    expect(within(dialog).getByText('Hours 0 to 48')).toBeInTheDocument();
    expect(day).toHaveFocus();
    expect(day).toHaveAttribute('aria-describedby', 'dd-day-h dd-day-e');
    await user.type(day, '{Backspace}{Backspace}');
    expect(within(dialog).queryByText('Day 0 to 365')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(long).toHaveFocus();
    expect(long).toHaveAttribute('aria-describedby', 'dd-long-e');
    await user.clear(long);
    expect(within(dialog).queryByText('Hours 0 to 48')).not.toBeInTheDocument();
    await user.type(day, 'x');
    await user.type(long, 'y');
    await user.clear(day);
    await user.type(day, '4');
    await user.clear(long);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Not saved');
    expect(acts.addDrydown.mock.calls[0][1]).toMatchObject({ day: 4, longevityH: null, medium: 'blotter', projection: null, verdict: null });
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Smell saved'));
  });

  test('cancel and Escape close; the day is clamped to 0 and 365; no maturing date means day 0', async () => {
    const user = userEvent.setup();
    smell.points = [{ key: 'end', day: 28, date: '2026-12-28', state: 'due', remind: true }];
    const { unmount } = render(<SmellSchedule batchId="b1" schedule={{ ...base, maturationUntil: iso(400) }} evals={[]} L={L} locale="nl" />);
    await user.click(screen.getByRole('button', { name: 'Log smell' }));
    expect(screen.getByRole('textbox', { name: 'Day' })).toHaveValue('0');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    unmount();
    const second = render(<SmellSchedule batchId="b1" schedule={{ ...base, maturationUntil: iso(-500) }} evals={[]} L={L} locale="en" />);
    await user.click(screen.getByRole('button', { name: 'Log smell' }));
    expect(screen.getByRole('textbox', { name: 'Day' })).toHaveValue('365');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    second.unmount();
    render(<SmellSchedule batchId="b1" schedule={{ ...base, maturationUntil: null }} evals={[]} L={L} locale="en" />);
    fireEvent(window, new Event(LOG_SMELL_EVENT));
    expect(await screen.findByRole('textbox', { name: 'Day' })).toHaveValue('0');
  });

  test('the Evaluate event from the Now panel opens the same drawer', async () => {
    render(<SmellSchedule batchId="b1" schedule={{ ...base, maturationUntil: null }} evals={[]} L={L} locale="en" />);
    fireEvent(window, new Event(EVALUATE_EVENT));
    expect(await screen.findByRole('textbox', { name: 'Day' })).toHaveValue('0');
  });
});
