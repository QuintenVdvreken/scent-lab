// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Any = Record<string, unknown>;
const mats = vi.hoisted(() => ({
  saveImpression: vi.fn(async (_i: Any): Promise<{ ok: boolean }> => ({ ok: true })),
  deleteImpression: vi.fn(async (_id: string): Promise<{ ok: boolean }> => ({ ok: true })),
}));
vi.mock('@/app/actions/materials', () => mats);

import MaterialImpressions, { type Impression } from '@/components/materials/MaterialImpressions';

beforeEach(() => nav.reset());

const imp = (over: Partial<Impression>): Impression => ({
  id: 'i1',
  dilution_pct: 10,
  minutes: 0,
  intensity: 3,
  words: 'woody',
  created_at: '2026-05-01T10:00:00Z',
  ...over,
});
const impressions = [
  imp({}),
  imp({ id: 'i2', words: 'older', intensity: null, created_at: '2026-04-01T10:00:00Z' }),
  imp({ id: 'i3', dilution_pct: 2.5, minutes: 30, words: '', intensity: 5 }),
  imp({ id: 'i4', dilution_pct: 100, minutes: 2880, words: 'faded', intensity: 1 }),
];

describe('MaterialImpressions', () => {
  test('grid of strengths and smell times with the latest impression per cell (English)', () => {
    render(<MaterialImpressions materialId="m" name="Iso E" impressions={impressions} levels={[100, 1]} nl={false} />);
    expect(screen.getByRole('heading', { name: 'How does it smell?' })).toBeInTheDocument();
    const heads = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(heads).toEqual(['Strength', 'Fresh', '10 min', '30 min', '1 h', '4 h', '1 day', '2 days']);
    expect(screen.getAllByRole('rowheader').map((th) => th.textContent)).toEqual(['100%', '10%', '2.5%', '1%']);
    expect(screen.getByRole('button', { name: '10%, Fresh: woody' })).toHaveTextContent('woody');
    expect(within(screen.getByRole('button', { name: '10%, Fresh: woody' })).getByLabelText('3/5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2.5%, 30 min:' })).toHaveTextContent('(no words)');
    expect(screen.getByRole('button', { name: '100%, 2 days: faded' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1%, 1 day: nothing yet' })).toBeInTheDocument();
  });

  test('open a cell, rate, describe, save, see history, delete and close (English)', async () => {
    const user = userEvent.setup();
    render(<MaterialImpressions materialId="m" name="Iso E" impressions={impressions} levels={[100]} nl={false} />);
    const cell = screen.getByRole('button', { name: '10%, Fresh: woody' });
    await user.click(cell);
    expect(cell).toHaveAttribute('aria-pressed', 'true');
    const group = screen.getByRole('group', { name: 'New impression' });
    expect(within(group).getByText('Iso E at 10%, fresh')).toBeInTheDocument();
    const items = within(group).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['1 May 2026woody', '1 Apr 2026older']);

    const save = within(group).getByRole('button', { name: 'Save impression' });
    expect(save).toBeDisabled();
    await user.click(within(group).getByRole('button', { name: '4 · strong' }));
    expect(save).toBeEnabled();
    await user.click(within(group).getByRole('button', { name: '4 · strong' }));
    expect(save).toBeDisabled();
    await user.click(within(group).getByRole('button', { name: '2 · soft' }));
    await user.type(within(group).getByPlaceholderText(/pencil shavings/), '  warm stone ');
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Impression saved.', tone: 'ok' }));
    expect(mats.saveImpression).toHaveBeenCalledWith({ materialId: 'm', dilutionPct: 10, minutes: 0, intensity: 2, words: 'warm stone' });
    expect(within(group).getByPlaceholderText(/pencil shavings/)).toHaveValue('');
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);

    await user.click(within(group).getAllByRole('button', { name: 'Delete impression' })[0]);
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalledTimes(2));
    expect(mats.deleteImpression).toHaveBeenCalledWith('i1');
    mats.deleteImpression.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error('x'));
    await user.click(within(group).getAllByRole('button', { name: 'Delete impression' })[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Could not delete.', tone: 'bad' }));
    await user.click(within(group).getAllByRole('button', { name: 'Delete impression' })[1]);
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalledTimes(4));
    expect(toast.pushToast).toHaveBeenCalledTimes(3);

    await user.click(within(group).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('group', { name: 'New impression' })).toBeNull();
    await user.click(cell);
    await user.click(cell);
    expect(screen.queryByRole('group')).toBeNull();
  });

  test('a failed or thrown save keeps the text (English); other strength form', async () => {
    const user = userEvent.setup();
    render(<MaterialImpressions materialId="m" name="Iso E" impressions={[]} levels={[100]} nl={false} />);
    const other = screen.getByLabelText('Other strength');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.queryByRole('group')).toBeNull();
    await user.type(other, '150{Enter}');
    expect(screen.queryByRole('group')).toBeNull();
    await user.clear(other);
    await user.type(other, '0{Enter}');
    expect(screen.queryByRole('group')).toBeNull();
    await user.clear(other);
    await user.type(other, '5{Enter}');
    expect(other).toHaveValue('');
    const group = screen.getByRole('group', { name: 'New impression' });
    expect(within(group).getByText('Iso E at 5%, fresh')).toBeInTheDocument();
    expect(within(group).queryByRole('list')).toBeNull();
    await user.type(within(group).getByRole('textbox'), 'soap');
    mats.saveImpression.mockResolvedValueOnce({ ok: false });
    await user.click(within(group).getByRole('button', { name: 'Save impression' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Your impression could not be saved.', tone: 'bad' }));
    expect(within(group).getByRole('textbox')).toHaveValue('soap');
    mats.saveImpression.mockRejectedValueOnce(new Error('x'));
    await user.click(within(group).getByRole('button', { name: 'Save impression' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    expect(nav.router.refresh).not.toHaveBeenCalled();
  });

  test('Dutch labels, saving and failures', async () => {
    const user = userEvent.setup();
    render(
      <MaterialImpressions
        materialId="m"
        name="Iso E"
        impressions={[imp({ minutes: 1440, words: '' }), imp({ id: 'i5', minutes: 120, words: 'zacht' })]}
        levels={[]}
        nl
      />,
    );
    expect(screen.getByRole('heading', { name: 'Hoe ruikt het?' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Sterkte', 'Vers', '10 min', '1 u', '2 u', '4 u', '1 dag']);
    expect(screen.getByRole('button', { name: '10%, Vers: nog niets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '10%, 1 dag:' })).toHaveTextContent('(geen woorden)');
    await user.type(screen.getByLabelText('Andere sterkte'), '2,5');
    await user.click(screen.getByRole('button', { name: 'Toevoegen' }));
    const group = screen.getByRole('group', { name: 'Nieuwe indruk' });
    expect(within(group).getByText('Iso E op 2,5%, vers')).toBeInTheDocument();
    expect(within(group).getByText('Hoe sterk ruik je het?')).toBeInTheDocument();
    for (const word of ['1 · nauwelijks', '3 · duidelijk', '5 · overweldigend']) expect(within(group).getByRole('button', { name: word })).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: '4 · sterk' }));
    await user.click(within(group).getByRole('button', { name: 'Bewaar indruk' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Indruk bewaard.', tone: 'ok' }));
    expect(mats.saveImpression).toHaveBeenCalledWith({ materialId: 'm', dilutionPct: 2.5, minutes: 0, intensity: 4, words: '' });
    await user.type(within(group).getByPlaceholderText(/potloodslijpsel/), 'x');
    mats.saveImpression.mockResolvedValueOnce({ ok: false });
    await user.click(within(group).getByRole('button', { name: 'Bewaar indruk' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Je indruk kon niet bewaard worden.', tone: 'bad' }));

    await user.click(screen.getByRole('button', { name: '10%, 2 u: zacht' }));
    const history = screen.getByRole('group', { name: 'Nieuwe indruk' });
    expect(within(history).getByText('Iso E op 10%, 2 u')).toBeInTheDocument();
    mats.deleteImpression.mockResolvedValueOnce({ ok: false });
    await user.click(within(history).getByRole('button', { name: 'Indruk verwijderen' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Verwijderen lukte niet.', tone: 'bad' }));
    await user.click(within(history).getByRole('button', { name: 'Sluiten' }));
    expect(screen.queryByRole('group')).toBeNull();
  });

  test('more than one day in Dutch reads as days', () => {
    render(<MaterialImpressions materialId="m" name="X" impressions={[imp({ minutes: 4320 })]} levels={[]} nl />);
    expect(screen.getByRole('columnheader', { name: '3 dagen' })).toBeInTheDocument();
  });
});
