// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  addEvaluation: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  deleteEvaluation: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  createVersionFromDrydown: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; formulaId?: string; version?: number }> => ({ ok: true, formulaId: 'f1', version: 4 })),
}));
vi.mock('@/app/actions/evaluations', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const kids = vi.hoisted(() => ({ schedule: null as Any }));
vi.mock('@/components/batches/SmellSchedule', () => ({
  default: (props: Any) => {
    kids.schedule = props;
    return <div data-testid="schedule" />;
  },
}));

import BatchEvaluations, { type EvalRow } from '@/components/batches/BatchEvaluations';
import type { Drydown } from '@/lib/smell';

const L = {
  fSkin: 'Skin',
  fBlotter: 'Blotter',
  fOpening: 'Opening',
  fHeart: 'Heart',
  fDrydown: 'Drydown',
  fLongevityShort: 'Lasts',
  fHours: '{h} h',
  fProjection: 'Projection',
  fScaleOf: '{n}/5',
  fRating: 'Rating',
  fOffNotes: 'Off notes',
  fVerdict: 'Verdict',
  fKeep: 'Keep',
  fAdjust: 'Adjust',
  fReject: 'Reject',
  fMakeVersionErr: 'Could not make a version',
  week: 'week',
  weeks: 'weeks',
  day: 'day',
  days: 'days',
  hours: 'hours',
  evalErr: 'Enter a time',
  evalSaved: 'Saved',
  errSave: 'Could not save',
  evalDeleted: 'Deleted',
  evalTitle: 'Smelling notes',
  evalCount: '{n} notes',
  evalAvg: 'avg {n}',
  evalWhen: 'When',
  evalIntensity: 'Intensity',
  evalNotes: 'Notes',
  del: 'Delete',
  fDay: 'Day',
  fMakeVersionHelp: 'help',
  fMakeVersion: 'Make v{next}',
  evalAdd: 'Add note',
  evalEmpty: 'No notes yet',
  cancel: 'Cancel',
  save: 'Save',
};
const ROWS: EvalRow[] = [
  { id: 'e1', timepoint_min: 30, intensity: 4, notes: 'Bright', created_at: '2026-12-01T10:00:00Z' },
  { id: 'e2', timepoint_min: 60 * 24, intensity: null, notes: null, created_at: '2026-12-02T10:00:00Z' },
  { id: 'e3', timepoint_min: 60 * 36, intensity: 2, notes: '', created_at: '2026-12-03T10:00:00Z' },
  { id: 'e4', timepoint_min: 60 * 168, intensity: null, notes: 'a week', created_at: '2026-12-04T10:00:00Z' },
  { id: 'e5', timepoint_min: 60 * 336, intensity: null, notes: 'two weeks', created_at: '2026-12-05T10:00:00Z' },
  { id: 'e6', timepoint_min: 60 * 200, intensity: null, notes: 'odd', created_at: '2026-12-06T10:00:00Z' },
];
const dd = (over: Partial<Drydown> = {}): Drydown => ({
  day: 7,
  medium: 'skin',
  opening: ['citrus', 'Ozone'],
  heart: ['floral'],
  drydown: ['woody'],
  longevityH: 6.5,
  projection: 3,
  rating: 4,
  items: {},
  offNotes: 'sour',
  verdict: 'keep',
  ...over,
});
const row = (text: RegExp | string) => screen.getAllByRole('row').find((r) => (typeof text === 'string' ? r.textContent?.includes(text) : text.test(r.textContent ?? '')))!;

beforeEach(() => nav.reset());

describe('BatchEvaluations', () => {
  test('rows show hours, days and weeks, intensity and notes, with a count and average', () => {
    render(<BatchEvaluations batchId="b1" rows={ROWS} L={L} locale="en" />);
    expect(screen.getByText('6 notes, avg 3')).toBeInTheDocument();
    expect(row('Bright')).toHaveTextContent('0.5 hours');
    expect(row('Bright')).toHaveTextContent('4 / 5');
    expect(screen.getAllByRole('row')[2]).toHaveTextContent(/^1 day/);
    expect(screen.getAllByRole('row')[3]).toHaveTextContent(/^1\.5 days/);
    expect(row('a week')).toHaveTextContent(/^1 week/);
    expect(row('two weeks')).toHaveTextContent(/^2 weeks/);
    expect(row('odd')).toHaveTextContent(/^8\.3 days/);
    expect(screen.queryByTestId('schedule')).not.toBeInTheDocument();
  });

  test('no rows: no table and no count; nothing rated: count only', () => {
    const { unmount } = render(<BatchEvaluations batchId="b1" rows={[]} L={L} locale="en" />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/notes,/)).not.toBeInTheDocument();
    unmount();
    render(<BatchEvaluations batchId="b1" rows={[ROWS[1]]} L={L} locale="nl" />);
    expect(screen.getByText('1 notes')).toBeInTheDocument();
  });

  test('add a note: presets, intensity, validation, failure and success', async () => {
    const user = userEvent.setup();
    render(<BatchEvaluations batchId="b1" rows={[]} L={L} locale="en" />);
    // Het formulier staat dicht tot je erom vraagt; Annuleren sluit het weer.
    expect(screen.getByText('No notes yet')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'When' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('textbox', { name: 'When' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    const when = screen.getByRole('textbox', { name: 'When' });
    expect(screen.getByRole('button', { name: '24h' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '1w' }));
    expect(when).toHaveValue('168');
    await user.clear(when);
    await user.type(when, '-1');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a time')).toBeInTheDocument();
    expect(when).toHaveAttribute('aria-invalid', 'true');
    await user.type(when, '2');
    expect(screen.queryByText('Enter a time')).not.toBeInTheDocument();
    await user.clear(when);
    await user.type(when, 'x');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a time')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '4h' }));
    expect(screen.queryByText('Enter a time')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '1h' }));
    await user.click(screen.getByRole('button', { name: '8h' }));
    await user.click(screen.getByRole('button', { name: '2w' }));
    await user.click(screen.getByRole('button', { name: '4w' }));
    await user.click(screen.getByRole('button', { name: '4h' }));
    const group = screen.getByRole('group', { name: 'Intensity' });
    await user.click(within(group).getByRole('button', { name: '5' }));
    expect(within(group).getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true');
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'Soft');
    acts.addEvaluation.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a time')).toBeInTheDocument();
    expect(acts.addEvaluation).toHaveBeenCalledWith('b1', { timepoint_min: 240, intensity: 5, notes: 'Soft' });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Saved'));
    // Bewaard: het formulier klapt weer dicht en begint de volgende keer leeg.
    expect(screen.queryByRole('textbox', { name: 'Notes' })).not.toBeInTheDocument();
    expect(nav.router.refresh).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('');
  });

  test('delete a row; a failed delete', async () => {
    const user = userEvent.setup();
    render(<BatchEvaluations batchId="b1" rows={ROWS.slice(0, 1)} L={L} locale="en" />);
    acts.deleteEvaluation.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Could not save'));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Deleted'));
    expect(acts.deleteEvaluation).toHaveBeenLastCalledWith('e1');
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('drydown notes in one line, the smell schedule and a new version from a drydown', async () => {
    const user = userEvent.setup();
    const drydowns = {
      e1: dd(),
      e2: dd({ day: 14, medium: 'blotter', opening: [], heart: [], drydown: [], longevityH: null, projection: null, rating: null, offNotes: '', verdict: 'adjust' }),
      e3: dd({ day: 28, verdict: 'reject', items: { m: { balance: 'too_weak' } as Any } }),
      e4: dd({ day: 3, verdict: null, items: { m: { balance: 'ok' } as Any } }),
    };
    const schedule = { nextVersion: 3 } as Any;
    let release: (v: Any) => void = () => {};
    acts.createVersionFromDrydown.mockReturnValueOnce(new Promise((r) => (release = r)));
    render(<BatchEvaluations batchId="b1" rows={ROWS.slice(0, 5)} L={L} locale="en" drydowns={drydowns} schedule={schedule} />);
    expect(kids.schedule.evals[4].drydown).toBeNull();
    expect(screen.getByTestId('schedule')).toBeInTheDocument();
    expect(kids.schedule.evals[0]).toEqual({ created_at: ROWS[0].created_at, drydown: drydowns.e1 });
    expect(kids.schedule.locale).toBe('en');
    expect(row('Day 7')).toHaveTextContent('Skin · Opening: Citrus, Ozone · Heart: Floral · Drydown: Woody · Lasts 6.5 h · Projection 3/5 · Rating 4/5 · Off notes: sour · Verdict: Keep');
    expect(row('Day 14')).toHaveTextContent('Blotter · Verdict: Adjust');
    expect(row('Day 28')).toHaveTextContent('Verdict: Reject');
    expect(within(row('Day 7')).queryByRole('button', { name: /Make/ })).not.toBeInTheDocument();
    expect(within(row('Day 3')).queryByRole('button', { name: /Make/ })).not.toBeInTheDocument();
    const make = within(row('Day 14')).getByRole('button', { name: 'Make v3' });
    await user.click(make);
    expect(make).toHaveAttribute('aria-busy', 'true');
    expect(within(row('Day 28')).getByRole('button', { name: 'Make v3' })).toBeDisabled();
    await act(async () => release({ ok: true, formulaId: 'f1', version: 4 }));
    expect(acts.createVersionFromDrydown).toHaveBeenCalledWith('e2');
    expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=4');
    acts.createVersionFromDrydown.mockResolvedValueOnce({ ok: true });
    await user.click(within(row('Day 28')).getByRole('button', { name: 'Make v3' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Could not make a version', 'bad'));
    acts.createVersionFromDrydown.mockResolvedValueOnce({ ok: true, formulaId: 'f2' });
    await user.click(within(row('Day 28')).getByRole('button', { name: 'Make v3' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenLastCalledWith('/app/atelier/f2?tab=lab&v='));
  });

  test('without a next version there is no button', () => {
    const drydowns = { e1: dd({ verdict: 'adjust' }), e2: dd({ verdict: 'adjust', day: 9 }) };
    const { rerender } = render(<BatchEvaluations batchId="b1" rows={ROWS.slice(0, 2)} L={L} locale="nl" drydowns={drydowns} schedule={{ nextVersion: 2 } as Any} />);
    expect(screen.getAllByRole('button', { name: 'Make v2' })).toHaveLength(2);
    rerender(<BatchEvaluations batchId="b1" rows={ROWS.slice(0, 2)} L={L} locale="nl" drydowns={drydowns} schedule={{ nextVersion: null } as Any} />);
    expect(screen.queryByRole('button', { name: /Make/ })).not.toBeInTheDocument();
    expect(kids.schedule.locale).toBe('nl');
  });
});
