// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({ saveSplitCell: vi.fn() }));
vi.mock('@/app/actions/mix', () => acts);
vi.mock('@/app/actions/rounds', () => ({}));
vi.mock('@/app/actions/batches', () => ({}));
vi.mock('@/app/actions/evaluations', () => ({}));

import RoundSession from '@/components/rounds/RoundSession';
import type { BoardCard } from '@/components/rounds/VariantBoard';
import SplitWeigh, { type SplitStrip } from '@/components/rounds/SplitWeigh';

const line = (id: string, name: string, planned_g: number, o: Partial<SplitStrip['lines'][number]> = {}) => ({ id, material_id: name, name, planned_g, actual_g: null, carrier: false, ...o });
const strip = (mod: 'A' | 'B', o: Partial<SplitStrip> = {}): SplitStrip => ({ batchId: `b${mod}`, mod, change: mod === 'A' ? 'Unchanged' : '+0.05 g Bergamot', pour: { planned: 1.25, actual: null, oil: 1.25 }, pct: null, lines: [], ...o });
const STRIPS = [strip('A'), strip('B', { pct: 18, lines: [line('alc', 'Alcohol', 5.922, { carrier: true }), line('berg', 'Bergamot', 0.05)] })];
type Props = React.ComponentProps<typeof SplitWeigh>;
const props = (o: Partial<Props> = {}): Props => ({ roundId: 'r1', parent: { id: 'p', number: 'FIG-01' }, strips: STRIPS, left: 1.52, tolerance: 1, step: 0.001, solo: false, onDone: vi.fn(), nl: false, L: { ok: 'on target', warn: 'a bit off', over: 'far off' }, ...o });
const now = () => document.querySelector('form [aria-live=polite]')!.textContent;
const save = (name = 'As planned') => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  nav.reset();
  vi.clearAllMocks();
  acts.saveSplitCell.mockResolvedValue({ ok: true, status: 'planned', left_g: 1, short: 0 });
});

describe('the weigh sheet of a split batch', () => {
  test('one instruction at a time: pour, add, then alcohol for the oil that is really there', async () => {
    const p = props();
    render(<SplitWeigh {...p} />);
    expect(now()).toBe('A · From FIG-01, 1.250 g');
    expect(screen.getByLabelText('Grams')).toHaveFocus();
    await save();
    expect(acts.saveSplitCell).toHaveBeenLastCalledWith('r1', { batchId: 'bA', cell: { kind: 'pour' }, g: 1.25, expect: null });
    expect(now()).toBe('B · From FIG-01, 1.250 g');
    await userEvent.type(screen.getByLabelText('Grams'), '1,3');
    await save('Save');
    expect(now()).toBe('B · Bergamot, 0.050 g');
    acts.saveSplitCell.mockResolvedValueOnce({ ok: true, status: 'planned', left_g: 1, short: 1 });
    await save();
    expect(acts.saveSplitCell).toHaveBeenLastCalledWith('r1', { batchId: 'bB', cell: { kind: 'line', itemId: 'berg' }, g: 0.05, expect: null });
    expect(toast.pushToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'warn' }));
    /* 1.35 g of oil at 18%. */
    expect(now()).toBe('B · Alcohol, 6.150 g');
    /* What is off is amber with the deviation, and never in the way. */
    expect(screen.getByRole('button', { name: 'Weigh again: B, From FIG-01, 1.300 g' })).toHaveTextContent('+4.0% off');
    await save();
    await userEvent.click(screen.getByRole('button', { name: 'To your variants' }));
    expect(p.onDone).toHaveBeenCalled();
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  test('a finished cell can be weighed again, or left as it was', async () => {
    render(<SplitWeigh {...props({ strips: [strip('A', { pour: { planned: 1.25, actual: 1.25, oil: 1.25 } }), STRIPS[1]] })} />);
    const cell = () => screen.getByRole('button', { name: /^Weigh again: A/ });
    await userEvent.click(cell());
    expect(screen.getByLabelText('Grams')).toHaveValue('1.25');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(now()).toBe('B · From FIG-01, 1.250 g');
    await userEvent.click(cell());
    await userEvent.clear(screen.getByLabelText('Grams'));
    await userEvent.type(screen.getByLabelText('Grams'), 'x');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.keyboard('{Enter}');
    expect(acts.saveSplitCell).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText('Grams'));
    await userEvent.type(screen.getByLabelText('Grams'), '1.2{Enter}');
    expect(acts.saveSplitCell).toHaveBeenCalledWith('r1', expect.objectContaining({ g: 1.2, expect: 1.25 }));
  });

  test('what goes wrong is said at the field', async () => {
    render(<SplitWeigh {...props()} />);
    await userEvent.type(screen.getByLabelText('Grams'), '3');
    const errors = new Set<string>();
    for (const reason of ['short', 'order', 'changed', 'locked', 'db']) {
      acts.saveSplitCell.mockResolvedValueOnce({ ok: false, reason });
      await save('Save');
      errors.add((await screen.findByRole('alert')).textContent!);
    }
    /* 1.52 g left plus its own 1.25 g. */
    expect(errors).toContain('You’re 0.230 g short.');
    expect(errors.size).toBe(5);
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Grams')).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(screen.getByLabelText('Grams'), '1');
    expect(screen.queryByRole('alert')).toBeNull();
    acts.saveSplitCell.mockRejectedValueOnce(new Error('x'));
    await save('Save');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  test('a double Enter saves once; on a phone you pick the variant', async () => {
    let done!: (v: unknown) => void;
    acts.saveSplitCell.mockReturnValueOnce(new Promise((ok) => { done = ok; }));
    render(<SplitWeigh {...props({ step: 0.01, nl: true })} />);
    await userEvent.type(screen.getByLabelText('Gram'), '1{Enter}{Enter}');
    fireEvent.submit(document.querySelector('form')!);
    expect(acts.saveSplitCell).toHaveBeenCalledTimes(1);
    done({ ok: true, status: 'planned', left_g: 1, short: 0 });
    const tabs = screen.getByRole('group', { name: 'Varianten' });
    await waitFor(() => expect(within(tabs).getByRole('button', { name: 'B' })).toHaveAttribute('aria-pressed', 'true'));
    await userEvent.click(within(tabs).getByRole('button', { name: 'A' }));
    expect(within(tabs).getByRole('button', { name: 'A' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('everything done already', () => {
    const { unmount } = render(<SplitWeigh {...props({ strips: [strip('A', { pour: { planned: 1.25, actual: 1.25, oil: 1.25 } })], solo: true })} />);
    expect(screen.getByRole('link', { name: 'Open the batch' })).toHaveAttribute('href', '/app/batches/bA');
    expect(nav.router.push).not.toHaveBeenCalled();
    unmount();
    /* An old variant without a strength keeps the planned alcohol. */
    render(<SplitWeigh {...props({ strips: [strip('A', { pour: { planned: 1, actual: 1, oil: 1 }, lines: [line('c', 'Alcohol', 4, { carrier: true })] })] })} />);
    expect(now()).toBe('A · Alcohol, 4.000 g');
  });
});

describe('in the round', () => {
  const card = (mod: 'A' | 'B'): BoardCard => ({ batchId: `b${mod}`, number: `N-${mod}`, mod, change: '', made: '1 g', stage: 'Weighed', state: 'later', day: null, log: [], picked: false, info: {} as BoardCard['info'] });
  const board = { cards: [card('A'), card('B')], defaultDays: 28, aiEnabled: false, L: {} };
  const session = (o: Partial<React.ComponentProps<typeof RoundSession>> = {}, over: { solo?: boolean; strips?: SplitStrip[]; board?: typeof board | null; weighed?: boolean } = {}) => {
    const { roundId, strips, onDone, nl, ...split } = props({ solo: over.solo, strips: over.strips ?? (over.solo ? [strip('A')] : STRIPS) });
    void onDone;
    const items = [{ material_id: 'iso', name: 'Iso', planned_g: 1.25 }];
    return render(<RoundSession roundId={roundId} formulaId="f" strips={strips.map((s) => ({ batchId: s.batchId, number: s.batchId, mod: s.mod, change: s.change, version: 1, status: 'planned', weighed: over.weighed ?? false, items }))} dippedAt={null} winner={null} evaluations={[]} split={{ ...split, solo: Boolean(over.solo), strips, board: over.board ?? null }} nl={nl} {...o} />);
  };
  test('first the weigh sheet; after the last cell your variants', async () => {
    session({}, { strips: [strip('A', { pour: { planned: 1.25, actual: 1.25, oil: 1.25 } })] });
    expect(screen.getByRole('heading', { name: 'Weigh the variants' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'To your variants' }));
    expect(nav.router.refresh).toHaveBeenCalled();
  });
  test('comparing on blotters is a side step, without a weighing step', async () => {
    session({}, { board, weighed: true });
    expect(screen.queryByRole('list', { name: 'Steps' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Compare on blotters' }));
    expect(screen.getByRole('heading', { name: 'Dip the blotters' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Weigh$/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Back to your variants' }));
    expect(screen.getByRole('listitem', { name: 'Variant A' })).toBeInTheDocument();
  });
  test('not everything is weighed: no comparing yet, unless the blotters are dipped', async () => {
    const { unmount } = session({}, { board });
    expect(screen.queryByRole('button', { name: 'Compare on blotters' })).toBeNull();
    unmount();
    session({ dippedAt: '2026-12-22T10:00:00Z' }, { board });
    await userEvent.click(screen.getByRole('button', { name: 'Compare on blotters' }));
    await userEvent.click(screen.getByRole('button', { name: /Choose$/ }));
    expect(screen.getByRole('heading', { name: 'Which one do you like best?' })).toBeInTheDocument();
  });
  test('a pick leaves the others alone, and says so', async () => {
    session({ dippedAt: '2026-12-22T10:00:00Z', winner: 'bA' }, { board, weighed: true });
    await userEvent.click(screen.getByRole('button', { name: 'Compare on blotters' }));
    expect(screen.getByText(/The other variants stay as they are/)).toBeInTheDocument();
  });
  test('one part: no blotters, straight to the batch', async () => {
    session({}, { solo: true });
    expect(screen.queryByRole('list', { name: 'Steps' })).toBeNull();
    await save();
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/bA'));
  });
});
