// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({ addEvaluation: vi.fn(), moveBatch: vi.fn() }));
vi.mock('@/app/actions/evaluations', () => acts);
vi.mock('@/app/actions/batches', () => acts);
const notice = vi.hoisted(() => ({ ok: true }));
vi.mock('@/components/ai/AiNotice', () => ({ requestAiNotice: async () => notice.ok }));
const adding = vi.hoisted(() => vi.fn());
vi.mock('@/components/batches/mix/AddToBatch', () => ({ default: (p: { open: boolean; onClose: () => void; start: object }) => { adding(p); return p.open ? <button onClick={p.onClose}>close add</button> : null; } }));

import MacerateDrawer from '@/components/batches/tune/MacerateDrawer';
import TuneBox from '@/components/batches/tune/TuneBox';
import VariantBoard, { type BoardCard } from '@/components/rounds/VariantBoard';
import { dict } from '@/lib/i18n/dict';

const fetched = vi.fn();
const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const vanilla = { title: 'Rounder', why: 'Creamy.', lines: [{ materialId: 'van', name: 'Vanillin', g: 0.04 }] };
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const field = () => screen.getByRole('textbox', { name: /What do you smell/ });

beforeEach(() => {
  nav.reset();
  vi.clearAllMocks();
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
  notice.ok = true;
  acts.addEvaluation.mockResolvedValue({ ok: true });
  acts.moveBatch.mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllGlobals());

describe('smell and adjust', () => {
  test('words and your own text become a question; an option opens the form with its grams', async () => {
    const onUse = vi.fn();
    const user = userEvent.setup();
    render(<TuneBox batchId="b" aiEnabled onUse={onUse} nl={false} />);
    expect(button('Ask Lumen what to add')).toBeDisabled();
    await user.click(button('sweeter'));
    await user.click(button('warmer'));
    await user.click(button('sweeter'));
    expect(field()).toHaveValue('warmer');
    await user.type(field(), ', less sharp');
    fetched.mockResolvedValueOnce(reply({ say: 'Start small.', dropped: 1, options: [vanilla, { ...vanilla, title: 'Bare', why: '' }] }));
    await user.click(button('Ask Lumen what to add'));
    expect(await screen.findByText('Start small.')).toBeInTheDocument();
    expect(screen.getByText(/^One suggestion was left out/)).toBeInTheDocument();
    expect(JSON.parse(fetched.mock.calls[0][1].body).ask).toEqual({ kind: 'adjust', wish: 'warmer, less sharp' });
    await user.click(button('Use this: Rounder'));
    expect(onUse).toHaveBeenLastCalledWith({ lines: [{ materialId: 'van', g: '0.04' }], why: 'warmer, less sharp' });
    fetched.mockResolvedValueOnce(reply({ say: '', dropped: 2, options: [vanilla] }));
    await user.click(button('Ask Lumen what to add'));
    expect(await screen.findByText(/^2 suggestions were left out/)).toBeInTheDocument();
    fetched.mockResolvedValueOnce(reply({ say: '', dropped: 2, options: [] }));
    await user.click(button('Ask Lumen what to add'));
    expect(await screen.findByText(/^No suggestion/)).toBeInTheDocument();
  });

  test('what goes wrong is said, and the text stays', async () => {
    const user = userEvent.setup();
    render(<TuneBox batchId="b" aiEnabled start="sweeter" onUse={vi.fn()} nl={false} />);
    const ask = () => user.click(button('Ask Lumen what to add'));
    notice.ok = false;
    await ask();
    expect(fetched).not.toHaveBeenCalled();
    notice.ok = true;
    fetched.mockResolvedValueOnce(reply('{}', 404));
    await ask();
    expect(await screen.findByRole('alert')).toHaveTextContent('Lumen can’t find this mix');
    fetched.mockResolvedValueOnce(reply('nope', 403));
    await ask();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('AI is disabled'));
    fetched.mockRejectedValueOnce(new Error('x'));
    await ask();
    await waitFor(() => expect(screen.getByRole('alert')).not.toHaveTextContent('AI is disabled'));
    expect(field()).toHaveValue('sweeter');
  });

  test('leaving the page stops the question without an error', async () => {
    let fail!: (e: Error) => void;
    fetched.mockImplementationOnce((_url, init: RequestInit) => new Promise((_ok, no) => { fail = no; init.signal!.addEventListener('abort', () => no(new Error('abort'))); }));
    const view = render(<TuneBox batchId="b" aiEnabled start="sweeter" onUse={vi.fn()} nl={false} />);
    await userEvent.click(button('Ask Lumen what to add'));
    expect(await screen.findByRole('button', { name: 'Lumen is thinking…' })).toBeDisabled();
    view.unmount();
    await act(async () => fail(new Error('late')));
    expect(fetched.mock.calls[0][1].signal.aborted).toBe(true);
  });

  test('without AI you note and pick yourself; the log shows what you did', async () => {
    const onUse = vi.fn();
    const user = userEvent.setup();
    render(<TuneBox batchId="b" aiEnabled={false} log={['sweeter: 0.04 g Vanillin']} onUse={onUse} nl={false} />);
    expect(screen.getByRole('list', { name: 'What you smelled and changed' })).toHaveTextContent('sweeter: 0.04 g Vanillin');
    expect(screen.queryByRole('button', { name: /Lumen/ })).toBeNull();
    await user.click(button('Pick a material yourself'));
    expect(onUse).toHaveBeenCalledWith({ lines: [], why: '' });
    await user.type(field(), 'too sharp');
    acts.addEvaluation.mockRejectedValueOnce(new Error('x'));
    await user.click(button('Only save as a note'));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'bad' })));
    expect(field()).toHaveValue('too sharp');
    await user.click(button('Only save as a note'));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(acts.addEvaluation).toHaveBeenLastCalledWith('b', { timepoint_min: 0, intensity: null, notes: 'too sharp' });
    expect(field()).toHaveValue('');
  });
});

test('in Dutch', async () => {
  render(<TuneBox batchId="b" aiEnabled start="zoeter" onUse={vi.fn()} nl />);
  fetched.mockResolvedValueOnce(reply({ say: 'Klein beginnen.', dropped: 0, options: [vanilla] }));
  await userEvent.click(button('Vraag Lumen wat erbij kan'));
  expect(await screen.findByText('0,04 g Vanillin')).toBeInTheDocument();
  expect(JSON.parse(fetched.mock.calls[0][1].body).locale).toBe('nl');
});

describe('start macerating', () => {
  const items = [{ id: 'a', name: 'Variant A' }, { id: 'b', name: 'Variant B' }];
  test('each its own days, or the same for all; Lumen can say how long', async () => {
    const onStart = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<MacerateDrawer open onClose={vi.fn()} items={items} defaultDays={28} aiEnabled onStart={onStart} nl={false} />);
    const days = (name: string) => screen.getByLabelText(`Days, ${name}`);
    fetched.mockResolvedValueOnce(reply({ say: 'Woods need time.', days: 45 }));
    await user.click(button('Ask Lumen how long, Variant B'));
    expect(await screen.findByText('Woods need time.')).toBeInTheDocument();
    expect(days('Variant B')).toHaveValue('45');
    fetched.mockResolvedValueOnce(reply({ say: 'Hard to say.', days: null }));
    await user.click(button('Ask Lumen how long, Variant B'));
    expect(await screen.findByText('Hard to say.')).toBeInTheDocument();
    expect(days('Variant B')).toHaveValue('45');
    fetched.mockResolvedValueOnce(reply({}, 403));
    await user.click(button('Ask Lumen how long, Variant B'));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI is disabled');
    for (const wrong of ['0', '2,5', 'x', '400']) {
      await user.clear(days('Variant A'));
      await user.type(days('Variant A'), wrong);
      expect(button('Start all 2')).toBeDisabled();
    }
    expect(screen.getByText('Fill in whole days, from 1 to 365.')).toBeInTheDocument();
    await user.clear(days('Variant A'));
    await user.type(days('Variant A'), '14');
    await user.click(button('Start all 2'));
    expect(onStart).toHaveBeenLastCalledWith({ a: 14, b: 45 });
    await user.click(button('60 days'));
    await user.click(button('Start all 2'));
    expect(onStart).toHaveBeenLastCalledWith({ a: 60, b: 60 });
  });
});

describe('the board of variants', () => {
  const card = (mod: 'A' | 'B' | 'C', o: Partial<BoardCard> = {}): BoardCard => ({ batchId: `b${mod}`, number: `N-${mod}`, mod, change: 'sweeter', made: '1.25 g · only oil', stage: 'Weighed', state: 'ready', day: null, log: [], picked: false, info: { canAdd: true } as BoardCard['info'], ...o });
  const board = (cards: BoardCard[], nl = false) => render(<VariantBoard cards={cards} defaultDays={28} aiEnabled onCompare={null} nl={nl} L={nl ? dict.nl : dict.en} />);

  test('each variant shows where it is and what it can do', () => {
    board([
      card('A', { change: '', state: 'later', stage: 'Maturing', day: { n: 3, total: 28 }, picked: true }),
      card('B', { state: 'weigh', stage: 'Planned', log: ['fresher: 0.02 g Bergamot'] }),
      card('C', { info: { canAdd: false } as BoardCard['info'] }),
    ]);
    const [a, b, c] = ['A', 'B', 'C'].map((mod) => within(screen.getByRole('listitem', { name: `Variant ${mod}` })));
    expect(a.getByRole('heading', { name: 'A · Unchanged' })).toBeInTheDocument();
    expect(a.getByText('Maturing · Day 3 of 28')).toBeInTheDocument();
    expect(a.getByText('Your pick')).toBeInTheDocument();
    expect(a.getByRole('link', { name: 'Open N-A' })).toHaveAttribute('href', '/app/batches/bA');
    expect(b.getByRole('link', { name: 'Weigh what’s new' })).toHaveAttribute('href', '/app/batches/bB#weigh');
    expect(b.getByText('fresher: 0.02 g Bergamot')).toBeInTheDocument();
    /* Split again: nothing can be added any more. The last one left starts from the top. */
    expect(c.queryAllByRole('button')).toHaveLength(0);
    expect(button('Start macerating: C')).toBeInTheDocument();
  });

  test('adjust one variant: its wish is filled in, and your choice opens the form', async () => {
    const user = userEvent.setup();
    board([card('A'), card('B', { change: '', log: ['fresher: 0.02 g Bergamot'] })]);
    await user.click(button('Smell and adjust, Variant A'));
    expect(await screen.findByRole('dialog', { name: /Variant A · sweeter/ })).toBeInTheDocument();
    expect(field()).toHaveValue('sweeter');
    await user.click(button('Pick a material yourself'));
    expect(adding).toHaveBeenLastCalledWith(expect.objectContaining({ open: true, start: { focus: 'material', lines: [], why: 'sweeter' } }));
    await user.click(await screen.findByRole('button', { name: 'close add' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(button('Smell and adjust, Variant B'));
    expect(await screen.findByRole('dialog', { name: /Variant B · Unchanged/ })).toBeInTheDocument();
    expect(field()).toHaveValue('');
    await user.click(button('Pick a material yourself'));
    await waitFor(() => expect(button('close add')).toBeInTheDocument());
    await user.click(button('close add'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(button('Smell and adjust, Variant A'));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('macerate all or one; what fails is named', async () => {
    const user = userEvent.setup();
    board([card('A'), card('B'), card('C', { change: '' })]);
    await user.click(button('Start all 3 macerating'));
    acts.moveBatch.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('x'));
    await user.click(await screen.findByRole('button', { name: 'Start all 3' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(acts.moveBatch.mock.calls).toEqual(['bA', 'bB', 'bC'].map((id) => [id, 'macerating', 28, { from: 'weighed' }]));
    expect(toast.pushToast.mock.calls.map(([t]) => t.message)).toEqual(['A, C started macerating.', 'Couldn’t start B. Try again.']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(button('Start macerating, Variant B'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Start macerating' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'B started macerating.', tone: 'ok' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(button('Start macerating, Variant A'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Start macerating' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Couldn’t start A. Try again.', tone: 'bad' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(button('Start macerating, Variant A'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
