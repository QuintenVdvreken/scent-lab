// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  addDrydown: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  addEvaluation: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
vi.mock('@/app/actions/evaluations', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));

import EvaluationDrawer from '@/components/batches/EvaluationDrawer';
import { EVALUATE_EVENT, LOG_SMELL_EVENT, brusselsDay, openEvaluate, openLogSmell, type SmellPoint } from '@/lib/smell';
import { scentChoices } from '@/lib/materials/families';
import { dict } from '@/lib/i18n/dict';

const L = dict.en;
const iso = (offset: number) => {
  const d = new Date(`${brusselsDay(new Date())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const items = [
  { id: 'm1', name: 'Iso E Super' },
  { id: 'm2', name: 'Rose' },
  { id: 'm1', name: 'Iso E Super' },
];
const points: SmellPoint[] = [
  { key: 'd7', day: 7, date: iso(0), state: 'due', remind: true },
  { key: 'd14', day: 14, date: iso(7), state: 'upcoming', remind: false },
];
const C = scentChoices('en');
const view = (over: Partial<Parameters<typeof EvaluationDrawer>[0]> = {}) => (
  <EvaluationDrawer batchId="b1" items={items} points={points} start={iso(-9)} L={L} locale="en" {...over} />
);
const quick = { medium: 'blotter', opening: [], heart: [], drydown: [], longevityH: null, projection: null, rating: null, items: {}, offNotes: '', verdict: null };

beforeEach(() => {
  nav.reset();
  acts.addDrydown.mockClear();
  acts.addEvaluation.mockClear();
  toast.flash.mockClear();
});

describe('EvaluationDrawer', () => {
  test('log a full drydown: day from today, medium, descriptors per tier, scales, materials, verdict', async () => {
    const user = userEvent.setup();
    render(view());
    act(() => openLogSmell('d7'));
    /* B5: de kop noemt het moment, de dag staat als tekst (geen veld dat het toetsenbord opent). */
    const dialog = screen.getByRole('dialog', { name: 'Smell · day 7' });
    expect(within(dialog).getByTestId('dd-day-text')).toHaveTextContent('Day 7');
    expect(within(dialog).queryByRole('textbox', { name: L.fDay })).toBeNull();
    expect(within(dialog).getByRole('button', { name: L.fSave })).toHaveTextContent('Save');
    await user.click(within(dialog).getByRole('button', { name: L.fSkin }));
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
    await user.click(within(within(dialog).getByRole('group', { name: L.fRating })).getByRole('button', { name: '5' }));
    await user.type(within(dialog).getByRole('textbox', { name: L.hNote }), '  sour  ');
    /* De details */
    expect(within(dialog).queryByRole('textbox', { name: L.fLongevity })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: L.hMoreDetail }));
    expect(within(dialog).getByRole('button', { name: L.hLessDetail })).toHaveAttribute('aria-expanded', 'true');
    await user.type(within(dialog).getByRole('textbox', { name: L.fLongevity }), '6,5');
    const projection = within(dialog).getByRole('group', { name: L.fProjection });
    await user.click(within(projection).getByRole('button', { name: '2' }));
    await user.click(within(projection).getByRole('button', { name: '2' }));
    await user.click(within(projection).getByRole('button', { name: '4' }));
    expect(within(dialog).getAllByRole('group', { name: 'Iso E Super' })).toHaveLength(1);
    const isoGroup = within(dialog).getByRole('group', { name: 'Iso E Super' });
    await user.click(within(isoGroup).getByRole('button', { name: L.fTooWeak }));
    await user.click(within(isoGroup).getByRole('button', { name: L.fTooWeak }));
    await user.click(within(isoGroup).getByRole('button', { name: L.fTooStrong }));
    await user.click(within(within(dialog).getByRole('group', { name: 'Rose' })).getByRole('button', { name: L.fBalanced }));
    const verdict = within(dialog).getByRole('group', { name: L.fVerdict });
    await user.click(within(verdict).getByRole('button', { name: L.fKeep }));
    await user.click(within(verdict).getByRole('button', { name: L.fKeep }));
    await user.click(within(verdict).getByRole('button', { name: L.fReject }));
    await user.click(within(verdict).getByRole('button', { name: L.fAdjust }));
    await user.click(within(dialog).getByRole('button', { name: L.fSave }));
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
    expect(toast.flash).toHaveBeenCalledWith(L.fSaved);
    expect(nav.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('quick save sends only the quick fields and the day; details filled and closed again are left out', async () => {
    const user = userEvent.setup();
    render(view());
    act(() => openLogSmell());
    const dialog = screen.getByRole('dialog');
    /* Met een muis krijgt de eerste score de focus (geen tekstveld); zonder punt: dagen sinds het begin. */
    await waitFor(() => expect(within(within(dialog).getByRole('group', { name: L.fRating })).getByRole('button', { name: '1' })).toHaveFocus());
    expect(within(dialog).getByTestId('dd-day-text')).toHaveTextContent('Day 9');
    await user.click(within(dialog).getByRole('button', { name: L.hMoreDetail }));
    await user.type(within(dialog).getByRole('textbox', { name: L.fLongevity }), '99');
    await user.click(within(within(dialog).getByRole('group', { name: L.fVerdict })).getByRole('button', { name: L.fKeep }));
    await user.click(within(dialog).getByRole('button', { name: L.hLessDetail }));
    await user.click(within(within(dialog).getByRole('group', { name: L.fRating })).getByRole('button', { name: '3' }));
    await user.click(within(dialog).getByRole('button', { name: L.fSave }));
    await waitFor(() => expect(acts.addDrydown).toHaveBeenCalledWith('b1', { ...quick, day: 9, rating: 3 }));
  });

  test('validation focuses the wrong field and clears on typing; a failed save retries', async () => {
    const user = userEvent.setup();
    acts.addDrydown.mockResolvedValueOnce({ ok: false });
    render(view({ items: [] }));
    act(() => void window.dispatchEvent(new Event(LOG_SMELL_EVENT)));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: L.hMoreDetail }));
    expect(within(dialog).queryByText(L.fPerMaterial)).not.toBeInTheDocument();
    /* Wijzigen toont het veld en zet de focus erin. */
    await user.click(within(dialog).getByRole('button', { name: `${L.hChangeDay}: ${L.fDay}` }));
    const day = within(dialog).getByRole('textbox', { name: L.fDay });
    expect(day).toHaveFocus();
    const long = within(dialog).getByRole('textbox', { name: L.fLongevity });
    await user.clear(day);
    await user.type(day, '400');
    await user.type(long, '99');
    await user.click(within(dialog).getByRole('button', { name: L.fSave }));
    expect(within(dialog).getByText(L.fErrDay)).toBeInTheDocument();
    expect(within(dialog).getByText(L.fErrLongevity)).toBeInTheDocument();
    expect(day).toHaveFocus();
    expect(day).toHaveAttribute('aria-describedby', 'dd-day-h dd-day-e');
    await user.type(day, '{Backspace}{Backspace}');
    expect(within(dialog).queryByText(L.fErrDay)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: L.fSave }));
    expect(long).toHaveFocus();
    expect(long).toHaveAttribute('aria-describedby', 'dd-long-e');
    await user.clear(long);
    expect(within(dialog).queryByText(L.fErrLongevity)).not.toBeInTheDocument();
    await user.type(day, 'x');
    await user.type(long, 'y');
    await user.clear(day);
    await user.type(day, '4');
    await user.clear(long);
    await user.click(within(dialog).getByRole('button', { name: L.fSave }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(L.fErrSave);
    expect(acts.addDrydown.mock.calls[0][1]).toMatchObject({ day: 4, longevityH: null, medium: 'blotter', projection: null, verdict: null });
    await user.click(within(dialog).getByRole('button', { name: L.fRetry }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith(L.fSaved));
  });

  test('cancel and Escape close; the day is clamped to 0 and 365; no maturing date means day 0', async () => {
    const user = userEvent.setup();
    const { unmount } = render(view({ start: iso(10), locale: 'nl' }));
    act(() => openEvaluate());
    expect(screen.getByTestId('dd-day-text')).toHaveTextContent('Day 0');
    await user.click(screen.getByRole('button', { name: L.fCancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    unmount();
    const second = render(view({ start: iso(-500) }));
    act(() => openLogSmell('end'));
    expect(screen.getByTestId('dd-day-text')).toHaveTextContent('Day 365');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    second.unmount();
    render(view({ start: null }));
    fireEvent(window, new Event(LOG_SMELL_EVENT));
    expect(await screen.findByTestId('dd-day-text')).toHaveTextContent('Day 0');
  });

  test('the Evaluate event from the Now panel opens the same drawer', async () => {
    render(view({ start: null }));
    fireEvent(window, new Event(EVALUATE_EVENT));
    expect(await screen.findByTestId('dd-day-text')).toHaveTextContent('Day 0');
  });

  test('a timed check (hours after dipping) saves through addEvaluation with the note', async () => {
    const user = userEvent.setup();
    acts.addEvaluation.mockResolvedValueOnce({ ok: false });
    render(view());
    act(() => openLogSmell('d14'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByTestId('dd-day-text')).toHaveTextContent('Day 14');
    await user.type(within(dialog).getByRole('textbox', { name: L.hNote }), ' soft ');
    await user.click(within(dialog).getByRole('button', { name: L.hMoreDetail }));
    const hours = within(dialog).getByRole('textbox', { name: L.evalWhen });
    await user.clear(hours);
    await user.type(hours, 'x');
    await user.click(within(dialog).getByRole('button', { name: L.hSaveTimed }));
    expect(within(dialog).getByText(L.evalErr)).toBeInTheDocument();
    expect(hours).toHaveFocus();
    await user.type(hours, '{Backspace}');
    expect(within(dialog).queryByText(L.evalErr)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: '1w' }));
    expect(within(dialog).getByRole('button', { name: '1w' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(dialog).getByRole('button', { name: '8h' }));
    await user.click(within(within(dialog).getByRole('group', { name: L.evalIntensity })).getByRole('button', { name: '5' }));
    await user.click(within(dialog).getByRole('button', { name: L.hSaveTimed }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(L.fErrSave);
    expect(acts.addEvaluation).toHaveBeenCalledWith('b1', { timepoint_min: 480, intensity: 5, notes: 'soft' });
    await user.click(within(dialog).getByRole('button', { name: L.fRetry }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith(L.evalSaved));
    expect(acts.addEvaluation).toHaveBeenCalledTimes(2);
    expect(acts.addDrydown).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('on a touch screen no text field gets focus, the targets are 48 px and an invalid day shows the plain title (B5)', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
    render(view());
    act(() => openLogSmell('d7'));
    const dialog = screen.getByRole('dialog', { name: 'Smell · day 7' });
    await waitFor(() => expect(dialog.querySelector('form')).toHaveFocus());
    const rating = within(within(dialog).getByRole('group', { name: L.fRating })).getByRole('button', { name: '3' });
    expect(rating).toHaveClass('pointer-coarse:h-12');
    expect(within(dialog).getByRole('button', { name: C[0].label })).toHaveClass('pointer-coarse:h-11');
    expect(within(dialog).getByRole('button', { name: L.fBlotter })).toHaveClass('pointer-coarse:h-11');
    await user.click(within(dialog).getByRole('button', { name: `${L.hChangeDay}: ${L.fDay}` }));
    await user.clear(within(dialog).getByRole('textbox', { name: L.fDay }));
    expect(screen.getByRole('dialog', { name: L.hSmellTitle })).toBeInTheDocument();
    spy.mockRestore();
  });

  test('#log-smell (from the dashboard or the board) opens the drawer on the point that is due, then clears the hash', () => {
    window.history.replaceState(null, '', '/app/batches/b1#log-smell');
    render(view());
    expect(screen.getByRole('dialog', { name: 'Smell · day 7' })).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  test('#log-smell without a due point counts the day from the start', () => {
    window.history.replaceState(null, '', '/app/batches/b1#log-smell');
    render(view({ points: [] }));
    expect(screen.getByTestId('dd-day-text')).toHaveTextContent('Day 9');
  });
});
