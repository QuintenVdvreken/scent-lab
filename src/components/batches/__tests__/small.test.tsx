// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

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
const perf = vi.hoisted(() => ({ deleteMix: vi.fn(async () => ({ ok: true })), restoreMix: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/actions/perfumes', () => perf);

import BatchLabelButton from '@/components/batches/BatchLabelButton';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import BatchStepper from '@/components/batches/BatchStepper';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchMoreMenu from '@/components/batches/BatchMoreMenu';
import LogList, { type MixRow } from '@/components/batches/LogList';
import NewBatchButton from '@/components/batches/NewBatchButton';

beforeEach(() => {
  kids.studio = null;
  kids.wf = null;
});

const studio = { title: 'Label studio' } as Any;

describe('BatchLabelButton and BottleLabelDialog', () => {
  test('the button opens the studio in a drawer; the studio closes it', async () => {
    const user = userEvent.setup();
    render(<BatchLabelButton title="Label" label="Make label" studio={studio} />);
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

describe('BatchStepper', () => {
  const L = { bsRejected: 'Rejected', rejectHelp: 'Start again', nextStep: 'Progress', bsPlanned: 'Planned', bsWeighed: 'Weighed', bsBottled: 'Bottled', bsMacerating: 'Macerating', bsReview: 'Review', bsFinished: 'Finished' };
  const states = () =>
    within(screen.getByRole('region', { name: 'Progress' }))
      .getAllByRole('listitem')
      .map((li) => `${li.getAttribute('title')}:${li.getAttribute('aria-current') ?? (li.querySelector('svg') ? 'done' : 'todo')}`);

  test('a rejected batch shows a notice', () => {
    render(<BatchStepper status="rejected" L={L} />);
    expect(screen.getByRole('status')).toHaveTextContent('Rejected — Start again');
  });

  test('default board: done, now and todo; a finished batch is done', () => {
    const { unmount } = render(<BatchStepper status="bottled" L={L} />);
    expect(states()).toEqual(['Planned:done', 'Weighed:done', 'Bottled:step', 'Macerating:todo', 'Review:todo', 'Finished:todo']);
    unmount();
    render(<BatchStepper status="released" label={{ finished_at: '2026-01-01' }} L={L} />);
    expect(states().at(-1)).toBe('Finished:done');
  });

  test('a custom board: own labels, a hidden current stage falls back, unknown status starts at planned', () => {
    const board = [
      { key: 'planned' as const, label: '  Plan  ' },
      { key: 'weighed' as const, hidden: true },
      { key: 'bottled' as const, label: ' ' },
      { key: 'macerating' as const, hidden: true },
    ];
    const { unmount } = render(<BatchStepper status="maturing" board={board} L={L} />);
    expect(states()).toEqual(['Plan:done', 'Bottled:step']);
    unmount();
    render(<BatchStepper status="odd" board={board} L={{ ...L, bsBottled: '' }} />);
    expect(states()).toEqual(['Plan:step', 'bottled:todo']);
  });

  test('every stage hidden: the first one shows; a hidden stage with nothing visible before it', () => {
    const board = [
      { key: 'weighed' as const, hidden: true },
      { key: 'planned' as const, hidden: true },
    ];
    render(<BatchStepper status="weighed" board={board} L={L} />);
    expect(states()).toEqual(['Weighed:step']);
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
  const L = { bMore: 'More', wfCustomize: 'Customize process' };
  const workflow = { stages: [], modules: {} as Any, activeStage: null, batchId: 'b1', hasOverride: false };

  test('print, customize and label; outside click and Escape close it', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(
      <div>
        <p>outside</p>
        <BatchMoreMenu printLabel="Print sheet" workflow={workflow} label={{ title: 'Label', text: 'Bottle label', studio }} L={L} />
      </div>,
    );
    const more = screen.getByRole('button', { name: 'More' });
    await user.click(more);
    expect(screen.getByRole('menuitem', { name: 'Print sheet' })).toHaveFocus();
    await user.click(screen.getByRole('menuitem', { name: 'Print sheet' }));
    expect(print).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // click inside keeps it open, outside closes it
    await user.click(more);
    await user.click(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByText('outside'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // Escape returns focus; other keys do nothing
    await user.click(more);
    await user.keyboard('a');
    expect(screen.getByRole('menu')).toBeInTheDocument();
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
    // label
    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Bottle label' }));
    expect(screen.getByTestId('studio')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'close studio' }));
    await waitFor(() => expect(screen.queryByTestId('studio')).not.toBeInTheDocument());
    // toggling the trigger closes it again
    await user.click(more);
    await user.click(more);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('without a label there is no label item', async () => {
    const user = userEvent.setup();
    render(<BatchMoreMenu printLabel="Print" workflow={workflow} L={L} />);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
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
