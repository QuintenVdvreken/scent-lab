// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import { emptyWeigh, type WeighLabel } from '@/lib/batches/weigh';
import type { WeighItem } from '@/components/batches/BatchWeigh';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  saveWeights: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ ok: true, status: 'planned' })),
  saveBatchNotes: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', () => ({ pushToast: toast.push }));
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));

import WeighMode, { type WeighModeProps } from '@/components/batches/weigh/WeighMode';

const L = dict.en;
const ITEMS: WeighItem[] = [
  { id: 'a', name: 'Iso E Super', dilution: 100, isSolvent: false, planned: 2, actual: null, lot: null },
  { id: 'b', name: 'Hedione', dilution: 10, isSolvent: false, planned: 1, actual: null, lot: 'L1' },
  { id: 'c', name: 'Musk', dilution: 100, isSolvent: false, planned: 0.5, actual: null, lot: null },
  { id: 'z', name: 'Zero', dilution: 100, isSolvent: false, planned: 0, actual: null, lot: null },
  { id: 'e', name: 'Ethanol', dilution: 100, isSolvent: true, planned: 6.5, actual: null, lot: null },
];
const ABC = ITEMS.slice(0, 3);

/* A controllable clock: keys typed at the same "now" are a burst; later() moves past the 400 ms confirm guard. */
let now = 0;
const later = (ms = 1000) => void (now += ms);
let coarse = false;
let narrow = false;
beforeEach(() => {
  nav.reset();
  localStorage.clear();
  window.location.hash = '';
  now = 1_000_000;
  coarse = false;
  narrow = false;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({ matches: query === '(pointer: coarse)' ? coarse : query === '(max-width: 639.98px)' ? narrow : false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
  acts.saveWeights.mockResolvedValue({ ok: true, status: 'planned' });
  confirm.fn.mockResolvedValue(true);
});

const props = (o: Partial<WeighModeProps> = {}): WeighModeProps => ({
  batchId: 'b1',
  number: 'B-1',
  status: 'planned',
  items: ABC,
  unmeasured: [],
  weigh: emptyWeigh(),
  tareSet: false,
  tolerance: 1,
  weighMode: 'g3',
  dropsPerMl: 20,
  showLots: false,
  locale: 'en',
  L,
  ...o,
});
const ui = (o: Partial<WeighModeProps> = {}) => render(<WeighMode {...props(o)} />);
const open = async (detail?: unknown) => {
  act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail })));
  await screen.findByRole('dialog', { name: 'Weigh mode · B-1' });
  if ((detail as { view?: string } | undefined)?.view !== 'lines') await waitFor(() => expect(input()).toHaveFocus());
};
const input = () => screen.getByLabelText(/^(Actual|Scale reads|Added now)$/) as HTMLInputElement;
const line = () => screen.getAllByRole('heading', { level: 2 }).find((h) => !h.classList.contains('sr-only'))!.textContent;
const btn = (name: string | RegExp) => screen.getByRole('button', { name });
const sent = (n = -1) => acts.saveWeights.mock.calls.at(n)![1] as Any;
const setup = () => userEvent.setup({ delay: null });
const weighLine = async (user: ReturnType<typeof setup>, text: string) => {
  later();
  await user.keyboard(`${text}{Enter}`);
};

describe('WeighMode: adding to a mixed batch', () => {
  test('only the new lines; nothing can scale along, and what is in the mix is listed', async () => {
    const user = setup();
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[2], ITEMS[4]], mixed: ['a'] });
    await open();
    expect(line()).toBe('Musk');
    await weighLine(user, '0.9');
    expect(screen.getByText(/already in the mix can/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rescale/ })).toBeNull();
    await user.keyboard('r');
    expect(screen.getByText(/already in the mix can/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await open({ view: 'lines' });
    const sheet = await screen.findByRole('dialog', { name: L.hAllLines });
    expect(within(sheet).getByText('In the mix').parentElement).toHaveTextContent('Iso E Super2.000 g');
  });
  test('the shortcuts leave rescaling out; everything mixed shows nothing', async () => {
    const user = setup();
    const { unmount } = ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[4]], mixed: ['a'] });
    await open();
    await user.keyboard('?');
    expect(await screen.findByText(L.hKeySkip)).toBeInTheDocument();
    expect(screen.queryByText(L.hKeyRescale)).toBeNull();
    unmount();
    const { container } = ui({ items: [ITEMS[0]], mixed: ['a'] });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('WeighMode: opening', () => {
  test('nothing without planned lines; opens on the event at the first open line, Next names the next open line', async () => {
    const { container, unmount } = render(<WeighMode {...props({ items: [ITEMS[3]] })} />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1], ITEMS[2]] });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await open();
    expect(line()).toBe('Hedione');
    /* Desktop: "B-1 · Line 2 of 3"; a phone shows the short "2/3" instead (CSS picks one). */
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === '2/3 · B-1 · Line 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Next: Musk · 0.500 g')).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(screen.getByText('Resumed: 1 of 3 done')).toBeInTheDocument();
    expect(screen.getByTestId('weigh-line-announce')).toHaveTextContent('Line 2 of 3, Hedione, target 1.000 g');
  });

  test('the resumed banner names the last time and hides after 4 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const weigh: WeighLabel = { ...emptyWeigh(), events: [{ type: 'confirm', at: '2026-12-17T14:32:00Z' }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1]], weigh, tareSet: true });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    const banner = screen.getByText(/Resumed: 1 of 2 done, last at/);
    expect(banner).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(4000));
    expect(screen.queryByText(/Resumed/)).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  test('#weigh (removed after), the weigh-mode event, at and view: lines', async () => {
    window.location.hash = '#weigh';
    const replace = vi.spyOn(window.history, 'replaceState');
    const first = ui();
    await screen.findByRole('dialog');
    expect(replace).toHaveBeenCalledWith(null, '', window.location.pathname + window.location.search);
    first.unmount();
    window.location.hash = '';
    ui();
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    expect(line()).toBe('Iso E Super');
    await open({ at: 'c' });
    expect(line()).toBe('Musk');
    await open({ at: 'nope' });
    expect(line()).toBe('Iso E Super');
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: { view: 'lines' } })));
    expect(await screen.findByRole('dialog', { name: 'All lines' })).toBeInTheDocument();
  });
});

describe('WeighMode: the line flow', () => {
  test('keyboard-only run of a 5-line batch: 5 saves, status weighed, Done closes', async () => {
    const user = setup();
    const five = [1, 2, 3, 4, 5].map((n) => ({ id: `l${n}`, name: `Line ${n}`, dilution: 100, isSolvent: false, planned: n, actual: null, lot: null }));
    acts.saveWeights.mockResolvedValueOnce({ ok: true, status: 'planned' }).mockResolvedValueOnce({ ok: true, status: 'planned' }).mockResolvedValueOnce({ ok: true, status: 'planned' }).mockResolvedValueOnce({ ok: true, status: 'planned' }).mockResolvedValueOnce({ ok: true, status: 'weighed' });
    ui({ items: five });
    await open();
    for (const n of [1, 2, 3, 4, 5]) {
      await weighLine(user, String(n));
      await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(n));
    }
    expect(acts.saveWeights.mock.calls.map((c) => (c[1] as Any).items)).toEqual([1, 2, 3, 4, 5].map((n) => [{ id: `l${n}`, actual_g: n }]));
    expect(await screen.findByRole('heading', { name: 'All 5 lines weighed' })).toBeInTheDocument();
    expect(nav.router.refresh).toHaveBeenCalledTimes(5);
    later();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('ok band: saved at once, the strip shows ✓ and the deviation; Confirm needs a new value', async () => {
    const user = setup();
    ui();
    await open();
    expect(btn('Confirm')).toBeDisabled();
    await user.keyboard('2.004');
    expect(screen.getByText('✓ Within tolerance +0.004 g · +0.2%')).toBeInTheDocument();
    expect(btn('Confirm')).toBeEnabled();
    later();
    await user.click(btn('Confirm'));
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 2.004 }], strictNull: true }));
    expect(sent().weigh.events).toEqual([expect.objectContaining({ type: 'confirm', id: 'a', g: 2.004, dpct: 0.2 })]);
    expect(screen.getByText('✓ +0.004 g')).toBeInTheDocument();
    expect(line()).toBe('Hedione');
    /* The chip goes after 900 ms. */
    await waitFor(() => expect(screen.queryByText('✓ +0.004 g')).not.toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByText(/1 \/ 3 lines · 2.004 g \/ 3.500 g · total Δ \+0.2%/)).toBeInTheDocument();
  });

  test('warn band: no prompt, kept chip and a kept event (F6)', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2.05');
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(1));
    expect(screen.getByText('↑ +2.5%, kept')).toBeInTheDocument();
    expect(sent().weigh.events[0]).toMatchObject({ type: 'kept', id: 'a', dpct: 2.5 });
    await weighLine(user, '0.98');
    await waitFor(() => expect(screen.getByText('↓ −2.0%, kept')).toBeInTheDocument());
  });

  test('Enter twice within 400 ms confirms once', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2');
    await user.keyboard('1{Enter}');
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    expect(line()).toBe('Hedione');
    later(400);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
  });

  test('over band: honest prompt with top-ups, Undo/Skip stay but are off, Keep relabels; rescale saves and changes later targets', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2');
    await waitFor(() => expect(line()).toBe('Hedione'));
    await weighLine(user, '1.2');
    expect(screen.getByText('↑ Over by 0.200 g (+20%)')).toBeInTheDocument();
    /* R2-D2: honest copy, and "batch becomes" includes the 0.400 g top-up (2 + 1.2 + 0.6 + 0.4). */
    expect(screen.getByText('Keep it, or rescale: the next line gets bigger and 1 weighed line gets a top-up. Batch becomes 4.200 g.')).toBeInTheDocument();
    expect(screen.getByText('Iso E Super: Top up +0.400 g')).toBeInTheDocument();
    expect(btn('Keep +0.200 g')).toBeEnabled();
    expect(btn('Undo Iso E Super')).toBeDisabled();
    expect(btn('Skip')).toBeDisabled();
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    /* Escape closes the prompt; Enter asks again; R rescales. */
    await user.keyboard('{Escape}');
    expect(screen.queryByText(/Over by/)).not.toBeInTheDocument();
    expect(input()).toHaveFocus();
    await weighLine(user, '');
    expect(screen.getByText(/Over by/)).toBeInTheDocument();
    /* S while the prompt is open does not open the skip chooser. */
    later();
    await user.keyboard('s');
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    later();
    await user.keyboard('r');
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(sent().items).toEqual([{ id: 'b', actual_g: 1.2 }]);
    expect(sent().weigh.rescales).toEqual([{ after: 'b', factor: 1.2, at: expect.any(String) }]);
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'rescale', id: 'b' });
    /* R2-D1: the top-up of the weighed line comes first, as a step. */
    expect(line()).toBe('Top up · Iso E Super');
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('0.400');
    expect(screen.getByLabelText('Added now')).toBeInTheDocument();
    expect(screen.getByText('2.000 g weighed · needs 2.400 g')).toBeInTheDocument();
    /* E5: the screen reader and the top bar say it is a top-up and how much to add, not the whole target. */
    await waitFor(() => expect(screen.getByTestId('weigh-line-announce')).toHaveTextContent('Top up Iso E Super: add 0.400 g (needs 2.400 g)'));
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'Top up · 1/3 · B-1 · Top up · 1/3')).toBeInTheDocument();
    await weighLine(user, '0.4');
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 2.4 }]));
    expect(line()).toBe('Musk');
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('0.600');
  });

  test('R2-D1: skip a queued top-up (button or S), undo brings the step back; undo of a top-up too', async () => {
    const user = setup();
    ui({ items: [...ABC, { id: 'd', name: 'Amber', dilution: 100, isSolvent: false, planned: 1, actual: null, lot: null }] });
    await open();
    await weighLine(user, '2');
    await weighLine(user, '1');
    await weighLine(user, '0.6');
    later();
    await user.keyboard('r');
    /* Two weighed lines before Musk: two steps in line order. */
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    await weighLine(user, '0.4');
    await waitFor(() => expect(line()).toBe('Top up · Hedione'));
    expect(btn(/Undo Iso E Super/)).toBeEnabled();
    later();
    await user.click(btn('Skip top-up'));
    await waitFor(() => expect(line()).toBe('Amber'));
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'topup-skip', id: 'b' });
    expect(sent().items).toEqual([]);
    expect(screen.getByText('Hedione · top-up skipped')).toBeInTheDocument();
    /* Undo: back to the skipped step, nothing changes in the weights. */
    later();
    await user.keyboard('u');
    await waitFor(() => expect(line()).toBe('Top up · Hedione'));
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'undo', id: 'b' });
    /* S skips too (no reason sheet). */
    later();
    await user.keyboard('s');
    await waitFor(() => expect(line()).toBe('Amber'));
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    /* Undo twice: the skip, then the Iso E top-up (back to that step, value restored). */
    later();
    await user.keyboard('u');
    await waitFor(() => expect(line()).toBe('Top up · Hedione'));
    later();
    await user.keyboard('u');
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 2 }]));
  });

  test('R2-D1: cumulative tare: a queued top-up is a reading (pour until the total plus the top-up)', async () => {
    const user = setup();
    ui({ weigh: { ...emptyWeigh(), tare: 'cumulative' }, tareSet: true });
    await open();
    await weighLine(user, '2');
    await weighLine(user, '3.2');
    later();
    await user.keyboard('r');
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    expect(screen.getByLabelText('Scale reads')).toBeInTheDocument();
    /* Scale shows 3.200 g; pour until 3.600 g. */
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('3.600');
    await waitFor(() => expect(screen.getByTestId('weigh-line-announce')).toHaveTextContent('Top up Iso E Super: pour until 3.600 g'));
    await weighLine(user, '3.1');
    expect(screen.getByText(L.hBelowTotal)).toBeInTheDocument();
    await user.clear(input());
    await weighLine(user, '3.6');
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 2.4 }]));
    expect(line()).toBe('Musk');
  });

  test('over band: keep with the button, and Re-enter clears the value', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2.3');
    await user.click(btn('Re-enter'));
    expect(input()).toHaveValue('');
    await weighLine(user, '2.3');
    later();
    await user.click(btn('Rescale the rest'));
    await waitFor(() => expect(sent().weigh.rescales).toHaveLength(1));
    await user.keyboard('u');
    await waitFor(() => expect(sent().weigh.rescales).toEqual([]));
    expect(sent().items).toEqual([{ id: 'a', actual_g: null, clear: true }]);
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'undo', id: 'a' });
    await weighLine(user, '2.3');
    later();
    await user.click(btn('Keep +0.300 g'));
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 2.3 }]));
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'kept', dpct: 15 });
    expect(screen.getByText('↑ +15%, kept')).toBeInTheDocument();
  });

  test('under band: top up and re-enter keeps the value selected; Enter keeps it', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '1.5');
    expect(screen.getByText('↓ Under by 0.500 g (−25%)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rescale/ })).not.toBeInTheDocument();
    await user.click(btn('Top up and re-enter'));
    expect(input()).toHaveValue('1.5');
    await waitFor(() => expect(input()).toHaveFocus());
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, 3]);
    await weighLine(user, '');
    later();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 1.5 }]));
    expect(screen.getByText('↓ −25%, kept')).toBeInTheDocument();
  });
});

describe('WeighMode: skip, undo, re-enter', () => {
  test('skip asks why with no default: Enter does nothing, arrows move, a reason saves 0 and the skip', async () => {
    const user = setup();
    ui();
    await open();
    await user.keyboard('s');
    const group = await screen.findByRole('group', { name: 'Why skip this line?' });
    await waitFor(() => expect(group).toHaveFocus());
    await user.keyboard('{Enter}');
    expect(acts.saveWeights).not.toHaveBeenCalled();
    await user.keyboard('{ArrowUp}');
    expect(btn('Left out on purpose')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(btn('Out of stock')).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(btn('Out of stock')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    await user.click(btn('Skip'));
    await user.keyboard('{ArrowDown}');
    later();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 0 }], weigh: { skips: { a: 'stock' } } }));
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'skip', id: 'a', g: 0 });
    expect(line()).toBe('Hedione');
    /* Undo the skip: the reason goes too. */
    await user.click(btn('Undo Iso E Super'));
    await waitFor(() => expect(sent().weigh.skips).toEqual({}));
    expect(line()).toBe('Iso E Super');
    await user.click(btn('Skip'));
    await user.click(await screen.findByRole('button', { name: 'Left out on purpose' }));
    await waitFor(() => expect(sent().weigh.skips).toEqual({ a: 'omit' }));
  });

  test('weighing a skipped line clears the skip; undo brings it back', async () => {
    const user = setup();
    ui({ items: [{ ...ITEMS[0], actual: 0 }, ITEMS[1]], weigh: { ...emptyWeigh(), skips: { a: 'omit' } }, tareSet: true });
    await open({ at: 'a' });
    expect(screen.getByText('Skipped · Left out on purpose')).toBeInTheDocument();
    await weighLine(user, '2');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 2 }], weigh: { skips: {} } }));
    later();
    await user.keyboard('{Control>}z{/Control}');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 0 }], weigh: { skips: { a: 'omit' } } }));
  });

  test('undo after the batch was promoted to weighed reopens the line with the kept value', async () => {
    const user = setup();
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1]], tareSet: true });
    await open();
    acts.saveWeights.mockResolvedValue({ ok: true, status: 'weighed' });
    await weighLine(user, '1');
    expect(await screen.findByRole('heading', { name: 'All 2 lines weighed' })).toBeInTheDocument();
    await user.click(btn('Undo Hedione'));
    expect(await screen.findByText('Line reopened. Enter the new reading.')).toBeInTheDocument();
    expect(sent().items).toEqual([{ id: 'b', actual_g: null, clear: true }]);
    expect(input()).toHaveValue('1');
    await waitFor(() => expect([input().selectionStart, input().selectionEnd]).toEqual([0, 1]));
    /* Nothing is left to sync: closing does not ask. */
    await user.click(btn('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(confirm.fn).not.toHaveBeenCalled();
  });

  test('Ctrl+Z with text is the browser undo; letters with text or modifiers do nothing; Escape clears, then closes', async () => {
    const user = setup();
    ui();
    await open();
    await user.keyboard('2');
    later();
    await user.keyboard('s');
    await user.keyboard('{Control>}z{/Control}{Control>}s{/Control}');
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    expect(input()).toHaveValue('2');
    /* Arrows move between lines and keep the draft. */
    await user.keyboard('{ArrowDown}');
    expect(line()).toBe('Hedione');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(line()).toBe('Iso E Super');
    expect(input()).toHaveValue('2');
    await user.keyboard('{Escape}');
    expect(input()).toHaveValue('');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    later();
    await user.keyboard('u');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(acts.saveWeights).not.toHaveBeenCalled();
  });
});

describe('WeighMode: tare', () => {
  test('the chip is fixed after the first confirm and free again after undo to 0; the choice is saved and remembered', async () => {
    const user = setup();
    ui();
    await open();
    await user.click(btn('Cumulative'));
    await waitFor(() => expect(sent().weigh.tare).toBe('cumulative'));
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'tare' });
    expect(localStorage.getItem('scentlab:tare')).toBe('cumulative');
    expect(screen.getByLabelText('Scale reads')).toBeInTheDocument();
    expect(screen.getByText('Pour until')).toBeInTheDocument();
    await weighLine(user, '2');
    await waitFor(() => expect(btn('Per line')).toBeDisabled());
    expect(screen.getByText(L.hTareLocked)).toHaveClass('sr-only');
    /* Line 2: pour until the previous total plus this line; the line weight is derived. */
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('3.000');
    expect(screen.getAllByText('this line 1.000 g')[0]).toBeInTheDocument();
    await user.keyboard('1.5');
    expect(screen.getByText(L.hBelowTotal)).toBeInTheDocument();
    expect(btn('Confirm')).toBeDisabled();
    await user.keyboard('{Escape}');
    await user.keyboard('2.995');
    expect(screen.getAllByText('this line 0.995 g')[0]).toBeInTheDocument();
    /* Skip carries the total over (the line adds 0). */
    await user.click(btn('Skip'));
    later();
    await user.click(await screen.findByRole('button', { name: 'Out of stock' }));
    await waitFor(() => expect(line()).toBe('Musk'));
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('2.500');
    /* Undo twice: back to 0 lines, the chip is free again. */
    await user.click(btn('Undo Hedione'));
    /* Undo: the target reverts to the previous total plus this line; re-enter derives from the same total. */
    await waitFor(() => expect(line()).toBe('Hedione'));
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('3.000');
    await user.keyboard('3');
    expect(screen.getAllByText('this line 1.000 g')[0]).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(btn('Undo Iso E Super'));
    await waitFor(() => expect(btn('Per line')).toBeEnabled());
    await user.click(btn('Per line'));
    await waitFor(() => expect(sent().weigh.tare).toBe('line'));
    /* Choosing the current tare does nothing. */
    const calls = acts.saveWeights.mock.calls.length;
    await user.click(btn('Per line'));
    expect(acts.saveWeights).toHaveBeenCalledTimes(calls);
  });

  test('the last choice on this device is the default when the batch has none; a stored choice wins', async () => {
    localStorage.setItem('scentlab:tare', 'cumulative');
    const first = ui();
    await open();
    expect(screen.getByLabelText('Scale reads')).toBeInTheDocument();
    first.unmount();
    ui({ tareSet: true });
    await open();
    expect(screen.getByLabelText('Actual')).toBeInTheDocument();
  });

  test('a device without storage still changes the tare', async () => {
    const user = setup();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'scentlab:tare') throw new Error('private mode');
      return original.call(this, key, value);
    });
    ui();
    await open();
    await user.click(btn('Cumulative'));
    await waitFor(() => expect(sent().weigh.tare).toBe('cumulative'));
  });
});

describe('WeighMode: keyboard, scale and pedal', () => {
  test('a scale wedge burst "ST,+00006.300 g⏎" confirms 6.300 and never skips (F3)', async () => {
    const user = setup();
    ui({ items: [{ ...ITEMS[0], planned: 6.3 }, { ...ITEMS[1], planned: 12.346 }] });
    await open();
    later();
    await user.keyboard('ST,+00006.300 g{Enter}');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 6.3 }] }));
    expect(sent().weigh.skips).toEqual({});
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    later();
    await user.keyboard('12.346 g{Enter}');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'b', actual_g: 12.346 }] }));
  });

  test('a scale burst while a top-bar button has focus confirms the reading and does not press the button', async () => {
    const user = setup();
    ui();
    await open();
    await user.tab({ shift: true });
    expect(btn('Keyboard shortcuts')).toHaveFocus();
    later();
    await user.keyboard('ST,+00002.000 g{Enter}');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 2 }] }));
    expect(screen.queryByRole('dialog', { name: 'All lines' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    expect(line()).toBe('Hedione');
  });

  test('a burst without Enter ends with the number in the field', async () => {
    const user = setup();
    ui();
    await open();
    later();
    await user.keyboard('ST 2.01g');
    /* After the burst has ended (35 ms of quiet), the parsed number stays and no shortcut ran. */
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(input()).toHaveValue('2.01');
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).not.toBeInTheDocument();
    expect(acts.saveWeights).not.toHaveBeenCalled();
  });

  test('digits typed with focus elsewhere go into the field; Tab leaves the field without being pulled back', async () => {
    const user = setup();
    ui();
    await open();
    await user.tab({ shift: true });
    expect(btn('Keyboard shortcuts')).toHaveFocus();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(btn('Keyboard shortcuts')).toHaveFocus();
    later();
    await user.keyboard('7');
    expect(input()).toHaveValue('7');
    expect(input()).toHaveFocus();
    /* Other characters never type into the field. */
    later();
    await user.keyboard('+');
    expect(input()).toHaveValue('7');
    /* With focus on a top-bar button: other characters do nothing, a letter shortcut still works. */
    await user.keyboard('{Escape}');
    await user.tab({ shift: true });
    expect(btn('Keyboard shortcuts')).toHaveFocus();
    later();
    await user.keyboard('+');
    expect(btn('Keyboard shortcuts')).toHaveFocus();
    later();
    await user.keyboard('a');
    expect(await screen.findByRole('dialog', { name: 'All lines' })).toBeInTheDocument();
  });

  test('letters with nothing to act on do nothing; Enter with an empty field saves nothing', async () => {
    const user = setup();
    ui();
    await open();
    for (const key of ['u', 'r', 'x']) {
      later();
      await user.keyboard(key);
    }
    await act(() => new Promise((r) => setTimeout(r, 60)));
    later();
    await user.keyboard('{Enter}');
    expect(acts.saveWeights).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Why skip this line?' })).toBeNull();
    expect(screen.queryByText(/Over by|Under by/)).toBeNull();
    expect(line()).toBe('Iso E Super');
    expect(input()).toHaveValue('');
  });

  test('a 0.01 g scale shows two decimals', async () => {
    ui({ weighMode: 'g2' });
    await open();
    expect(screen.getByTestId('weigh-target')).toHaveTextContent(/^2\.00$/);
  });

  test('the status is announced after 500 ms without typing, not per key; line changes are announced', async () => {
    const user = setup();
    ui();
    await open();
    const status = screen.getByTestId('weigh-announce');
    await user.keyboard('2');
    expect(status).toHaveTextContent('');
    await waitFor(() => expect(status).toHaveTextContent('✓ Within tolerance ±0.000 g · 0.0%'));
    await weighLine(user, '');
    await waitFor(() => expect(screen.getByTestId('weigh-line-announce')).toHaveTextContent('Line 2 of 3, Hedione, target 1.000 g'));
  });

  test('L focuses the lot field, Enter in it returns to the reading; A opens all lines', async () => {
    const user = setup();
    ui({ showLots: true });
    await open();
    later();
    await user.keyboard('l');
    const lot = screen.getByLabelText('Lot number');
    await waitFor(() => expect(lot).toHaveFocus());
    await user.keyboard('X9{Enter}');
    expect(lot).toHaveValue('X9');
    await waitFor(() => expect(input()).toHaveFocus());
    await waitFor(() => expect(sent()).toEqual({ items: [{ id: 'a', actual_g: null, lot_code: 'X9' }], strictNull: true }));
    lot.focus();
    await user.keyboard('Y');
    fireEvent.blur(lot);
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: null, lot_code: 'X9Y' }]));
    await user.keyboard('{Escape}');
    later();
    await user.keyboard('a');
    expect(await screen.findByRole('dialog', { name: 'All lines' })).toBeInTheDocument();
  });

  test('N (empty field only) and the Note button open the quick note, which saves through the notes store', async () => {
    const user = setup();
    const first = ui();
    await open();
    expect(screen.queryByRole('button', { name: /^Note/ })).not.toBeInTheDocument();
    later();
    await user.keyboard('n');
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(screen.queryByRole('dialog', { name: L.hQuickNote })).not.toBeInTheDocument();
    first.unmount();
    ui({ notes: 'Start', batchId: 'bn' });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode', { detail: {} })));
    await waitFor(() => expect(input()).toHaveFocus());
    /* Met tekst in het veld typt N niets en opent niets. */
    later();
    await user.keyboard('1');
    later();
    await user.keyboard('n');
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(screen.queryByRole('dialog', { name: L.hQuickNote })).not.toBeInTheDocument();
    await user.keyboard('{Backspace}');
    later();
    await user.keyboard('n');
    const dialog = await screen.findByRole('dialog', { name: L.hQuickNote });
    await user.type(within(dialog).getByRole('textbox', { name: L.hNote }), 'cloudy');
    await user.click(within(dialog).getByRole('button', { name: L.hNoteAdd }));
    await waitFor(() => expect(acts.saveBatchNotes).toHaveBeenCalledWith('bn', expect.stringMatching(/^Start\n\[[^\]]+\] cloudy$/)));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: L.hQuickNote })).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /^Note/ }));
    expect(await screen.findByRole('dialog', { name: L.hQuickNote })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: L.hQuickNote })).not.toBeInTheDocument());
  });
});

describe('WeighMode: touch keypad', () => {
  test('a coarse pointer gets the in-page keypad and no soft keyboard', async () => {
    coarse = true;
    const user = setup();
    ui({ locale: 'nl', L: dict.nl });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    const field = screen.getByLabelText('Gewogen');
    expect(field).toHaveAttribute('inputmode', 'none');
    const pad = screen.getByRole('group', { name: 'Cijfertoetsen' });
    for (const k of ['1', ',', '5', '0']) await user.click(within(pad).getByRole('button', { name: k }));
    await user.click(within(pad).getByRole('button', { name: 'Wissen' }));
    expect(field).toHaveValue('1,5');
    /* Prompt and skip actions are 64 px on touch. */
    await user.click(screen.getByRole('button', { name: dict.nl.hConfirm }));
    expect(screen.getByRole('button', { name: dict.nl.hTopUpReenter })).toHaveClass('!h-16');
    await user.click(screen.getByRole('button', { name: dict.nl.hTopUpReenter }));
    await user.click(screen.getByRole('button', { name: dict.nl.hSkip }));
    expect(await screen.findByRole('button', { name: dict.nl.hSkipStock })).toHaveClass('!h-16');
  });

  test('a fine pointer types natively', async () => {
    ui();
    await open();
    expect(input()).toHaveAttribute('inputmode', 'decimal');
    expect(input()).toHaveAttribute('enterkeyhint', 'next');
    expect(screen.queryByRole('group', { name: 'Number keypad' })).not.toBeInTheDocument();
  });
});

describe('WeighMode: saving', () => {
  test('save states: saving, saved, syncing on this device, and a conflict that names the line', async () => {
    const user = setup();
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    ui();
    await open();
    await weighLine(user, '2');
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    await act(async () => release({ ok: true, status: 'planned', short: 2 }));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(toast.push).toHaveBeenCalledWith({ message: '2 short in stock'.replace('2 short in stock', L.stockDeductShort.replace('{n}', '2')), tone: 'warn' });
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    await weighLine(user, '1');
    expect(await screen.findByText('Saved on this device · syncing')).toBeInTheDocument();
    expect(screen.getByText('Syncing')).toBeInTheDocument();
    acts.saveWeights.mockResolvedValue({ ok: false, detail: 'vergrendeld' });
    await weighLine(user, '0.5');
    expect(await screen.findByRole('alert')).toHaveTextContent("This batch moved on on another device. Your reading for Musk wasn't saved.");
    expect(screen.getByText('Not saved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Weigh mode/ })).not.toBeInTheDocument());
  });

  test('a failed lot save offers Retry', async () => {
    const user = setup();
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    ui({ showLots: true });
    await open();
    await user.click(screen.getByLabelText('Lot number'));
    await user.keyboard('Q');
    fireEvent.blur(screen.getByLabelText('Lot number'));
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  test('closing with unsynced readings asks first', async () => {
    const user = setup();
    acts.saveWeights.mockResolvedValue({ ok: false });
    ui();
    await open();
    await weighLine(user, '2');
    await screen.findByText('Saved on this device · syncing');
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(btn('Close'));
    expect(confirm.fn).toHaveBeenCalledWith({ title: "2 readings aren't synced yet", body: L.hUnsyncedBody, confirmLabel: 'Leave anyway', cancelLabel: L.cancel });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(btn('Close'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('readings left on this device are sent when the page opens', async () => {
    localStorage.setItem('scentlab:weigh-queue:b1', JSON.stringify({ lines: { a: 2, b: 1 } }));
    ui();
    await waitFor(() => expect(toast.push).toHaveBeenCalledWith('2 readings synced'));
    expect(sent().items).toEqual([{ id: 'a', actual_g: 2 }, { id: 'b', actual_g: 1 }]);
  });

  test('weighing a line filled as planned takes it off the not-measured list', async () => {
    const user = setup();
    ui({ unmeasured: ['a', 'c'], items: [ITEMS[0], ITEMS[1], { ...ITEMS[2], actual: 0.5 }] });
    await open();
    await weighLine(user, '2');
    await waitFor(() => expect(sent()).toMatchObject({ items: [{ id: 'a', actual_g: 2 }], unmeasured: ['c'] }));
  });
});

describe('WeighMode: all lines', () => {
  test('jump, tolerance override changes the band, invalid values are put back', async () => {
    const user = setup();
    ui();
    await open();
    later();
    await user.click(btn('All lines'));
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    expect(within(sheet).getAllByText('Open')).toHaveLength(3);
    const tol = within(sheet).getByLabelText('Iso E Super: Tolerance ±%');
    await user.type(tol, '99');
    fireEvent.blur(tol);
    expect(tol).toHaveValue('');
    await user.type(tol, '5{Enter}');
    await waitFor(() => expect(sent().weigh.tol).toEqual({ a: 5 }));
    await user.click(within(sheet).getByRole('button', { name: /Musk/ }));
    await waitFor(() => expect(line()).toBe('Musk'));
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(line()).toBe('Iso E Super');
    expect(screen.getByText('±0.100 g · 5%')).toBeInTheDocument();
    await weighLine(user, '2.09');
    await waitFor(() => expect(screen.getByText('✓ +0.090 g')).toBeInTheDocument());
    /* Clearing the override. */
    await user.click(btn('All lines'));
    const again = await screen.findByRole('dialog', { name: 'All lines' });
    expect(within(again).getByText('Weighed')).toBeInTheDocument();
    expect(within(again).getByText('+0.090 g · +4.5%')).toBeInTheDocument();
    const tol2 = within(again).getByLabelText('Iso E Super: Tolerance ±%');
    expect(tol2).toHaveValue('5');
    await user.type(tol2, '9');
    fireEvent.blur(tol2);
    expect(tol2).toHaveValue('5');
    await user.clear(tol2);
    fireEvent.blur(tol2);
    await waitFor(() => expect(sent().weigh.tol).toEqual({}));
  });

  test('the sheet closes with its own button; a click outside closes weigh mode', async () => {
    const user = setup();
    ui();
    await open({ view: 'lines' });
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'All lines' })).not.toBeInTheDocument());
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('lot save sends only the lot of that line', async () => {
    const user = setup();
    ui({ showLots: true });
    await open({ view: 'lines' });
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    await user.type(within(sheet).getByLabelText('Hedione: Lot number'), 'X');
    fireEvent.blur(within(sheet).getByLabelText('Hedione: Lot number'));
    await waitFor(() => expect(sent()).toEqual({ items: [{ id: 'b', actual_g: null, lot_code: 'L1X' }], strictNull: true }));
    await user.type(within(sheet).getByLabelText('Hedione: Lot number'), 'Y');
    await waitFor(() => expect(sent().items[0].lot_code).toBe('L1XY'), { timeout: 1500 });
  });

  test('per-line tare: after a rescale the earlier line can be topped up (added to the stored value)', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2');
    await weighLine(user, '1.2');
    later();
    await user.click(btn('Rescale the rest'));
    /* Skip the queued step: the top-up stays open in All lines. */
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    later();
    await user.click(btn('Skip top-up'));
    await waitFor(() => expect(line()).toBe('Musk'));
    await user.click(btn('All lines'));
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    await user.click(within(sheet).getByRole('button', { name: 'Top up +0.400 g' }));
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    expect(screen.getByLabelText('Added now')).toBeInTheDocument();
    expect(btn('Skip top-up')).toBeEnabled();
    await weighLine(user, '0.4');
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: 2.4 }]));
    expect(sent().weigh.topups).toEqual([{ id: 'a', g: 0.4, at: expect.any(String) }]);
    expect(sent().weigh.events.at(-1)).toMatchObject({ type: 'topup', id: 'a', g: 0.4 });
    /* Undo removes the top-up again. */
    later();
    await user.keyboard('u');
    await waitFor(() => expect(sent().weigh.topups).toEqual([]));
    expect(sent().items).toEqual([{ id: 'a', actual_g: 2 }]);
  });

  test('cumulative tare: the sheet offers the top-up too, as a reading', async () => {
    const weigh: WeighLabel = { ...emptyWeigh(), tare: 'cumulative', rescales: [{ after: 'b', factor: 1.2, at: 't' }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, { ...ITEMS[1], actual: 1.2 }, ITEMS[2]], weigh, tareSet: true });
    await open({ view: 'lines' });
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Top up +0.400 g' }));
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    expect(screen.getByLabelText('Scale reads')).toBeInTheDocument();
  });
});

describe('WeighMode: carrier, hints and big numbers', () => {
  test('after the last concentrate line: the carrier interstitial, then the carrier line', async () => {
    const user = setup();
    ui({ items: ITEMS });
    await open();
    await weighLine(user, '2');
    await weighLine(user, '1');
    await weighLine(user, '0.5');
    expect(await screen.findByRole('heading', { name: 'Concentrate done' })).toBeInTheDocument();
    expect(screen.getByText('3.500 g of 3.500 g · 0 out of tolerance')).toBeInTheDocument();
    expect(screen.getByText('Next: add carrier, 6.500 g Ethanol')).toBeInTheDocument();
    later();
    await user.keyboard('{Enter}');
    expect(line()).toBe('Ethanol');
    expect(screen.getByText('Neat')).toBeInTheDocument();
    /* Undo goes back to the line view; the interstitial is shown once. */
    await user.click(btn('Undo Musk'));
    await weighLine(user, '0.5');
    await waitFor(() => expect(line()).toBe('Ethanol'));
  });

  test('the Continue button and the done summary with an out-of-tolerance line', async () => {
    const user = setup();
    ui({ items: [ITEMS[0], ITEMS[4]] });
    await open();
    await weighLine(user, '2.05');
    await user.click(await screen.findByRole('button', { name: 'Continue' }));
    await weighLine(user, '6.5');
    const out = await screen.findByTestId('weigh-out-lines');
    expect(screen.getByText('Out of tolerance')).toBeInTheDocument();
    expect(within(out).getByText('Iso E Super')).toBeInTheDocument();
    expect(out.textContent).toMatch(/\+0\.050 g · \+2\.5%/);
    await user.click(btn('Done'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('mg and drops hints, and a target of more than six digits steps down', async () => {
    const first = ui({ items: [ITEMS[2]], weighMode: 'drops' });
    await open();
    expect(screen.getByText('≈ 500 mg')).toBeInTheDocument();
    expect(screen.getByText('≈ 11 drops')).toBeInTheDocument();
    expect(screen.getByTestId('weigh-target')).toHaveClass('text-display');
    first.unmount();
    ui({ items: [{ ...ITEMS[0], planned: 1234.567 }] });
    await open();
    expect(screen.getByTestId('weigh-target')).toHaveTextContent('1234.567');
    expect(screen.getByTestId('weigh-target')).toHaveClass('text-3xl');
    expect(screen.queryByText(/mg$/)).not.toBeInTheDocument();
  });

  test('the tolerance meter moves with the value and points off-scale', async () => {
    const user = setup();
    ui();
    await open();
    const meter = screen.getByTestId('tolerance-meter');
    expect(meter.querySelector('[data-pos]')).toBeNull();
    await user.keyboard('2');
    expect(meter.querySelector('[data-pos]')).toHaveAttribute('data-pos', '50');
    await user.keyboard('{Escape}');
    later();
    await user.keyboard('9');
    expect(meter.querySelector('[data-pos]')).toHaveAttribute('data-pos', '100');
    expect(meter).toHaveTextContent('▶');
    await user.keyboard('{Escape}');
    later();
    await user.keyboard('0');
    expect(meter).toHaveTextContent('◀');
  });
});

describe('WeighMode: polish (WP4)', () => {
  test('? (with Shift) shows the shortcuts, ? or Esc hides them first; with text in the field it does nothing', async () => {
    const user = setup();
    ui({ showLots: true, notes: '' });
    await open();
    expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument();
    later();
    await user.keyboard('?');
    const sheet = await screen.findByRole('region', { name: L.hShortcuts });
    expect(within(sheet).getByText(L.hKeyLot)).toBeInTheDocument();
    expect(within(sheet).getByText(L.hKeyNote)).toBeInTheDocument();
    expect(within(sheet).getByText(L.hKeysOnlyEmpty)).toBeInTheDocument();
    expect(btn(L.hShortcuts)).toHaveAttribute('aria-expanded', 'true');
    later();
    await user.keyboard('?');
    await waitFor(() => expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument());
    /* The button toggles it too; Esc closes the sheet before it clears or closes anything else. */
    await user.click(btn(L.hShortcuts));
    expect(screen.getByRole('region', { name: L.hShortcuts })).toBeInTheDocument();
    input().focus();
    later();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Weigh mode · B-1' })).toBeInTheDocument();
    /* Its close button puts the focus back in the field. */
    await user.click(btn(L.hShortcuts));
    await user.click(within(screen.getByRole('region', { name: L.hShortcuts })).getByRole('button', { name: L.hClose }));
    expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument();
    await waitFor(() => expect(input()).toHaveFocus());
    /* With a number in the field, ? types nothing and opens nothing. */
    later();
    await user.keyboard('1');
    later();
    await user.keyboard('?');
    await act(() => new Promise((r) => setTimeout(r, 60)));
    expect(input()).toHaveValue('1');
    expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument();
  });

  test('without lots or notes the sheet leaves those keys out; on a touch screen there is no shortcuts button', async () => {
    const user = setup();
    const first = ui();
    await open();
    await user.click(btn(L.hShortcuts));
    const sheet = screen.getByRole('region', { name: L.hShortcuts });
    expect(within(sheet).queryByText(L.hKeyLot)).not.toBeInTheDocument();
    expect(within(sheet).queryByText(L.hKeyNote)).not.toBeInTheDocument();
    /* Closing weigh mode also closes the sheet. */
    await user.click(screen.getAllByRole('button', { name: /^Close/ })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Weigh mode · B-1' })).not.toBeInTheDocument());
    await open();
    expect(screen.queryByRole('region', { name: L.hShortcuts })).not.toBeInTheDocument();
    first.unmount();
    coarse = true;
    ui();
    await open();
    expect(screen.queryByRole('button', { name: L.hShortcuts })).not.toBeInTheDocument();
  });

  test('closing returns the focus to the Now primary (not one that is leaving); without one, to what opened it', async () => {
    const user = setup();
    const Page = ({ leaving = false, primary = true }: { leaving?: boolean; primary?: boolean }) => (
      <>
        <div inert={leaving}>
          <button type="button" data-now-primary="">
            Old primary
          </button>
        </div>
        {primary && (
          <button type="button" data-now-primary="" onClick={() => window.dispatchEvent(new CustomEvent('scentlab:weigh-mode'))}>
            Weigh
          </button>
        )}
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('scentlab:weigh-mode'))}>
          Opener
        </button>
        <WeighMode {...props()} />
      </>
    );
    const { rerender } = render(<Page leaving />);
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await waitFor(() => expect(input()).toHaveFocus());
    await user.click(screen.getAllByRole('button', { name: /^Close/ })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Weigh' })).toHaveFocus());
    rerender(<Page leaving primary={false} />);
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    await waitFor(() => expect(input()).toHaveFocus());
    await user.click(screen.getAllByRole('button', { name: /^Close/ })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus());
  });

  test('the resumed banner and the saved chip fade out (animate-leave) just before they go', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1]], tareSet: true });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    const banner = screen.getByText(/Resumed: 1 of 2 done/);
    expect(banner).toHaveClass('animate-pop-in');
    act(() => void vi.advanceTimersByTime(3820));
    expect(banner).toHaveClass('animate-leave');
    act(() => void vi.advanceTimersByTime(180));
    expect(screen.queryByText(/Resumed/)).not.toBeInTheDocument();
    fireEvent.change(input(), { target: { value: '1' } });
    later();
    fireEvent.keyDown(input(), { key: 'Enter' });
    await act(async () => {});
    const chip = screen.getByText(/^✓/);
    expect(chip).toHaveClass('animate-pop-in');
    act(() => void vi.advanceTimersByTime(720));
    expect(chip).toHaveClass('animate-leave');
    act(() => void vi.advanceTimersByTime(180));
    expect(screen.queryByText(/^✓ \+/)).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('WeighMode: round 1 (review fixes)', () => {
  const overHedione = async (user: ReturnType<typeof setup>) => {
    await weighLine(user, '2');
    await waitFor(() => expect(line()).toBe('Hedione'));
    await weighLine(user, '1.2');
    expect(screen.getByText('↑ Over by 0.200 g (+20%)')).toBeInTheDocument();
  };

  test('B1: a digit while the over prompt is open closes it and starts a new reading; Enter saves that reading', async () => {
    const user = setup();
    ui();
    await open();
    await overHedione(user);
    later();
    await user.keyboard('1');
    expect(screen.queryByText(/Over by/)).not.toBeInTheDocument();
    expect(input()).toHaveValue('1');
    expect(input()).toHaveFocus();
    await weighLine(user, '');
    await waitFor(() => expect(sent().items.at(-1)).toMatchObject({ id: 'b', actual_g: 1 }));
    await waitFor(() => expect(line()).toBe('Musk'));
  });

  test('B1: editing the field closes the prompt only when the value changes; a scale reading while asking is a new reading', async () => {
    const user = setup();
    ui();
    await open();
    await overHedione(user);
    /* The same value pasted again keeps the question. */
    fireEvent.change(input(), { target: { value: '1.2' } });
    expect(screen.getByText(/Over by/)).toBeInTheDocument();
    fireEvent.change(input(), { target: { value: '1.05' } });
    expect(screen.queryByText(/Over by/)).not.toBeInTheDocument();
    /* Ask again, then a scale burst with Enter confirms what the scale reads (not Keep). */
    await weighLine(user, '{Backspace}{Backspace}{Backspace}{Backspace}1.2');
    expect(screen.getByText(/Over by/)).toBeInTheDocument();
    /* The scale types while a button has focus: the keys do not reach the field, Enter confirms the reading. */
    btn('Keyboard shortcuts').focus();
    later();
    await user.keyboard('ST,+00001.010 g{Enter}');
    await waitFor(() => expect(sent().items.at(-1)).toMatchObject({ id: 'b', actual_g: 1.01 }));
    expect(sent().weigh.events.at(-1).type).not.toBe('kept');
  });

  test('R2-D2: on the last line the over help names the top-ups, and "batch becomes" includes them', async () => {
    const user = setup();
    ui({ items: ABC.map((i, n) => (n < 2 ? { ...i, actual: i.planned } : i)) });
    await open();
    expect(line()).toBe('Musk');
    await weighLine(user, '0.6');
    /* 2 + 1 + 0.6 weighed, plus top-ups 0.4 + 0.2 = 4.2 g */
    expect(screen.getByText('Keep it, or rescale: 2 weighed lines get a top-up. Batch becomes 4.200 g.')).toBeInTheDocument();
  });

  test('R1-D7: something that is not a number says so and cannot be confirmed; a lone decimal point is fine', async () => {
    const user = setup();
    ui();
    await open();
    fireEvent.change(input(), { target: { value: '1.2.3' } });
    expect(screen.getByText(L.hNotNumber)).toBeInTheDocument();
    expect(btn(L.hConfirm)).toBeDisabled();
    fireEvent.change(input(), { target: { value: '.' } });
    expect(screen.queryByText(L.hNotNumber)).not.toBeInTheDocument();
    await user.clear(input());
  });

  test('B10: Undo names the line it takes back, with its value or "skipped"', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2');
    await waitFor(() => expect(line()).toBe('Hedione'));
    expect(btn('Undo Iso E Super')).toHaveTextContent('Iso E Super · 2.000 g');
    later();
    await user.keyboard('s');
    await user.click(await screen.findByRole('button', { name: L.hSkipStock }));
    await waitFor(() => expect(line()).toBe('Musk'));
    expect(btn('Undo Hedione')).toHaveTextContent('Hedione · skipped');
  });

  test('R1-D2: on a phone the resumed banner lies over the top bar (opaque) and pushes nothing down', async () => {
    coarse = true;
    narrow = true;
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1], ITEMS[2]] });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    const banner = await screen.findByText(/Resumed/);
    expect(banner.closest('p')).toHaveClass('absolute', 'bg-solid', 'pointer-events-none');
  });

  test('R1-D2: a phone gets the compact layout: progress bar, readout area, keypad with Confirm, no strip on short screens', async () => {
    coarse = true;
    narrow = true;
    const user = setup();
    ui({ showLots: true, items: [ITEMS[0], ITEMS[1], { ...ITEMS[2], planned: 0.5 }] });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    const dialog = await screen.findByRole('dialog');
    const root = dialog.querySelector('[data-layout]')!;
    expect(root).toHaveAttribute('data-layout', 'phone');
    const area = screen.getByTestId('weigh-readout-area');
    expect(within(area).getByRole('heading', { name: 'Iso E Super' })).toBeInTheDocument();
    const pad = screen.getByTestId('weigh-keypad');
    expect(pad).toHaveClass('grid-cols-4');
    expect(within(pad).getByRole('button', { name: new RegExp(L.hConfirm) })).toBeInTheDocument();
    expect(screen.getByTestId('weigh-strip')).toHaveClass('[@media(max-height:759.98px)]:hidden');
    /* The field label is visually hidden and shown as the placeholder. */
    expect(input()).toHaveAttribute('placeholder', 'Actual');
    for (const k of ['2']) await user.click(within(pad).getByRole('button', { name: k }));
    later();
    await user.click(within(pad).getByRole('button', { name: new RegExp(L.hConfirm) }));
    await waitFor(() => expect(within(screen.getByTestId('weigh-readout-area')).getByRole('heading', { name: 'Hedione' })).toBeInTheDocument());
    /* The confirmation chip floats over the readout. */
    expect(within(screen.getByTestId('weigh-readout-area')).getByText(/✓/)).toBeInTheDocument();
    /* An over reading: the question takes the place of the target, the keypad stays; a digit starts again. */
    await user.click(within(pad).getByRole('button', { name: '1' }));
    await user.click(within(pad).getByRole('button', { name: '.' }));
    await user.click(within(pad).getByRole('button', { name: '5' }));
    later();
    await user.click(within(pad).getByRole('button', { name: new RegExp(L.hConfirm) }));
    expect(within(screen.getByTestId('weigh-readout-area')).getByText(/Over by/)).toBeInTheDocument();
    await user.click(within(pad).getByRole('button', { name: '1' }));
    expect(screen.queryByText(/Over by/)).not.toBeInTheDocument();
    expect(input()).toHaveValue('1');
    await user.click(within(pad).getByRole('button', { name: L.hKeyDelete }));
    expect(input()).toHaveValue('');
  });
});

describe('WeighMode: round 2 (review fixes)', () => {
  test('C1: the interstitial lists open top-ups; Top up now runs them and comes back; the hint uses the planned strength', async () => {
    const user = setup();
    /* Iso E 2, Hedione over (1.2, ×1.2), Musk 0.6; the Iso E top-up was skipped. Planned strength 3.5 / 10 = 35 %. */
    const weigh: WeighLabel = { ...emptyWeigh(), rescales: [{ after: 'b', factor: 1.2, at: 't' }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, { ...ITEMS[1], actual: 1.2 }, { ...ITEMS[2], actual: 0.6 }, ITEMS[4]], weigh, tareSet: true });
    /* Only the carrier is open: it resumes on the interstitial (C3). */
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    expect(await screen.findByRole('heading', { name: 'Concentrate done' })).toBeInTheDocument();
    /* The carrier target already gives 35 % for the 3.8 g weighed: the hint would repeat it, so it is hidden. */
    expect(screen.getByText('Next: add carrier, 7.057 g Ethanol')).toBeInTheDocument();
    expect(screen.queryByTestId('weigh-carrier-for')).not.toBeInTheDocument();
    expect(screen.getByTestId('weigh-open-topups')).toHaveTextContent('Iso E Super: Top up +0.400 g');
    later();
    await user.click(btn(L.r2TopUpNow));
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    await weighLine(user, '0.4');
    expect(await screen.findByRole('heading', { name: 'Concentrate done' })).toBeInTheDocument();
    expect(screen.queryByTestId('weigh-open-topups')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: L.r2TopUpNow })).not.toBeInTheDocument();
    /* 4.2 g concentrate at 35 %: 7.8 g carrier. */
    expect(screen.getByText('Next: add carrier, 7.800 g Ethanol')).toBeInTheDocument();
  });

  test('C1: without a rescale the hint uses the plan, not the targets', async () => {
    const user = setup();
    ui({ items: [ITEMS[0], ITEMS[4]] });
    await open();
    await weighLine(user, '2.05');
    /* Planned 2 / 8.5 = 23.5 %: for 2.05 g concentrate 6.6625 g carrier. */
    expect(await screen.findByTestId('weigh-carrier-for')).toHaveTextContent('For 23.5%: 6.662 g Ethanol');
  });

  test('C1: a top-up target that disappears (synced from another device) shows 0', async () => {
    const weigh: WeighLabel = { ...emptyWeigh(), rescales: [{ after: 'b', factor: 1.2, at: 't' }] };
    const items = [{ ...ITEMS[0], actual: 2 }, { ...ITEMS[1], actual: 1.2 }, ITEMS[2]];
    const { rerender } = ui({ items, weigh, tareSet: true });
    await open({ view: 'lines' });
    const sheet = await screen.findByRole('dialog', { name: 'All lines' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Top up +0.400 g' }));
    await waitFor(() => expect(line()).toBe('Top up · Iso E Super'));
    rerender(<WeighMode {...props({ items: [{ ...items[0], actual: 2.4 }, items[1], items[2]], weigh: { ...weigh, topups: [{ id: 'a', g: 0.4, at: 'x' }] }, tareSet: true })} />);
    await waitFor(() => expect(screen.getByTestId('weigh-target')).toHaveTextContent('0.000'));
  });

  test('R2-D2: a single-line batch over the band: nothing to rescale, so keep or re-enter', async () => {
    const user = setup();
    ui({ items: [ITEMS[0]] });
    await open();
    await weighLine(user, '2.5');
    expect(screen.getByText(L.r2OverNothing)).toBeInTheDocument();
  });

  test('C2/E4: on a phone the over prompt names the line; the top-up summary is the second line of Rescale', async () => {
    coarse = true;
    narrow = true;
    const user = setup();
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1], ITEMS[2]] });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    const pad = await screen.findByTestId('weigh-keypad');
    for (const k of ['1', '.', '2']) await user.click(within(pad).getByRole('button', { name: k }));
    later();
    await user.click(within(pad).getByRole('button', { name: new RegExp(L.hConfirm) }));
    const area = screen.getByTestId('weigh-readout-area');
    expect(within(area).getByText('↑ Hedione · Over by 0.200 g (+20%)')).toBeInTheDocument();
    expect(within(area).getByRole('button', { name: 'Rescale the rest, 1 top-up, 0.400 g' })).toBeInTheDocument();
    expect(within(area).queryByText(L.hTopUps)).not.toBeInTheDocument();
    expect(within(area).queryByText(/Iso E Super: Top up/)).not.toBeInTheDocument();
    /* The Rescale button with its second line takes the free width; without a second line the buttons share it. */
    expect(within(area).getByRole('button', { name: /^Rescale the rest,/ }).parentElement).toHaveClass('grid-cols-[1fr_auto]');
    await user.click(within(area).getByRole('button', { name: L.hReenter }));
    for (const k of ['0', '.', '5']) await user.click(within(pad).getByRole('button', { name: k }));
    later();
    await user.click(within(pad).getByRole('button', { name: new RegExp(L.hConfirm) }));
    expect(within(area).getByRole('button', { name: L.hTopUpReenter }).parentElement).toHaveClass('grid-cols-2');
  });

  test('C3: after a reload Undo comes from the weigh log and works; the banner sits under the top bar on a phone', async () => {
    coarse = true;
    narrow = true;
    const user = setup();
    const weigh: WeighLabel = { ...emptyWeigh(), events: [{ type: 'confirm', id: 'a', at: '2026-12-17T14:32:00Z', g: 2 }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, ITEMS[1], ITEMS[2]], weigh, tareSet: true });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    const banner = await screen.findByText(/Resumed/);
    expect(banner.closest('p')).toHaveClass('top-[3.25rem]');
    const undo = btn('Undo Iso E Super');
    expect(undo).toBeEnabled();
    later();
    await user.click(undo);
    await waitFor(() => expect(sent().items).toEqual([{ id: 'a', actual_g: null, clear: true }]));
    await waitFor(() => expect(within(screen.getByTestId('weigh-readout-area')).getByRole('heading', { name: 'Iso E Super' })).toBeInTheDocument());
  });

  test('C3: a batch that reloads with only the carrier open resumes on the interstitial', async () => {
    const weigh: WeighLabel = { ...emptyWeigh(), events: [{ type: 'tare', at: '2026-12-17T14:32:00Z' }] };
    ui({ items: [{ ...ITEMS[0], actual: 2 }, { ...ITEMS[1], actual: 1 }, ITEMS[4]], weigh, tareSet: true });
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    expect(await screen.findByRole('heading', { name: 'Concentrate done' })).toBeInTheDocument();
    expect(screen.getByText('Next: add carrier, 6.500 g Ethanol')).toBeInTheDocument();
    /* With an `at` it goes to that line. */
    await open({ at: 'a' });
    expect(line()).toBe('Iso E Super');
  });

  test('C3: reopening in the same session keeps the undo stack of this session', async () => {
    const user = setup();
    ui();
    await open();
    await weighLine(user, '2');
    await waitFor(() => expect(line()).toBe('Hedione'));
    await open({ at: 'c' });
    expect(btn('Undo Iso E Super')).toBeEnabled();
  });

  test('C10: on a phone the tare is one chip in the top bar that switches; locked it is gone', async () => {
    coarse = true;
    narrow = true;
    ui();
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:weigh-mode')));
    await screen.findByRole('dialog');
    const chip = screen.getByTestId('weigh-tare-chip');
    expect(chip).toHaveTextContent('Tare · Per line');
    expect(chip).toHaveAccessibleName(`${L.hTare}: ${L.hTareLine}`);
    expect(screen.queryByRole('group', { name: L.hTare })).not.toBeInTheDocument();
    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByTestId('weigh-tare-chip')).toHaveTextContent(`Tare · ${L.hTareCum}`));
    expect(screen.getByTestId('weigh-tare-chip')).toHaveAccessibleName(`${L.hTare}: ${L.hTareCum}`);
    fireEvent.click(screen.getByTestId('weigh-tare-chip'));
    await waitFor(() => expect(screen.getByTestId('weigh-tare-chip')).toHaveTextContent('Tare · Per line'));
    cleanupPhone();
  });
});

function cleanupPhone() {
  coarse = false;
  narrow = false;
}
