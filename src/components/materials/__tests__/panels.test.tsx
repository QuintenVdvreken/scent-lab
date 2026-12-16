// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import type { DupGroup } from '@/lib/materials/duplicates';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Any = Record<string, unknown>;
const acts = vi.hoisted(() => ({
  addLot: vi.fn(async (_id: string, _p: Any): Promise<{ ok: boolean }> => ({ ok: true })),
  deleteLot: vi.fn(async (_id: string): Promise<{ ok: boolean }> => ({ ok: true })),
  mergeMaterials: vi.fn(async (_k: string, _d: string): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
}));
vi.mock('@/app/actions/formulas', () => acts);
const mats = vi.hoisted(() => ({
  prepareDilution: vi.fn(async (_i: Any): Promise<Any> => ({ ok: true, name: 'Iso E 10% in ethanol' })),
}));
vi.mock('@/app/actions/materials', () => mats);

import MaterialStock, { type Lot } from '@/components/materials/MaterialStock';
import DuplicatesPanel from '@/components/materials/DuplicatesPanel';
import MaterialDilutions from '@/components/materials/MaterialDilutions';

const L = dict.en as Record<string, string>;
beforeEach(() => nav.reset());

const lot = (over: Partial<Lot> = {}): Lot => ({ id: 'l1', qty_g: 12.5, lot_code: 'A1', received_on: '2026-01-02', opened_on: null, expires_on: null, ...over });

describe('MaterialStock', () => {
  test('lists lots with total, deletes them, and reports a failed delete', async () => {
    const user = userEvent.setup();
    render(
      <MaterialStock
        materialId="m1"
        L={L}
        locale="nl"
        lots={[lot(), lot({ id: 'l2', qty_g: null as unknown as number, lot_code: null, opened_on: '2026-02-03', expires_on: '2027-01-01' })]}
      />,
    );
    expect(screen.getByText('12.5 g', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    const del = screen.getAllByRole('button', { name: L.del });
    await user.click(del[0]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.deleted.replace('{name}', 'A1'), action: undefined, tone: 'ok' }));
    expect(acts.deleteLot).toHaveBeenCalledWith('l1');
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    await user.click(del[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.deleted.replace('{name}', 'null g'), action: undefined, tone: 'ok' }));
    acts.deleteLot.mockResolvedValueOnce({ ok: false });
    await user.click(del[0]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));
    expect(nav.router.refresh).toHaveBeenCalledTimes(2);
  });

  test('validates the quantity, adds a lot and resets the form', async () => {
    const user = userEvent.setup();
    render(<MaterialStock materialId="m1" L={L} locale="en" lots={[]} />);
    expect(screen.getByText(L.stockEmpty)).toBeInTheDocument();
    const add = screen.getByRole('button', { name: L.stockAdd });
    await user.click(add);
    expect(screen.getByRole('alert')).toHaveTextContent(L.stockErr);
    const qty = screen.getByLabelText(L.stockQty);
    await user.type(qty, '0');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(add);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(qty);
    await user.type(qty, '25');
    await user.type(screen.getByLabelText(L.stockCode), ' B7 ');
    await user.type(screen.getByLabelText(L.stockReceived), '2026-03-04');
    await user.type(screen.getByLabelText(L.stockOpened), '2026-03-05');
    await user.type(screen.getByLabelText(L.stockExpires), '2028-03-04');
    await user.click(add);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.stockAdded.replace('{n}', '25'), action: undefined, tone: 'ok' }));
    expect(acts.addLot).toHaveBeenCalledWith('m1', { qty_g: 25, lot_code: 'B7', received_on: '2026-03-04', opened_on: '2026-03-05', expires_on: '2028-03-04' });
    expect(qty).toHaveValue('');
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('a failed save shows the error and keeps the values; empty dates go as null', async () => {
    const user = userEvent.setup();
    render(<MaterialStock materialId="m1" L={L} locale="en" lots={[]} />);
    acts.addLot.mockResolvedValueOnce({ ok: false });
    await user.type(screen.getByLabelText(L.stockQty), '3');
    await user.click(screen.getByRole('button', { name: L.stockAdd }));
    expect(await screen.findByRole('alert')).toHaveTextContent(L.stockErr);
    expect(acts.addLot).toHaveBeenCalledWith('m1', { qty_g: 3, lot_code: '', received_on: null, opened_on: null, expires_on: null });
    expect(screen.getByLabelText(L.stockQty)).toHaveValue('3');
  });
});

const item = (id: string, over: Partial<DupGroup['items'][number]> = {}) => ({
  id,
  name: `Name ${id}`,
  cas: null,
  stock: null,
  ifraLabel: null,
  ifraIsDirect: false,
  filled: 4,
  recommended: false,
  ...over,
});
const groups: DupGroup[] = [
  { key: 'g1', reason: 'cas', sharedValue: '54464-57-2', items: [item('a', { recommended: true, stock: 10, ifraLabel: '2%' }), item('b', { stock: 5.5 }), item('c')] },
  { key: 'g2', reason: 'name', sharedValue: 'iso e', items: [item('d'), item('e')] },
];

describe('DuplicatesPanel', () => {
  test('renders nothing without groups; one group in English', () => {
    const { container } = render(<DuplicatesPanel groups={[]} nl={false} category="4" />);
    expect(container).toBeEmptyDOMElement();
    render(<DuplicatesPanel groups={groups.slice(1)} nl={false} category="4" />);
    expect(screen.getByRole('heading', { name: '1 possible duplicate material' })).toBeInTheDocument();
  });

  test('shows groups, arms, cancels and merges every other item', async () => {
    const user = userEvent.setup();
    render(<DuplicatesPanel groups={groups} nl={false} category="4" />);
    expect(screen.getByRole('heading', { name: '2 possible duplicate materials' })).toBeInTheDocument();
    expect(screen.getByText('Same CAS · 54464-57-2')).toBeInTheDocument();
    expect(screen.getByText('Same name')).toBeInTheDocument();
    expect(screen.getByText(/Combined stock/)).toHaveTextContent('15.5');
    expect(screen.getAllByText(/Combined stock/)).toHaveLength(1);
    expect(screen.getByText('Recommended')).toBeInTheDocument();
    expect(screen.getByText(/IFRA 4: 2%/)).toBeInTheDocument();
    expect(screen.getAllByText(/IFRA 4: unknown · 4 fields/).length).toBe(4);
    expect(screen.getByRole('link', { name: 'Name a' })).toHaveAttribute('href', '/app/materials/edit/a');

    const keep = screen.getAllByRole('button', { name: 'Keep this one' });
    await user.click(keep[0]);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Confirm merge' })).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Keep this one' })[0]);
    await user.click(screen.getByRole('button', { name: 'Confirm merge' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(acts.mergeMaterials.mock.calls).toEqual([['a', 'b'], ['a', 'c']]);
    expect(screen.queryByRole('button', { name: 'Confirm merge' })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Hide/ }));
    expect(screen.queryByText('Same name')).toBeNull();
    expect(screen.getByRole('button', { name: /Review/ })).toHaveAttribute('aria-expanded', 'false');
  });

  test('stops on the documents policy error and on a generic error (Dutch)', async () => {
    const user = userEvent.setup();
    const one: DupGroup[] = [{ key: 'g', reason: 'both', sharedValue: '1-1-1', items: [item('a'), item('b')] }];
    render(<DuplicatesPanel groups={one} nl category="4" />);
    expect(screen.getByRole('heading', { name: '1 mogelijke dubbele grondstof' })).toBeInTheDocument();
    expect(screen.getByText('Zelfde CAS · 1-1-1')).toBeInTheDocument();
    expect(screen.getAllByText(/IFRA 4: onbekend · 4 velden/)).toHaveLength(2);
    acts.mergeMaterials.mockResolvedValueOnce({ ok: false, error: 'material_documents_rls' }).mockResolvedValueOnce({ ok: false, error: 'x' });
    await user.click(screen.getAllByRole('button', { name: 'Deze bewaren' })[1]);
    await user.click(screen.getByRole('button', { name: 'Bevestig samenvoegen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF-documenten/);
    expect(acts.mergeMaterials).toHaveBeenCalledWith('b', 'a');
    await user.click(screen.getAllByRole('button', { name: 'Deze bewaren' })[1]);
    expect(screen.getByRole('button', { name: 'Annuleren' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bevestig samenvoegen' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Samenvoegen mislukt'));
    expect(nav.router.refresh).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Verbergen/ }));
    expect(screen.getByRole('button', { name: /Samenvoegen/ })).toBeInTheDocument();
  });

  test('Dutch labels for several groups', () => {
    render(<DuplicatesPanel groups={groups} nl category="4" />);
    expect(screen.getByRole('heading', { name: '2 mogelijke dubbele grondstoffen' })).toBeInTheDocument();
    expect(screen.getByText('Zelfde naam')).toBeInTheDocument();
    expect(screen.getByText(/Gecombineerde voorraad/)).toHaveTextContent('15,5');
    expect(screen.getByText('Aanbevolen')).toBeInTheDocument();
  });

  test('many groups start collapsed; English generic error and document error', async () => {
    const user = userEvent.setup();
    const three: DupGroup[] = [...groups, { key: 'g3', reason: 'name', sharedValue: 'x', items: [item('f'), item('g')] }];
    render(<DuplicatesPanel groups={three} nl={false} category="4" />);
    expect(screen.queryByText('Same name')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Review/ }));
    acts.mergeMaterials.mockResolvedValueOnce({ ok: false, error: 'material_documents_rls' }).mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: 'Keep this one' })[3]);
    await user.click(screen.getByRole('button', { name: 'Confirm merge' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/PDF documents/);
    await user.click(screen.getAllByRole('button', { name: 'Keep this one' })[3]);
    await user.click(screen.getByRole('button', { name: 'Confirm merge' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Merge failed'));
  });
});

const solvents = [
  { id: 's1', name: 'Ethanol 96%', stock: 2 },
  { id: 's2', name: 'DPG', stock: null },
];
const root = { id: 'r', name: 'Iso E', stock: 0.5 };

describe('MaterialDilutions', () => {
  test('plans, warns about short stock, picks presets and makes a dilution (English)', async () => {
    const user = userEvent.setup();
    render(
      <MaterialDilutions
        root={root}
        dilutions={[
          { id: 'd1', name: 'Iso E 1% in DPG', pct: 1, solvent: 'dpg', stock: 3 },
          { id: 'd2', name: 'Iso E 10% in ethanol', pct: 10, solvent: null, stock: null },
        ]}
        solvents={solvents}
        defaultSolvent="ethanol"
        nl={false}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Dilutions' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Iso E 10% in ethanol', 'Iso E 1% in DPG']);
    expect(screen.getByText('not tracked')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('s1');
    expect(screen.getByText(/Weigh/)).toHaveTextContent('Weigh 1 g Iso E and top up with 9 g Ethanol 96% to 10 g.');
    expect(screen.getByText(/You only have/)).toHaveTextContent('You only have 0.5 g Iso E in stock.');

    await user.click(screen.getByRole('button', { name: '1%' }));
    expect(screen.getByRole('button', { name: '1%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/You only have/)).toHaveTextContent('You only have 2 g Ethanol 96% in stock.');

    const own = screen.getByLabelText('Own percentage');
    await user.clear(own);
    await user.type(own, '100');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an amount above 0 g');
    expect(screen.getByRole('button', { name: 'Made it, add to stock' })).toBeDisabled();
    await user.clear(own);
    await user.type(own, '5');
    const total = screen.getByLabelText(/How much/);
    await user.clear(total);
    await user.type(total, '1');
    expect(screen.queryByText(/You only have/)).toBeNull();
    await user.clear(total);
    await user.type(total, '4');

    await user.click(screen.getAllByRole('button', { name: 'Make more' })[1]);
    expect(own).toHaveValue('1');
    expect(screen.getByRole('combobox')).toHaveValue('s2');
    expect(document.activeElement).toBe(total);
    await user.click(screen.getAllByRole('button', { name: 'Make more' })[0]);
    expect(screen.getByRole('combobox')).toHaveValue('__other');
    expect(screen.getByText(/Weigh/)).toHaveTextContent('top up with 3.6 g ethanol to 4 g.');

    await user.selectOptions(screen.getByRole('combobox'), 's1');
    await user.click(screen.getByRole('button', { name: 'Made it, add to stock' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: '4 g Iso E 10% in ethanol added to stock.', tone: 'ok' }));
    expect(mats.prepareDilution).toHaveBeenCalledWith({ materialId: 'r', pct: 10, totalG: 4, solventId: 's1', solventName: 'Ethanol 96%' });
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('shortage toasts, failures and the other-solvent option (Dutch)', async () => {
    const user = userEvent.setup();
    render(<MaterialDilutions root={{ ...root, stock: null }} dilutions={[]} solvents={solvents} defaultSolvent="dpg" nl />);
    expect(screen.getByRole('heading', { name: 'Verdunningen' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('combobox')).toHaveValue('s2');
    expect(screen.getByText(/Weeg/)).toHaveTextContent('Weeg 1 g Iso E en vul aan met 9 g DPG tot 10 g.');
    expect(screen.queryByText(/Je hebt maar/)).toBeNull();
    await user.click(screen.getByRole('button', { name: '1%' }));
    const make = screen.getByRole('button', { name: 'Gemaakt, zet op voorraad' });

    mats.prepareDilution.mockResolvedValueOnce({ ok: true, name: 'X', shortPure: 0.1, shortSolvent: 2 });
    await user.click(make);
    await waitFor(() =>
      expect(toast.pushToast).toHaveBeenLastCalledWith({
        message: '10 g X op voorraad gezet. 0,1 g Iso E te weinig op voorraad; 2 g DPG te weinig op voorraad.',
        tone: 'warn',
      }),
    );
    mats.prepareDilution.mockResolvedValueOnce({ ok: true, name: 'X' });
    await user.click(make);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: '10 g X op voorraad gezet.', tone: 'ok' }));
    mats.prepareDilution.mockResolvedValueOnce({ ok: false });
    await user.click(make);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'De verdunning kon niet bewaard worden. Probeer opnieuw.', tone: 'bad' }));
    mats.prepareDilution.mockRejectedValueOnce(new Error('down'));
    await user.click(make);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(4));
    expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'De verdunning kon niet bewaard worden. Probeer opnieuw.', tone: 'bad' });

    await user.selectOptions(screen.getByRole('combobox'), '__other');
    expect(screen.getByRole('option', { name: 'dpg (niet bijgehouden)' })).toBeInTheDocument();
    expect(screen.getByText(/Weeg/)).toHaveTextContent('vul aan met 9,9 g dpg');
    await user.click(make);
    await waitFor(() => expect(mats.prepareDilution).toHaveBeenLastCalledWith({ materialId: 'r', pct: 1, totalG: 10, solventId: null, solventName: 'dpg' }));
  });

  test('English shortage toast; Dutch short warning for the solvent', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<MaterialDilutions root={root} dilutions={[]} solvents={solvents} defaultSolvent="ethanol" nl={false} />);
    mats.prepareDilution.mockResolvedValueOnce({ ok: true, name: 'X', shortPure: 0.5 });
    await user.click(screen.getByRole('button', { name: 'Made it, add to stock' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: '10 g X added to stock. 0.5 g Iso E short in stock.', tone: 'warn' }));
    mats.prepareDilution.mockResolvedValueOnce({ ok: true, name: 'X', shortSolvent: 1 });
    await user.click(screen.getByRole('button', { name: 'Made it, add to stock' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: '10 g X added to stock. 1 g Ethanol 96% short in stock.', tone: 'warn' }));
    unmount();

    render(<MaterialDilutions root={{ ...root, stock: 9 }} dilutions={[]} solvents={solvents} defaultSolvent="ethanol" nl />);
    expect(screen.getByText(/Je hebt maar/)).toHaveTextContent('Je hebt maar 2 g Ethanol 96% op voorraad.');
    await user.click(screen.getByRole('button', { name: '50%' }));
    const total = screen.getByLabelText(/Hoeveel/);
    await user.clear(total);
    await user.type(total, '20');
    expect(screen.getByText(/Je hebt maar/)).toHaveTextContent('Je hebt maar 9 g Iso E op voorraad.');
  });

  test('Dutch list of dilutions; English save failure', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <MaterialDilutions root={root} dilutions={[{ id: 'd2', name: 'Iso E 10%', pct: 10, solvent: null, stock: null }]} solvents={solvents} defaultSolvent="ethanol" nl />,
    );
    expect(screen.getAllByText('niet bijgehouden').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Bijmaken' })).toBeInTheDocument();
    unmount();
    render(<MaterialDilutions root={root} dilutions={[]} solvents={solvents} defaultSolvent="ethanol" nl={false} />);
    mats.prepareDilution.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Made it, add to stock' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: 'The dilution could not be saved. Try again.', tone: 'bad' }));
  });

  test('locked to one dilution: make more at a fixed strength, no solvents tracked', () => {
    render(
      <MaterialDilutions
        root={root}
        dilutions={[{ id: 'd1', name: 'Iso E 1% in DPG', pct: 1, solvent: 'DPG', stock: 3 }]}
        solvents={[]}
        defaultSolvent="ethanol"
        lockedPct={20}
        lockedSolvent="IPM"
        nl={false}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Make more' })).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByLabelText('Own percentage')).toBeNull();
    expect(screen.getByRole('combobox')).toHaveValue('__other');
    expect(within(screen.getByRole('combobox')).getByRole('option')).toHaveTextContent('IPM (not tracked)');
    expect(screen.getByText(/Weigh/)).toHaveTextContent('Weigh 2 g Iso E and top up with 8 g IPM to 10 g.');
  });

  test('Dutch locked title and a solvent lock that matches nothing falls back to the first solvent', () => {
    render(<MaterialDilutions root={root} dilutions={[]} solvents={solvents} defaultSolvent="x" lockedPct={5} lockedSolvent={null} nl />);
    expect(screen.getByRole('heading', { name: 'Bijmaken' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveValue('s1');
  });
});
