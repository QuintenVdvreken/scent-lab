// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type R = { ok: boolean; version?: number };
const acts = vi.hoisted(() => ({
  dipRound: vi.fn(async (_id: string): Promise<R> => ({ ok: true })),
  pickWinner: vi.fn(async (..._a: unknown[]): Promise<R> => ({ ok: true, version: 4 })),
  saveMoment: vi.fn(async (..._a: unknown[]): Promise<R> => ({ ok: true })),
  weighRound: vi.fn(async (..._a: unknown[]): Promise<R> => ({ ok: true })),
}));
vi.mock('@/app/actions/rounds', () => acts);

import RoundSession, { type Strip, type RoundEval } from '@/components/rounds/RoundSession';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const ago = (min: number) => new Date(NOW - min * 60000).toISOString();
const items = (iso: number) => [
  { material_id: 'iso', name: 'Iso E', planned_g: iso },
  { material_id: 'berg', name: 'Bergamot', planned_g: 0.3 },
];
const strips = (weighed = false): Strip[] => [
  { batchId: 'ba', number: 'R-1A', mod: 'A', change: '', version: 3, status: 'planned', weighed, items: items(1) },
  { batchId: 'bb', number: 'R-1B', mod: 'B', change: 'Iso E +25%', version: null, status: 'planned', weighed, items: items(1.25) },
  { batchId: 'bc', number: 'R-1C', mod: 'C', change: 'Without Bergamot', version: null, status: 'planned', weighed, items: [{ material_id: 'iso', name: 'Iso E', planned_g: 1 }, { material_id: 'oud', name: 'Oud', planned_g: 0.1 }] },
];
const evals: RoundEval[] = [
  { batch_id: 'ba', timepoint_min: 0, intensity: 4, notes: '♥ fresh', created_at: ago(80) },
  { batch_id: 'bb', timepoint_min: 0, intensity: null, notes: 'flat', created_at: ago(80) },
  { batch_id: 'ba', timepoint_min: 60, intensity: 3, notes: null, created_at: ago(20) },
];

function view(over: Partial<React.ComponentProps<typeof RoundSession>> = {}) {
  const props = { roundId: 'r1', formulaId: 'f1', strips: strips(), dippedAt: null, winner: null, evaluations: [], nl: false, ...over };
  return { ...render(<RoundSession {...props} />), props };
}

beforeEach(() => { nav.reset(); localStorage.clear(); vi.spyOn(Date, 'now').mockReturnValue(NOW); });
afterEach(() => vi.useRealTimers());

describe('RoundSession', () => {
  test('step 1: weighing sheet, ticks, differences, save (fail then ok)', async () => {
    const user = userEvent.setup();
    view();
    expect(screen.getByRole('heading', { name: 'One weighing sheet for all samples' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dip blotters/ })).toBeDisabled();
    const row = screen.getByRole('checkbox', { name: 'Iso E weighed' }).closest('tr')!;
    expect(within(row).getByText('1.250 g').className).toContain('font-semibold');
    expect(screen.getByText('Oud').closest('tr')!.textContent).toContain('–');
    await user.click(screen.getByRole('checkbox', { name: 'Iso E weighed' }));
    expect(within(row).getByText('Iso E').className).toContain('line-through');
    await user.click(screen.getByRole('checkbox', { name: 'Iso E weighed' }));
    expect(within(row).getByText('Iso E').className).not.toContain('line-through');
    acts.weighRound.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'All weighed' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not save the weighing.', tone: 'bad' }));
    acts.weighRound.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'All weighed' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'All weighed' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Dip the blotters' })).toBeInTheDocument());
    expect(acts.weighRound).toHaveBeenLastCalledWith('r1', ['ba', 'bb', 'bc']);
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('step 2: dip (fail then ok); blind mode hides names and uses codes', async () => {
    const user = userEvent.setup();
    const { rerender, props } = view({ strips: strips(true) });
    expect(screen.getByRole('heading', { name: 'Dip the blotters' })).toBeInTheDocument();
    expect(screen.getByText(/Write the letter on each blotter/)).toBeInTheDocument();
    expect(screen.getByText('Version 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Smell blind' }));
    expect(localStorage.getItem('round-blind-r1')).toBe('1');
    expect(screen.getAllByText('Hidden')).toHaveLength(3);
    expect(screen.getByText(/Write the code on each blotter/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Blind: on' }));
    expect(localStorage.getItem('round-blind-r1')).toBe('0');
    acts.dipRound.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'The blotters are dipped' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'That did not work. Try again.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'The blotters are dipped' }));
    await waitFor(() => expect(acts.dipRound).toHaveBeenCalledTimes(2));
    rerender(<RoundSession {...props} strips={strips(true)} dippedAt={ago(0)} />);
    expect(await screen.findByRole('tab', { name: 'Right away' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Dip blotters/ }));
    expect(screen.getByRole('button', { name: 'Dipped' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Weigh/ }));
    expect(screen.getByRole('button', { name: 'Everything is weighed' })).toBeDisabled();
  });

  test('step 3: moments, timing texts, save a moment, saved moments', async () => {
    const user = userEvent.setup();
    view({ strips: strips(true), dippedAt: ago(90), evaluations: evals });
    expect(screen.getByText(/After four hours is the next moment/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'After an hour' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByText('Nothing noted.')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Go to choosing' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Right away' }));
    expect(screen.getByText('fresh')).toBeInTheDocument();
    expect(screen.getByLabelText('4/5')).toBeInTheDocument();
    expect(screen.getByText('flat')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'After four hours' }));
    expect(screen.getByText('This moment is in 2 h 30 min. You can already take notes.')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save this moment' });
    expect(save).toBeDisabled();
    const card = (label: string) => screen.getAllByRole('listitem').find((li) => li.querySelector('span')?.textContent === label)!;
    await user.click(within(card('A')).getByRole('radio', { name: '3' }));
    await user.click(within(card('A')).getByRole('radio', { name: '3' }));
    await user.click(within(card('A')).getByRole('radio', { name: '5' }));
    await user.click(within(card('B')).getByRole('button', { name: 'woody' }));
    await user.click(within(card('B')).getByRole('button', { name: 'sweet' }));
    await user.click(within(card('B')).getByRole('button', { name: 'woody' }));
    await user.type(within(card('C')).getByPlaceholderText('What do you smell?'), ' musky ');
    await user.click(within(card('C')).getByRole('button', { name: 'Favourite' }));
    await user.click(within(card('C')).getByRole('button', { name: 'Favourite' }));
    await user.click(within(card('B')).getByRole('button', { name: 'Favourite' }));
    acts.saveMoment.mockResolvedValueOnce({ ok: false });
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not save. Try again.', tone: 'bad' }));
    acts.saveMoment.mockRejectedValueOnce(new Error('x'));
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'After four hours saved.', tone: 'ok' }));
    expect(acts.saveMoment).toHaveBeenLastCalledWith('r1', { minutes: 240, favourite: 'bb', strips: [
      { batchId: 'ba', intensity: 5, notes: '' },
      { batchId: 'bb', intensity: null, notes: 'sweet' },
      { batchId: 'bc', intensity: null, notes: 'musky' },
    ] });
    await user.click(screen.getByRole('button', { name: 'Go to choosing' }));
    expect(screen.getByRole('heading', { name: 'Which becomes your next version?' })).toBeInTheDocument();
  });

  test('timing: next moment soon, all moments passed, the clock ticks', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { unmount } = view({ strips: strips(true), dippedAt: ago(30) });
    expect(screen.getByText('The next moment is in 30 min.')).toBeInTheDocument();
    vi.mocked(Date.now).mockReturnValue(NOW + 60000);
    await act(async () => { vi.advanceTimersByTime(30000); });
    expect(screen.getByText('The next moment is in 29 min.')).toBeInTheDocument();
    unmount();
    view({ strips: strips(true), dippedAt: ago(3000) });
    expect(screen.getByText(/All moments have passed/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Next day' })).toHaveAttribute('aria-selected', 'true');
  });

  test('step 4: choose a winner (fail then ok) and continue in the lab', async () => {
    const user = userEvent.setup();
    view({ strips: strips(true), dippedAt: ago(90), evaluations: evals });
    await user.click(screen.getByRole('button', { name: /Choose/ }));
    expect(screen.getByText('As it was')).toBeInTheDocument();
    expect(screen.getAllByText(/times favourite/)[0]).toHaveTextContent('1 times favourite');
    expect(screen.getAllByText('Right away:')[0].parentElement).toHaveTextContent('fresh');
    acts.pickWinner.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Pick B' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not pick. Try again.', tone: 'bad' }));
    acts.pickWinner.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Pick B' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'Pick B' }));
    expect(await screen.findByRole('link', { name: 'Continue in The Lab' })).toHaveAttribute('href', '/app/atelier/f1?tab=lab&v=4');
    expect(screen.getByText('That is now version 4.')).toBeInTheDocument();
  });

  test('a winner without a new version number; no formula', async () => {
    const user = userEvent.setup();
    acts.pickWinner.mockResolvedValueOnce({ ok: true });
    const { unmount } = view({ strips: strips(true), dippedAt: ago(90) });
    await user.click(screen.getByRole('button', { name: /Choose/ }));
    await user.click(screen.getByRole('button', { name: 'Pick A' }));
    expect(await screen.findByRole('link', { name: 'Continue in The Lab' })).toHaveAttribute('href', '/app/atelier/f1?tab=lab');
    unmount();
    view({ strips: strips(true), dippedAt: ago(90), winner: 'bc', formulaId: null });
    expect(screen.queryByRole('link')).toBeNull();
  });

  test('a decided round shows the winner, revealed even when blind was on', () => {
    localStorage.setItem('round-blind-r1', '1');
    view({ strips: strips(true), dippedAt: ago(3000), winner: 'bb', evaluations: evals });
    expect(screen.getByRole('heading', { name: 'The winner' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pick/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Smell blind|Blind: on/ })).toBeNull();
    expect(screen.getAllByText('Iso E +25%').length).toBeGreaterThan(0);
  });

  test('blind in step 3 and 4 uses codes; Dutch texts', async () => {
    const user = userEvent.setup();
    localStorage.setItem('round-blind-r1', '1');
    view({ strips: strips(true), dippedAt: ago(90), evaluations: evals, nl: true });
    expect(await screen.findAllByText('Verborgen')).toHaveLength(3);
    expect(screen.getByText(/Na vier uur is het volgende moment/)).toBeInTheDocument();
    expect(screen.getByText('Het volgende moment is over 2 u 30 min.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Volgende dag' }));
    expect(screen.getByText(/Dit moment is over 22 u 30 min/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Favoriet' })).toHaveLength(3);
    await user.click(screen.getAllByRole('button', { name: 'fris' })[0]);
    await user.click(screen.getByRole('button', { name: 'Bewaar dit moment' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Volgende dag bewaard.', tone: 'ok' }));
    acts.saveMoment.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Bewaar dit moment' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Bewaren lukte niet. Probeer opnieuw.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Naar kiezen' }));
    expect(screen.getByRole('heading', { name: 'Welke wordt je volgende versie?' })).toBeInTheDocument();
    expect(screen.getAllByText(/^Strip \d{3}$/)).toHaveLength(3);
    expect(screen.getAllByText(/keer favoriet/)).toHaveLength(3);
    acts.pickWinner.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: /^Kies \d{3}$/ })[0]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Kiezen lukte niet. Probeer opnieuw.', tone: 'bad' }));
    acts.pickWinner.mockResolvedValueOnce({ ok: true, version: 5 });
    await user.click(screen.getAllByRole('button', { name: /^Kies \d{3}$/ })[0]);
    expect(await screen.findByText('Dat is nu versie 5.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Verder in The Lab' })).toBeInTheDocument();
  });

  test('Dutch steps 1 and 2, winner and all passed', async () => {
    const user = userEvent.setup();
    acts.weighRound.mockResolvedValueOnce({ ok: false });
    const { unmount } = view({ nl: true });
    expect(screen.getByRole('heading', { name: 'Eén weegblad voor alle proefjes' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Iso E afgewogen' })).toBeInTheDocument();
    expect(screen.getByText('Versie 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alles afgewogen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Afwegen bewaren lukte niet.', tone: 'bad' }));
    unmount();
    acts.dipRound.mockResolvedValueOnce({ ok: false });
    const second = view({ nl: true, strips: strips(true) });
    expect(screen.getByText(/Schrijf de letter op elke strip/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Blind ruiken' }));
    expect(screen.getByText(/Schrijf de code op elke strip/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Blind: aan' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'De strips zijn gedoopt' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Dat lukte niet. Probeer opnieuw.', tone: 'bad' }));
    second.unmount();
    const third = view({ nl: true, strips: strips(true), dippedAt: ago(3000) });
    expect(screen.getByText(/Alle momenten zijn voorbij/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Strips dopen/ }));
    expect(screen.getByRole('button', { name: 'Gedoopt' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Afwegen/ }));
    expect(screen.getByRole('button', { name: 'Alles is afgewogen' })).toBeInTheDocument();
    third.unmount();
    view({ nl: true, strips: strips(true), dippedAt: ago(3000), winner: 'ba', evaluations: evals });
    expect(screen.getByRole('heading', { name: 'De winnaar' })).toBeInTheDocument();
    expect(screen.getByText(/De winnaar staat als nieuwe versie/)).toBeInTheDocument();
    expect(screen.getByText('Zoals ze was')).toBeInTheDocument();
  });

  test('English blind choosing uses blotter codes', async () => {
    const user = userEvent.setup();
    localStorage.setItem('round-blind-r1', '1');
    view({ strips: strips(true), dippedAt: ago(90) });
    await user.click(await screen.findByRole('button', { name: /Choose/ }));
    expect(await screen.findAllByText(/^Blotter \d{3}$/)).toHaveLength(3);
  });

  test('saved moments without notes or intensity', async () => {
    const user = userEvent.setup();
    view({ strips: strips(true), dippedAt: ago(90), evaluations: [{ batch_id: 'bc', timepoint_min: 0, intensity: null, notes: null, created_at: ago(80) }] });
    await user.click(screen.getByRole('tab', { name: 'Right away' }));
    expect(screen.getAllByText('Nothing noted.')).toHaveLength(2);
  });
});
