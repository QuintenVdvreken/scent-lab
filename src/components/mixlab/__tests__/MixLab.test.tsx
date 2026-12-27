// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Saved = { id: string } | { error: string };
const acts = vi.hoisted(() => ({
  saveMix: vi.fn(async (..._a: unknown[]): Promise<Saved> => ({ id: 'mix1' })),
  deleteMix: vi.fn(async (_id: string) => ({ ok: true })),
  patchPerfume: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; before?: unknown }> => ({ ok: true, before: { projection: 3 } })),
}));
vi.mock('@/app/actions/perfumes', () => acts);
const notice = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => notice);
vi.mock('@/components/ai/LumenEmblem', () => ({ LumenEmblem: ({ active }: { active?: boolean }) => <i data-testid="emblem" data-active={String(Boolean(active))} /> }));
vi.mock('@/components/ui/Beaker', () => ({
  Beaker: ({ label }: { label: string }) => <div data-testid="beaker">{label}</div>,
  BottleSvg: () => <svg />,
}));

import MixLab from '@/components/mixlab/MixLab';
import type { PerfumeRow } from '@/lib/types';

const L = dict.en as Record<string, string>;
const axes = ['fresh', 'fruity', 'sweet', 'woody', 'spicy', 'musky'];
const p = (id: string, over: Partial<PerfumeRow> = {}): PerfumeRow => ({
  id, name: `Perf ${id}`, house: 'House', color: '#E0A030', is_tester: false, profile: [5, 1, 0, 2, 0, 0], projection: 4, longevity: 3,
  pyramid: { top: ['bergamot'], heart: [], base: ['musk'] }, pyramid_src: null, note_check: false, ...over,
});
const perfumes = [p('a'), p('b', { profile: [0, 0, 5, 1, 0, 0], projection: 2, pyramid: { top: ['Bergamot'], heart: ['rose'], base: [] } }), p('t', { is_tester: true, name: 'Tester T' })];

function view(over: Partial<React.ComponentProps<typeof MixLab>> = {}) {
  return render(<MixLab perfumes={perfumes} initialMix={{}} initialMsgs={[]} aiEnabled L={L} axes={axes} {...over} />);
}
const bottle = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, \\d+ ${L.sprays}`) });

beforeEach(() => { nav.reset(); localStorage.clear(); });

describe('MixLab', () => {
  test('empty shelf', () => {
    view({ perfumes: [] });
    expect(screen.getByText(L.emptyShelf)).toBeInTheDocument();
  });

  test('add by tapping, plus/minus, full beaker, undo/redo by button and keyboard, clear', async () => {
    const user = userEvent.setup();
    view();
    expect(screen.getAllByText(L.emptySheet)).toHaveLength(2);
    await user.click(bottle('Perf a'));
    await user.click(bottle('Perf a'));
    await user.click(bottle('Perf b'));
    expect(screen.getByTestId('beaker')).toHaveTextContent(`3 / 12 ${L.sprays}`);
    expect(screen.getByText(new RegExp(`${L.mainly} fresh`))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '- Perf b' }));
    await user.click(screen.getByRole('button', { name: '- Perf a' }));
    expect(within(screen.getByRole('table')).getByText('1')).toBeInTheDocument();
    for (let i = 0; i < 11; i++) await user.click(screen.getByRole('button', { name: '+ Perf a' }));
    expect(screen.getByRole('button', { name: '+ Perf a' })).toBeDisabled();
    await user.click(bottle('Perf b'));
    expect(toast.pushToast).toHaveBeenCalledWith({ message: L.beakerFull, tone: 'ok' });
    await user.click(screen.getByRole('button', { name: L.clearMix }));
    expect(screen.getByTestId('beaker')).toHaveTextContent(`0 / 12`);
    await user.click(screen.getByRole('button', { name: L.undo }));
    expect(screen.getByTestId('beaker')).toHaveTextContent(`12 / 12`);
    await user.click(screen.getByRole('button', { name: L.redo }));
    expect(screen.getByTestId('beaker')).toHaveTextContent(`0 / 12`);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(screen.getByTestId('beaker')).toHaveTextContent(`12 / 12`);
    fireEvent.keyDown(document.body, { key: 'Z', metaKey: true, shiftKey: true });
    expect(screen.getByTestId('beaker')).toHaveTextContent(`0 / 12`);
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true, shiftKey: true });
    fireEvent.keyDown(screen.getByLabelText(L.searchPerfume), { key: 'z', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(screen.getByTestId('beaker')).toHaveTextContent(`0 / 12`);
    for (let i = 0; i < 60; i++) fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(screen.getByRole('button', { name: L.undo })).toBeDisabled();
  });

  test('tabs, search, focus on a perfume or a note, draft in storage', async () => {
    const user = userEvent.setup();
    localStorage.setItem('geurlab.draft', JSON.stringify({ a: 2, gone: 3, b: 0 }));
    const { unmount } = view();
    expect(screen.getByTestId('beaker')).toHaveTextContent('2 / 12');
    expect(JSON.parse(localStorage.getItem('geurlab.draft')!)).toEqual({ a: 2 });
    await user.type(screen.getByLabelText(L.searchPerfume), 'zzz');
    expect(screen.getByText(L.noResults)).toBeInTheDocument();
    await user.clear(screen.getByLabelText(L.searchPerfume));
    await user.click(screen.getByRole('button', { name: L.tabTesters }));
    expect(bottle('Tester T')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.tabCollection }));
    await user.click(bottle('Perf b'));
    const chipA = screen.getAllByRole('button', { name: 'Perf a' }).find((b) => b.hasAttribute('aria-pressed'))!;
    await user.click(chipA);
    expect(chipA).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'rose' }).className).toContain('opacity-20');
    await user.click(chipA);
    expect(chipA).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'rose' }));
    expect(screen.getAllByRole('button', { name: 'Perf b' }).find((b) => b.hasAttribute('aria-pressed'))).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'rose' }));
    await user.click(screen.getByRole('button', { name: '- Perf b' }));
    expect(screen.getByText(L.noNotes)).toBeInTheDocument();
    unmount();
    localStorage.setItem('geurlab.draft', '{broken');
    view();
    expect(screen.getByTestId('beaker')).toHaveTextContent('0 / 12');
  });

  test('an initial mix wins over the draft; storage that throws', () => {
    localStorage.setItem('geurlab.draft', JSON.stringify({ b: 4 }));
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    view({ initialMix: { a: 1, deleted: 2 } });
    expect(screen.getByTestId('beaker')).toHaveTextContent('3 / 12');
    expect(screen.getByPlaceholderText('Perf a')).toBeInTheDocument();
    set.mockRestore();
  });

  test('save a mix (name or auto name), undo the save, failure', async () => {
    const user = userEvent.setup();
    view({ initialMix: { a: 1, b: 2 } });
    await user.click(screen.getByRole('button', { name: L.saveMix }));
    await waitFor(() => expect(acts.saveMix).toHaveBeenCalledWith('Perf a × Perf b', [{ perfume_id: 'a', sprays: 1 }, { perfume_id: 'b', sprays: 2 }], expect.any(String)));
    const saved = toast.pushToast.mock.calls.at(-1)![0] as { message: string; action: { run: () => void } };
    expect(saved.message).toBe(L.mixSaved.replace('{name}', 'Perf a × Perf b'));
    saved.action.run();
    expect(acts.deleteMix).toHaveBeenCalledWith('mix1');
    await user.type(screen.getByLabelText(L.mixName), ' Duo ');
    acts.saveMix.mockResolvedValueOnce({ error: 'db' });
    await user.click(screen.getByRole('button', { name: L.saveMix }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.saveFailed, tone: 'ok' }));
    expect((screen.getByLabelText(L.mixName) as HTMLInputElement).value).toBe(' Duo ');
    await user.click(screen.getByRole('button', { name: L.saveMix }));
    await waitFor(() => expect(acts.saveMix).toHaveBeenLastCalledWith('Duo', expect.anything(), expect.any(String)));
    await waitFor(() => expect((screen.getByLabelText(L.mixName) as HTMLInputElement).value).toBe(''));
  });

  test('a saved mix of perfumes that no longer exist has no main axis', async () => {
    const user = userEvent.setup();
    view({ initialMix: { deleted: 2 } });
    await user.click(screen.getByRole('button', { name: L.saveMix }));
    await waitFor(() => expect(acts.saveMix).toHaveBeenCalledWith('', [{ perfume_id: 'deleted', sprays: 2 }], undefined));
  });

  test('drag a bottle onto the beaker; short drags and drops elsewhere do nothing', async () => {
    view();
    const beakerBox = screen.getByTestId('beaker').parentElement!;
    beakerBox.getBoundingClientRect = () => ({ left: 100, right: 200, top: 100, bottom: 200, x: 100, y: 100, width: 100, height: 100, toJSON: () => ({}) });
    const el = bottle('Perf a');
    const pe = (type: string, x: number, y: number, target: Element = document.body, button = 0) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button });
      act(() => { target.dispatchEvent(event); });
    };
    pe('pointermove', 0, 0);
    pe('pointerup', 0, 0);
    pe('pointerdown', 10, 10, el, 2);
    pe('pointermove', 50, 50);
    pe('pointerdown', 10, 10, el);
    pe('pointermove', 12, 12);
    pe('pointerup', 12, 12);
    expect(screen.getByTestId('beaker')).toHaveTextContent('0 / 12');
    pe('pointerdown', 10, 10, el.querySelector('span')!);
    pe('pointermove', 50, 50);
    expect(document.body.querySelectorAll('.pointer-events-none.fixed').length).toBe(1);
    pe('pointermove', 150, 150);
    expect(beakerBox.className).toContain('outline-dashed');
    pe('pointerup', 150, 150);
    expect(screen.getByTestId('beaker')).toHaveTextContent('1 / 12');
    fireEvent.click(el);
    expect(screen.getByTestId('beaker')).toHaveTextContent('1 / 12');
    pe('pointerdown', 10, 10, el);
    pe('pointermove', 50, 50);
    pe('pointercancel', 300, 300);
    expect(screen.getByTestId('beaker')).toHaveTextContent('1 / 12');
    pe('pointerdown', 10, 10, document.body);
    pe('pointermove', 50, 50);
  });

  test('dragging while the shelf is empty finds no beaker', () => {
    render(<><MixLab perfumes={[]} initialMix={{}} initialMsgs={[]} aiEnabled L={L} axes={axes} /><div data-pid="x">loose</div></>);
    const loose = screen.getByText('loose');
    act(() => { loose.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 })); });
    act(() => { document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 40, clientY: 40 })); });
    act(() => { document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 40, clientY: 40 })); });
    expect(screen.getByText(L.emptyShelf)).toBeInTheDocument();
  });

  test('without Lumen there is no chat and no advice about it', () => {
    view({ aiEnabled: false });
    expect(screen.queryByText(/Lumen/)).toBeNull();
  });

  test('Lumen: open and close, chips, actions with undo', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(async (_u: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.message === L.chip1) return Response.json({ say: 'Fresh mix', actions: [{ t: 'mix', mix: { a: 3 } }, { t: 'save', name: '' }, { t: 'edit', id: 'b', patch: { projection: 5 } }] });
      if (body.message === 'empty it') return Response.json({ say: 'Done', actions: [{ t: 'clear' }, { t: 'save', name: 'Named' }] });
      return Response.json({ say: 'Just talk', actions: [] });
    });
    vi.stubGlobal('fetch', fetch);
    view({ initialMsgs: [{ r: 'u', t: 'earlier' }, { r: 'a', t: 'answer' }] });
    const toggle = screen.getByRole('button', { name: L.jarvis });
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Minimaliseer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Minimaliseer' }));
    expect(screen.queryByRole('button', { name: 'Minimaliseer' })).toBeNull();
    await user.click(screen.getByLabelText(L.jarvis, { selector: 'input' }));
    await user.click(screen.getByRole('button', { name: L.chip1 }));
    expect(await screen.findByText('Fresh mix')).toBeInTheDocument();
    expect(screen.getByText(`${L.actMix} · ${L.actSave} · ${L.actEdit.replace('{name}', 'Perf b')}`)).toBeInTheDocument();
    expect(JSON.parse(String(fetch.mock.calls[0][1].body)).history).toEqual([{ role: 'user', content: 'earlier' }, { role: 'assistant', content: 'answer' }]);
    expect(screen.getByTestId('beaker')).toHaveTextContent('3 / 12');
    expect(acts.saveMix).toHaveBeenCalledWith('Perf a', [{ perfume_id: 'a', sprays: 3 }]);
    expect(nav.router.refresh).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: L.revert }));
    await waitFor(() => expect(screen.getByText(L.reverted)).toBeInTheDocument());
    expect(screen.getByTestId('beaker')).toHaveTextContent('0 / 12');
    expect(acts.deleteMix).toHaveBeenCalledWith('mix1');
    expect(acts.patchPerfume).toHaveBeenLastCalledWith('b', { projection: 3 });
    await user.type(screen.getByLabelText(L.jarvis, { selector: 'input' }), 'empty it{Enter}');
    expect(await screen.findByText('Done')).toBeInTheDocument();
    expect(acts.saveMix).toHaveBeenLastCalledWith('Named', []);
    await user.click(screen.getByRole('button', { name: L.chip2 }));
    expect(await screen.findByText('Just talk')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  test('Lumen: actions that fail add nothing; notice declined', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ say: 'Tried', actions: [{ t: 'save', name: 'x' }, { t: 'edit', id: 'a', patch: {} }, { t: 'edit', id: 'a', patch: {} }] })));
    acts.saveMix.mockResolvedValueOnce({ error: 'db' });
    acts.patchPerfume.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    view();
    await user.type(screen.getByLabelText(L.jarvis, { selector: 'input' }), 'go{Enter}');
    expect(await screen.findByText('Tried')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: L.revert })).toBeNull();
    notice.requestAiNotice.mockResolvedValueOnce(false);
    await user.type(screen.getByLabelText(L.jarvis, { selector: 'input' }), 'again{Enter}');
    expect(screen.queryByText('again')).toBeNull();
    vi.unstubAllGlobals();
  });

  test('Lumen errors: off, rate limit, quota with and without models, generic, bad JSON, thrown non-errors', async () => {
    const user = userEvent.setup();
    const answers: (() => Response | Promise<Response>)[] = [
      () => Response.json({}, { status: 403 }),
      () => Response.json({ error: 'local-rate-limit' }, { status: 429 }),
      () => Response.json({ error: 'provider-quota', tried: ['groq:a', 'gemini:b'] }, { status: 429 }),
      () => Response.json({ error: 'provider-quota' }, { status: 429 }),
      () => new Response('nope', { status: 500 }),
      () => Promise.reject('offline'),
    ];
    vi.stubGlobal('fetch', vi.fn(async () => answers.shift()!()));
    view();
    const send = async (text: string) => {
      await user.type(screen.getByLabelText(L.jarvis, { selector: 'input' }), `${text}{Enter}`);
      await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    };
    await send('1');
    expect(screen.getByText(L.jarvisOff)).toBeInTheDocument();
    await send('2');
    expect(screen.getByText(L.jarvisLimit)).toBeInTheDocument();
    await send('3');
    expect(screen.getByText('AI provider quota reached (groq:a, gemini:b).')).toBeInTheDocument();
    await send('4');
    expect(screen.getByText('AI provider quota reached.')).toBeInTheDocument();
    await send('5');
    expect(screen.getAllByText(L.jarvisError)).toHaveLength(1);
    await send('6');
    expect(screen.getAllByText(L.jarvisError)).toHaveLength(2);
    vi.unstubAllGlobals();
  });

  test('Dutch quota text and busy state', async () => {
    const user = userEvent.setup();
    let release: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { release = r; })));
    render(<MixLab perfumes={perfumes} initialMix={{ a: 1 }} initialMsgs={[]} aiEnabled L={dict.nl as Record<string, string>} axes={axes} />);
    await user.type(screen.getByLabelText('Lumen', { selector: 'input' }), 'vraag{Enter}');
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getAllByTestId('emblem')[0]).toHaveAttribute('data-active', 'true');
    await act(async () => release(Response.json({ error: 'provider-quota' }, { status: 429 })));
    expect(await screen.findByText('AI-provider limiet bereikt.')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
