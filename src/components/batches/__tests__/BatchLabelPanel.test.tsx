// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveLabel: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const kids = vi.hoisted(() => ({ studio: null as Any }));
vi.mock('@/components/batches/BottleLabelStudio', () => ({
  default: (props: Any) => {
    kids.studio = props;
    return (
      <div data-testid="studio">
        <button type="button" onClick={props.onClose}>
          close studio
        </button>
      </div>
    );
  },
}));

import BatchLabelPanel from '@/components/batches/BatchLabelPanel';
import { packStore, usePack } from '@/components/batches/packStore';
import { renderToString } from 'react-dom/server';
import { dict } from '@/lib/i18n/dict';

/* Dezelfde teksten als de oude tests van de zijkolom, zodat de verhuisde tests ongewijzigd lezen. */
const L: Record<string, string> = {
  ...dict.en,
  errMatNum: 'Enter a number',
  errMatName: 'Enter ingredients',
  labelFail: 'Label not saved',
  packTotal: '{n} ml in all',
  labelTitle: 'Label',
  packEdit: 'Edit',
  bVolumeEstHint: '{g} g is about {ml} ml',
  bottles: 'Bottles',
  bIngrEditDone: 'Done',
  bBottles: 'Count',
  bBottleMl: 'ml each',
  ingredients: 'Ingredients',
  bIngrEdit: 'Edit list',
  labelIngr: 'Ingredient list',
  labelHelp: 'Comma separated',
  labelMissing: 'Missing INCI: {names}',
  hOpenStudio: 'Open label',
};
const batch = (over: Any = {}) => ({ id: 'b1', locked: false, bottles: null, bottle_ml: null, label: null, ...over });
const ui = (over: Partial<React.ComponentProps<typeof BatchLabelPanel>> = {}) => render(<BatchLabelPanel batch={batch()} suggestion={null} L={L} {...over} />);
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

beforeEach(() => {
  nav.reset();
  vi.clearAllMocks();
  kids.studio = null;
});

describe('BatchLabelPanel: packaging and label', () => {
  test('bottle count spreads the estimate; ml edits stop that; autosave after 0.65 s with validation', async () => {
    const user = userEvent.setup();
    ui({ estimatedMl: 31, totalGrams: 25, suggestion: { ingredients: ['ALCOHOL', 'LIMONENE'], allergens: ['LIMONENE'], missing: ['Rose'] } });
    expect(screen.getByText('Missing INCI: Rose')).toBeInTheDocument();
    expect(screen.getByText('ALCOHOL, LIMONENE')).toBeInTheDocument();
    expect(screen.getByText('1 × 31 ml')).toBeInTheDocument();
    expect(screen.getByText('25 g is about 31 ml')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByText('25 g is about 31 ml')).toBeInTheDocument();
    const count = screen.getByRole('textbox', { name: 'Count' });
    const ml = screen.getByRole('textbox', { name: 'ml each' });
    await user.clear(count);
    await user.type(count, '2');
    expect(ml).toHaveValue('15.5');
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    await user.clear(count);
    await user.type(count, '1');
    expect(ml).toHaveValue('31');
    await wait(750);
    expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', { bottles: 1, bottle_ml: 31, ingredients: ['ALCOHOL', 'LIMONENE'], allergens: ['LIMONENE'] });
    expect(nav.router.refresh).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    // invalid values
    await user.clear(count);
    await user.type(count, '1.5');
    await wait(750);
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.clear(count);
    await user.type(count, '3');
    await user.clear(ml);
    await user.type(ml, '0.2');
    await wait(750);
    expect(screen.getAllByText('Enter a number')).toHaveLength(1);
    await user.clear(count);
    await user.type(count, '4');
    expect(ml).toHaveValue('0.2');
    await user.clear(ml);
    await user.type(ml, '10');
    acts.saveLabel.mockResolvedValueOnce({ ok: false });
    await wait(750);
    expect(toast.flash).toHaveBeenCalledWith('Label not saved');
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Not saved');
    /* 4 × 10 ml is more than the 31 ml estimate: warned, not blocked (B13). */
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('Fits: 3 × 10 + 1 × 1 ml');
    /* Retry saves again. */
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', expect.objectContaining({ bottles: 4, bottle_ml: 10 })));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('4 × 10 ml')).toBeInTheDocument();
    expect(screen.getByText('40 ml in all')).toBeInTheDocument();
  });

  test('the ingredient list can be edited; empty is an error; the label page opens after saving', async () => {
    const user = userEvent.setup();
    ui({ batch: batch({ bottles: 1, bottle_ml: 30, label: { ingredients: ['PARFUM', 'COUMARIN'], allergens: ['COUMARIN'] } }) });
    expect(screen.getByText('PARFUM, COUMARIN')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.clear(screen.getByRole('textbox', { name: 'Ingredient list' }));
    await wait(750);
    expect(screen.getByText('Enter ingredients')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('PARFUM')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.type(screen.getByRole('textbox', { name: 'Ingredient list' }), 'ALCOHOL,\nCOUMARIN, ');
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1/label'));
    expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', { bottles: 1, bottle_ml: 30, ingredients: ['ALCOHOL', 'COUMARIN'], allergens: ['COUMARIN'] });
  });

  test('bottling on the page fills the ingredient list from the snapshot; your own edits stay', async () => {
    const user = userEvent.setup();
    /* Voor het bottelen is er nog geen voorstel: de lijst begint bij PARFUM. */
    const { rerender } = ui({ batch: batch() });
    rerender(<BatchLabelPanel batch={batch({ bottles: 1, bottle_ml: 30 })} suggestion={{ ingredients: ['ALCOHOL', 'PARFUM', 'LIMONENE'], allergens: ['LIMONENE'], missing: [] }} L={L} />);
    expect(screen.getByText('ALCOHOL, PARFUM, LIMONENE')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', expect.objectContaining({ ingredients: ['ALCOHOL', 'PARFUM', 'LIMONENE'], allergens: ['LIMONENE'] })));
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.type(screen.getByRole('textbox', { name: 'Ingredient list' }), ', MINE');
    rerender(<BatchLabelPanel batch={batch({ bottles: 1, bottle_ml: 30 })} suggestion={{ ingredients: ['OTHER'], allergens: [], missing: [] }} L={L} />);
    expect(screen.getByRole('textbox', { name: 'Ingredient list' })).toHaveValue('ALCOHOL, PARFUM, LIMONENE, MINE');
  });

  test('opening the label saves missing packaging first, or not when complete; no suggestion lists', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ label: null }) });
    expect(screen.getByText('PARFUM')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledWith('b1', { bottles: 1, bottle_ml: 10, ingredients: ['PARFUM'], allergens: [] }));
    unmount();
    acts.saveLabel.mockClear();
    const second = ui({ batch: batch({ bottles: 1, bottle_ml: 30, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledTimes(2));
    expect(acts.saveLabel).not.toHaveBeenCalled();
    second.unmount();
    const third = ui({ batch: batch({ bottles: null, bottle_ml: 30, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledTimes(1));
    third.unmount();
    ui({ batch: batch({ bottles: 1, bottle_ml: null, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledTimes(2));
  });

  test('a locked batch: read-only packaging and list, the label opens without saving; no packaging card when hidden', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ locked: true, label: { ingredients: [] } }) });
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit list' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    expect(acts.saveLabel).not.toHaveBeenCalled();
    unmount();
    /* Met een publieke link opent de studio als venster, met de inhoud per fles die je net typte. */
    const second = ui({ batch: batch({ bottles: 1, bottle_ml: 30 }), labelModal: { title: 'Label', studio: { bottleMl: 30 } as Any } });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByRole('textbox', { name: 'ml each' }));
    await user.type(screen.getByRole('textbox', { name: 'ml each' }), '12');
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    expect(await screen.findByTestId('studio')).toBeInTheDocument();
    expect(kids.studio.bottleMl).toBe(12);
    await user.click(screen.getByRole('button', { name: 'close studio' }));
    await waitFor(() => expect(screen.queryByTestId('studio')).not.toBeInTheDocument());
    await user.clear(screen.getByRole('textbox', { name: 'ml each' }));
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    expect(kids.studio.bottleMl).toBe(30);
    second.unmount();
    ui({ showPack: false });
    expect(screen.queryByText('Ingredients')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open label' })).toBeInTheDocument();
  });

  test('typing in the packaging while bottled-or-later only; before bottling nothing saves', async () => {
    const user = userEvent.setup();
    ui({ batch: batch({ bottles: 1 }), estimatedMl: 0 });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByRole('textbox', { name: 'Count' }));
    await user.type(screen.getByRole('textbox', { name: 'Count' }), '2');
    expect(screen.getByRole('textbox', { name: 'ml each' })).toHaveValue('10');
    expect(screen.queryByRole('button', { name: 'Done' })).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'ml each' }));
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  test('the preflight list from bottling on and the reconstructed pill', () => {
    ui({ preflight: { summary: 'Made with 2 open checks', items: ['Oakmoss is prohibited', 'Low stock'] }, reconstructed: true, locale: 'nl', estimatedMl: 12.5, totalGrams: 11.25 });
    expect(screen.getByText(L.bVolumeEstHint.replace('{g}', '11,3').replace('{ml}', '12,5'))).toBeInTheDocument();
    expect(screen.getAllByRole('status').some((el) => el.textContent?.includes('Made with 2 open checks'))).toBe(true);
    /* 1 × 50 ml from the fixture is more than the 12.5 ml estimate: the pack warning says what fits (B13). */
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('1 × 12 ml');
    expect(screen.getByText('Oakmoss is prohibited')).toBeInTheDocument();
    expect(screen.getByText(dict.en.bReconstructed)).toBeInTheDocument();
  });

  test('the pack store: the panel publishes its values, takes edits from elsewhere and flushes; unmounting clears it', async () => {
    const { unmount } = ui({ batch: batch({ id: 'ps1', bottles: 2, bottle_ml: 15 }), estimatedMl: 30 });
    expect(packStore('ps1').get()).toEqual({ bottles: '2', ml: '15', save: 'idle' });
    act(() => packStore('ps1').edit('bottles', '3'));
    expect(packStore('ps1').get()).toMatchObject({ bottles: '3', ml: '10', save: 'pending' });
    act(() => packStore('ps1').edit('ml', '12'));
    expect(packStore('ps1').get()).toMatchObject({ ml: '12' });
    await act(() => packStore('ps1').flush());
    expect(acts.saveLabel).toHaveBeenCalledWith('ps1', expect.objectContaining({ bottles: 3, bottle_ml: 12 }));
    unmount();
    expect(packStore('ps1').get()).toBeNull();
    /* Without a panel, edits and flushes do nothing; an old unregister does not clear a newer panel. */
    packStore('ps1').edit('ml', '1');
    await packStore('ps1').flush();
    const off = packStore('ps2').register({ bottles: vi.fn(), ml: vi.fn(), flush: vi.fn(async () => {}) });
    packStore('ps2').register({ bottles: vi.fn(), ml: vi.fn(), flush: vi.fn(async () => {}) });
    packStore('ps2').publish({ bottles: '1', ml: '5', save: 'idle' });
    off();
    expect(packStore('ps2').get()).toEqual({ bottles: '1', ml: '5', save: 'idle' });
    /* The same values again notify nobody. */
    const seen = vi.fn();
    function Reader() {
      seen(usePack('ps2'));
      return null;
    }
    render(<Reader />);
    seen.mockClear();
    act(() => packStore('ps2').publish({ bottles: '1', ml: '5', save: 'idle' }));
    expect(seen).not.toHaveBeenCalled();
    /* On the server there is no pack yet. */
    expect(renderToString(<Reader />)).toBe('');
    expect(seen).toHaveBeenLastCalledWith(null);
  });
});
