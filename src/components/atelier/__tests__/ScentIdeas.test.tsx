// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import { scentChoices } from '@/lib/materials/families';
import type { ScentIdeasDialogProps } from '@/components/atelier/ScentIdeasDialog';
import type { ScentIdea, ScentMaterial } from '@/components/atelier/scentIdeasModel';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveScentIdeas: vi.fn(async (_id: string, _d: unknown): Promise<{ ok: boolean }> => ({ ok: true })) }));
vi.mock('@/app/actions/formulas', () => acts);
const ai = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => ai);
const dlg = vi.hoisted(() => ({ last: null as null | ScentIdeasDialogProps }));
vi.mock('@/components/atelier/ScentIdeasDialog', () => ({
  default: (p: ScentIdeasDialogProps) => {
    dlg.last = p;
    return p.open ? <div role="dialog" aria-label="picker">{p.initialQuery}</div> : null;
  },
}));

import ScentIdeas from '@/components/atelier/ScentIdeas';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import { MAX_IDEAS } from '@/components/atelier/scentIdeasModel';
import { nav } from '@/test/nav';
import { fakeClock } from '@/test/fakeClock';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

const materials: ScentMaterial[] = [
  { name: 'Bergamot', position: 'top', family: 'citrus', stock: 5, odorDesc: 'zesty' },
  { name: 'Rose', position: 'heart', family: 'bloemig', stock: 0 },
  { name: 'Vetiver', position: 'base', family: 'houtig', stock: null },
  { name: 'Iso E', position: null, family: null, stock: 3 },
  { name: 'Ethanol', position: null, family: null, isSolvent: true },
];
const item = (id: string, name: string, position: ScentIdea['position'] = 'heart'): ScentIdea => ({ id, name, position });

type Props = Partial<React.ComponentProps<typeof ScentIdeas>>;
const el = (props: Props = {}) => (
  <ScentIdeas formulaId="f1" formulaName="Rain" initial={{ items: [] }} materials={materials} L={L} locale="en" families={scentChoices('en')} {...props} />
);
const ui = (props: Props = {}) => render(el(props));
const withCtx = (props: Props = {}, ctx: { brief?: string; aiEnabled?: boolean; tree?: ScentIdea[] } = {}) =>
  render(
    <InspirationProvider formulaId="f1" formulaName="Storm" initialBrief={ctx.brief ?? ''} initialTree={ctx.tree ?? []} initialBoard={{ notes: [] }} aiEnabled={ctx.aiEnabled ?? true} locale="en">
      {el(props)}
    </InspirationProvider>,
  );
const quickList = () => screen.getByRole('searchbox').parentElement!.querySelector('ul')!;
/* The card waits 450 ms before saving. Tests about that pause run on a fake clock, so a busy machine cannot let it
   pass early. */
const useFakeClock = () => {
  user = fakeClock({ delay: null });
};
const tick = (ms = 500) => act(() => vi.advanceTimersByTimeAsync(ms));
/* Lumen's answer is read in several steps; wait until no button is busy before reading the result or asking again. */
const lumenDone = () => waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
const chips = () => [...document.querySelectorAll('li[data-note-id] button[aria-haspopup="menu"]')].map((b) => b.querySelector('span')!.textContent);
const chipButton = (name: string) => screen.getAllByRole('button', { expanded: false }).find((b) => b.getAttribute('aria-haspopup') === 'menu' && b.textContent?.startsWith(name))!;

let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  user = userEvent.setup({ delay: null });
  nav.reset();
  dlg.last = null;
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ScentIdeas: quick add and saving', () => {
  test('empty state, quick add from the collection, debounced save, refresh', async () => {
    useFakeClock();
    ui();
    expect(screen.getByRole('heading', { name: 'Scents you want to use' })).toBeInTheDocument();
    expect(screen.getByText('0 notes')).toBeInTheDocument();
    expect(screen.getByText('Start with a few scents per layer. You weigh them later in The Lab.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No top notes yet — pick one' })).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Search a scent or material…' });
    expect(search).toHaveAttribute('placeholder', 'Add a scent from your collection…');
    await user.click(search);
    expect(search).toHaveAttribute('aria-expanded', 'true');
    const list = quickList();
    const names = within(list).getAllByRole('listitem').map((li) => li.querySelector('.font-medium')!.textContent);
    expect(names).toEqual(['Bergamot', 'Iso E', 'Rose', 'Vetiver']);
    expect(within(list).getByText('5 g')).toHaveClass('text-success-ink');
    expect(within(list).getByText('out')).toHaveClass('text-danger');
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('5 g · Citrus · zesty');
    expect(within(list).getByText('Woody')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse all scents' })).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: /^Bergamot/ }));
    expect(chips()).toEqual(['Bergamot']);
    expect(screen.getByText('1 note')).toBeInTheDocument();
    expect(acts.saveScentIdeas).not.toHaveBeenCalled();
    await tick();
    expect(acts.saveScentIdeas).toHaveBeenCalledWith('f1', { items: [expect.objectContaining({ name: 'Bergamot', position: 'top', family: 'citrus' })] });
    expect(nav.router.refresh).toHaveBeenCalled();
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('1 of 1 in collection')).toBeInTheDocument();

    /* Layer buttons in the dropdown; a scent with no layer goes to heart. */
    await user.click(search);
    await user.click(within(quickList()).getAllByRole('listitem')[0].querySelector('button')!);
    expect(dlg.last!.items.at(-1)).toMatchObject({ name: 'Iso E', position: 'heart', family: null });
    await user.keyboard('{ArrowDown}');
    const rose = within(quickList()).getAllByRole('listitem')[0];
    expect(within(rose).getByRole('button', { name: 'Base' })).toHaveAttribute('title', 'Add to Base');
    await user.click(within(rose).getByRole('button', { name: 'Base' }));
    expect(dlg.last!.items.at(-1)).toMatchObject({ name: 'Rose', position: 'base' });
  });

  test('search by odour and family, arrows, Enter adds the active hit or opens the dialog; Escape and outside click close', async () => {
    ui();
    const search = screen.getByRole('searchbox');
    await user.type(search, 'wood');
    expect(within(quickList()).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Search “wood” in all scents' })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'zest');
    await user.keyboard('{Enter}');
    expect(chips()).toEqual(['Bergamot']);
    expect(search).toHaveValue('');

    await user.type(search, 'i');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowDown}');
    const items = within(quickList()).getAllByRole('listitem');
    expect(items[1]).toHaveClass('bg-fill/70');
    await user.hover(items[0]);
    expect(items[0]).toHaveClass('bg-fill/70');
    await user.keyboard('{Enter}');
    expect(dlg.last!.items.at(-1)!.name).toBe('Iso E');
    expect(dlg.last!.items.at(-1)!.position).toBe('heart');

    await user.type(search, 'nothing here');
    expect(screen.getByText('Nothing found in your collection.')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: /Search “nothing here”/ })).toHaveClass('bg-fill/50');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: 'picker' })).toHaveTextContent('nothing here');
    expect(dlg.last!.initialQuery).toBe('nothing here');
    act(() => dlg.last!.onClose());
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(search);
    await user.keyboard('{Escape}');
    expect(search).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{ArrowDown}');
    fireEvent.mouseDown(screen.getByRole('button', { name: /Search “nothing here”/ }));
    expect(search).toHaveAttribute('aria-expanded', 'true');
    fireEvent.mouseDown(document.body);
    expect(search).toHaveAttribute('aria-expanded', 'false');
    await user.clear(search);
    await user.type(search, 'x');
    await user.click(screen.getByRole('button', { name: /Search “x” in all scents/ }));
    expect(dlg.last!.initialQuery).toBe('x');
  });

  test('save errors show retry; overlapping saves only report the latest; unmount flushes a pending save', async () => {
    let first!: (v: { ok: boolean }) => void;
    acts.saveScentIdeas.mockImplementationOnce(() => new Promise((r) => (first = r)));
    acts.saveScentIdeas.mockRejectedValueOnce(new Error('down'));
    useFakeClock();
    const view = ui({ initial: { items: [item('a', 'Bergamot', 'top')] } });
    act(() => dlg.last!.onMove('a', 'base'));
    await tick();
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    act(() => dlg.last!.onMove('a', 'heart'));
    await tick();
    expect(screen.getByText('Not saved')).toBeInTheDocument();
    await act(async () => first({ ok: true }));
    expect(screen.getByText('Not saved')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(acts.saveScentIdeas).toHaveBeenCalledTimes(3);

    act(() => dlg.last!.onMove('a', 'top'));
    view.unmount();
    expect(acts.saveScentIdeas).toHaveBeenCalledTimes(4);
    expect(acts.saveScentIdeas.mock.calls[3][1]).toEqual({ items: [expect.objectContaining({ position: 'top' })] });
  });

  test('unmount with nothing pending saves nothing; odd initial data starts empty', () => {
    ui({ initial: null as never }).unmount();
    ui({ initial: {} as never }).unmount();
    expect(acts.saveScentIdeas).not.toHaveBeenCalled();
  });
});

describe('ScentIdeas: pyramid', () => {
  test('chips: out of stock, not owned, menu with move, add as material and remove; undo', async () => {
    ui({ initial: { items: [item('r', 'Rose'), item('x', 'Oud', 'base'), item('b', 'Bergamot', 'top')] } });
    expect(screen.getByText('2 of 3 in collection')).toBeInTheDocument();
    expect(screen.getByText(/Dashed scents still need adding/)).toBeInTheDocument();
    expect(screen.getByTitle('Out of stock')).toHaveTextContent('out');
    expect(screen.getByText('· new')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Oud/, expanded: false })).toHaveAttribute('title', 'Not in your collection yet');

    await user.click(chipButton('Oud'));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitemradio', { name: 'Base' })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Add as material' })).toHaveAttribute('href', '/app/materials/edit/new?name=Oud&pos=base&lookup=1&returnTo=%2Fapp%2Fatelier%2Ff1');
    fireEvent.mouseDown(menu);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Top' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(dlg.last!.items.find((i) => i.id === 'x')!.position).toBe('top');

    await user.click(chipButton('Rose'));
    expect(within(screen.getByRole('menu')).queryByRole('menuitem', { name: 'Add as material' })).toBeNull();
    await user.click(within(screen.getByRole('menu')).getByRole('menuitemradio', { name: 'Heart' }));
    await user.click(chipButton('Rose'));
    await user.keyboard('a');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(chipButton('Rose'));
    await user.click(screen.getByRole('button', { name: /Rose/, expanded: true }));
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(chipButton('Rose'));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();

    await user.click(chipButton('Rose'));
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Remove' }));
    expect(screen.getByText('Rose removed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove: Bergamot' }));
    expect(screen.getByText('Bergamot removed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(dlg.last!.items.map((i) => i.name)).toEqual(['Oud', 'Bergamot']);
  });

  test('dragging chips between layers', async () => {
    const { container } = ui({ initial: { items: [item('b', 'Bergamot', 'top')] } });
    const chip = container.querySelector('[draggable="true"]')!;
    const rows = [...container.querySelectorAll('.sm\\:grid-cols-\\[104px_minmax\\(0\\,1fr\\)\\]')];
    const store: Record<string, string> = {};
    const dt = (types: string[]) => ({ types, setData: (k: string, v: string) => (store[k] = v), getData: (k: string) => store[k] ?? '', effectAllowed: '', dropEffect: '' });
    const fire = (target: Element, type: 'dragStart' | 'dragOver' | 'drop' | 'dragLeave', types: string[] = [], related?: Element | null) => {
      const event = createEvent[type](target);
      Object.defineProperty(event, 'dataTransfer', { value: dt(types) });
      if (related !== undefined) Object.defineProperty(event, 'relatedTarget', { value: related });
      fireEvent(target, event);
    };
    await user.click(chipButton('Bergamot'));
    fire(chip, 'dragStart');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(store['text/plain']).toBe('Bergamot');
    fire(rows[2], 'dragOver', ['Files']);
    expect(rows[2]).not.toHaveClass('bg-tint/40');
    fire(rows[2], 'dragOver', ['application/x-scent-chip']);
    fire(rows[2], 'dragOver', ['application/x-scent-chip']);
    expect(rows[2]).toHaveClass('bg-tint/40');
    fire(rows[2], 'dragLeave', [], rows[2].firstElementChild);
    expect(rows[2]).toHaveClass('bg-tint/40');
    fire(rows[2], 'dragLeave', [], null);
    expect(rows[2]).not.toHaveClass('bg-tint/40');
    fire(rows[2], 'drop');
    expect(dlg.last!.items[0].position).toBe('base');
    delete store['application/x-scent-chip'];
    fire(rows[1], 'drop');
    expect(dlg.last!.items[0].position).toBe('base');
  });

  test('dialog callbacks: place, duplicate and empty names, unknown removal, create with custom library', async () => {
    ui({ initial: { items: [item('b', 'Bergamot', 'top')] } });
    await user.click(screen.getByRole('button', { name: 'No heart notes yet — pick one' }));
    expect(screen.getByRole('dialog', { name: 'picker' })).toBeInTheDocument();
    act(() => dlg.last!.onPlace({ name: '  ', family: null }, 'top'));
    act(() => dlg.last!.onPlace({ name: 'bergamot', family: null }, 'top'));
    act(() => dlg.last!.onMove('b', 'top'));
    expect(dlg.last!.items).toHaveLength(1);
    act(() => dlg.last!.onRemove('nope'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    act(() => dlg.last!.onCreate('   ', 'top'));
    act(() => dlg.last!.onCreate('Sea salt', 'base'));
    act(() => dlg.last!.onCreate('sea salt', 'top'));
    expect(dlg.last!.items.map((i) => i.name)).toEqual(['Bergamot', 'Sea salt']);
    expect(dlg.last!.library.filter((e) => e.name.toLowerCase() === 'sea salt')).toHaveLength(1);
    expect(dlg.last!.ownedNames.has('bergamot')).toBe(true);
    expect(dlg.last!.ownedNames.has('ethanol')).toBe(false);
  });

  test('add menu opens the dialog or a new material; a full pyramid locks quick add', async () => {
    const items = Array.from({ length: MAX_IDEAS }, (_, i) => item(`i${i}`, `Scent ${i}`));
    ui({ initial: { items } });
    expect(screen.getByRole('searchbox')).toBeDisabled();
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', `Maximum of ${MAX_IDEAS} scents reached`);
    act(() => dlg.last!.onPlace({ name: 'One more', family: null }, 'top'));
    expect(dlg.last!.items).toHaveLength(MAX_IDEAS);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('menuitem', { name: 'Scent from your collection or library' }));
    expect(screen.getByRole('dialog', { name: 'picker' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('menuitem', { name: 'New material' }));
    expect(nav.router.push).toHaveBeenCalledWith('/app/materials/edit/new');
  });

  test('empty collection: copy, link and no AI buttons', async () => {
    ui({ materials: [] });
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'Search a scent to add…');
    expect(screen.getByText(/Your collection is empty/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add your first material' })).toHaveAttribute('href', '/app/materials/edit/new');
    await user.click(screen.getByRole('searchbox'));
    expect(screen.getByText('Your collection has no aroma materials yet.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Direction for Lumen' }), 'salt');
    expect(screen.getByRole('button', { name: 'Suggest' })).toBeDisabled();
  });

  test('open in The Lab: switches tab in place, or links normally', async () => {
    const listener = vi.fn();
    window.addEventListener('scentlab:atelier-tab', listener);
    const view = ui({ initial: { items: [item('b', 'Bergamot')] }, openLabHref: '/app/atelier/f1?tab=lab' });
    await user.click(screen.getByRole('link', { name: 'Open The Lab' }));
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ detail: 'lab' }));
    view.unmount();
    ui({ initial: { items: [item('b', 'Bergamot')] }, openLabHref: '/app/lab/f1' });
    const link = screen.getByRole('link', { name: 'Open The Lab' });
    link.addEventListener('click', (e) => e.preventDefault());
    await user.click(link);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('scentlab:atelier-tab', listener);
  });
});

describe('ScentIdeas: Lumen', () => {
  test('needs own words first; hidden when AI is off', async () => {
    const view = ui();
    expect(screen.getByText(/Lumen looks for scents that fit your words/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Direction for Lumen' })).toHaveAttribute('placeholder', 'Or type a direction yourself, e.g. salt and wood…');
    expect(screen.getByRole('button', { name: 'Lumen builds' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Direction for Lumen' }), '{Enter}');
    expect(fetchMock).not.toHaveBeenCalled();
    view.unmount();
    ui({ aiEnabled: false });
    expect(screen.queryByRole('textbox', { name: 'Direction for Lumen' })).toBeNull();
    withCtx({}, { aiEnabled: false });
    expect(screen.queryByRole('textbox', { name: 'Direction for Lumen' })).toBeNull();
  });

  test('build from a direction replaces the pyramid (undoable) and shows the note', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, { say: 'Here you go', model: 'm1', notes: [{ name: 'Bergamot', position: 'top', family: 'citrus', reason: '' }, { name: 'Vetiver', position: 'base', family: null, reason: 'depth' }] }),
    );
    ui();
    const input = screen.getByRole('textbox', { name: 'Direction for Lumen' });
    await user.type(input, ' salt ');
    expect(input).toHaveAttribute('placeholder', 'Direction for Lumen (optional)…');
    await user.click(screen.getByRole('button', { name: 'Lumen builds' }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ task: 'scent_tree', mode: 'build', formulaId: 'f1', formulaName: 'Rain', brief: '', moodboardNotes: [], currentTree: [], instruction: 'salt' });
    await screen.findByText('Here you go');
    await waitFor(() => expect(chips()).toEqual(['Bergamot', 'Vetiver']));
    expect(screen.getByText('Here you go')).toBeInTheDocument();
    expect(screen.getByText('Pyramid built by Lumen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rebuild' })).toHaveAttribute('title', 'Replaces your pyramid (undoable)');
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Here you go')).toBeNull();
  });

  test('Enter on the direction field builds an empty pyramid', async () => {
    fetchMock.mockReturnValueOnce(reply(200, { notes: [{ name: 'Rose', position: 'heart', family: null, reason: '' }] }));
    ui();
    await user.type(screen.getByRole('textbox', { name: 'Direction for Lumen' }), 'soft{Enter}');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).mode).toBe('build');
    await waitFor(() => expect(chips()).toEqual(['Rose']));
  });

  test('suggest via Enter with context: skips placed names, add one, add all, dismiss', async () => {
    fetchMock.mockImplementation(() =>
      reply(200, {
        notes: [
          { name: 'Rose', position: 'heart', family: 'bloemig', reason: 'soft' },
          { name: 'Iso E', position: 'base', family: null, reason: '' },
          { name: 'Vetiver', position: 'base', family: 'houtig', reason: '' },
          { name: 'Bergamot', position: 'top', family: 'citrus', reason: '' },
        ],
      }),
    );
    withCtx({ initial: { items: [item('b', 'Bergamot', 'top')] } }, { brief: 'Rain on stone' });
    await user.type(screen.getByRole('textbox', { name: 'Direction for Lumen' }), '{Enter}');
    await lumenDone();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ mode: 'suggest', formulaName: 'Storm', brief: 'Rain on stone', currentTree: [{ name: 'Bergamot', position: 'top', family: null }] });
    expect(body.instruction).toBeUndefined();
    expect(screen.getByText('Suggestions from Lumen')).toBeInTheDocument();
    expect(screen.getByText('soft')).toBeInTheDocument();
    const list = screen.getByText('Suggestions from Lumen').closest('div')!.parentElement!;
    expect(within(list).queryByText('Bergamot')).toBeNull();
    await user.click(within(within(list).getByText('Rose').closest('li')!).getByRole('button', { name: 'Add' }));
    expect(chips()).toEqual(['Bergamot', 'Rose']);
    /* Iso E was added by hand meanwhile: "Add all" skips it. */
    act(() => dlg.last!.onPlace({ name: 'Iso E', family: null }, 'top'));
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    expect(dlg.last!.items.map((i) => i.name)).toEqual(['Bergamot', 'Rose', 'Iso E', 'Vetiver']);
    expect(screen.getByText('Suggestions added')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    expect(screen.queryByText('Suggestions from Lumen')).toBeNull();
  });

  test('add all with only duplicates adds nothing; dismiss clears; full pyramid disables Add', async () => {
    fetchMock.mockImplementation(() => reply(200, { notes: [{ name: 'Rose', position: 'heart', family: null, reason: '' }, { name: 'rose', position: 'top', family: null, reason: '' }] }));
    ui({ initial: { items: Array.from({ length: MAX_IDEAS - 1 }, (_, i) => item(`i${i}`, `S${i}`)) } });
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    act(() => dlg.last!.onPlace({ name: 'Rose', family: null }, 'top'));
    for (const b of screen.getAllByRole('button', { name: 'Add' }).filter((x) => x.closest('li'))) expect(b).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add all' }));
    expect(screen.queryByText('Suggestions from Lumen')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    fetchMock.mockImplementation(() => reply(200, { notes: [{ name: 'Amber', position: 'base', family: null, reason: '' }] }));
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    await screen.findByText('Suggestions from Lumen');
    await user.click(screen.getAllByRole('button', { name: 'Dismiss' }).at(-1)!);
    expect(screen.queryByText('Suggestions from Lumen')).toBeNull();
  });

  test('errors: declined notice, HTTP error, empty answer, bad JSON, network failure; Enter while busy', async () => {
    ui({ initial: { items: [item('b', 'Bergamot')] } });
    ai.requestAiNotice.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockReturnValueOnce(reply(429, { error: 'rate_limited', retryAfterSec: 30 }));
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fetchMock.mockReturnValueOnce(reply(200, { notes: [] }));
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toHaveTextContent('Lumen found no matching scents in your collection.');

    fetchMock.mockReturnValueOnce(reply(200, 'not json'));
    await user.click(screen.getByRole('button', { name: 'Rebuild' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toHaveTextContent('Lumen found no matching scents');

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toHaveTextContent('Lumen is unreachable. Check your connection.');

    let release!: () => void;
    fetchMock.mockReturnValueOnce(new Promise((r) => (release = () => r(new Response(JSON.stringify({ notes: [{ name: 'Rose', position: 'heart', family: null, reason: '' }] }))))));
    await user.click(screen.getByRole('button', { name: 'Suggest' }));
    expect(screen.getByRole('button', { name: 'Suggest' })).toHaveAttribute('aria-busy', 'true');
    await user.type(screen.getByRole('textbox', { name: 'Direction for Lumen' }), '{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(5);
    await act(async () => release());
    await lumenDone();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Suggestions from Lumen')).toBeInTheDocument();

    fetchMock.mockReturnValueOnce(new Promise(() => {}));
    await user.click(screen.getByRole('button', { name: 'Rebuild' }));
    expect(screen.getByRole('button', { name: 'Rebuild' })).toHaveAttribute('aria-busy', 'true');
  });
});

describe('ScentIdeas: Dutch', () => {
  test('labels and messages in Dutch', async () => {
    fetchMock.mockReturnValueOnce(reply(200, { notes: [] }));
    fetchMock.mockRejectedValueOnce(new Error('x'));
    fetchMock.mockReturnValueOnce(reply(200, { say: 'Hier', notes: [{ name: 'Rose', position: 'heart', family: null, reason: '' }] }));
    fetchMock.mockReturnValueOnce(reply(200, { notes: [{ name: 'Iso E', position: 'heart', family: null, reason: '' }] }));
    const view = ui({ locale: 'nl', L: N, families: scentChoices('nl'), initial: { items: [item('r', 'Rose'), item('o', 'Oud', 'top')] } });
    expect(screen.getByText('2 noten')).toBeInTheDocument();
    expect(screen.getByText('· nieuw')).toBeInTheDocument();
    expect(screen.getByTitle('Niet meer op voorraad')).toHaveTextContent('op');
    expect(screen.getByRole('button', { name: /Oud/, expanded: false })).toHaveAttribute('title', 'Nog niet in je collectie');
    expect(screen.getByRole('button', { name: /^Rose/, expanded: false })).toHaveAttribute('title', 'Klik voor opties, of sleep naar een andere laag');
    expect(screen.getByText(/Gestippelde geuren/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nog geen basisnoten — kies er een' })).toBeInTheDocument();
    await user.click(chipButton('Oud'));
    expect(screen.getByText('Verplaats naar')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Als grondstof toevoegen' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Verwijderen' }));
    expect(screen.getByText('Oud verwijderd')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();

    const search = screen.getByRole('searchbox');
    expect(search).toHaveAttribute('placeholder', 'Voeg een geur uit je collectie toe…');
    await user.click(search);
    expect(screen.getByRole('button', { name: 'Bladeren door alle geuren' })).toBeInTheDocument();
    expect(within(quickList()).getAllByRole('listitem')[0].querySelector('[title]')).toHaveAttribute('title', 'Zet in Top');
    await user.type(search, 'zzz');
    expect(screen.getByText('Niets gevonden in je collectie.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zoek “zzz” in alle geuren' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.getByRole('textbox', { name: 'Richting voor Lumen' })).toHaveAttribute('placeholder', 'Richting voor Lumen (optioneel)…');
    await user.click(screen.getByRole('button', { name: 'Stel voor' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toHaveTextContent('Lumen vond geen passende geuren');
    await user.click(screen.getByRole('button', { name: 'Stel voor' }));
    await lumenDone();
    expect(screen.getByRole('alert')).toHaveTextContent('Lumen is niet bereikbaar');
    expect(screen.getByRole('button', { name: 'Opnieuw opbouwen' })).toHaveAttribute('title', 'Vervangt je piramide (ongedaan te maken)');
    await user.click(screen.getByRole('button', { name: 'Opnieuw opbouwen' }));
    await lumenDone();
    expect(screen.getByText('Piramide door Lumen opgebouwd')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stel voor' }));
    await lumenDone();
    expect(screen.getByText('Voorstellen van Lumen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voeg toe' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alles toevoegen' }));
    expect(screen.getByText('Voorstellen toegevoegd')).toBeInTheDocument();
    expect(screen.getByText('2 noten')).toBeInTheDocument();
    view.unmount();

    const one = ui({ locale: 'nl', L: N, initial: { items: [item('v', 'Vetiver')] } });
    expect(screen.getByText('1 noot')).toBeInTheDocument();
    await user.click(screen.getByRole('searchbox'));
    expect(within(quickList()).getByText('op')).toHaveClass('text-danger');
    one.unmount();
    ui({ locale: 'nl', L: N, materials: [] });
    expect(screen.getByText(/Je collectie is nog leeg/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Eerste grondstof toevoegen' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'Zoek een geur om toe te voegen…');
    expect(screen.getByText(/Lumen zoekt geuren bij jouw woorden/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Richting voor Lumen' })).toHaveAttribute('placeholder', 'Of typ zelf een richting, bv. zout en hout…');
    expect(screen.getByRole('button', { name: 'Lumen bouwt' })).toBeInTheDocument();
    await user.click(screen.getByRole('searchbox'));
    expect(screen.getByText('Je collectie heeft nog geen geurstoffen.')).toBeInTheDocument();
  });

  test('Dutch: begin text and full placeholder', () => {
    const view = ui({ locale: 'nl', L: N });
    expect(screen.getByText('Begin met een paar geuren per laag. Je weegt ze later in The Lab.')).toBeInTheDocument();
    view.unmount();
    ui({ locale: 'nl', L: N, initial: { items: Array.from({ length: MAX_IDEAS }, (_, i) => item(`i${i}`, `S${i}`)) } });
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', `Maximaal ${MAX_IDEAS} geuren bereikt`);
  });
});
