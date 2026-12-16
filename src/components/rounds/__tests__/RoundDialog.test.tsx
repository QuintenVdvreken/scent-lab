// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type R = { ok: true; id: string } | { ok: false; detail: string };
const acts = vi.hoisted(() => ({ startRound: vi.fn(async (..._a: unknown[]): Promise<R> => ({ ok: true, id: 'r1' })) }));
vi.mock('@/app/actions/rounds', () => acts);

import RoundDialog from '@/components/rounds/RoundDialog';
import type { RoundLine } from '@/lib/rounds';

const lines: RoundLine[] = [
  { material_id: 'iso', name: 'Iso E', grams: 5, tier: 'heart' },
  { material_id: 'berg', name: 'Bergamot', grams: 1, tier: 'top' },
  { material_id: 'amb', name: 'Ambrox', grams: 3.8, tier: 'base' },
  { material_id: 'tiny', name: 'Tiny', grams: 0.2, tier: null },
];
const library = [{ id: 'iso', name: 'Iso E' }, { id: 'rose', name: 'Rose oil' }, { id: 'oud', name: 'Oud' }];

function view(over: Partial<React.ComponentProps<typeof RoundDialog>> = {}) {
  const beforeCreate = vi.fn(async () => true);
  const onClose = vi.fn();
  const props = { open: true, onClose, versionId: 'v1', versionNumber: 3, lines, library, beforeCreate, nl: false, ...over };
  render(<RoundDialog {...props} />);
  return { ...props, beforeCreate, onClose };
}

beforeEach(() => nav.reset());

describe('RoundDialog', () => {
  test('pick a suggestion for B and C, sizes, start', async () => {
    const user = userEvent.setup();
    const props = view();
    expect(screen.getByText('Version 3 as it is')).toBeInTheDocument();
    const start = () => screen.getByRole('button', { name: /^Start with/ });
    expect(start()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Iso E +25%' }));
    expect(screen.getByText(/a quarter more shows what it adds/)).toBeInTheDocument();
    expect(start()).toHaveTextContent('Start with 2 samples');
    await user.click(screen.getByRole('button', { name: 'Another variant (C)' }));
    expect(screen.queryByRole('button', { name: 'Another variant (C)' })).toBeNull();
    expect(start()).toBeDisabled();
    const c = screen.getByText('Variant C: what do you change?').closest('li')!;
    expect(within(c).queryByRole('button', { name: 'Iso E +25%' })).toBeNull();
    await user.click(within(c).getByRole('button', { name: 'Ambrox −25%' }));
    await user.click(screen.getByRole('button', { name: '5 g' }));
    expect(screen.getByText('Only the materials, no alcohol. 15 g in total.')).toBeInTheDocument();
    await user.click(start());
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/rounds/r1'));
    expect(acts.startRound).toHaveBeenCalledWith('v1', [{ kind: 'scale', material_id: 'iso', factor: 1.25 }, { kind: 'scale', material_id: 'amb', factor: 0.75 }], 5, false);
    expect(props.onClose).toHaveBeenCalled();
  });

  test('change and remove variants; failures', async () => {
    const user = userEvent.setup();
    /* With two lines the six suggestions include the pyramid layers. */
    const props = view({ lines: lines.slice(0, 2) });
    await user.click(screen.getByRole('button', { name: 'Iso E −25%' }));
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByText('Variant B: what do you change?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Top notes +30%' }));
    await user.click(screen.getByRole('button', { name: 'Another variant (C)' }));
    await user.click(screen.getByRole('button', { name: 'Remove variant C' }));
    props.beforeCreate.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: /^Start with/ }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Your formula could not be saved first.', tone: 'bad' }));
    props.beforeCreate.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: /^Start with/ }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    acts.startRound.mockResolvedValueOnce({ ok: false, detail: 'empty' });
    await user.click(screen.getByRole('button', { name: /^Start with/ }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'There is nothing on the scale yet.', tone: 'bad' }));
    acts.startRound.mockRejectedValueOnce(new Error('x'));
    await user.click(screen.getByRole('button', { name: /^Start with/ }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'The trial round could not start. Try again.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalled();
  });

  test('choose yourself: more, less, drop, add, bad amounts', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    expect(screen.getByRole('button', { name: 'Choose yourself' })).toHaveAttribute('aria-pressed', 'true');
    const use = () => screen.getByRole('button', { name: 'Use this change' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Material' }), 'amb');
    await user.clear(screen.getByRole('textbox', { name: '%' }));
    await user.type(screen.getByRole('textbox', { name: '%' }), '10,0');
    await user.click(use());
    expect(screen.getByText('Ambrox +10%')).toBeInTheDocument();
    expect(screen.getByText('Your own change.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Less' }));
    await user.clear(screen.getByRole('textbox', { name: '%' }));
    await user.type(screen.getByRole('textbox', { name: '%' }), '0');
    expect(use()).toBeDisabled();
    await user.clear(screen.getByRole('textbox', { name: '%' }));
    await user.type(screen.getByRole('textbox', { name: '%' }), '99');
    await user.click(use());
    expect(screen.getByText('Iso E −95%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Drop' }));
    expect(screen.queryByRole('textbox', { name: '%' })).toBeNull();
    await user.click(use());
    expect(screen.getByText('Without Iso E')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('grams in the formula')).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'gram' }) as HTMLInputElement).value).toBe('0.2');
    expect(screen.queryByRole('option', { name: 'Iso E' })).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Material' }), 'oud');
    await user.click(use());
    expect(screen.getByText(/With Oud/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    expect(screen.queryByRole('button', { name: 'Use this change' })).toBeNull();
  });

  test('the same change twice is not allowed', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Drop' }));
    await user.click(screen.getByRole('button', { name: 'Use this change' }));
    await user.click(screen.getByRole('button', { name: 'Another variant (C)' }));
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    await user.click(screen.getByRole('button', { name: 'Drop' }));
    await user.click(screen.getByRole('button', { name: 'Use this change' }));
    expect(screen.getByRole('button', { name: /^Start with 3/ })).toBeDisabled();
  });

  test('no lines and an empty library: nothing to choose', async () => {
    const user = userEvent.setup();
    view({ lines: [], library: [] });
    await user.click(screen.getByRole('button', { name: 'Choose yourself' }));
    expect(screen.getByRole('button', { name: 'Use this change' })).toBeDisabled();
  });

  test('Dutch', async () => {
    const user = userEvent.setup();
    acts.startRound.mockResolvedValueOnce({ ok: false, detail: 'empty' }).mockResolvedValueOnce({ ok: false, detail: 'db' });
    const props = view({ nl: true });
    expect(screen.getByText('Versie 3 zoals ze is')).toBeInTheDocument();
    expect(screen.getByText(/Alleen de grondstoffen, zonder alcohol. Samen 4 g./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zelf kiezen' }));
    for (const label of ['Meer', 'Minder', 'Weg', 'Erbij']) await user.click(screen.getByRole('button', { name: label }));
    expect(screen.getByText('gram in de formule')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Grondstof' }), 'rose');
    await user.click(screen.getByRole('button', { name: 'Deze verandering' }));
    expect(screen.getByText(/Met Rose oil/)).toBeInTheDocument();
    expect(screen.getByText('Je eigen verandering.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nog een variant (C)' }));
    expect(screen.getByText('Variant C: wat verander je?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Iso E +25%' }));
    expect(screen.getByText(/een kwart meer laat horen/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Wijzig' })[1]);
    await user.click(screen.getByRole('button', { name: 'Variant C weghalen' }));
    props.beforeCreate.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Start met 2 proefjes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Je formule kon niet eerst bewaard worden.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Start met 2 proefjes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Er staat nog niets op de weegschaal.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Start met 2 proefjes' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'De proefronde kon niet starten. Probeer opnieuw.', tone: 'bad' }));
    await user.click(screen.getByRole('button', { name: 'Annuleren' }));
  });
});
