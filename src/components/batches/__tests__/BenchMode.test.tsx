// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BenchMode, { type BenchItem } from '@/components/batches/BenchMode';
import { makeFormat } from '@/lib/utils/format';

const f = makeFormat('en');
const L = {
  bBenchOk: 'Spot on',
  bBenchWarn: 'A bit off {d}',
  bBenchOver: 'Too far {d}',
  bBenchPrev: 'Back',
  bBenchNext: 'Next',
  bBenchDone: 'Done',
  bBenchTarget: 'Target',
  bBenchTol: '± {g}',
  bBenchDrops: '{n} drops',
  bBenchShouldRead: 'Scale should read {g}',
  bBenchReading: 'Reading',
  bBenchBelow: 'Below the previous total',
  bBenchCumulative: 'Total reading',
  bBenchSaveFail: 'Not saved',
  bBenchRetry: 'Retry',
};
const ITEMS: BenchItem[] = [
  { id: 'a', name: 'Iso E Super', planned: 2, dilution: 100, res: 0.01 },
  { id: 'skip', name: 'Nothing', planned: 0, dilution: 100, res: 0.01 },
  { id: 'b', name: 'Rose', planned: 1, dilution: 10, res: 0.01, dropG: 0.02 },
  { id: 'c', name: 'Musk', planned: 0.5, dilution: 100, res: 0.01 },
];
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

const setup = (over: Partial<React.ComponentProps<typeof BenchMode>> = {}) => {
  const props = {
    open: true,
    onClose: vi.fn(),
    items: ITEMS,
    initial: { a: 2 } as Record<string, number | null>,
    tolerancePct: 5,
    onSaveLine: vi.fn(async (..._a: unknown[]) => true),
    onDone: vi.fn(),
    f,
    L,
    title: 'Weigh',
    ...over,
  };
  const view = render(<BenchMode {...props} />);
  return { props, ...view };
};
const reading = () => screen.getByLabelText('Reading') as HTMLInputElement;
const band = () => document.getElementById('bench-band')!;
const btn = (name: string) => screen.getAllByRole('button', { name }).find((b) => !b.classList.contains('sr-only'))!;

afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).wakeLock;
});

describe('BenchMode', () => {
  test('starts at the first unweighed line; bands, drops, saving per line and done', async () => {
    const user = userEvent.setup();
    const { props } = setup();
    expect(screen.getByRole('dialog', { name: 'Weigh' })).toHaveAccessibleDescription('2 / 3');
    expect(screen.getByRole('heading', { name: 'Rose' })).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(screen.getByText(/50 drops/)).toBeInTheDocument();
    await wait(80);
    expect(reading()).toHaveFocus();
    await user.type(reading(), '1');
    expect(band()).toHaveTextContent('Spot on (1 g)');
    await user.clear(reading());
    await user.type(reading(), '1.1');
    expect(band()).toHaveTextContent(/A bit off \+0\.1/);
    await user.clear(reading());
    await user.type(reading(), '2');
    expect(band()).toHaveTextContent(/Too far \+1/);
    await user.clear(reading());
    await user.type(reading(), '0.99{Enter}');
    await waitFor(() => expect(props.onSaveLine).toHaveBeenCalledWith('b', 0.99));
    expect(screen.getByRole('heading', { name: 'Musk' })).toBeInTheDocument();
    expect(btn('Done')).toBeInTheDocument();
    // back keeps what was weighed
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(reading().value).toBe('0.99');
    await user.click(btn('Next'));
    expect(props.onSaveLine).toHaveBeenCalledTimes(2);
    // the last line without a value: done without saving
    await user.click(btn('Done'));
    expect(props.onDone).toHaveBeenCalled();
    expect(props.onSaveLine).toHaveBeenCalledTimes(2);
  });

  test('a cumulative reading subtracts earlier lines; below the total blocks next', async () => {
    const user = userEvent.setup();
    const { props } = setup({ initial: { a: 2, b: 1, c: 0.5 } });
    // every line weighed: start at the first
    expect(screen.getByRole('heading', { name: 'Iso E Super' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    await user.click(btn('Next'));
    await user.click(screen.getByRole('checkbox', { name: 'Total reading' }));
    expect(screen.getByText('Scale should read 3 g')).toBeInTheDocument();
    expect(reading().value).toBe('3');
    await user.clear(reading());
    await user.type(reading(), '1.5');
    expect(band()).toHaveTextContent('Below the previous total');
    expect(reading()).toHaveAttribute('aria-invalid', 'true');
    expect(btn('Next')).toBeDisabled();
    await user.clear(reading());
    await user.type(reading(), '3.02');
    expect(band()).toHaveTextContent('Spot on (1.02 g)');
    await user.click(btn('Next'));
    await waitFor(() => expect(props.onSaveLine).toHaveBeenLastCalledWith('b', 1.02));
    expect(reading().value).toBe('3.52');
    expect(screen.getByText('Scale should read 3.52 g')).toBeInTheDocument();
  });

  test('a failed save shows a retry; double clicks while saving are ignored', async () => {
    const user = userEvent.setup();
    let release: (v: boolean) => void = () => {};
    const onSaveLine = vi.fn().mockResolvedValueOnce(false).mockReturnValueOnce(new Promise<boolean>((r) => (release = r)));
    setup({ onSaveLine, initial: {} });
    await user.type(reading(), '2');
    await user.click(btn('Next'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved');
    expect(screen.getByRole('heading', { name: 'Iso E Super' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(btn('Next'));
    expect(onSaveLine).toHaveBeenCalledTimes(2);
    await act(async () => release(true));
    expect(screen.getByRole('heading', { name: 'Rose' })).toBeInTheDocument();
  });

  test('no lines renders nothing; closing; reopening starts over; fewer items while open', async () => {
    const user = userEvent.setup();
    const { container } = render(<BenchMode open onClose={() => {}} items={[ITEMS[1]]} initial={{}} tolerancePct={5} onSaveLine={vi.fn()} onDone={vi.fn()} f={f} L={L} title="W" />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const { props, rerender } = setup({ initial: {} });
    await user.click(btn('Next'));
    await user.click(btn('Next'));
    expect(screen.getByRole('heading', { name: 'Musk' })).toBeInTheDocument();
    rerender(<BenchMode {...props} open={false} />);
    rerender(<BenchMode {...props} open initial={{ a: 1 }} />);
    expect(screen.getByRole('heading', { name: 'Rose' })).toBeInTheDocument();
    await user.click(btn('Next'));
    rerender(<BenchMode {...props} open initial={{ a: 1 }} items={[ITEMS[0]]} />);
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(props.onClose).toHaveBeenCalled());
  });

  test('keeps the screen awake while open, asks again on return, releases on close', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const { rerender, props } = setup();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    rerender(<BenchMode {...props} open={false} />);
    expect(release).toHaveBeenCalled();
  });

  test('a lock that arrives after closing is released; refusals and failed releases are fine', async () => {
    let grant: (v: { release: () => Promise<void> }) => void = () => {};
    const late = vi.fn(async () => Promise.reject(new Error('gone')));
    const request = vi
      .fn()
      .mockReturnValueOnce(new Promise((r) => (grant = r)))
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce({ release: late });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const first = setup();
    first.unmount();
    await act(async () => grant({ release: late }));
    expect(late).toHaveBeenCalledTimes(1);
    const second = setup();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    second.unmount();
    const third = setup();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    await wait(0);
    third.unmount();
    expect(late).toHaveBeenCalledTimes(2);
  });
});
