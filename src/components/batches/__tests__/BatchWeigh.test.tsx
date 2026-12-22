// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import { emptyWeigh } from '@/lib/batches/weigh';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveWeights: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ ok: true, status: 'planned' })) }));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', () => ({ pushToast: toast.push }));
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));

import BatchWeigh, { type WeighItem } from '@/components/batches/BatchWeigh';
import WeighMode from '@/components/batches/weigh/WeighMode';

const L = dict.en;
const ITEMS: WeighItem[] = [
  { id: 'a', name: 'Iso E Super', dilution: 100, isSolvent: false, planned: 2, actual: null, lot: null },
  { id: 'b', name: 'Rose', dilution: 10, isSolvent: false, planned: 1, actual: 1, lot: 'L1', density: 0.9 },
  { id: 'c', name: 'Alcohol', dilution: 100, isSolvent: true, planned: 7, actual: null, lot: null },
];
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const actual = (name: string) => screen.getByLabelText(`${L.bActual}: ${name}`) as HTMLInputElement;
const added = (name: string) => screen.getByRole('checkbox', { name: `Added: ${name}` });
const sent = (n = -1) => acts.saveWeights.mock.calls.at(n)![1] as Any;

beforeEach(() => {
  nav.reset();
  localStorage.clear();
  acts.saveWeights.mockResolvedValue({ ok: true, status: 'planned' });
  confirm.fn.mockResolvedValue(true);
});

const ui = (over: Partial<React.ComponentProps<typeof BatchWeigh>> = {}) =>
  render(<BatchWeigh batchId="b1" initialStatus="planned" items={ITEMS} locked={false} L={L} decimals={3} locale="en" {...over} />);

describe('BatchWeigh', () => {
  test('rows with planned weights, deviations per band, totals and a lot column', () => {
    ui({ showLotNumbers: true, tolerance: 1, items: [...ITEMS.slice(0, 2), { ...ITEMS[2], actual: 9 }, { id: 'z', name: 'Zero', dilution: 100, isSolvent: false, planned: 0, actual: 1, lot: null }] });
    expect(screen.getByText('3/4', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(actual('Rose').closest('tr')).toHaveTextContent(`✓0.0%${L.devOk}`);
    expect(actual('Alcohol').closest('tr')).toHaveTextContent(`✕+29%${L.devOver}`);
    expect(actual('Zero').closest('tr')).toHaveTextContent('—');
    expect(screen.getByLabelText('Lot number: Rose')).toHaveValue('L1');
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('Total10.000 g11.000 g+10%3/4');
    /* Print lives in More and the Now panel, not in the table toolbar. */
    expect(screen.queryByRole('button', { name: /Print/ })).not.toBeInTheDocument();
    expect(screen.queryByText(L.hLockedWeights)).not.toBeInTheDocument();
  });

  test('what is already in the mix can only be read; a lock can say why', () => {
    const { unmount } = ui({ mixed: ['b'], items: [...ITEMS] });
    expect(actual('Rose')).toBeDisabled();
    expect(added('Rose')).toBeDisabled();
    expect(actual('Rose').closest('tr')).toHaveTextContent('In the mix');
    expect(actual('Iso E Super')).toBeEnabled();
    unmount();
    ui({ locked: true, lockedNote: 'Already poured into variants' });
    expect(screen.getByText('Already poured into variants')).toBeInTheDocument();
  });

  test('typing autosaves after 0.6 s; a warn band; bad numbers block saving; blur saves now', async () => {
    const user = userEvent.setup();
    ui({ tolerance: 5 });
    await user.type(actual('Iso E Super'), '2.2');
    expect(actual('Iso E Super').closest('tr')).toHaveTextContent(`!+10%${L.devWarn}`);
    await wait(700);
    /* Only the changed line goes, with strictNull (D1). */
    expect(acts.saveWeights).toHaveBeenCalledWith('b1', { items: [{ id: 'a', actual_g: 2.2 }], strictNull: true });
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    // a trailing decimal waits, an invalid number shows an error
    await user.type(actual('Alcohol'), '7.');
    await wait(700);
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await user.clear(actual('Alcohol'));
    await user.type(actual('Alcohol'), '-1');
    await user.tab();
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
    expect(actual('Alcohol')).toHaveAttribute('aria-describedby', 'e-c');
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await user.clear(actual('Alcohol'));
    expect(screen.queryByText(L.errMatNum)).not.toBeInTheDocument();
    await user.type(actual('Alcohol'), '7');
    await user.tab();
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(sent().items).toEqual([{ id: 'c', actual_g: 7 }]);
    // blur without changes does nothing; Enter moves to the next row, the last row stays
    await user.click(actual('Iso E Super'));
    await user.keyboard('{Enter}');
    expect(actual('Rose')).toHaveFocus();
    await user.click(actual('Alcohol'));
    await user.keyboard('{Enter}');
    expect(actual('Alcohol')).toHaveFocus();
    expect(acts.saveWeights).toHaveBeenCalledTimes(2);
  });

  test('the validator catches a bad value typed before an autosave', async () => {
    const user = userEvent.setup();
    ui();
    fireEvent.change(actual('Iso E Super'), { target: { value: 'abc' } });
    await wait(700);
    expect(acts.saveWeights).not.toHaveBeenCalled();
    fireEvent.blur(actual('Iso E Super'));
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
    await user.type(actual('Iso E Super'), 'd');
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
  });

  test('changes during a save queue another; a short stock and a new status; failure offers retry', async () => {
    const user = userEvent.setup();
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    ui({ showLotNumbers: true });
    await user.type(actual('Iso E Super'), '2');
    await user.tab();
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Lot number: Iso E Super'), 'X');
    await user.tab(); // flush while saving: waits for the first one (D1 AC3)
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await act(async () => release({ ok: true, short: 2, status: 'planned' }));
    expect(toast.push).toHaveBeenCalledWith({ message: L.stockDeductShort.replace('{n}', '2'), tone: 'warn' });
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    /* Only the lot of the line that changed; its weight is already confirmed. */
    expect(sent().items).toEqual([{ id: 'a', actual_g: 2, lot_code: 'X' }]);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    await user.type(actual('Alcohol'), '1');
    await user.tab();
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByText(/Not saved/)).toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(4));
    expect(sent().items).toEqual([{ id: 'c', actual_g: 1 }]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument());
  });

  test('blanking a weighed line sends a clear', async () => {
    const user = userEvent.setup();
    ui();
    await user.clear(actual('Rose'));
    await user.tab();
    await waitFor(() => expect(sent()).toEqual({ items: [{ id: 'b', actual_g: null, clear: true }], strictNull: true }));
  });

  test('fill as planned asks first and marks lines as not measured; typing clears the mark', async () => {
    const user = userEvent.setup();
    ui({ unmeasured: ['b'] });
    expect(screen.getByText(L.bNotMeasured)).toBeInTheDocument();
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: L.bFillPlanned }));
    expect(confirm.fn).toHaveBeenCalledWith({ title: L.bFillTitle.replace('{n}', '2'), body: L.bFillBody, confirmLabel: L.bFillConfirm, cancelLabel: L.cancel });
    expect(actual('Iso E Super')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: L.bFillPlanned }));
    /* Op de resolutie van de weegschaal (R1-D9). */
    expect(actual('Iso E Super')).toHaveValue('2.000');
    expect(actual('Alcohol')).toHaveValue('7.000');
    expect(actual('Rose')).toHaveValue('1.000');
    expect(screen.getAllByText(L.bNotMeasured)).toHaveLength(3);
    expect(screen.queryByRole('button', { name: L.bFillPlanned })).not.toBeInTheDocument();
    await wait(200);
    expect(sent()).toEqual({
      items: [
        { id: 'a', actual_g: 2 },
        { id: 'c', actual_g: 7 },
      ],
      strictNull: true,
      unmeasured: ['b', 'a', 'c'],
    });
    await user.type(actual('Iso E Super'), '1');
    expect(screen.getAllByText(L.bNotMeasured)).toHaveLength(2);
    await user.type(actual('Iso E Super'), '1');
    expect(screen.getAllByText(L.bNotMeasured)).toHaveLength(2);
  });

  test('the added checkbox fills the planned weight or clears it; one line asks in the singular', async () => {
    const user = userEvent.setup();
    ui({ items: ITEMS.slice(0, 2) });
    await user.click(added('Iso E Super'));
    expect(actual('Iso E Super')).toHaveValue('2.000');
    await user.click(added('Iso E Super'));
    expect(actual('Iso E Super')).toHaveValue('');
    await user.type(actual('Iso E Super'), 'x');
    await user.tab();
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
    await user.click(added('Iso E Super'));
    expect(screen.queryByText(L.errMatNum)).not.toBeInTheDocument();
    await user.click(added('Iso E Super'));
    await user.click(screen.getByRole('button', { name: L.bFillPlanned }));
    expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ title: L.bFillTitle1 }));
  });

  test('from stage 1 a weighed line cannot be unticked; from stage 2 or locked everything is read-only', async () => {
    const { unmount } = ui({ stageNum: 1 });
    fireEvent.change(actual('Iso E Super'), { target: { value: '2' } });
    await wait(700);
    expect(sent()).toEqual({ items: [{ id: 'a', actual_g: 2 }], strictNull: true });
    acts.saveWeights.mockClear();
    expect(added('Rose')).toBeDisabled();
    expect(added('Rose')).toHaveAttribute('title', L.bItemsLocked);
    expect(added('Alcohol')).toBeEnabled();
    unmount();
    const second = ui({ stageNum: 2 });
    expect(screen.getByText(L.hLockedWeights)).toBeInTheDocument();
    expect(actual('Iso E Super')).toBeDisabled();
    expect(screen.queryByRole('button', { name: L.bFillPlanned })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(L.hWeighFromHere) })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    // a locked table ignores blur
    fireEvent.blur(actual('Iso E Super'));
    expect(acts.saveWeights).not.toHaveBeenCalled();
    second.unmount();
    ui({ locked: true });
    expect(actual('Rose')).toBeDisabled();
  });

  test('"Weigh from here" on every open row opens weigh mode at that line (F13f)', async () => {
    const user = userEvent.setup();
    const seen = vi.fn();
    window.addEventListener('scentlab:weigh-mode', (event) => seen((event as CustomEvent).detail));
    ui();
    const buttons = screen.getAllByRole('button', { name: new RegExp(`^${L.hWeighFromHere}`) });
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([`${L.hWeighFromHere}: Iso E Super`, `${L.hWeighFromHere}: Alcohol`]);
    await user.click(buttons[1]);
    expect(seen).toHaveBeenLastCalledWith({ at: 'c' });
  });

  test('rescaled targets show the formula and the factor below (E3); a skipped line shows its reason', () => {
    const weigh = { ...emptyWeigh(), rescales: [{ after: 'a', factor: 1.1, at: 't' }], skips: { c: 'stock' as const } };
    ui({ items: [{ ...ITEMS[0], actual: 2.2 }, ITEMS[1], { ...ITEMS[2], actual: 0 }], weigh });
    /* E3: after a rescale the column is the target; one "planned" value only. */
    expect(screen.getByRole('columnheader', { name: L.r3Target })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: L.bPlanned })).toBeNull();
    const rose = actual('Rose').closest('tr')!;
    expect(rose).toHaveTextContent('1.100Formula 1.000 g · ×1.1 (rescaled)');
    expect(rose).not.toHaveTextContent(`${L.bPlanned}:`);
    const alcohol = actual('Alcohol').closest('tr')!;
    expect(alcohol).toHaveTextContent(L.hSkipped.replace('{why}', L.hSkipStock));
    expect(alcohol).toHaveTextContent('—');
    /* C1: the line you rescaled on is the new plan (✓), not an out-of-tolerance line. */
    expect(actual('Iso E Super').closest('tr')).toHaveTextContent('2.200Formula 2.000 g · ×1.1 (rescaled)');
    expect(actual('Iso E Super').closest('tr')).toHaveTextContent('0.0%');
    const omit = { ...emptyWeigh(), skips: { c: 'omit' as const } };
    ui({ batchId: 'b2', items: [{ ...ITEMS[2], actual: 0 }], weigh: omit });
    expect(screen.getByText(L.hSkipped.replace('{why}', L.hSkipOmit))).toBeInTheDocument();
  });

  test('C1: after a rescale an earlier line that was not topped up shows its shortfall and says so', () => {
    const weigh = { ...emptyWeigh(), rescales: [{ after: 'b', factor: 1.1, at: 't' }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, { ...ITEMS[1], actual: 1.1 }, ITEMS[2]], weigh });
    const iso = actual('Iso E Super').closest('tr')!;
    expect(iso).toHaveTextContent('2.200Formula 2.000 g · ×1.1 (rescaled)');
    expect(iso).toHaveTextContent(L.r2NotToppedUp);
    expect(iso).toHaveTextContent('−9.1%');
    expect(actual('Rose').closest('tr')).not.toHaveTextContent(L.r2NotToppedUp);
  });

  test('Dutch numbers', () => {
    ui({ locked: true, locale: 'nl', items: [{ ...ITEMS[0], actual: 2.5 }] });
    expect(within(screen.getByRole('row', { name: /Total/ })).getAllByText(/^2,5(00)? g$/)[0]).toBeInTheDocument();
  });

  test('an empty list shows dashes in the total', () => {
    ui({ items: [] });
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('—');
  });
});

describe('BatchWeigh and weigh mode share one store (F1)', () => {
  let now = 1_000_000;
  beforeEach(() => {
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
  });
  const both = (items: WeighItem[]) =>
    render(
      <>
        <BatchWeigh batchId="f1" initialStatus="planned" items={items} locked={false} showLotNumbers L={L} decimals={3} locale="en" />
        <WeighMode batchId="f1" number="B-1" status="planned" items={items} unmeasured={[]} weigh={emptyWeigh()} tareSet tolerance={1} weighMode="g3" dropsPerMl={20} showLots locale="en" L={L} />
      </>,
    );
  const confirmLine = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    now += 1000;
    await user.keyboard(`${text}{Enter}`);
  };

  test('weigh mode confirms line A, then a lot edit on B in the table sends only B (D1 AC1)', async () => {
    const user = userEvent.setup({ delay: null });
    both(ITEMS.map((item) => ({ ...item, actual: null })));
    /* A half-typed value in the table counts as open in weigh mode. */
    fireEvent.change(actual('Iso E Super'), { target: { value: '2.' } });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: { at: 'nope' } })));
    await screen.findByRole('dialog', { name: 'Weigh mode · B-1' });
    expect(screen.getByRole('heading', { name: 'Iso E Super' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Actual')).toHaveFocus());
    await confirmLine(user, '2');
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(1));
    expect(sent().items).toEqual([{ id: 'a', actual_g: 2 }]);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actual('Iso E Super')).toHaveValue('2.000');
    await user.type(screen.getByLabelText('Lot number: Rose'), 'Q');
    fireEvent.blur(screen.getByLabelText('Lot number: Rose'));
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(sent().items).toEqual([{ id: 'b', actual_g: null, lot_code: 'L1Q' }]);
    expect(actual('Iso E Super')).toHaveValue('2.000');
  });

  test('11 lines confirmed in weigh mode, then a lot edit in the table never blanks them (D1 AC2)', async () => {
    const user = userEvent.setup({ delay: null });
    const items: WeighItem[] = Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, name: `Line ${i}`, dilution: 100, isSolvent: false, planned: 1, actual: null, lot: null }));
    both(items);
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog', { name: 'Weigh mode · B-1' });
    await waitFor(() => expect(screen.getByLabelText('Actual')).toHaveFocus());
    for (let i = 1; i <= 11; i++) {
      await confirmLine(user, '1');
      await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(i));
    }
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.type(screen.getByLabelText('Lot number: Line 3'), 'X');
    fireEvent.blur(screen.getByLabelText('Lot number: Line 3'));
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(12));
    expect(sent().items).toEqual([{ id: 'l3', actual_g: 1, lot_code: 'X' }]);
    const blanks = acts.saveWeights.mock.calls.flatMap((c) => (c[1] as Any).items).filter((it: Any) => it.actual_g === null);
    expect(blanks).toEqual([]);
  });

  test('a stored value shows at the scale resolution; while you type you see your own text (R1-D9)', async () => {
    const user = userEvent.setup();
    ui({ items: [{ ...ITEMS[0], actual: 2.4 }, ITEMS[1]] });
    expect(actual('Iso E Super')).toHaveValue('2.400');
    await user.click(actual('Iso E Super'));
    expect(actual('Iso E Super')).toHaveValue('2.4');
    await user.type(actual('Iso E Super'), '5');
    expect(actual('Iso E Super')).toHaveValue('2.45');
    await user.tab();
    expect(actual('Iso E Super')).toHaveValue('2.450');
    /* A trailing separator, a negative or non-number stays as typed. */
    await user.clear(actual('Rose'));
    await user.type(actual('Rose'), '1.');
    await user.tab();
    expect(actual('Rose')).toHaveValue('1.');
    await user.clear(actual('Rose'));
    await user.type(actual('Rose'), '-1');
    await user.tab();
    expect(actual('Rose')).toHaveValue('-1');
  });
});
