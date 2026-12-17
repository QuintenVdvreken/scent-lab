// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { BoardQuestionPrefs, IdeaBoardData, IdeaNote } from '@/lib/formulas/ideaBoard';

const acts = vi.hoisted(() => ({
  removeBoardImage: vi.fn(async (_p: string) => ({ ok: true })),
  signBoardImages: vi.fn(async (paths: string[]): Promise<Record<string, string>> => Object.fromEntries(paths.map((p) => [p, `https://img/${p}`]))),
  uploadBoardImage: vi.fn(async (_fd: FormData): Promise<{ ok: boolean; path?: string; url?: string }> => ({ ok: true, path: 'u/1.jpg', url: 'https://img/u/1.jpg' })),
}));
vi.mock('@/app/actions/formulas', () => acts);
const shrink = vi.hoisted(() => ({ shrinkPhoto: vi.fn(async (_f: File, _m?: number) => new Blob(['x'], { type: 'image/jpeg' })) }));
vi.mock('@/lib/media/shrink', () => shrink);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
vi.mock('@/lib/formulas/ideaBoard', async (orig) => {
  const real = await orig<typeof import('@/lib/formulas/ideaBoard')>();
  return { ...real, pickPairs: () => real.PAIRS.slice(0, 3) };
});

import IdeaCanvas, { MAX_NOTES, freeSpot, noteId, pinAnswered } from '@/components/atelier/IdeaCanvas';

const note = (id: string, over: Partial<IdeaNote> = {}): IdeaNote => ({ id, text: '', x: 50, y: 50, color: 'sun', ...over });
const state = vi.hoisted(() => ({ board: null as unknown as IdeaBoardData }));

type Props = Partial<React.ComponentProps<typeof IdeaCanvas>> & { initial?: IdeaBoardData; tamper?: (b: IdeaBoardData) => IdeaBoardData };
function Harness({ initial = { notes: [] }, tamper, ...props }: Props) {
  const [board, setBoard] = useState(initial);
  state.board = board;
  return (
    <IdeaCanvas
      board={board}
      update={(recipe) => setBoard((current) => recipe(tamper ? tamper(current) : current))}
      nl={false}
      freshKeys={new Set()}
      {...props}
    />
  );
}
const ui = (props: Props = {}) => render(<Harness {...props} />);
const menu = async (user: ReturnType<typeof userEvent.setup>, trigger: string, item: string | RegExp) => {
  await user.click(screen.getByRole('button', { name: trigger }));
  await user.click(screen.getByRole('menuitem', { name: item }));
};

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => true);
});

describe('helpers', () => {
  test('freeSpot picks the middle when empty and the farthest cell otherwise', () => {
    expect(freeSpot([])).toEqual({ x: 14, y: 20 });
    expect(freeSpot([{ x: 14, y: 20 }])).toEqual({ x: 88, y: 72 });
  });
  test('pinAnswered pins answered questions once, and stops at the limit', () => {
    const pinned = pinAnswered({ notes: [note('a', { q: 'goal' })], answers: { goal: 'x', moment: ' ', feeling: 'y' } });
    expect(pinned.map((n) => n.q)).toEqual(['goal', 'feeling']);
    expect(pinned[1].color).toBe('rose');
    expect(pinAnswered({ notes: [] })).toEqual([]);
    const full = Array.from({ length: MAX_NOTES }, (_, i) => note(`n${i}`));
    expect(pinAnswered({ notes: full, answers: { goal: 'x' } }, ['goal'])).toHaveLength(MAX_NOTES);
  });
  test('noteId falls back without crypto.randomUUID', () => {
    expect(noteId()).toMatch(/^[0-9a-f-]{36}$/);
    vi.stubGlobal('crypto', {});
    expect(noteId()).toMatch(/^n\d+/);
    vi.stubGlobal('crypto', undefined);
    expect(noteId().length).toBeLessThanOrEqual(40);
    vi.unstubAllGlobals();
  });
});

describe('IdeaCanvas: empty board', () => {
  test('first card focuses its textarea; colours, typing and removal', async () => {
    const user = userEvent.setup();
    ui();
    expect(screen.getByText('The board is still empty')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add your first card' }));
    const area = screen.getByPlaceholderText('A scent, place or memory…');
    expect(area).toHaveFocus();
    await user.type(area, 'Rain');
    expect(state.board.notes[0].text).toBe('Rain');
    await user.click(screen.getByRole('button', { name: 'Colour rose' }));
    expect(state.board.notes[0].color).toBe('rose');
    expect(screen.getByRole('button', { name: 'Colour rose' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Remove card' }));
    expect(state.board.notes).toEqual([]);
    expect(acts.removeBoardImage).not.toHaveBeenCalled();
  });

  test('starter links: purpose question, drawn card with reshuffle, this-or-that', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: 'Start with the purpose' }));
    expect(state.board.notes[0]).toMatchObject({ q: 'goal', color: 'sky' });
    await user.type(screen.getAllByRole('textbox')[0], 'Calm');
    expect(state.board.answers?.goal).toBe('Calm');
    await user.click(screen.getByRole('button', { name: 'Remove card' }));
    expect(state.board.answers?.goal).toBe('');

    await user.click(screen.getByRole('button', { name: 'Draw a card' }));
    const spark = state.board.notes[0];
    expect(spark.src).toBe('spark');
    expect(screen.getByText('Drawn card')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('What comes to mind?')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Draw another card' }));
    expect(state.board.notes[0].ask).not.toBe(spark.ask);
    await user.type(screen.getByPlaceholderText('What comes to mind?'), 'x');
    expect(screen.queryByRole('button', { name: 'Draw another card' })).toBeNull();
  });

  test('this or that: picks become one card, "don’t mind" skips, stop and Escape cancel', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: 'This or that' }));
    const game = screen.getByRole('region', { name: 'This or that' });
    expect(within(game).getByText('Round 1 of 3')).toBeInTheDocument();
    expect(within(game).getByRole('button', { name: 'Light' })).toHaveFocus();
    expect(screen.queryByText('The board is still empty')).toBeNull();
    await user.click(within(game).getByRole('button', { name: 'Light' }));
    expect(within(game).getByText('Light')).toBeInTheDocument();
    await user.click(within(game).getByRole('button', { name: 'Don’t mind' }));
    await user.click(within(game).getByRole('button', { name: 'Dry' }));
    expect(screen.queryByRole('region', { name: 'This or that' })).toBeNull();
    expect(state.board.notes[0]).toMatchObject({ text: 'Light, Dry', ask: 'This or that', src: 'pick' });
    expect(screen.getAllByText('This or that').length).toBeGreaterThan(0);

    /* All skipped: nothing is added. */
    await menu(user, 'More', 'This or that');
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: 'Don’t mind' }));
    expect(state.board.notes).toHaveLength(1);

    await menu(user, 'More', 'This or that');
    await user.keyboard('a');
    expect(screen.getByRole('region', { name: 'This or that' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'This or that' })).toBeNull();
    await menu(user, 'More', 'This or that');
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.queryByRole('region', { name: 'This or that' })).toBeNull();
  });

  test('a full board while playing adds nothing', async () => {
    const user = userEvent.setup();
    ui({ initial: { notes: Array.from({ length: MAX_NOTES - 1 }, (_, i) => note(`n${i}`)) } });
    await menu(user, 'More', 'This or that');
    await user.click(screen.getByRole('button', { name: 'Add card' }));
    expect(state.board.notes).toHaveLength(MAX_NOTES);
    await user.click(screen.getByRole('button', { name: 'Light' }));
    await user.click(screen.getByRole('button', { name: 'Warm' }));
    await user.click(screen.getByRole('button', { name: 'Sweet' }));
    expect(state.board.notes).toHaveLength(MAX_NOTES);
    expect(screen.getByRole('button', { name: 'Add card' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More' })).toBeDisabled();
  });
});

describe('IdeaCanvas: toolbar', () => {
  test('questions menu: built-in, saved and own questions; Dutch labels', async () => {
    const user = userEvent.setup();
    const questions: BoardQuestionPrefs = { hidden: ['avoid'], custom: [{ id: 'c1', label: 'Season', question: 'Which season?' }] };
    ui({ initial: { notes: [note('a', { color: 'nope' as IdeaNote['color'] })] }, questions });
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.queryByRole('menuitem', { name: /avoid/i })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Purpose' }));
    expect(state.board.notes[1].q).toBe('goal');
    expect(screen.getAllByRole('textbox').at(-1)).toHaveFocus();

    await menu(user, 'Add question', 'Season');
    expect(state.board.notes[2]).toMatchObject({ ask: 'Which season?', cq: 'c1', color: 'lilac' });
    expect(screen.getByText('Season')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Your answer…').at(-1)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.queryByRole('menuitem', { name: 'Season' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Your own question' }));
    const ask = screen.getAllByRole('textbox', { name: 'Your question' }).at(-1)!;
    expect(ask).toHaveFocus();
    expect(screen.getAllByText('Own question').length).toBe(1);
    fireEvent.change(ask, { target: { value: 'Why\nnow?' } });
    expect(state.board.notes[3].ask).toBe('Why now?');
    /* Without onRemember there is no bookmark. */
    expect(screen.queryByRole('button', { name: 'Save for all your ideas' })).toBeNull();
    fireEvent.focus(ask);
    fireEvent.pointerDown(ask);
  });

  test('when every question is used, own question has no separator; menu still works', async () => {
    const user = userEvent.setup();
    ui({ initial: { notes: ['goal', 'moment', 'feeling', 'wearer', 'reference', 'avoid'].map((q, i) => note(`q${i}`, { q: q as IdeaNote['q'] })) } });
    await menu(user, 'Add question', 'Your own question');
    expect(state.board.notes).toHaveLength(7);
  });

  test('more menu: colour swatch, link editing and validation', async () => {
    const user = userEvent.setup();
    ui({ initial: { notes: [note('a')] } });
    await menu(user, 'More', 'Colour');
    const swatch = state.board.notes[1];
    expect(swatch).toMatchObject({ kind: 'swatch', hex: '#7d8c6a' });
    expect(screen.getByRole('textbox', { name: 'Caption' })).toHaveFocus();
    expect(screen.getByPlaceholderText('Why this colour?')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Pick a colour'), { target: { value: '#AABBCC' } });
    expect(state.board.notes[1].hex).toBe('#aabbcc');
    fireEvent.focus(screen.getByLabelText('Pick a colour'));
    await user.type(screen.getByRole('textbox', { name: 'Caption' }), 'moss');
    expect(state.board.notes[1].text).toBe('moss');

    await menu(user, 'More', 'Link or music');
    const input = screen.getByRole('textbox', { name: 'Web address' });
    expect(input).toHaveFocus();
    await user.type(input, 'nonsense');
    await user.keyboard('{Enter}');
    expect(screen.getByText('That isn’t a valid web address.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.clear(input);
    fireEvent.blur(input);
    expect(screen.queryByText('That isn’t a valid web address.')).toBeNull();
    fireEvent.pointerDown(input);
    await user.type(input, 'open.spotify.com/track/1{Enter}');
    expect(state.board.notes[2].url).toBe('https://open.spotify.com/track/1');
    expect(screen.getByText('Music')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /open\.spotify\.com/ });
    expect(link).toHaveAttribute('href', 'https://open.spotify.com/track/1');
    fireEvent.pointerDown(link);

    await user.click(screen.getByRole('button', { name: 'Edit link' }));
    const again = screen.getByRole('textbox', { name: 'Web address' });
    expect(again).toHaveValue('https://open.spotify.com/track/1');
    await user.clear(again);
    await user.type(again, 'www.example.com{Enter}');
    expect(screen.getByRole('link', { name: /example\.com/ })).toBeInTheDocument();
    expect(screen.getByText('Link')).toBeInTheDocument();
  });

  test('stored links that are not URLs show as-is; Dutch media labels', () => {
    ui({
      nl: true,
      initial: {
        notes: [
          note('l', { kind: 'link', url: 'not a url', color: 'sky' }),
          note('s', { kind: 'swatch', color: 'sun' }),
          note('i', { kind: 'image', img: 'a.jpg', text: 'Sea' }),
          note('m', { kind: 'link', url: 'https://youtu.be/x' }),
        ],
      },
    });
    expect(screen.getByRole('link', { name: /not a url/ })).toBeInTheDocument();
    expect(screen.getByText('Kleur')).toBeInTheDocument();
    expect(screen.getByText('Muziek')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Waarom deze kleur?')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Wat zie je erin?')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Wat hoor of zie je erin?')).toHaveLength(2);
    expect(screen.getByLabelText('Kies een kleur')).toHaveValue('#c9a27e');
    expect(screen.getByLabelText('Foto laden')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Link aanpassen' })).toHaveLength(2);
  });

  test('a loaded photo uses its caption as alt text', async () => {
    ui({ initial: { notes: [note('i', { kind: 'image', img: 'old.jpg', text: 'Sea' })] } });
    /* De URL komt asynchroon: wachten tot de foto er is. */
    expect(await screen.findByRole('img', { name: 'Sea' })).toHaveAttribute('src', 'https://img/old.jpg');
  });

  test('a loaded photo without caption gets a Dutch alt text', async () => {
    ui({ nl: true, initial: { notes: [note('i', { kind: 'image', img: 'old.jpg' })] } });
    expect(await screen.findByRole('img', { name: 'Foto op het bord' })).toBeInTheDocument();
  });
});

describe('IdeaCanvas: questions and asks', () => {
  test('answered questions, fresh highlights, Lumen asks, saved custom labels; Dutch', async () => {
    const user = userEvent.setup();
    const onRemember = vi.fn(async (_n: IdeaNote) => 'cq-new');
    ui({
      nl: true,
      freshKeys: new Set(['goal', 'l']),
      onRemember,
      questions: { hidden: [], custom: [{ id: 'c1', label: 'Seizoen', question: 'Welk seizoen?' }] },
      initial: {
        notes: [
          note('g', { q: 'goal' }),
          note('l', { ask: 'Waarom regen?', src: 'lumen' }),
          note('s', { ask: 'Prikkel', src: 'spark', text: 'iets' }),
          note('c', { ask: 'Welk seizoen?', cq: 'c1' }),
          note('o', { ask: 'Eigen ding', text: 'ja' }),
          note('e', { ask: '' }),
          note('p', { ask: 'Dit of dat', src: 'pick', text: 'Licht' }),
        ],
        answers: { goal: 'Rust' },
      },
    });
    expect(screen.getByText('Lumen vraagt')).toBeInTheDocument();
    expect(screen.getByText('Waarom regen?')).toBeInTheDocument();
    expect(screen.getByText('Getrokken kaartje')).toBeInTheDocument();
    expect(screen.getByText('Seizoen')).toBeInTheDocument();
    expect(screen.getAllByText('Eigen vraag').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dit of dat').length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('Rust')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('Je antwoord…').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Staat in je vaste vragen' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Bewaar voor al je ideeën' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Bewaar voor al je ideeën' }));
    expect(onRemember).toHaveBeenCalledWith(expect.objectContaining({ id: 'o' }));
    await waitFor(() => expect(state.board.notes.find((n) => n.id === 'o')?.cq).toBe('cq-new'));
    expect(screen.getAllByRole('button', { name: 'Staat in je vaste vragen' })).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: 'Kaartje verwijderen' })[0]);
    expect(state.board.notes).toHaveLength(6);
  });

  test('remembering: a failed save keeps the note unsaved, and a second save waits for the first', async () => {
    const user = userEvent.setup();
    let resolve!: (v: string | null) => void;
    const onRemember = vi.fn(() => new Promise<string | null>((r) => (resolve = r)));
    ui({ onRemember, initial: { notes: [note('a', { ask: 'One' }), note('b', { ask: 'Two' })] } });
    const [first, second] = screen.getAllByRole('button', { name: 'Save for all your ideas' });
    await user.click(first);
    expect(first).toBeDisabled();
    await user.click(second);
    expect(onRemember).toHaveBeenCalledTimes(1);
    await act(async () => resolve(null));
    expect(first).not.toBeDisabled();
    expect(state.board.notes[0].cq).toBeUndefined();
  });

  test('stale recipes: a question, saved question or photo that appeared meanwhile is not added twice', async () => {
    const user = userEvent.setup();
    const tamper = (b: IdeaBoardData) => ({
      ...b,
      notes: [...b.notes, note('race-q', { q: 'goal' }), note('race-c', { ask: 'S', cq: 'c1' })],
    });
    ui({ tamper, initial: { notes: [note('a')] }, questions: { hidden: [], custom: [{ id: 'c1', label: 'Season', question: 'S' }] } });
    await menu(user, 'Add question', 'Purpose');
    expect(state.board.notes.map((n) => n.id)).toEqual(['a', 'race-q', 'race-c']);
  });

  test('saved question race: the custom note already exists', async () => {
    const user = userEvent.setup();
    const tamper = (b: IdeaBoardData) => (b.notes.some((n) => n.cq) ? b : { ...b, notes: [...b.notes, note('race-c', { ask: 'S', cq: 'c1' })] });
    ui({ tamper, initial: { notes: [note('a')] }, questions: { hidden: [], custom: [{ id: 'c1', label: 'Season', question: 'S' }] } });
    await menu(user, 'Add question', 'Season');
    expect(state.board.notes.map((n) => n.id)).toEqual(['a', 'race-c']);
  });
});

describe('IdeaCanvas: dragging', () => {
  const box = () => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 200, height: 100, x: 0, y: 0, top: 0, left: 0, right: 200, bottom: 100, toJSON: () => ({}) });

  test('drags a card and a media card by the header, clamped to the board', () => {
    box();
    const { container } = ui({ initial: { notes: [note('a'), note('m', { kind: 'swatch', hex: '#000000' })] } });
    const [header, mediaHeader] = container.querySelectorAll('header');
    fireEvent.pointerMove(header, { clientX: 5 });
    fireEvent.pointerUp(header);
    fireEvent.pointerDown(header, { pointerType: 'mouse', button: 0, clientX: 0, clientY: 0, pointerId: 1 });
    expect(header.closest('article')).toHaveClass('z-30');
    fireEvent.pointerMove(header, { clientX: 20, clientY: 10 });
    expect(state.board.notes[0]).toMatchObject({ x: 60, y: 60 });
    fireEvent.pointerMove(header, { clientX: 1000, clientY: -1000 });
    expect(state.board.notes[0]).toMatchObject({ x: 91, y: 14 });
    fireEvent.pointerUp(header, { pointerId: 1 });
    expect(header.closest('article')).toHaveClass('z-20');
    expect(Element.prototype.releasePointerCapture).toHaveBeenCalled();

    vi.mocked(Element.prototype.hasPointerCapture).mockReturnValue(false);
    fireEvent.pointerDown(mediaHeader, { pointerType: 'touch', clientX: 0, clientY: 0 });
    expect(mediaHeader.closest('article')).toHaveClass('z-30');
    fireEvent.pointerCancel(mediaHeader);
    expect(mediaHeader.closest('article')).toHaveClass('z-20');
    expect(Element.prototype.releasePointerCapture).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(mediaHeader.closest('article')!);
  });

  test('right-click and small screens do not drag', () => {
    const { container } = ui({ initial: { notes: [note('a')] } });
    const header = container.querySelector('header')!;
    fireEvent.pointerDown(header, { pointerType: 'mouse', button: 2 });
    expect(header.closest('article')).not.toHaveClass('z-30');
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    fireEvent.pointerDown(header, { pointerType: 'mouse', button: 0 });
    expect(header.closest('article')).not.toHaveClass('z-30');
  });
});

describe('IdeaCanvas: photos', () => {
  const jpg = (name = 'a.jpg') => new File(['x'], name, { type: 'image/jpeg' });

  test('picks photos through the menu; shows uploading; signs stored images', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    shrink.shrinkPhoto.mockImplementationOnce(() => new Promise((r) => (release = () => r(new Blob(['x'])))));
    ui({ initial: { notes: [note('i', { kind: 'image', img: 'old.jpg' })] }, seedUrls: { 'x.jpg': 'https://seed' } });
    await waitFor(() => expect(screen.getByRole('img', { name: 'Photo on the board' })).toHaveAttribute('src', 'https://img/old.jpg'));
    expect(acts.signBoardImages).toHaveBeenCalledWith(['old.jpg']);
    const input = screen.getByLabelText('Add a photo to the board') as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    await menu(user, 'More', 'Photo');
    expect(click).toHaveBeenCalled();
    await user.upload(input, [jpg(), jpg('b.jpg')]);
    expect(screen.getByRole('status')).toHaveTextContent('Adding photo…');
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('menuitem', { name: 'Photo' })).toBeDisabled();
    await user.keyboard('{Escape}');
    await act(async () => release());
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(state.board.notes.filter((n) => n.kind === 'image')).toHaveLength(3);
    expect(acts.uploadBoardImage.mock.calls[0][0].get('photo')).toBeInstanceOf(File);
    expect(shrink.shrinkPhoto).toHaveBeenCalledWith(expect.any(File), 1400);
    await user.click(screen.getAllByRole('button', { name: 'Remove card' })[0]);
    expect(acts.removeBoardImage).toHaveBeenCalledWith('old.jpg');
  });

  test('failed uploads toast; uploads without a URL still pin; non-images are ignored; signing errors are quiet', async () => {
    acts.signBoardImages.mockRejectedValueOnce(new Error('x'));
    acts.uploadBoardImage.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, path: 'p.jpg' });
    const { container } = ui({ nl: true, initial: { notes: [note('i', { kind: 'image', img: 'old.jpg' })] } });
    const input = screen.getByLabelText('Foto op het bord zetten') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [jpg(), new File(['t'], 't.txt', { type: 'text/plain' })] } });
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: expect.stringMatching(/^Deze foto/), tone: 'bad' }));
    fireEvent.change(input, { target: { files: [new File(['t'], 't.txt', { type: 'text/plain' })] } });
    expect(acts.uploadBoardImage).toHaveBeenCalledTimes(1);

    const board = container.querySelector('.corkboard')!;
    fireEvent.drop(board, { dataTransfer: { files: [jpg()], types: ['Files'] } });
    await waitFor(() => expect(state.board.notes).toHaveLength(2));
    expect(state.board.notes[1].img).toBe('p.jpg');
    expect(acts.uploadBoardImage).toHaveBeenCalledTimes(2);
  });

  test('english failure toast, and a board that filled up meanwhile drops the photo', async () => {
    acts.uploadBoardImage.mockResolvedValueOnce({ ok: true });
    const full = Array.from({ length: MAX_NOTES - 1 }, (_, i) => note(`n${i}`));
    const tamper = (b: IdeaBoardData) => (b.notes.length < MAX_NOTES ? { ...b, notes: [...b.notes, note('late')] } : b);
    ui({ initial: { notes: full }, tamper });
    const input = screen.getByLabelText('Add a photo to the board');
    fireEvent.change(input, { target: { files: [jpg()] } });
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: expect.stringMatching(/^This photo/), tone: 'bad' }));
    fireEvent.change(input, { target: { files: [jpg()] } });
    await waitFor(() => expect(acts.uploadBoardImage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(state.board.notes).toHaveLength(MAX_NOTES));
    expect(state.board.notes.some((n) => n.kind === 'image')).toBe(false);
  });

  test('drag-and-drop highlighting', () => {
    const { container } = ui();
    const board = container.querySelector('.corkboard')!;
    fireEvent.dragOver(board, { dataTransfer: { types: ['text/plain'] } });
    expect(board).not.toHaveClass('ring-2');
    fireEvent.dragOver(board, { dataTransfer: { types: ['Files'] } });
    expect(board).toHaveClass('ring-2');
    const leave = (to: Element | null) => {
      const event = createEvent.dragLeave(board);
      Object.defineProperty(event, 'relatedTarget', { value: to });
      fireEvent(board, event);
    };
    leave(board.firstElementChild);
    expect(board).toHaveClass('ring-2');
    leave(null);
    expect(board).not.toHaveClass('ring-2');
    fireEvent.drop(board, { dataTransfer: { files: [], types: [] } });
    expect(acts.uploadBoardImage).not.toHaveBeenCalled();
  });

  test('signing results after unmount are ignored', async () => {
    let done!: (v: Record<string, string>) => void;
    acts.signBoardImages.mockImplementationOnce(() => new Promise((r) => (done = r)));
    const view = ui({ initial: { notes: [note('i', { kind: 'image', img: 'old.jpg' })] }, seedUrls: undefined });
    view.unmount();
    await act(async () => done({ 'old.jpg': 'u' }));
  });
});

describe('IdeaCanvas: focus targets that vanished', () => {
  test('a new card swallowed by a stale update does not crash focus', async () => {
    const user = userEvent.setup();
    const tamper = (b: IdeaBoardData) => ({ ...b, notes: [...b.notes, note('race-q', { q: 'goal' })] });
    ui({ tamper, initial: { notes: [note('a')] } });
    await menu(user, 'Add question', 'Purpose');
    expect(state.board.notes.filter((n) => n.q === 'goal')).toHaveLength(1);
  });

  test('own question focus with no matching field', async () => {
    const user = userEvent.setup();
    const tamper = (b: IdeaBoardData) => b;
    let swallow = false;
    function Swallow() {
      const [board, setBoard] = useState<IdeaBoardData>({ notes: [note('a')] });
      return <IdeaCanvas board={board} nl={false} freshKeys={new Set()} update={(r) => setBoard((c) => (swallow ? c : r(tamper(c))))} />;
    }
    render(<Swallow />);
    swallow = true;
    await menu(user, 'Add question', 'Your own question');
    expect(screen.queryByRole('textbox', { name: 'Your question' })).toBeNull();
  });
});

describe('IdeaCanvas: Dutch walkthrough and remaining labels', () => {
  test('empty board, drawn card, this or that and link form in Dutch', async () => {
    const user = userEvent.setup();
    ui({ nl: true });
    expect(screen.getByText('Het bord is nog leeg')).toBeInTheDocument();
    expect(screen.getByText(/Lumen reageert pas/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trek een kaartje' }));
    expect(screen.getByPlaceholderText('Wat komt er bij je op?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ander kaartje trekken' })).toHaveAttribute('title', 'Ander kaartje');
    await user.click(screen.getByRole('button', { name: 'Kaartje toevoegen' }));
    expect(screen.getByPlaceholderText('Een geur, plek of herinnering…')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Kleur sun' }).length).toBeGreaterThan(0);
    /* Reshuffling one card leaves the others alone. */
    const other = state.board.notes[1];
    await user.click(screen.getByRole('button', { name: 'Ander kaartje trekken' }));
    expect(state.board.notes[1]).toEqual(other);

    await menu(user, 'Meer', 'Dit of dat');
    const game = screen.getByRole('region', { name: 'Dit of dat' });
    expect(within(game).getByText('Ronde 1 van 3')).toBeInTheDocument();
    expect(within(game).getByText('Kies op gevoel, niet te lang nadenken.')).toBeInTheDocument();
    await user.click(within(game).getByRole('button', { name: 'Maakt niet uit' }));
    await user.click(within(game).getByRole('button', { name: 'Warm' }));
    await user.click(within(game).getByRole('button', { name: 'Zoet' }));
    expect(state.board.notes.at(-1)).toMatchObject({ text: 'Warm, Zoet', ask: 'Dit of dat' });
    await menu(user, 'Meer', 'Dit of dat');
    await user.click(screen.getByRole('button', { name: 'Stoppen' }));

    await menu(user, 'Meer', 'Link of muziek');
    const input = screen.getByRole('textbox', { name: 'Webadres' });
    expect(input).toHaveAttribute('placeholder', 'Plak een link: liedje, beeld, plek…');
    await user.type(input, 'zomaar{Enter}');
    expect(screen.getByText('Dit is geen geldig webadres.')).toBeInTheDocument();
  });

  test('english: Lumen asks and saved-question bookmark labels', () => {
    ui({
      onRemember: async () => null,
      initial: { notes: [note('l', { ask: 'Why?', src: 'lumen' }), note('c', { ask: 'Saved', cq: 'gone' }), note('o', { ask: 'Mine' })] },
    });
    expect(screen.getByText('Lumen asks')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In your saved questions' })).toHaveAttribute('title', 'In your saved questions');
    expect(screen.getByRole('button', { name: 'Save for all your ideas' })).toHaveAttribute('title', 'Save for all your ideas');
    expect(screen.getAllByText('Own question')).toHaveLength(2);
  });
});
