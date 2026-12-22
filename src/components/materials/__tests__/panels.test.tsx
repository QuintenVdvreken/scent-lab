// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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
import { offerToPage } from '@/components/ai/useOffer';
import MaterialDilutions from '@/components/materials/MaterialDilutions';

const L = dict.en as Record<string, string>;
beforeEach(() => nav.reset());

const lot = (over: Partial<Lot> = {}): Lot => ({ id: 'l1', qty_g: 12.5, lot_code: 'A1', received_on: '2026-01-02', opened_on: null, expires_on: null, ...over });

describe('MaterialStock', () => {
  const openForm = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Add stock' }));

  test('lists lots with total, deletes them, and reports a failed delete', async () => {
    const user = userEvent.setup();
    render(
      <MaterialStock
        materialId="m1"
        L={L}
        locale="nl"
        lots={[lot(), lot({ id: 'l2', qty_g: null as unknown as number, lot_code: null, received_on: null, opened_on: '2026-02-03', expires_on: '2027-01-01' }), lot({ id: 'l3', qty_g: 1, lot_code: 'Z', received_on: null })]}
      />,
    );
    expect(screen.getAllByText('13,5 g')).toHaveLength(1);
    expect(screen.getByText('Zonder lotcode')).toBeInTheDocument();
    expect(screen.getByText(/vervalt 1 jan 2027/)).toHaveTextContent('3 feb 2026');
    const del = screen.getAllByRole('button', { name: new RegExp(`^${L.stockDelete}`) });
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

  test('validates the quantity, adds a lot, closes and starts empty next time', async () => {
    const user = userEvent.setup();
    render(<MaterialStock materialId="m1" L={L} locale="en" lots={[]} />);
    expect(screen.getByText(L.stockEmpty)).toBeInTheDocument();
    await openForm(user);
    const add = screen.getByRole('button', { name: L.stockAdd });
    await user.click(add);
    expect(screen.getByText(L.stockErr)).toBeInTheDocument();
    const qty = screen.getByLabelText(L.stockQty);
    await user.type(qty, '0');
    expect(screen.queryByText(L.stockErr)).toBeNull();
    await user.click(add);
    expect(screen.getByText(L.stockErr)).toBeInTheDocument();
    await user.clear(qty);
    await user.type(qty, '25');
    await user.type(screen.getByLabelText(L.stockCode), ' B7 ');
    await user.type(screen.getByLabelText(L.stockReceived), '2026-03-04');
    await user.type(screen.getByLabelText(L.stockOpened), '2026-03-05');
    await user.type(screen.getByLabelText(L.stockExpires), '2028-03-04');
    await user.click(add);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.stockAdded.replace('{n}', '25'), action: undefined, tone: 'ok' }));
    expect(acts.addLot).toHaveBeenCalledWith('m1', { qty_g: 25, lot_code: 'B7', received_on: '2026-03-04', opened_on: '2026-03-05', expires_on: '2028-03-04' });
    expect(nav.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openForm(user);
    expect(screen.getByLabelText(L.stockQty)).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('a failed save shows the error and keeps the values; empty dates go as null', async () => {
    const user = userEvent.setup();
    render(<MaterialStock materialId="m1" L={L} locale="en" lots={[]} />);
    await openForm(user);
    acts.addLot.mockResolvedValueOnce({ ok: false });
    await user.type(screen.getByLabelText(L.stockQty), '3{Enter}');
    expect(await screen.findByText(L.stockErr)).toBeInTheDocument();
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

const solventRows = [
  { id: 's1', name: 'Ethanol 96%', stock: 2 },
  { id: 's2', name: 'DPG', stock: null },
];
const root = { id: 'r', name: 'Iso E', stock: 0.5 };
const rows = [
  { id: 'd1', name: 'Iso E 1% in DPG', pct: 1, solvent: 'dpg', stock: 3 },
  { id: 'd2', name: 'Iso E 10%', pct: 10, solvent: null, stock: null },
];
const done = (over: object = {}) => ({ ok: true, id: 'new', name: 'Iso E 10% in ethanol', created: true, shortPure: 0, shortSolvent: 0, ...over });
const plan = () => screen.getByTestId('dilution-plan');

describe('MaterialDilutions', () => {
  test('lists what you have and opens the drawer from a strength', async () => {
    const user = userEvent.setup();
    render(<MaterialDilutions root={root} dilutions={rows} solvents={solventRows} defaultSolvent="ethanol" nl={false} />);
    expect(screen.getByRole('heading', { name: 'Dilutions' })).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['10%', '1% in dpg']);
    expect(screen.getByText('not tracked')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '10%' }));
    expect(screen.getByRole('dialog', { name: 'Dilute Iso E' })).toBeInTheDocument();
    const make = screen.getByRole('button', { name: 'Made it, add to stock' });
    await waitFor(() => expect(make).toHaveFocus());
    expect(screen.getByLabelText('Solvent')).toHaveValue('s1');
    expect(plan()).toHaveTextContent('1 g Iso E + 9 g Ethanol 96%');

    /* Too little pure material: one tap makes what fits. */
    expect(screen.getByText('You have 0.5 g Iso E. That makes 5 g.')).toBeInTheDocument();
    expect(screen.getByText('You only have 2 g Ethanol 96% in stock.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make 5 g' }));
    expect(screen.getByLabelText('How much?')).toHaveValue('5');
    expect(screen.queryByText(/You have 0.5 g/)).toBeNull();

    mats.prepareDilution.mockResolvedValueOnce(done());
    await user.click(make);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: '5 g Iso E 10% in ethanol added to stock.', tone: 'ok', action: { label: 'Open', run: expect.any(Function) } }));
    expect(mats.prepareDilution).toHaveBeenCalledWith({ materialId: 'r', pct: 10, totalG: 5, solventId: 's1', solventName: 'Ethanol 96%' });
    toast.pushToast.mock.calls[0][0].action.run();
    expect(nav.router.push).toHaveBeenCalledWith('/app/materials/edit/new');
    expect(nav.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('another strength: the cursor is in that field, wrong numbers block, an existing dilution is named', async () => {
    const user = userEvent.setup();
    render(<MaterialDilutions root={{ ...root, stock: 0 }} dilutions={[...rows, { id: 'd3', name: 'x', pct: 5, solvent: 'DPG', stock: null }]} solvents={solventRows} defaultSolvent="dpg" nl={false} />);
    await user.click(screen.getByRole('button', { name: 'Other…' }));
    const own = screen.getByLabelText('Own percentage');
    await waitFor(() => expect(own).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an amount above 0 g');
    expect(screen.getByRole('button', { name: 'Made it, add to stock' })).toBeDisabled();
    await user.type(own, '1');
    expect(screen.getByText('You have no Iso E left in stock.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Make \d/ })).toBeNull();
    expect(screen.getByText(/You have this one, 3 g left/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/app/materials/edit/d1');
    await user.click(screen.getByRole('button', { name: '5%' }));
    expect(own).toHaveValue('5');
    expect(screen.getByText(/You have this one\. This adds to it/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Solvent'), '__other');
    expect(screen.getByRole('option', { name: 'dpg (not tracked)' })).toBeInTheDocument();
    const total = screen.getByLabelText('How much?');
    await user.clear(total);
    expect(total).toHaveAttribute('aria-invalid', 'true');
    await user.type(total, '0');
    expect(total).toHaveAttribute('aria-invalid', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('make more of an existing one (Dutch): shortages in the toast, a failure keeps the drawer open', async () => {
    const user = userEvent.setup();
    render(<MaterialDilutions root={{ ...root, stock: null }} dilutions={rows} solvents={solventRows} defaultSolvent="ethanol" nl />);
    await user.click(screen.getAllByRole('button', { name: 'Bijmaken' })[1]);
    expect(screen.getByRole('dialog', { name: 'Iso E 1% bijmaken' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Eigen percentage')).toBeNull();
    expect(plan()).toHaveTextContent('0,1 g Iso E + 9,9 g DPG');
    const make = screen.getByRole('button', { name: 'Gemaakt, zet op voorraad' });
    mats.prepareDilution.mockResolvedValueOnce({ ok: false });
    await user.click(make);
    expect(await screen.findByRole('alert')).toHaveTextContent('De verdunning kon niet bewaard worden');
    mats.prepareDilution.mockRejectedValueOnce(new Error('down'));
    await user.click(make);
    await waitFor(() => expect(mats.prepareDilution).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(toast.pushToast).not.toHaveBeenCalled();
    mats.prepareDilution.mockResolvedValueOnce(done({ name: 'X', shortPure: 0.1, shortSolvent: 2 }));
    await user.click(make);
    await waitFor(() =>
      expect(toast.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: '10 g X op voorraad gezet. 0,1 g Iso E te weinig op voorraad; 2 g DPG te weinig op voorraad.', tone: 'warn' })),
    );
  });

  test('a dilution offer from Lumen fills the drawer; not for another material or on a dilution', () => {
    const offer = { kind: 'make_dilution' as const, materialId: 'r', pct: 5, g: 20 };
    const view = render(<MaterialDilutions root={root} dilutions={rows} solvents={solventRows} defaultSolvent="ethanol" nl={false} />);
    act(() => void offerToPage({ ...offer, materialId: 'x' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void offerToPage(offer));
    expect(screen.getByLabelText('How much?')).toHaveValue('20');
    expect(plan()).toHaveTextContent('1 g Iso E + 19 g Ethanol 96%');
    view.unmount();
    render(<MaterialDilutions root={root} dilutions={[]} solvents={solventRows} defaultSolvent="ethanol" lockedPct={20} nl={false} />);
    expect(offerToPage(offer)).toBe(false);
  });

  test('on the page of a dilution: where it comes from, and more at that strength; an unknown solvent keeps its name', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<MaterialDilutions root={root} dilutions={[]} solvents={solventRows} defaultSolvent="ethanol" lockedPct={20} lockedSolvent="IPM" nl={false} />);
    expect(screen.getByRole('heading', { name: '20% in IPM' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Iso E' })).toHaveAttribute('href', '/app/materials/edit/r');
    await user.click(screen.getByRole('button', { name: 'Make more' }));
    expect(screen.getByLabelText('Solvent')).toHaveValue('__other');
    expect(plan()).toHaveTextContent('2 g Iso E + 8 g IPM');
    await user.click(screen.getByRole('button', { name: 'Made it, add to stock' }));
    await waitFor(() => expect(mats.prepareDilution).toHaveBeenCalledWith({ materialId: 'r', pct: 20, totalG: 10, solventId: null, solventName: 'IPM' }));
    unmount();
    render(<MaterialDilutions root={root} dilutions={[]} solvents={[]} defaultSolvent="x" nl />);
    expect(screen.getByText(/Nog geen verdunningen/)).toBeInTheDocument();
  });
});
