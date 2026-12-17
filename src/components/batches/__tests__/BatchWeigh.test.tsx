// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveWeights: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; short?: number; status?: string }> => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));
const kids = vi.hoisted(() => ({ bench: null as Any }));
vi.mock('@/components/batches/BenchMode', () => ({
  default: (props: Any) => {
    kids.bench = props;
    return props.open ? <div data-testid="bench" /> : null;
  },
}));

import BatchWeigh, { type WeighItem } from '@/components/batches/BatchWeigh';

const L = {
  errMatNum: 'Enter a number',
  stockDeductShort: '{n} short in stock',
  bFillTitle: 'Fill {n} lines?',
  bFillTitle1: 'Fill 1 line?',
  bFillBody: 'Not measured',
  bFillConfirm: 'Fill',
  cancel: 'Cancel',
  bWeighTitle: 'Weighing',
  errSave: 'Not saved, retry',
  bBenchOpen: 'Bench mode',
  bFillPlanned: 'Fill as planned',
  bItemsLocked: 'Locked',
  colMaterial: 'Material',
  bPlanned: 'Planned',
  bActual: 'Actual',
  bDeviation: 'Deviation',
  bLot: 'Lot',
  bAdded: 'Added',
  bNotMeasured: 'Not measured',
  devOk: 'ok',
  devWarn: 'a bit off',
  devOver: 'too far',
  bTotal: 'Total',
  bNotes: 'Notes',
  bBench: 'Bench',
};
const ITEMS: WeighItem[] = [
  { id: 'a', name: 'Iso E Super', dilution: 100, isSolvent: false, planned: 2, actual: null, lot: null },
  { id: 'b', name: 'Rose', dilution: 10, isSolvent: false, planned: 1, actual: 1, lot: 'L1', density: 0.9 },
  { id: 'c', name: 'Alcohol', dilution: 100, isSolvent: true, planned: 7, actual: null, lot: null },
];
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const actual = (name: string) => screen.getByLabelText(`Actual: ${name}`) as HTMLInputElement;
const added = (name: string) => screen.getByRole('checkbox', { name: `Added: ${name}` });

let mq: { matches: boolean; change?: () => void };
beforeEach(() => {
  nav.reset();
  mq = { matches: false };
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return mq.matches;
        },
        media: query,
        addEventListener: (_: string, cb: () => void) => void (mq.change = cb),
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  window.location.hash = '';
  kids.bench = null;
});

const ui = (over: Partial<React.ComponentProps<typeof BatchWeigh>> = {}) =>
  render(<BatchWeigh batchId="b1" initialStatus="planned" items={ITEMS} notes="" locked={false} L={L} decimals={3} locale="en" {...over} />);

describe('BatchWeigh', () => {
  test('rows with planned weights, deviations per band, totals and a lot column', () => {
    ui({ showLotNumbers: true, tolerance: 1, items: [...ITEMS.slice(0, 2), { ...ITEMS[2], actual: 9 }, { id: 'z', name: 'Zero', dilution: 100, isSolvent: false, planned: 0, actual: 1, lot: null }], printLabel: 'Print' });
    expect(screen.getByText('3/4', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    const rose = actual('Rose').closest('tr')!;
    expect(rose).toHaveTextContent('✓±0%ok');
    const alcohol = actual('Alcohol').closest('tr')!;
    expect(alcohol).toHaveTextContent('✕+28.6%too far');
    expect(actual('Zero').closest('tr')).toHaveTextContent('—');
    expect(screen.getByLabelText('Lot: Rose')).toHaveValue('L1');
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('Total10 g11 g+10%3/4');
    expect(screen.getByRole('button', { name: 'Print' })).toBeInTheDocument();
    expect(screen.queryByText('Locked')).not.toBeInTheDocument();
  });

  test('typing autosaves after 0.6 s; a warn band; bad numbers block saving; blur saves now', async () => {
    const user = userEvent.setup();
    ui({ tolerance: 5 });
    await user.type(actual('Iso E Super'), '2.2');
    expect(actual('Iso E Super').closest('tr')).toHaveTextContent('!+10%a bit off');
    await wait(700);
    expect(acts.saveWeights).toHaveBeenCalledWith('b1', {
      items: [
        { id: 'a', actual_g: 2.2, lot_code: '' },
        { id: 'b', actual_g: 1, lot_code: 'L1' },
        { id: 'c', actual_g: null, lot_code: '' },
      ],
      notes: '',
      unmeasured: [],
    });
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    // a trailing decimal waits, an invalid number shows an error
    await user.type(actual('Alcohol'), '7.');
    await wait(700);
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await user.clear(actual('Alcohol'));
    await user.type(actual('Alcohol'), '-1');
    await user.tab();
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    expect(actual('Alcohol')).toHaveAttribute('aria-describedby', 'e-c');
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await user.clear(actual('Alcohol'));
    expect(screen.queryByText('Enter a number')).not.toBeInTheDocument();
    await user.type(actual('Alcohol'), '7');
    await user.tab();
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    // blur without changes does nothing; Enter moves to the next row, the last row stays
    await user.click(actual('Iso E Super'));
    await user.keyboard('{Enter}');
    expect(actual('Rose')).toHaveFocus();
    await user.click(actual('Alcohol'));
    await user.keyboard('{Enter}');
    expect(actual('Alcohol')).toHaveFocus();
  });

  test('the validator catches a bad value typed before an autosave', async () => {
    const user = userEvent.setup();
    ui();
    fireEvent.change(actual('Iso E Super'), { target: { value: 'abc' } });
    await wait(700);
    expect(acts.saveWeights).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    await user.type(actual('Iso E Super'), 'd');
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
  });

  test('changes during a save queue another; a short stock and a new status; failure offers retry', async () => {
    const user = userEvent.setup();
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    ui({ showLotNumbers: true });
    await user.type(actual('Iso E Super'), '2');
    await user.tab();
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText('Lot: Iso E Super'), 'X');
    await user.tab(); // flush while saving: queued
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'n');
    await act(async () => release({ ok: true, short: 2 }));
    expect(toast.flash).toHaveBeenCalledWith('2 short in stock');
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect((acts.saveWeights.mock.calls[1][1] as Any).items[0].lot_code).toBe('X');
    acts.saveWeights.mockResolvedValueOnce({ ok: true, status: 'weighed' }).mockResolvedValueOnce({ ok: true, status: 'weighed' });
    await wait(800);
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(3));
    expect((acts.saveWeights.mock.calls[2][1] as Any).notes).toBe('n');
    await user.type(actual('Alcohol'), '7');
    await user.tab();
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(4));
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    await user.type(actual('Alcohol'), '1');
    await user.tab();
    const retry = await screen.findByRole('button', { name: 'Not saved, retry' });
    expect(acts.saveWeights).toHaveBeenCalledTimes(5);
    // a click without moving focus: leaving the lot field would save by itself
    fireEvent.click(retry);
    expect(acts.saveWeights).toHaveBeenCalledTimes(6);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Not saved, retry' })).not.toBeInTheDocument());
    // after another failure, leaving a field saves again
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    await user.type(actual('Alcohol'), '2');
    await user.tab();
    await screen.findByRole('button', { name: 'Not saved, retry' });
    fireEvent.blur(screen.getByLabelText('Lot: Alcohol'));
    expect(acts.saveWeights).toHaveBeenCalledTimes(8);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Not saved, retry' })).not.toBeInTheDocument());
  });

  test('fill as planned asks first and marks lines as not measured; typing clears the mark', async () => {
    const user = userEvent.setup();
    ui({ unmeasured: ['b'] });
    expect(screen.getByText('Not measured')).toBeInTheDocument();
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Fill as planned' }));
    expect(confirm.fn).toHaveBeenCalledWith({ title: 'Fill 2 lines?', body: 'Not measured', confirmLabel: 'Fill', cancelLabel: 'Cancel' });
    expect(actual('Iso E Super')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Fill as planned' }));
    expect(actual('Iso E Super')).toHaveValue('2');
    expect(actual('Alcohol')).toHaveValue('7');
    expect(actual('Rose')).toHaveValue('1');
    expect(screen.getAllByText('Not measured')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Fill as planned' })).not.toBeInTheDocument();
    await wait(200);
    expect((acts.saveWeights.mock.calls[0][1] as Any).unmeasured).toEqual(['b', 'a', 'c']);
    await user.type(actual('Iso E Super'), '1');
    expect(screen.getAllByText('Not measured')).toHaveLength(2);
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'x');
    expect(screen.getAllByText('Not measured')).toHaveLength(2);
  });

  test('the added checkbox fills the planned weight or clears it; one line asks in the singular', async () => {
    const user = userEvent.setup();
    ui({ items: ITEMS.slice(0, 2) });
    await user.click(added('Iso E Super'));
    expect(actual('Iso E Super')).toHaveValue('2');
    await user.click(added('Iso E Super'));
    expect(actual('Iso E Super')).toHaveValue('');
    await user.type(actual('Iso E Super'), 'x');
    await user.tab();
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    await user.click(added('Iso E Super'));
    expect(screen.queryByText('Enter a number')).not.toBeInTheDocument();
    await user.click(added('Iso E Super'));
    await user.click(screen.getByRole('button', { name: 'Fill as planned' }));
    expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Fill 1 line?' }));
  });

  test('from stage 1 a weighed line cannot be unticked; from stage 2 or locked everything is read-only', async () => {
    const { unmount } = ui({ stageNum: 1, showNotes: false });
    fireEvent.change(actual('Iso E Super'), { target: { value: '2' } });
    await wait(700);
    expect(acts.saveWeights.mock.calls[0][1]).not.toHaveProperty('notes');
    acts.saveWeights.mockClear();
    expect(added('Rose')).toBeDisabled();
    expect(added('Rose')).toHaveAttribute('title', 'Locked');
    expect(added('Alcohol')).toBeEnabled();
    expect(screen.queryByRole('textbox', { name: 'Notes' })).not.toBeInTheDocument();
    unmount();
    kids.bench = null;
    const second = ui({ stageNum: 2 });
    expect(screen.getByText('Locked')).toBeInTheDocument();
    expect(actual('Iso E Super')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Fill as planned' })).not.toBeInTheDocument();
    expect(kids.bench).toBeNull();
    // a locked row ignores typing and blur, and nothing opens on the weigh event
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), { target: { value: 'x' } });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Notes' }));
    act(() => void window.dispatchEvent(new Event('scentlab:weigh')));
    expect(acts.saveWeights).not.toHaveBeenCalled();
    second.unmount();
    ui({ locked: true });
    expect(actual('Rose')).toBeDisabled();
  });

  test('bench mode on a phone: open, save a line, done; the weigh event and #weigh open it', async () => {
    const user = userEvent.setup();
    mq.matches = true;
    window.location.hash = '#weigh';
    const replace = vi.spyOn(window.history, 'replaceState');
    ui({ weighMode: 'drops', unmeasured: ['a'] });
    expect(screen.getByTestId('bench')).toBeInTheDocument();
    expect(replace).toHaveBeenCalled();
    expect(kids.bench.items[1]).toMatchObject({ id: 'b', res: 0.045, dropG: 0.045 });
    expect(kids.bench.initial).toEqual({ a: null, b: 1, c: null });
    act(() => kids.bench.onClose());
    expect(screen.queryByTestId('bench')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bench mode' }));
    expect(screen.getByTestId('bench')).toBeInTheDocument();
    // a pending autosave is cancelled by a bench save
    act(() => kids.bench.onClose());
    await user.type(actual('Alcohol'), '7');
    acts.saveWeights.mockResolvedValueOnce({ ok: true, short: 1 });
    let ok: unknown;
    await act(async () => {
      ok = await kids.bench.onSaveLine('a', 2.1);
    });
    expect(ok).toBe(true);
    expect(toast.flash).toHaveBeenCalledWith('1 short in stock');
    expect(actual('Iso E Super')).toHaveValue('2.1');
    expect(acts.saveWeights).toHaveBeenLastCalledWith('b1', { items: [{ id: 'a', actual_g: 2.1, lot_code: '' }, { id: 'b', actual_g: 1, lot_code: 'L1' }, { id: 'c', actual_g: 7, lot_code: '' }], unmeasured: [] });
    await wait(700);
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    await act(async () => {
      ok = await kids.bench.onSaveLine('b', 1);
    });
    expect(ok).toBe(false);
    act(() => void window.dispatchEvent(new Event('scentlab:weigh')));
    expect(screen.getByTestId('bench')).toBeInTheDocument();
    act(() => kids.bench.onDone());
    expect(screen.queryByTestId('bench')).not.toBeInTheDocument();
    expect(nav.router.refresh).toHaveBeenCalled();
    // the screen grows: the bench button goes
    mq.matches = false;
    act(() => mq.change!());
    expect(screen.queryByRole('button', { name: 'Bench mode' })).not.toBeInTheDocument();
  });

  test('on a computer the weigh event and #weigh focus the first empty row', async () => {
    window.location.hash = '#weigh';
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { unmount } = ui();
    expect(actual('Iso E Super')).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    unmount();
    const second = ui({ items: [{ ...ITEMS[1] }] });
    act(() => void window.dispatchEvent(new Event('scentlab:weigh')));
    expect(actual('Rose')).toHaveFocus();
    expect(scroll).toHaveBeenLastCalledWith({ block: 'center', behavior: 'smooth' });
    second.unmount();
    window.location.hash = '#weigh';
    ui({ items: [] });
    act(() => void window.dispatchEvent(new Event('scentlab:weigh')));
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('—');
  });

  test('#weigh on a locked batch does nothing; Dutch numbers', () => {
    window.location.hash = '#weigh';
    ui({ locked: true, locale: 'nl', items: [{ ...ITEMS[0], actual: 2.5 }] });
    expect(window.location.hash).toBe('#weigh');
    expect(within(screen.getByRole('row', { name: /Total/ })).getAllByText(/^2,5(00)? g$/)[0]).toBeInTheDocument();
  });
});
