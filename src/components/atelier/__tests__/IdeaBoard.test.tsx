// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import type { IdeaBoardData, IdeaNote, BoardQuestionPrefs } from '@/lib/formulas/ideaBoard';
import type { ScentIdea } from '@/components/atelier/scentIdeasModel';

const acts = vi.hoisted(() => ({
  saveBoard: vi.fn(async (_id: string, _b: unknown) => ({ ok: true })),
  saveVersionNotes: vi.fn(async (_id: string, _t: string): Promise<{ ok: boolean }> => ({ ok: true })),
}));
vi.mock('@/app/actions/formulas', () => acts);
const prefs = vi.hoisted(() => ({ saveBoardQuestions: vi.fn(async (_q: unknown): Promise<{ ok: boolean }> => ({ ok: true })) }));
vi.mock('@/app/actions/prefs', () => prefs);
const ai = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => ai);
const canvas = vi.hoisted(() => ({ last: null as null | { board: IdeaBoardData; update: (r: (b: IdeaBoardData) => IdeaBoardData) => void; onRemember: (n: IdeaNote) => Promise<string | null>; freshKeys: Set<string>; questions: BoardQuestionPrefs } }));
vi.mock('@/components/atelier/IdeaCanvas', async (orig) => {
  const real = await orig<typeof import('@/components/atelier/IdeaCanvas')>();
  return {
    ...real,
    default: (p: NonNullable<typeof canvas.last>) => {
      canvas.last = p;
      return <div data-testid="canvas">{p.board.notes.map((n) => `${n.ask ?? n.q ?? ''}=${n.text}`).join(';')}</div>;
    },
  };
});

import IdeaBoard, { NoteReasons } from '@/components/atelier/IdeaBoard';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import { MAX_NOTES } from '@/components/atelier/IdeaCanvas';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
const fetchMock = vi.fn();
beforeEach(() => {
  canvas.last = null;
  vi.stubGlobal('fetch', fetchMock);
});
const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const note = (id: string, over: Partial<IdeaNote> = {}): IdeaNote => ({ id, text: '', x: 0, y: 0, color: 'sun', ...over });

function wrap(children: React.ReactNode, board: IdeaBoardData = { notes: [] }, tree: ScentIdea[] = [], brief = '', aiEnabled = true, locale = 'en') {
  return (
    <InspirationProvider formulaId="f" formulaName="Rain" initialBrief={brief} initialTree={tree} initialBoard={board} aiEnabled={aiEnabled} locale={locale}>
      {children}
    </InspirationProvider>
  );
}

describe('IdeaBoard', () => {
  test('without a provider: initial board, counts, no AI without own words; questions hidden', async () => {
    const user = userEvent.setup();
    const first = render(
      <IdeaBoard
        formulaId="f"
        initial={{ notes: [note('a', { ask: 'Why rain?', text: 'Petrichor' }), note('b', { ask: 'Q2' }), note('c', { q: 'goal' })], answers: { goal: 'calm' } }}
        L={L}
        questions={{ hidden: ['avoid'], custom: [] }}
      />,
    );
    expect(screen.getByText('2/7 answered')).toBeInTheDocument();
    const ask = screen.getByRole('button', { name: 'Lumen asks' });
    expect(ask).not.toHaveAttribute('title');
    act(() => canvas.last!.update((b) => b));
    first.unmount();
    render(<IdeaBoard formulaId="g" initial={undefined as unknown as IdeaBoardData} L={L} aiEnabled={false} />);
    expect(screen.queryByText(/Lumen (asks about|responds)/)).toBeNull();
    expect(screen.getByText('0/6 answered')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lumen asks' })).toBeNull();
    expect(user).toBeTruthy();
  });

  test('Lumen asks: needs own words, full board, notice declined, errors, nothing new, adds questions, undo', async () => {
    const user = userEvent.setup();
    render(wrap(<IdeaBoard formulaId="f" initial={{ notes: [] }} L={L} formulaName="ignored" />, { notes: [] }, [{ id: 't', name: 'Bergamot', position: 'top' }, { id: 'u', name: 'Musk', position: 'base', family: 'musk' }]));
    const ask = screen.getByRole('button', { name: 'Lumen asks' });
    expect(ask).toHaveAttribute('title', 'Write something first, then Lumen asks');
    await user.click(ask);
    expect(screen.getByText('Write something on your board first. Lumen will then ask about your words.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /dismiss|close/i }));

    act(() => canvas.last!.update(() => ({ notes: Array.from({ length: MAX_NOTES }, (_, i) => note(`n${i}`, { text: 'x' })) })));
    await user.click(ask);
    expect(screen.getByText('Your board is full. Remove a card first.')).toBeInTheDocument();

    act(() => canvas.last!.update(() => ({ notes: [note('mine', { text: 'rain on stone' }), note('old', { ask: 'Old question?', src: 'lumen' })] })));
    ai.requestAiNotice.mockResolvedValueOnce(false);
    await user.click(ask);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockReturnValueOnce(reply(429, { error: 'rate_limited', retryAfterSec: 5 }));
    await user.click(ask);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toMatchObject({ task: 'followup', formulaName: 'Rain', brief: '', asked: ['Old question?'] });
    expect(sent.currentTree).toEqual([{ name: 'Bergamot', position: 'top', family: null }, { name: 'Musk', position: 'base', family: 'musk' }]);

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await user.click(ask);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Lumen is unreachable. Check your connection.'));

    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('not json', { status: 500 })));
    await user.click(ask);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));

    fetchMock.mockReturnValueOnce(reply(200, { questions: ['old question?', '  '] }));
    await user.click(ask);
    expect(await screen.findByText('Lumen has no question right now. Keep writing.')).toBeInTheDocument();
    fetchMock.mockReturnValueOnce(reply(200, {}));
    await user.click(ask);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));

    let finish: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(ask);
    expect(screen.getByRole('button', { name: 'Lumen is thinking…' })).toBeDisabled();
    await act(async () => finish(new Response(JSON.stringify({ say: 'Two more', model: 'm1', questions: ['What season?', 'Who wears it?'] }), { status: 200 })));
    expect(screen.getByTestId('canvas')).toHaveTextContent('What season?=;Who wears it?=');
    expect(canvas.last!.freshKeys.size).toBe(2);
    expect(screen.getByText('Two more')).toBeInTheDocument();

    fetchMock.mockReturnValueOnce(reply(200, { questions: ['Third?'] }));
    await user.click(ask);
    await waitFor(() => expect(screen.getByTestId('canvas')).toHaveTextContent('Third?'));
    expect(screen.queryByText('Two more')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('canvas')).not.toHaveTextContent('Third?');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  test('a follow-up stops adding cards once the board is full', async () => {
    const user = userEvent.setup();
    const almost = { notes: Array.from({ length: MAX_NOTES - 1 }, (_, i) => note(`n${i}`, { text: 'x' })) };
    render(wrap(<IdeaBoard formulaId="f" initial={almost} L={L} />, almost));
    fetchMock.mockReturnValueOnce(reply(200, { questions: ['A?', 'B?'] }));
    await user.click(screen.getByRole('button', { name: 'Lumen asks' }));
    await waitFor(() => expect(canvas.last!.board.notes).toHaveLength(MAX_NOTES));
    expect(screen.getByTestId('canvas')).toHaveTextContent('A?=');
    expect(screen.getByTestId('canvas')).not.toHaveTextContent('B?');
  });

  test('remember a board question: empty, existing, saved, failed', async () => {
    render(wrap(<IdeaBoard formulaId="f" initial={{ notes: [] }} L={L} questions={{ hidden: [], custom: [{ id: 'c1', question: 'Known?', label: 'Known' }] }} />));
    const remember = canvas.last!.onRemember;
    await expect(remember(note('a'))).resolves.toBeNull();
    await expect(remember(note('a', { ask: '   ' }))).resolves.toBeNull();
    await expect(remember(note('a', { ask: 'known?' }))).resolves.toBe('c1');
    prefs.saveBoardQuestions.mockResolvedValueOnce({ ok: false });
    await expect(remember(note('a', { ask: 'New one?' }))).resolves.toBeNull();
    let id: string | null = null;
    await act(async () => {
      id = await remember(note('a', { ask: 'New one?' }));
    });
    expect(id).toMatch(/^c/);
    expect(prefs.saveBoardQuestions).toHaveBeenLastCalledWith({ hidden: [], custom: [{ id: 'c1', question: 'Known?', label: 'Known' }, { id, question: 'New one?', label: 'New one' }] });
    expect(canvas.last!.questions.custom).toHaveLength(2);
  });

  test('old answers without a card are pinned once; retry save from the indicator', async () => {
    const user = userEvent.setup();
    const board = { notes: [note('q', { q: 'moment' })], answers: { goal: 'calm', moment: 'night', feeling: '  ' } };
    render(wrap(<IdeaBoard formulaId="f" initial={board} L={L} />, board));
    await waitFor(() => expect(screen.getByTestId('canvas')).toHaveTextContent('goal='));
    expect(canvas.last!.board.notes.filter((n) => n.q === 'goal')).toHaveLength(1);
    acts.saveBoard.mockResolvedValueOnce({ ok: false } as never);
    await waitFor(() => expect(acts.saveBoard).toHaveBeenCalled(), { timeout: 2000 });
    const retry = await screen.findByRole('button', { name: /retry|opnieuw/i });
    await user.click(retry);
    await waitFor(() => expect(acts.saveBoard).toHaveBeenCalledTimes(2));
  });

  test('nothing to pin leaves the board alone', () => {
    const board = { notes: [note('q', { q: 'goal' })], answers: { goal: 'calm' } };
    render(wrap(<IdeaBoard formulaId="f" initial={board} L={L} />, board));
    expect(canvas.last!.board.notes).toHaveLength(1);
  });

  test('Dutch labels and messages', async () => {
    const user = userEvent.setup();
    render(wrap(<IdeaBoard formulaId="f" initial={{ notes: [] }} L={N} locale="nl" />, { notes: [] }, [], '', true, 'nl'));
    expect(screen.getByText('Ideeënbord')).toBeInTheDocument();
    const ask = screen.getByRole('button', { name: 'Lumen vraagt door' });
    expect(ask).toHaveAttribute('title', 'Schrijf eerst iets, dan vraagt Lumen door');
    await user.click(ask);
    expect(screen.getByText(/Schrijf eerst zelf iets/)).toBeInTheDocument();
    act(() => canvas.last!.update(() => ({ notes: Array.from({ length: MAX_NOTES }, (_, i) => note(`n${i}`, { text: 'x' })) })));
    await user.click(ask);
    expect(screen.getByText(/Je bord is vol/)).toBeInTheDocument();
    act(() => canvas.last!.update(() => ({ notes: [note('a', { text: 'x' })] })));
    fetchMock.mockReturnValueOnce(reply(200, { questions: [] }));
    await user.click(ask);
    expect(await screen.findByText(/Lumen heeft even geen vraag/)).toBeInTheDocument();
    let finish: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(ask);
    expect(screen.getByRole('button', { name: 'Lumen denkt…' })).toBeInTheDocument();
    await act(async () => finish(new Response(JSON.stringify({ questions: ['Waarom?'] }), { status: 200 })));
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
    fetchMock.mockRejectedValueOnce(new Error('x'));
    await user.click(ask);
    expect(await screen.findByText(/Lumen is niet bereikbaar/)).toBeInTheDocument();
  });
});

test('without a provider Lumen still asks, using the board you passed', async () => {
  const user = userEvent.setup();
  render(<IdeaBoard formulaId="f" formulaName="Solo" initial={{ notes: [note('a', { text: 'mine' })] }} L={L} />);
  fetchMock.mockReturnValueOnce(reply(200, { say: 'Hmm', questions: ['Why?'] }));
  await user.click(screen.getByRole('button', { name: 'Lumen asks' }));
  expect(await screen.findByText('Hmm')).toBeInTheDocument();
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ formulaName: 'Solo', brief: '', moodboardNotes: [], currentTree: [] });
  expect(screen.getByTestId('canvas')).toHaveTextContent('=mine');
});

describe('IdeaSentence', () => {
  test('autosaves after typing, on blur, failure then retry; sum up with undo and errors', async () => {
    const user = userEvent.setup();
    render(wrap(<IdeaBoard formulaId="f" versionId="v1" initialBrief="Rain" initial={{ notes: [] }} L={L} />, { notes: [note('a', { text: 'wet stone' })] }));
    const box = screen.getByLabelText('The idea');
    expect(box).toHaveValue('Rain');
    fireEvent.blur(box);
    expect(acts.saveVersionNotes).not.toHaveBeenCalled();
    await user.type(box, ' at night');
    await waitFor(() => expect(acts.saveVersionNotes).toHaveBeenCalledWith('v1', 'Rain at night'), { timeout: 2000 });
    acts.saveVersionNotes.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ ok: false });
    await user.type(box, '!');
    fireEvent.blur(box);
    await waitFor(() => expect(acts.saveVersionNotes).toHaveBeenCalledTimes(3), { timeout: 2000 });
    const retry = await screen.findByRole('button', { name: /retry/i });
    fireEvent.click(retry);
    await waitFor(() => expect(acts.saveVersionNotes).toHaveBeenCalledTimes(4));
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();

    const sum = screen.getByRole('button', { name: 'Sum up' });
    ai.requestAiNotice.mockResolvedValueOnce(false);
    await user.click(sum);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockReturnValueOnce(reply(200, {}));
    await user.click(sum);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ task: 'brief', formulaName: 'Rain', brief: 'Rain at night!' });
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('x', { status: 502 })));
    await user.click(sum);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fetchMock.mockRejectedValueOnce(new Error('x'));
    await user.click(sum);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Lumen is unreachable. Check your connection.'));
    let finish: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(sum);
    expect(screen.getByRole('button', { name: 'One moment…' })).toBeDisabled();
    await act(async () => finish(new Response(JSON.stringify({ brief: 'A rainy night.' }), { status: 200 })));
    expect(box).toHaveValue('A rainy night.');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(box).toHaveValue('Rain at night!');
  });

  test('without a provider and in Dutch; no sum-up without board words', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<IdeaBoard formulaId="f" versionId="v2" initial={{ notes: [] }} L={N} locale="nl" />);
    expect(screen.getByLabelText('Het idee')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Vat samen' })).toBeNull();
    unmount();
    render(wrap(<IdeaBoard formulaId="f" versionId="v3" initial={{ notes: [] }} L={N} locale="nl" />, { notes: [note('a', { text: 'x' })] }, [], '', true, 'nl'));
    const sum = screen.getByRole('button', { name: 'Vat samen' });
    let finish: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(sum);
    expect(screen.getByRole('button', { name: 'Even…' })).toBeInTheDocument();
    await act(async () => finish(new Response(JSON.stringify({ brief: 'Zin.' }), { status: 200 })));
    expect(screen.getByRole('button', { name: 'Terug' })).toBeInTheDocument();
    fetchMock.mockRejectedValueOnce(new Error('x'));
    await user.click(sum);
    expect(await screen.findByText(/Lumen is niet bereikbaar/)).toBeInTheDocument();
  });
});

describe('NoteReasons', () => {
  const tree: ScentIdea[] = [
    { id: '1', name: 'Bergamot', position: 'top' },
    { id: '2', name: 'Rose', position: 'heart' },
    { id: '3', name: 'Mystery wood', position: 'base' },
  ];

  test('rows per tier, smell hints, writing and role words', async () => {
    const user = userEvent.setup();
    render(wrap(<NoteReasons L={L} materials={[{ name: 'Bergamot', position: 'top', family: 'citrus', odorDesc: 'fresh peel' }, { name: 'Rose', position: 'heart', family: 'floral', odorDesc: '  ' }]} />, { notes: [], why: { bergamot: 'opening' } }, tree));
    expect(screen.getByText('1/3 with a reason')).toBeInTheDocument();
    expect(screen.getByText('Smells of fresh peel')).toBeInTheDocument();
    const rose = screen.getByLabelText('Why Rose');
    await user.type(rose, 'heart.');
    const words = within(rose.closest('li')!).getByRole('group', { name: 'Words to use' });
    await user.click(within(words).getByRole('button', { name: 'volume' }));
    expect(rose).toHaveValue('heart, volume');
    const wood = screen.getByLabelText('Why Mystery wood');
    await user.click(within(wood.closest('li')!).getByRole('button', { name: 'warmth' }));
    expect(wood).toHaveValue('warmth');
    expect(screen.getByText('3/3 with a reason')).toBeInTheDocument();
  });

  test('a note removed from the pyramid leaves with an animation', async () => {
    const user = userEvent.setup();
    const { useInspirationContext } = await import('@/components/atelier/InspirationContext');
    function Drop() {
      const ctx = useInspirationContext()!;
      return <button type="button" onClick={() => ctx.setTree(ctx.tree.slice(1))}>drop</button>;
    }
    render(wrap(<><NoteReasons L={L} /><Drop /></>, { notes: [] }, [...tree, { id: '4', name: 'Lemon', position: 'top' }]));
    await user.click(screen.getByText('drop'));
    expect(screen.getByLabelText('Why Bergamot').closest('li')!.className).toContain('animate-leave');
  });

  test('empty pyramid, Dutch, and without a provider', () => {
    const { unmount } = render(wrap(<NoteReasons L={N} locale="nl" />, { notes: [] }, [], '', true, 'nl'));
    expect(screen.getByText(/Kies eerst geuren in je piramide/)).toBeInTheDocument();
    unmount();
    const nl = render(wrap(<NoteReasons L={N} locale="nl" />, { notes: [] }, tree.slice(0, 1), '', true, 'nl'));
    expect(screen.getByLabelText('Waarom Bergamot')).toHaveAttribute('placeholder', 'bv. een frisse, sprankelende opening');
    expect(screen.getByText('0/1 met reden')).toBeInTheDocument();
    nl.unmount();
    render(<NoteReasons L={L} />);
    expect(screen.getByText(/Pick scents in your pyramid first/)).toBeInTheDocument();
  });
});
