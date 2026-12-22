// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const kids = vi.hoisted(() => ({ studio: null as Any, wf: null as Any }));
vi.mock('@/components/batches/BottleLabelStudio', () => ({
  default: (props: Any) => {
    kids.studio = props;
    return (
      <div data-testid="studio">
        {props.title}
        <button type="button" onClick={props.onClose}>
          close studio
        </button>
      </div>
    );
  },
}));
vi.mock('@/components/batches/BatchWorkflowDialog', () => ({
  BatchWorkflowDialog: (props: Any) => {
    kids.wf = props;
    return props.open ? <div data-testid="wf" /> : null;
  },
}));
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const batchActs = vi.hoisted(() => ({
  moveBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  rejectBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  createVersionFromBatchReview: vi.fn(async (..._a: unknown[]) => ({ ok: true, formulaId: 'f9', version: 4 }) as Any),
}));
const pushed = vi.hoisted(() => ({ fn: vi.fn((..._a: unknown[]) => {}) }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: pushed.fn }));
vi.mock('@/app/actions/batches', () => batchActs);
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));
const perf = vi.hoisted(() => ({ deleteMix: vi.fn(async () => ({ ok: true })), restoreMix: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/actions/perfumes', () => perf);

import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchMoreMenu from '@/components/batches/BatchMoreMenu';
import { onMix } from '@/components/batches/mix/mixInfo';
import { packStore } from '@/components/batches/packStore';
import { noteStage } from '@/components/batches/now/moveToast';
import { dict } from '@/lib/i18n/dict';
import { nav } from '@/test/nav';
import LogList, { type MixRow } from '@/components/batches/LogList';
import NewBatchButton from '@/components/batches/NewBatchButton';

beforeEach(() => {
  nav.reset();
  toast.flash.mockClear();
  pushed.fn.mockClear();
  kids.studio = null;
  kids.wf = null;
});

const studio = { title: 'Label studio' } as Any;

describe('BottleLabelDialog', () => {
  test('the dialog shows the studio embedded; the studio closes it', async () => {
    const user = userEvent.setup();
    const Host = () => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Make label
          </button>
          <BottleLabelDialog open={open} onClose={() => setOpen(false)} title="Label" studio={studio} />
        </>
      );
    };
    render(<Host />);
    expect(screen.queryByTestId('studio')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make label' }));
    expect(screen.getByTestId('studio')).toBeInTheDocument();
    expect(kids.studio.embedded).toBe(true);
    await user.click(screen.getByRole('button', { name: 'close studio' }));
    await waitFor(() => expect(screen.queryByTestId('studio')).not.toBeInTheDocument());
  });

  test('without a title the drawer is called Etiket', () => {
    render(<BottleLabelDialog open onClose={() => {}} studio={studio} />);
    expect(screen.getByRole('dialog', { name: 'Etiket' })).toBeInTheDocument();
  });
});

describe('BatchScentProfile', () => {
  const L = { fTop: 'Top', fHeart: 'Heart', fBase: 'Base', pubPyramid: 'Scent profile', noNotes: 'No notes' };

  test('notes per tier, an empty tier, the class from the strength, projection and longevity', () => {
    render(<BatchScentProfile pyramid={{ top: ['Lemon'], heart: [], base: ['Musk', 'Amber'] }} concentratePct={18} projection={3.25} longevityHours={6} L={L} />);
    expect(screen.getByText('Lemon')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText(/Eau de Parfum, 18(\.0)?%/)).toBeInTheDocument();
    expect(screen.getByText(/3\.3\/5|3\.2\/5/)).toBeInTheDocument();
    expect(screen.getByText(/~6(\.0)? h/)).toBeInTheDocument();
  });

  test('a given label without strength, Dutch hours; no notes, no pills', () => {
    const { unmount } = render(<BatchScentProfile pyramid={{ top: [], heart: ['Rose'], base: [] }} concentratePct={null} concLabel="Concentrate" projection={null} longevityHours={2.5} locale="nl" L={L} />);
    expect(screen.getByText('Concentrate')).toHaveTextContent(/^Concentrate$/);
    expect(screen.getByText(/~2,5 u/)).toBeInTheDocument();
    unmount();
    render(<BatchScentProfile pyramid={{ top: [], heart: [], base: [] }} concentratePct={0} projection={null} longevityHours={null} L={L} />);
    expect(screen.getByText('No notes')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Scent profile' }).parentElement!.querySelectorAll('span').length).toBe(0);
  });

  test('a null label hides the class', () => {
    render(<BatchScentProfile pyramid={{ top: [], heart: [], base: [] }} concentratePct={18} concLabel={null} projection={null} longevityHours={null} L={L} />);
    expect(screen.queryByText(/Eau de Parfum/)).not.toBeInTheDocument();
  });
});

describe('BatchMoreMenu', () => {
  const L = { ...dict.en, bMore: 'More', wfCustomize: 'Customize process' };
  const workflow = (activeStage: Any = 'planned') => ({ stages: [], modules: {} as Any, activeStage, batchId: 'b1', hasOverride: false });
  const names = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

  test('going on with the glass comes first', async () => {
    const user = userEvent.setup();
    const seen: Any[] = [];
    const off = onMix((detail) => seen.push(detail));
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('weighed')} mix={['bottleAsIs', 'bottleLast', 'addAlcohol', 'split', 'addSomething']} left={0.27} L={L} />);
    for (const name of ['Bottle as is', 'Bottle the last 0.27 g', 'Add alcohol', 'Split into variants', 'Add something to this batch']) {
      await user.click(screen.getByRole('button', { name: 'More' }));
      await user.click(screen.getByRole('menuitem', { name }));
    }
    expect(seen).toEqual([{ panel: 'bottle' }, { panel: 'bottle' }, { panel: 'add', focus: 'alcohol' }, { panel: 'split' }, { panel: 'add', focus: 'material' }]);
    off();
  });

  test('print, customize and label; outside click and Escape close it', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <div>
        <p>outside</p>
        <BatchMoreMenu printLabel="Print sheet" workflow={workflow()} label={{ title: 'Label', text: 'Bottle label', studio: { ...studio, bottleMl: 30 } }} L={L} />
      </div>,
    );
    const more = screen.getByRole('button', { name: 'More' });
    await user.click(more);
    expect(screen.getByRole('menuitem', { name: 'Print sheet' })).toHaveFocus();
    expect(names()).toEqual(['Print sheet', 'Bottle label', 'Customize process', L.bRejectAsk]);
    expect(screen.getByRole('menuitem', { name: L.bRejectAsk })).toHaveClass('text-danger');
    await user.click(screen.getByRole('menuitem', { name: 'Print sheet' }));
    expect(print).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(more);
    await user.click(screen.getByText('outside'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(more);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
    // customize
    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Customize process' }));
    expect(screen.getByTestId('wf')).toBeInTheDocument();
    expect(kids.wf).toMatchObject({ scope: 'batch', batchId: 'b1', hasOverride: false });
    act(() => kids.wf.onClose());
    expect(screen.queryByTestId('wf')).not.toBeInTheDocument();
    // label, with the live bottle size from the pack store
    const off = packStore('b1').register({ bottles: vi.fn(), ml: vi.fn(), flush: vi.fn(async () => {}) });
    packStore('b1').publish({ bottles: '2', ml: '12.5', save: 'idle' });
    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Bottle label' }));
    expect(screen.getByTestId('studio')).toBeInTheDocument();
    expect(kids.studio.bottleMl).toBe(12.5);
    await user.click(screen.getByRole('button', { name: 'close studio' }));
    await waitFor(() => expect(screen.queryByTestId('studio')).not.toBeInTheDocument());
    off();
  });

  test('without a label there is no label item; finished, rejected or locked batches cannot be rejected', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BatchMoreMenu printLabel="Print" workflow={workflow('finished')} L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(names()).toEqual(['Print', 'Customize process']);
    unmount();
    const second = render(<BatchMoreMenu printLabel="Print" workflow={workflow(null)} status="rejected" L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(names()).toEqual(['Print', 'Customize process']);
    second.unmount();
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('macerating')} locked L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(names()).toEqual(['Print', 'Customize process']);
  });

  /** De laatste melding na een verplaatsing (één plek per batch). */
  const lastMove = () => pushed.fn.mock.calls.at(-1)![0] as Any;

  test('step back goes back one stage (B12): maturing → bottled, bottled → weighed; Undo is guarded (B3); a failure says so', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BatchMoreMenu printLabel="Print" workflow={workflow('weighed')} L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('menuitem', { name: /Step back/ })).not.toBeInTheDocument();
    unmount();
    const maturing = render(<BatchMoreMenu printLabel="Print" workflow={{ ...workflow('macerating'), stages: [{ key: 'bottled', label: 'Filled' }] }} L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Step back to Filled' }));
    await waitFor(() => expect(batchActs.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, { from: 'macerating' }));
    expect(lastMove()).toMatchObject({ id: 'batch-move:b1', message: 'Moved to Filled', durationMs: 10_000, action: { label: L.hUndo } });
    expect(nav.router.refresh).toHaveBeenCalled();
    // Undo: back to maturing with the old dates (restore)
    await act(async () => lastMove().action.run());
    await waitFor(() => expect(batchActs.moveBatch).toHaveBeenLastCalledWith('b1', 'macerating', undefined, { from: 'bottled', restore: true }));
    await waitFor(() => expect(lastMove()).toMatchObject({ id: 'batch-move:b1', message: expect.stringContaining('Moved to') }));
    expect(lastMove().action).toBeUndefined();
    // a stale Undo (the batch moved on since) does nothing
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Step back to Filled' }));
    await waitFor(() => expect(lastMove().action).toBeDefined());
    const stale = lastMove();
    noteStage('b1', 'review');
    const calls = batchActs.moveBatch.mock.calls.length;
    act(() => stale.action.run());
    expect(batchActs.moveBatch).toHaveBeenCalledTimes(calls);
    expect(lastMove()).toMatchObject({ id: 'batch-move:b1:changed', message: L.hAlreadyChanged, tone: 'warn' });
    // a failed undo says so
    noteStage('b1', 'bottled');
    batchActs.moveBatch.mockResolvedValueOnce({ ok: false });
    await act(async () => stale.action.run());
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail));
    /* C6: the server says the batch moved elsewhere: "Already changed" on the move toast, and a refresh. */
    batchActs.moveBatch.mockResolvedValueOnce({ ok: false, reason: 'changed' } as never);
    await act(async () => stale.action.run());
    await waitFor(() => expect(lastMove()).toMatchObject({ id: 'batch-move:b1', message: L.hAlreadyChanged, tone: 'warn' }));
    maturing.unmount();
    render(<BatchMoreMenu printLabel="Print" workflow={{ ...workflow('bottled'), stages: [{ key: 'weighed', label: 'Mixed' }] }} L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Step back to Mixed' }));
    await waitFor(() => expect(batchActs.moveBatch).toHaveBeenLastCalledWith('b1', 'weighed', undefined, { from: 'bottled' }));
    await act(async () => lastMove().action.run());
    await waitFor(() => expect(batchActs.moveBatch).toHaveBeenLastCalledWith('b1', 'bottled', undefined, { from: 'weighed' }));
    batchActs.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('menuitem', { name: 'Step back to Mixed' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail));
  });

  test('reject asks first (it cannot be undone here); cancel, failure and success', async () => {
    const user = userEvent.setup();
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('bottled')} L={L} />);
    const reject = async () => {
      await user.click(screen.getByRole('button', { name: 'More' }));
      await user.click(screen.getByRole('menuitem', { name: L.bRejectAsk }));
    };
    confirm.fn.mockResolvedValueOnce(false);
    await reject();
    expect(confirm.fn).toHaveBeenCalledWith(expect.objectContaining({ title: L.hRejectTitle, body: L.hRejectBody, confirmLabel: L.toRejected, danger: true }));
    expect(batchActs.rejectBatch).not.toHaveBeenCalled();
    batchActs.rejectBatch.mockResolvedValueOnce({ ok: false });
    await reject();
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail));
    await reject();
    /* Het vervangt een oudere melding met Ongedaan maken (B3). */
    await waitFor(() => expect(lastMove()).toEqual(expect.objectContaining({ id: 'batch-move:b1', message: L.stepDone.replace('{s}', L.bsRejected) })));
    expect(batchActs.rejectBatch).toHaveBeenCalledTimes(2);
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('Create v{n} from all actual weights (B15): preview, confirm, then the atelier; a failure says so', async () => {
    const user = userEvent.setup();
    const all = { items: [{ material_id: 'a', grams: 1.1 }, { material_id: 'b', grams: 2.4 }], changes: [{ name: 'A', from: 1, to: 1.1 }, { name: 'B', from: 2, to: 2.4 }], kept: 0, allWithin: false };
    const info = { items: [all.items[1]], changes: [all.changes[1]], kept: 1, allWithin: false, note: 'From B-1', next: 4, all };
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('finished')} fromActuals={info} locale="nl" L={dict.nl} />);
    await user.click(screen.getByRole('button', { name: dict.nl.bMore }));
    await user.click(screen.getByRole('menuitem', { name: 'v4 maken uit alle gewogen gewichten' }));
    await waitFor(() =>
      expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'v4 maken uit de gewogen gewichten?', body: 'Wijzigt: A 1,000 → 1,100 g; B 2,000 → 2,400 g.', confirmLabel: 'v4 maken' })),
    );
    await waitFor(() => expect(batchActs.createVersionFromBatchReview).toHaveBeenCalledWith('b1', { items: all.items, note: 'From B-1' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f9?tab=lab&v=4'));
    batchActs.createVersionFromBatchReview.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: dict.nl.bMore }));
    await user.click(screen.getByRole('menuitem', { name: 'v4 maken uit alle gewogen gewichten' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(dict.nl.errSave));
  });

  test('E1: once a version was made from this batch, More offers another version (and still the one from all weights)', async () => {
    const user = userEvent.setup();
    const all = { items: [{ material_id: 'a', grams: 1.1 }], changes: [{ name: 'A', from: 1, to: 1.1 }], kept: 0, allWithin: false };
    const info = { items: [{ material_id: 'b', grams: 2 }], changes: [{ name: 'B', from: 2.4, to: 2 }], kept: 1, allWithin: false, note: 'From B-1', next: 6, made: { version: 4, href: '/x' } };
    const { unmount } = render(<BatchMoreMenu printLabel="Print" workflow={workflow('finished')} fromActuals={info} locale="en" L={dict.en} />);
    await user.click(screen.getByRole('button', { name: dict.en.bMore }));
    expect(screen.queryByRole('menuitem', { name: dict.en.hFromActualAll.replace('{n}', '6') })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Create another version from actual weights (v6)' }));
    await waitFor(() => expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Create v6 from actual weights?', confirmLabel: 'Create v6' })));
    await waitFor(() => expect(batchActs.createVersionFromBatchReview).toHaveBeenLastCalledWith('b1', { items: info.items, note: 'From B-1' }));
    unmount();
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('finished')} fromActuals={{ ...info, all }} locale="nl" L={dict.nl} />);
    await user.click(screen.getByRole('button', { name: dict.nl.bMore }));
    expect(screen.getByRole('menuitem', { name: 'Nog een versie maken uit de gewogen gewichten (v6)' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'v6 maken uit alle gewogen gewichten' })).toBeInTheDocument();
  });

  test('Create v{n} from all actual weights in English formats the preview in English', async () => {
    const user = userEvent.setup();
    const all = { items: [{ material_id: 'a', grams: 1.1 }], changes: [{ name: 'A', from: 1, to: 1.1 }], kept: 0, allWithin: false };
    render(<BatchMoreMenu printLabel="Print" workflow={workflow('finished')} fromActuals={{ items: [], changes: [], kept: 1, allWithin: false, note: 'n', next: 2, all }} locale="en" L={dict.en} />);
    await user.click(screen.getByRole('button', { name: dict.en.bMore }));
    await user.click(screen.getByRole('menuitem', { name: dict.en.hFromActualAll.replace('{n}', '2') }));
    await waitFor(() => expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ body: 'Changes: A 1.000 → 1.100 g.' })));
  });
});

describe('LogList', () => {
  const L = { errSave: 'Could not save', mixDeleted: '“{name}” deleted', undoAction: 'Undo', del: 'Delete', logEmpty: 'No mixes yet' };
  const rows: MixRow[] = [
    { id: 'm1', name: 'Morning', items: [{ perfume_id: 'p1', sprays: 2 }, { perfume_id: 'gone', sprays: 1 }], dominant: 'p1', created_at: '2026-12-01T10:00:00Z' },
    { id: 'm2', name: 'Evening', items: [], dominant: null, created_at: '2026-12-02T10:00:00Z' },
  ];

  test('lists mixes with names and links; delete with undo', async () => {
    const user = userEvent.setup();
    render(<LogList rows={rows} names={{ p1: 'Oud' }} L={L} locale="en" />);
    expect(screen.getByText('2× Oud + 1× ?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Morning/ })).toHaveAttribute('href', '/app/mixlab?mix=m1');
    await user.click(screen.getByRole('button', { name: 'Delete Morning' }));
    expect(screen.queryByText('Morning')).not.toBeInTheDocument();
    expect(perf.deleteMix).toHaveBeenCalledWith('m1');
    const [message, action] = toast.flash.mock.calls[0] as Any[];
    expect(message).toBe('“Morning” deleted');
    expect(action.label).toBe('Undo');
    await act(async () => action.run());
    expect(perf.restoreMix).toHaveBeenCalledWith({ id: 'm1', name: 'Morning', items: rows[0].items, dominant: 'p1' });
    expect(screen.getByText('Morning')).toBeInTheDocument();
  });

  test('a failed delete brings the row back; Dutch dates; all hidden shows the empty state', async () => {
    const user = userEvent.setup();
    perf.deleteMix.mockResolvedValueOnce({ ok: false });
    render(<LogList rows={[rows[1]]} names={{}} L={L} locale="nl" />);
    expect(screen.getByText(/2 dec/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Evening' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Could not save'));
    expect(screen.getByText('Evening')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete Evening' }));
    expect(screen.getByText('No mixes yet')).toBeInTheDocument();
  });
});

describe('NewBatchButton', () => {
  const ideas = [
    { id: 'i1', code: 'F-1', name: 'Rain', status: 'approved', version: 3, lines: 4 },
    { id: 'i2', code: 'F-2', name: 'Sun', status: 'weird', version: 1, lines: 2 },
    { id: 'i3', code: 'F-3', name: 'Snow', status: 'draft', version: 1, lines: 0 },
  ];

  test('ready ideas link to the lab with the batch panel; ideas without a formula open the lab', async () => {
    const user = userEvent.setup();
    render(<NewBatchButton ideas={ideas} label="New batch" nl={false} />);
    await user.click(screen.getByRole('button', { name: 'New batch' }));
    const dialog = screen.getByRole('dialog', { name: 'From which idea?' });
    expect(within(dialog).getByRole('link', { name: /Rain/ })).toHaveAttribute('href', '/app/atelier/i1?tab=lab&v=3#make-batch');
    expect(within(dialog).getByRole('link', { name: /Rain/ })).toHaveTextContent('Approved·version 3·4 materials');
    expect(within(dialog).getByRole('link', { name: /Sun/ })).toHaveTextContent('Draft');
    expect(within(dialog).getByText('No formula yet')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Snow/ })).toHaveAttribute('href', '/app/atelier/i3?tab=lab');
    await user.click(within(dialog).getByRole('link', { name: /Snow/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'New batch' }));
    await user.click(screen.getByRole('link', { name: /Rain/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('nothing ready in English; Escape closes', async () => {
    const user = userEvent.setup();
    render(<NewBatchButton ideas={[ideas[2]]} label="New batch" nl={false} />);
    await user.click(screen.getByRole('button', { name: 'New batch' }));
    expect(screen.getByText(/No idea with a formula yet/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('in Dutch, with nothing ready', async () => {
    const user = userEvent.setup();
    render(<NewBatchButton ideas={[ideas[2]]} label="Nieuwe batch" nl />);
    await user.click(screen.getByRole('button', { name: 'Nieuwe batch' }));
    expect(screen.getByRole('dialog', { name: 'Van welk idee?' })).toBeInTheDocument();
    expect(screen.getByText(/Nog geen idee met een formule/)).toBeInTheDocument();
    expect(screen.getByText('Nog zonder formule')).toBeInTheDocument();
    cleanupAndRender();
    await user.click(screen.getByRole('button', { name: 'Nieuwe batch' }));
    expect(screen.getByRole('link', { name: /Rain/ })).toHaveTextContent('Goedgekeurd·versie 3·4 grondstoffen');
  });
  const cleanupAndRender = () => {
    cleanup();
    render(<NewBatchButton ideas={[ideas[0]]} label="Nieuwe batch" nl />);
  };
});
