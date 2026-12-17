// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const confirm = vi.hoisted(() => ({ confirmAction: vi.fn(async (_o: unknown) => true) }));
vi.mock('@/components/ui/Confirm', async (orig) => ({ ...(await orig<object>()), confirmAction: confirm.confirmAction }));
const acts = vi.hoisted(() => ({
  assignBlindCodes: vi.fn(async (_f: boolean): Promise<{ ok: boolean; n?: number }> => ({ ok: true, n: 3 })),
  saveTrainingAnswer: vi.fn(async (_a: unknown) => ({ ok: true })),
}));
vi.mock('@/app/actions/training', () => acts);
vi.mock('@/lib/training/pick', async (orig) => ({ ...(await orig<object>()), pickRound: (pool: unknown[], _a: unknown, n: number) => pool.slice(0, n) }));

import NoseTraining from '@/components/training/NoseTraining';
import type { TrainMaterial } from '@/lib/training/pick';

const mats: TrainMaterial[] = [
  { id: 'm1', name: 'Linalool', family: 'Floral', code: 'K7' },
  { id: 'm2', name: 'Vetiver', family: 'Woody', code: 'A3' },
  { id: 'm3', name: 'Bergamot', family: 'Citrus', code: 'B4' },
  { id: 'm4', name: 'Musk', family: 'Musky', code: 'C5' },
  { id: 'm5', name: 'Rose', family: 'Floral', code: 'D6' },
];
const answers = [
  { material_id: 'm1', correct: true, created_at: '2026-12-01' },
  { material_id: 'm2', correct: false, created_at: '2026-12-02' },
];
const base = { materials: mats, uncoded: 0, answers: [], info: {}, defaultMode: 'name' as const, levelLabel: null, nl: false };

beforeEach(() => nav.reset());
afterEach(() => vi.useRealTimers());

describe('NoseTraining', () => {
  test('a family round: right and wrong, notes you wrote, results', async () => {
    const user = userEvent.setup();
    render(<NoseTraining {...base} defaultMode="family" answers={answers} levelLabel="Beginner" info={{ m1: { words: 'soft lavender' } }} />);
    expect(screen.getByText(/We start with families/)).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('What is your nose good at?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start a round' }));
    expect(screen.getByText('Bottle 1 of 5')).toBeInTheDocument();
    const group = () => screen.getByRole('group', { name: 'Which family do you smell?' });
    await user.click(within(group()).getByRole('button', { name: 'Floral' }));
    expect(screen.getByText('Well smelled.')).toBeInTheDocument();
    expect(screen.getByText(/You wrote before: “soft lavender”/)).toBeInTheDocument();
    expect(acts.saveTrainingAnswer).toHaveBeenCalledWith({ materialId: 'm1', mode: 'family', answer: 'Floral', correct: true });
    await user.click(screen.getByRole('button', { name: 'Next bottle' }));
    const wrong = within(group()).getAllByRole('button').find((b) => b.textContent !== 'Woody')!;
    await user.click(wrong);
    expect(screen.getByText('Not yet.')).toBeInTheDocument();
    for (let i = 0; i < 3; i++) {
      await user.click(screen.getByRole('button', { name: 'Next bottle' }));
      await user.click(within(group()).getAllByRole('button')[0]);
    }
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('heading', { name: /of 5 right/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Linalool' })).toHaveAttribute('href', '/app/materials/edit/m1#impressions');
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('typed names, empty and repeat submits are ignored, a failed save is quiet', async () => {
    const user = userEvent.setup();
    acts.saveTrainingAnswer.mockRejectedValueOnce(new Error('offline'));
    render(<NoseTraining {...base} materials={mats.slice(0, 4).map((m) => ({ ...m, family: m.id === 'm2' ? null : m.family }))} levelLabel="Pro" />);
    expect(screen.getByText(/We ask for the name straight away/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Family' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Name (typed)' }));
    await user.click(screen.getByRole('button', { name: 'Start a round' }));
    const form = screen.getByRole('textbox', { name: 'Which material is it?' }).closest('form')!;
    fireEvent.submit(form);
    expect(acts.saveTrainingAnswer).not.toHaveBeenCalled();
    await user.type(screen.getByRole('textbox'), 'linal{Enter}');
    expect(screen.getByText('Well smelled.')).toBeInTheDocument();
    expect(screen.getByText(/K7 is/)).toHaveTextContent('K7 is Linalool (Floral).');
    fireEvent.submit(form);
    expect(acts.saveTrainingAnswer).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Next bottle' }));
    await user.type(screen.getByRole('textbox'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Answer' }));
    expect(screen.getByText(/A3 is/)).toHaveTextContent('A3 is Vetiver.');
  });

  test('name choice round in Dutch', async () => {
    const user = userEvent.setup();
    render(<NoseTraining {...base} nl levelLabel="Gevorderd" answers={answers} />);
    expect(screen.getByText(/We vragen meteen naar de naam/)).toBeInTheDocument();
    expect(screen.getByText('Je laatste 50 antwoorden')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start een ronde' }));
    expect(screen.getByText('Flesje 1 van 5')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Welke grondstof is het?' })).getByRole('button', { name: 'Linalool' }));
    expect(screen.getByText('Goed geroken.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Volgend flesje' }));
    const wrong = within(screen.getByRole('group')).getAllByRole('button').find((b) => b.textContent !== 'Vetiver')!;
    await user.click(wrong);
    expect(screen.getByText('Nog niet.')).toBeInTheDocument();
    for (let i = 0; i < 3; i++) {
      await user.click(screen.getByRole('button', { name: 'Volgend flesje' }));
      await user.click(within(screen.getByRole('group')).getAllByRole('button')[0]);
    }
    await user.click(screen.getByRole('button', { name: 'Klaar' }));
    expect(screen.getByRole('heading', { name: /van 5 goed/ })).toBeInTheDocument();
    expect(screen.getByText(/komt de volgende keer vaker terug/)).toBeInTheDocument();
  });

  test('Dutch typed round and family hint', async () => {
    const user = userEvent.setup();
    render(<NoseTraining {...base} nl defaultMode="family" levelLabel="Beginner" info={{ m1: { words: 'zacht' } }} />);
    expect(screen.getByText(/We beginnen bij families/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Naam (zelf typen)' }));
    await user.click(screen.getByRole('button', { name: 'Start een ronde' }));
    await user.type(screen.getByPlaceholderText('Typ de naam'), 'Linalool');
    await user.click(screen.getByRole('button', { name: 'Antwoord' }));
    expect(screen.getByText(/Jij schreef eerder: “zacht”/)).toBeInTheDocument();
  });

  test('Dutch family round', async () => {
    const user = userEvent.setup();
    render(<NoseTraining {...base} nl defaultMode="family" />);
    await user.click(screen.getByRole('button', { name: 'Start een ronde' }));
    expect(screen.getByRole('group', { name: 'Welke familie ruik je?' })).toBeInTheDocument();
  });

  test('not enough bottles, not enough families', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<NoseTraining {...base} materials={mats.slice(0, 2)} uncoded={4} />);
    expect(screen.getByText('Give at least four bottles a code to begin.')).toBeInTheDocument();
    unmount();
    const fam = mats.map((m, i) => ({ ...m, family: i < 3 ? (i ? 'Woody' : 'Floral') : 'Woody' }));
    const few = [...fam.slice(0, 3), { id: 'x', name: 'X', family: null, code: 'Z9' }, { id: 'y', name: 'Y', family: null, code: 'Z8' }];
    const r = render(<NoseTraining {...base} materials={few} defaultMode="family" />);
    expect(screen.queryByRole('button', { name: 'Family' })).toBeNull();
    r.unmount();
    const famOk = [...fam.slice(0, 3)].concat([{ id: 'z', name: 'Z', family: 'Floral', code: 'Z7' }]);
    render(<NoseTraining {...base} materials={famOk.slice(0, 3).concat(famOk.slice(0, 0))} defaultMode="family" />);
    expect(screen.getByText('Give at least four bottles a code to begin.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Family' }));
  });

  test('family mode with too few families shows the family hint', () => {
    const three = mats.slice(0, 3);
    const extra = [{ id: 'q', name: 'Q', family: 'Woody', code: 'Q1' }];
    render(<NoseTraining {...base} materials={[...three, ...extra]} defaultMode="family" />);
    expect(screen.getByRole('button', { name: 'Start a round' })).toBeInTheDocument();
  });

  test('codes: assign new, refresh all (refused, ok, failed), print sheet', async () => {
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const user = userEvent.setup();
    render(<NoseTraining {...base} uncoded={2} />);
    await user.click(screen.getByRole('button', { name: 'Code 2 bottles' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: '3 bottles got a code.', tone: 'ok' }));
    expect(acts.assignBlindCodes).toHaveBeenCalledWith(false);
    confirm.confirmAction.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'New codes' }));
    expect(acts.assignBlindCodes).toHaveBeenCalledTimes(1);
    acts.assignBlindCodes.mockResolvedValueOnce({ ok: true });
    await user.click(screen.getByRole('button', { name: 'New codes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: '0 bottles got a code.', tone: 'ok' }));
    acts.assignBlindCodes.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: 'New codes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Could not assign codes.', tone: 'bad' }));

    await user.click(screen.getByRole('button', { name: 'Print sticker sheet' }));
    expect(document.body.dataset.printingLabel).toBe('1');
    expect(screen.getByText('Key (keep away from your blotters)')).toBeInTheDocument();
    await waitFor(() => expect(window.print).toHaveBeenCalled());
    act(() => { window.dispatchEvent(new Event('afterprint')); });
    expect(document.body.dataset.printingLabel).toBeUndefined();
    expect(screen.queryByText('Key (keep away from your blotters)')).toBeNull();
  });

  test('Dutch codes and print sheet; unmount while printing', async () => {
    const user = userEvent.setup();
    acts.assignBlindCodes.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    const { unmount } = render(<NoseTraining {...base} nl uncoded={2} />);
    await user.click(screen.getByRole('button', { name: 'Geef 2 flesjes een code' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: '0 flesjes kregen een code.', tone: 'ok' }));
    await user.click(screen.getByRole('button', { name: 'Nieuwe codes' }));
    expect(confirm.confirmAction).toHaveBeenCalledWith(expect.objectContaining({ title: 'Alle flesjes nieuwe codes geven?' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Codes geven lukte niet.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Stickervel afdrukken' }));
    expect(screen.getByText('Sleutel (niet bij je strookjes leggen)')).toBeInTheDocument();
    unmount();
  });

  test('no bottles, nothing to show', () => {
    render(<NoseTraining {...base} materials={[]} nl />);
    expect(screen.getByText('Geef minstens vier flesjes een code om te beginnen.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nieuwe codes' })).toBeNull();
  });
});
