// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const confirm = vi.hoisted(() => ({ confirmAction: vi.fn(async (_o: unknown) => true) }));
vi.mock('@/components/ui/Confirm', async (orig) => ({ ...(await orig<object>()), confirmAction: confirm.confirmAction }));
const acts = vi.hoisted(() => ({
  createBlindTest: vi.fn(async (_i: unknown): Promise<{ ok: boolean; id?: string }> => ({ ok: true, id: 'new1' })),
  deleteBlindTest: vi.fn(async (_id: string) => ({ ok: true })),
  saveBlindRatings: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
vi.mock('@/app/actions/blind', () => acts);

import BlindTests, { NewBlindButton, type BlindTest } from '@/components/blind/BlindTests';

const items = [
  { code: '512', label: 'Version A', kind: 'batch' as const, ref: 'b1' },
  { code: '307', label: 'Version B', kind: 'free' as const },
  { code: '845', label: 'Reference', kind: 'batch' as const },
];
const t = (over: Partial<BlindTest> = {}): BlindTest => ({ id: 't1', title: 'Summer', items, ratings: {}, winner: null, revealed_at: null, created_at: '2026-12-01T10:00:00Z', ...over });

beforeEach(() => { nav.reset(); window.history.replaceState(null, '', '/app/blind'); });
afterEach(() => vi.useRealTimers());

describe('blind test list and new test', () => {
  test('empty state opens the form; header button opens it too; build and start a test', async () => {
    const user = userEvent.setup();
    render(<><NewBlindButton nl={false} /><BlindTests tests={[]} batches={[{ id: 'b1', label: 'Batch 1' }, { id: 'b2', label: 'Batch 2' }]} nl={false} /></>);
    expect(screen.getByText('No blind tests yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'First blind test' }));
    expect(await screen.findByRole('dialog', { name: 'New blind test' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'New blind test' }));
    await screen.findByRole('dialog');
    expect(screen.getByRole('button', { name: '2 more needed' })).toBeDisabled();
    await user.type(screen.getByPlaceholderText(/Summer evening/), ' Duel ');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Choose a batch' }), 'b1');
    await user.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    expect(screen.getByRole('button', { name: '1 more needed' })).toBeInTheDocument();
    fireEvent.submit(screen.getByPlaceholderText(/Or something else/).closest('form')!);
    await user.type(screen.getByPlaceholderText(/Or something else/), 'Reference{Enter}');
    for (let i = 0; i < 4; i++) {
      await user.selectOptions(screen.getByRole('combobox', { name: 'Choose a batch' }), 'b2');
      await user.click(screen.getAllByRole('button', { name: 'Add' })[0]);
    }
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Remove Batch 2' })[0]);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start the blind test' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(acts.createBlindTest).toHaveBeenCalledWith({ title: 'Duel', samples: expect.arrayContaining([{ label: 'Reference', kind: 'free' }, { label: 'Batch 1', kind: 'batch', ref: 'b1' }]) });
    expect(window.location.search).toBe('?t=new1');
  });

  test('start fails (error or missing id); Dutch form without batches', async () => {
    const user = userEvent.setup();
    acts.createBlindTest.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('x'));
    render(<BlindTests tests={[]} batches={[]} nl />);
    expect(screen.getByText('Nog geen blindtests.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eerste blindtest' }));
    await screen.findByRole('dialog', { name: 'Nieuwe blindtest' });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Nog 2 stalen nodig' })).toBeDisabled();
    await user.type(screen.getByPlaceholderText(/Of iets anders/), 'A{Enter}');
    expect(screen.getByRole('button', { name: 'Nog 1 staal nodig' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A weghalen' })).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Of iets anders/), 'B');
    await user.click(screen.getByRole('button', { name: 'Voeg toe' }));
    await user.click(screen.getByRole('button', { name: 'Start de blindtest' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'De blindtest kon niet gestart worden.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Start de blindtest' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
  });

  test('list labels, open, delete (confirmed, refused, failed)', async () => {
    const user = userEvent.setup();
    const tests = [
      t(),
      t({ id: 't2', title: '', revealed_at: '2026-12-02T00:00:00Z', winner: '307' }),
      t({ id: 't3', revealed_at: '2026-12-02T00:00:00Z', winner: null }),
    ];
    const { unmount } = render(<BlindTests tests={tests} batches={[]} nl={false} />);
    expect(screen.getByText(/Still blind/)).toBeInTheDocument();
    expect(screen.getByText(/Favourite: Version B/)).toBeInTheDocument();
    expect(screen.getByText(/Revealed$/)).toBeInTheDocument();
    expect(screen.getByText('Blind test')).toBeInTheDocument();
    confirm.confirmAction.mockResolvedValueOnce(false);
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    expect(acts.deleteBlindTest).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    acts.deleteBlindTest.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not delete.', tone: 'bad' }));
    acts.deleteBlindTest.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    unmount();
    render(<BlindTests tests={tests} batches={[]} nl />);
    expect(screen.getByText(/Nog blind/)).toBeInTheDocument();
    expect(screen.getByText(/Favoriet: Version B/)).toBeInTheDocument();
    expect(screen.getByText(/Onthuld$/)).toBeInTheDocument();
    expect(screen.getByText('Blindtest')).toBeInTheDocument();
    acts.deleteBlindTest.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: 'Verwijderen' })[0]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Verwijderen lukte niet.', tone: 'bad' }));
    await user.click(screen.getAllByRole('button', { name: /Summer/ })[0]);
    expect(window.location.search).toBe('?t=t1');
  });
});

describe('running a test', () => {
  test('prep, hide names, rate, favourite, autosave, peek, reveal', async () => {
    const user = userEvent.setup();
    render(<BlindTests tests={[t()]} batches={[]} nl={false} openId="t1" />);
    expect(screen.getByText(/3 samples/)).toBeInTheDocument();
    expect(screen.getByText('Version A')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Labelled, hide the names' }));
    expect(screen.queryByText('Version A')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reveal' })).toBeDisabled();
    expect(screen.getAllByText(/^\d{3}$/).map((e) => e.textContent)).toEqual(['307', '512', '845']);
    const stars = screen.getByRole('radiogroup', { name: 'Stars for 512' });
    await user.click(stars.querySelectorAll('button')[3]);
    expect(stars.querySelectorAll('button')[3]).toHaveAttribute('aria-checked', 'true');
    await user.click(stars.querySelectorAll('button')[3]);
    expect(stars.querySelectorAll('button')[3]).toHaveAttribute('aria-checked', 'false');
    await user.click(stars.querySelectorAll('button')[4]);
    await user.type(screen.getByLabelText('Notes for 307'), 'woody');
    await user.click(screen.getAllByRole('button', { name: 'Favourite' })[1]);
    expect(screen.getAllByRole('button', { name: 'Favourite' })[1]).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getAllByRole('button', { name: 'Favourite' })[0]);
    await user.click(screen.getAllByRole('button', { name: 'Favourite' })[0]);
    expect(screen.getByText('1 of 3 rated')).toBeInTheDocument();
    await waitFor(() => expect(acts.saveBlindRatings).toHaveBeenCalledWith('t1', expect.objectContaining({ '512': { score: 5, words: '' }, '307': { score: null, words: 'woody' } }), null, false), { timeout: 2000 });

    confirm.confirmAction.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Peek anyway' }));
    expect(screen.queryByText('Version A')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Peek anyway' }));
    expect(await screen.findByText('Version A')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hide names' }));
    expect(screen.queryByText('Version A')).toBeNull();

    acts.saveBlindRatings.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not reveal. Try again.', tone: 'bad' }));
    acts.saveBlindRatings.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(acts.saveBlindRatings).toHaveBeenLastCalledWith('t1', expect.anything(), null, true);
    await user.click(screen.getByRole('button', { name: 'All blind tests' }));
    expect(window.location.pathname + window.location.search).toBe('/app/blind');
  });

  test('a failed autosave is ignored; Dutch rating view; resumes in the rating stage', async () => {
    const user = userEvent.setup();
    acts.saveBlindRatings.mockRejectedValueOnce(new Error('offline'));
    render(<BlindTests tests={[t({ title: '', ratings: { '845': { score: 2, words: '' } } })]} batches={[]} nl openId="t1" />);
    expect(screen.getByRole('heading', { name: 'Blindtest' })).toBeInTheDocument();
    expect(screen.getByText(/3 stalen/)).toBeInTheDocument();
    expect(screen.getByText('1 van 3 beoordeeld')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alle blindtests' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Notities bij 845'), 'x');
    await waitFor(() => expect(acts.saveBlindRatings).toHaveBeenCalled(), { timeout: 2000 });
    expect(screen.getByRole('radiogroup', { name: 'Sterren voor 845' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Favoriet' })).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Toch spieken' }));
    expect(confirm.confirmAction).toHaveBeenCalledWith(expect.objectContaining({ title: 'De namen tonen?' }));
    expect(await screen.findByRole('button', { name: 'Namen verbergen' })).toBeInTheDocument();
    acts.saveBlindRatings.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Onthullen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Onthullen lukte niet. Probeer opnieuw.', tone: 'bad' }));
  });

  test('Dutch prep stage', async () => {
    const user = userEvent.setup();
    render(<BlindTests tests={[t()]} batches={[]} nl openId="t1" />);
    expect(screen.getByText('Zet de codes op je stalen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gelabeld, verberg de namen' }));
    expect(screen.getByText(/Ruik elke code/)).toBeInTheDocument();
  });

  test('revealed results with ranking, links and favourite', () => {
    const ratings = { '512': { score: 4, words: 'sweet' }, '307': { score: 4, words: '' } };
    const { unmount } = render(<BlindTests tests={[t({ revealed_at: '2026-12-03T00:00:00Z', ratings, winner: '307' })]} batches={[]} nl={false} openId="t1" />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Version B');
    expect(rows[0]).toHaveTextContent('Your favourite');
    expect(screen.getByRole('link', { name: 'Version A' })).toHaveAttribute('href', '/app/batches/b1');
    expect(screen.getByText('sweet')).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('—');
    expect(screen.queryByRole('link', { name: 'Reference' })).toBeNull();
    unmount();
    render(<BlindTests tests={[t({ revealed_at: '2026-12-03T00:00:00Z', ratings: undefined as never, winner: '307' })]} batches={[]} nl openId="t1" />);
    expect(screen.getByText('Je favoriet')).toBeInTheDocument();
  });

  test('English untitled test with no ratings yet starts in prep', () => {
    render(<BlindTests tests={[t({ title: '', ratings: undefined as never })]} batches={[]} nl={false} openId="t1" />);
    expect(screen.getByRole('heading', { name: 'Blind test' })).toBeInTheDocument();
    expect(screen.getByText('Put the codes on your samples')).toBeInTheDocument();
  });

  test('Dutch new-test button and batch picker', async () => {
    const user = userEvent.setup();
    render(<><NewBlindButton nl /><BlindTests tests={[]} batches={[{ id: 'b1', label: 'B1' }, { id: 'b2', label: 'B2' }]} nl /></>);
    await user.click(screen.getByRole('button', { name: 'Nieuwe blindtest' }));
    await screen.findByRole('dialog');
    expect(screen.getByRole('option', { name: 'Een batch…' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Kies een batch' }), 'b1');
    await user.click(screen.getAllByRole('button', { name: 'Voeg toe' })[0]);
    expect(screen.getByRole('button', { name: 'B1 weghalen' })).toBeInTheDocument();
  });

  test('English start failure message', async () => {
    const user = userEvent.setup();
    acts.createBlindTest.mockResolvedValueOnce({ ok: false });
    render(<BlindTests tests={[t()]} batches={[]} nl={false} />);
    act(() => { window.dispatchEvent(new Event('scent:blind-new')); });
    await screen.findByRole('dialog');
    const input = screen.getByPlaceholderText(/Or something else/);
    await user.type(input, 'A{Enter}');
    await user.type(input, 'B{Enter}');
    await user.click(screen.getByRole('button', { name: 'Start the blind test' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'The blind test could not be started.', tone: 'bad' }));
  });

  test('an unknown open id shows the list', () => {
    render(<BlindTests tests={[t()]} batches={[]} nl={false} openId="nope" />);
    expect(screen.getByRole('region', { name: 'Your blind tests' })).toBeInTheDocument();
  });
});
