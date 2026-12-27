// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChooseScents, { type ChooseScentsProps } from '@/components/formulas/lab/ChooseScents';
import { L, l, scent, wallScent } from './fixtures';

const WALL = [
  wallScent(),
  wallScent({ key: 'm:rose', id: 'rose', name: 'Rose', tier: 'heart', photo: 'rose', group: 'floral', family: 'floral', odor: null, dilution: 10, stock: 0, strength: null }),
  wallScent({ key: 'm:odd', id: 'odd', name: 'Mystery', tier: null, photo: null, group: null, family: null, odor: null, stock: null, strength: null }),
  wallScent({ key: 'm:dpg', id: 'dpg', name: 'DPG', tier: null, photo: null, group: null, family: null, solvent: true, stock: null, strength: null, odor: null }),
  wallScent({ key: 'n:cherry', id: undefined, name: 'Cherry', tier: 'heart', photo: 'cherry', group: 'fruity', family: null, odor: null, stock: null, strength: null }),
];
const ACCORD = { id: 'a1', name: 'Woods', items: [{ material_id: 'berg', grams: 1 }, { material_id: 'rose', grams: 3 }, { material_id: 'gone', grams: 1 }], created_at: '' };

const ui = (over: Partial<ChooseScentsProps> = {}) => {
  const props: ChooseScentsProps = {
    open: true, onClose: vi.fn(), tier: null, swap: null, wall: WALL, chosen: [], goesWith: [], onPut: vi.fn(), onPutAll: vi.fn(), onSwap: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onUndo: vi.fn(), canUndo: true,
    message: null, accords: [], accordsBusy: false, onInsertAccord: vi.fn(), onDeleteAccord: vi.fn(), onAsk: undefined, nl: false, L, ...over,
  };
  const view = render(<ChooseScents {...props} />);
  return { ...view, props };
};
const photo = (name: string) => screen.getAllByRole('button', { name: new RegExp(`^${name}(,|$)`) })[0];
const names = () => within(screen.getByRole('dialog')).queryAllByRole('listitem').map((item) => item.querySelector('.font-semibold')?.textContent).filter(Boolean);
const search = () => screen.getByRole('searchbox', { name: l.lSearch });
const chosen = [scent(), scent({ key: 'r9', scent: 'm:odd', name: 'Mystery', tier: null, photo: null }), scent({ key: 's1', scent: 'm:dpg', name: 'DPG', tier: null, photo: null, solvent: true }), scent({ key: 'w:1', scent: 'n:cherry', name: 'Cherry', tier: 'heart', photo: 'cherry', owned: false, href: '/new' })];

const media = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  window.matchMedia = media;
});

describe('ChooseScents: the photo wall', () => {
  test('photos on top, yours first; a click puts a scent in its usual layer', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    expect(names()).toEqual(['Bergamot', 'Rose', 'Mystery', 'Cherry']);
    expect(photo('Bergamot')).toHaveAccessibleName('Bergamot, fresh, usually Top, 5 g, Strength 2/4');
    expect(photo('Rose')).toHaveAccessibleName('Rose, usually Heart, 10%, none left');
    await waitFor(() => expect(search()).toHaveFocus());
    await user.click(photo('Bergamot'));
    await user.click(photo('Mystery'));
    expect(vi.mocked(props.onPut).mock.calls.map(([s, t]) => [s.name, t])).toEqual([['Bergamot', 'top'], ['Mystery', null]]);
    fireEvent.keyDown(photo('Bergamot'), { key: '3' });
    fireEvent.keyDown(photo('Bergamot'), { key: 'x' });
    expect(props.onPut).toHaveBeenLastCalledWith(WALL[0], 'base');
    await user.click(screen.getByRole('button', { name: l.lUndo }));
    await user.click(screen.getByRole('button', { name: l.lDone }));
    expect([props.onUndo, props.onClose].map((f) => vi.mocked(f).mock.calls.length)).toEqual([1, 1]);
    expect(screen.getByRole('status')).toHaveTextContent(l.lHint);
  });

  test('chosen scents are marked; a click takes them out, a number moves them, the trays have a menu', async () => {
    const user = userEvent.setup();
    const { props } = ui({ chosen, message: 'Bergamot added to Top' });
    expect(photo('Bergamot')).toHaveAttribute('aria-pressed', 'true');
    expect(photo('Mystery')).toHaveAccessibleName(/already in your formula/);
    expect(screen.getByRole('status')).toHaveTextContent('Bergamot added to Top');
    await user.click(photo('Bergamot'));
    expect(props.onRemove).toHaveBeenLastCalledWith('r1');
    fireEvent.keyDown(photo('Bergamot'), { key: '2' });
    expect(props.onMove).toHaveBeenLastCalledWith('r1', 'heart');
    const top = screen.getByRole('region', { name: L.noteTop });
    await user.click(within(top).getByRole('button', { name: 'Bergamot, move or remove' }));
    expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Move to Heart', 'Move to Base', l.lRemove]);
    await user.click(screen.getByRole('menuitem', { name: 'Move to Base' }));
    expect(props.onMove).toHaveBeenLastCalledWith('r1', 'base');
    await user.click(screen.getByRole('button', { name: 'Cherry, move or remove' }));
    expect(await screen.findByRole('menuitem', { name: l.lAddOwn })).toHaveAttribute('href', '/new');
    await user.click(screen.getByRole('menuitem', { name: l.lRemove }));
    expect(props.onRemove).toHaveBeenLastCalledWith('w:1');
    const other = screen.getByRole('region', { name: l.lOther });
    await user.click(within(other).getByRole('button', { name: 'DPG, move or remove' }));
    expect(await screen.findAllByRole('menuitem')).toHaveLength(1);
    await user.click(screen.getByRole('menuitem'));
    expect(props.onRemove).toHaveBeenLastCalledWith('s1');
    await user.click(within(other).getByRole('button', { name: 'Mystery, move or remove' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Top' }));
    expect(props.onMove).toHaveBeenLastCalledWith('r9', 'top');
  });

  test('a chosen solvent says so on the wall', async () => {
    ui({ chosen });
    await userEvent.setup().click(screen.getByRole('button', { name: l.lSolvents }));
    expect(photo('DPG')).toHaveTextContent(l.lSolvent);
  });

  test('dragging: from the wall, from a tray, a scent that is already in, never a solvent', () => {
    const { props } = ui({ chosen: [scent()] });
    const zone = document.querySelector<HTMLElement>('[data-zone="base"]')!;
    zone.getBoundingClientRect = () => new DOMRect(0, 300, 100, 100);
    for (const z of document.querySelectorAll<HTMLElement>('[data-zone]:not([data-zone="base"])')) z.getBoundingClientRect = () => new DOMRect(900, 900, 1, 1);
    const drag = (source: Element) => {
      fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10, pointerType: 'mouse' });
      fireEvent.pointerMove(window, { clientX: 50, clientY: 350 });
      fireEvent.pointerMove(window, { clientX: 51, clientY: 350 });
      fireEvent.pointerUp(window);
    };
    drag(photo('Rose'));
    expect(props.onPut).toHaveBeenLastCalledWith(WALL[1], 'base');
    drag(photo('Bergamot'));
    drag(screen.getByRole('button', { name: 'Bergamot, move or remove' }));
    expect(vi.mocked(props.onMove).mock.calls).toEqual([['r1', 'base'], ['r1', 'base']]);
  });

  test('opened for one layer: those scents first, and a click puts them there', async () => {
    const { props } = ui({ tier: 'heart' });
    expect(screen.getAllByRole('heading', { level: 3 }).slice(0, 3).map((h) => h.textContent)).toEqual(['Your Heart notes', l.lYourRest, l.lNotYours]);
    await userEvent.setup().click(photo('Bergamot'));
    expect(props.onPut).toHaveBeenCalledWith(WALL[0], 'heart');
  });

  test('on a phone the title gets the focus, so the keyboard stays away', async () => {
    window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} })) as never;
    ui({ nl: true });
    expect(screen.getByRole('status')).toHaveTextContent(/Tik op een foto/);
    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Kies geuren' }).at(-1)).toHaveFocus());
  });
});

describe('ChooseScents: finding', () => {
  test('kinds, stock, solvents, and scents that go with your formula with the reason', async () => {
    const user = userEvent.setup();
    const { props } = ui({ goesWith: [{ id: 'rose', reason: 'softens it' }, { id: 'gone', reason: 'x' }] });
    const fits = screen.getByRole('heading', { name: l.lGoes }).closest('section')!;
    expect(within(fits).getByRole('button')).toHaveAccessibleName(/softens it$/);
    const kinds = within(screen.getByRole('group', { name: l.lKinds }));
    await user.click(kinds.getByRole('button', { name: l.lInStock }));
    expect(names()).toEqual(['Bergamot']);
    await user.click(kinds.getByRole('button', { name: l.lInStock }));
    await user.click(kinds.getByRole('button', { name: l.lSolvents }));
    expect(names()).toEqual(['DPG']);
    await user.click(photo('DPG'));
    expect(props.onPut).toHaveBeenLastCalledWith(WALL[3], null);
    fireEvent.keyDown(photo('DPG'), { key: '1' });
    expect(props.onPut).toHaveBeenCalledTimes(1);
    await user.click(kinds.getByRole('button', { name: /Citrus/ }));
    expect(names()).toEqual(['Bergamot']);
    await user.click(kinds.getByRole('button', { name: l.lInStock }));
    await user.click(kinds.getByRole('button', { name: l.lSolvents }));
    expect(screen.getByText(l.lNoHitFilter)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: l.lClear }));
    await user.click(kinds.getByRole('button', { name: l.lAll }));
    expect(names()).toContain('Cherry');
  });

  test('a name that does not exist can be added as a new scent in a layer', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    await user.type(search(), 'Sea glass');
    expect(screen.getByText('No scent called “Sea glass”')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: l.lWhichLayer })).getByRole('button', { name: L.noteBase }));
    expect(props.onPut).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sea glass' }), 'base');
    expect(props.onPut).toHaveBeenCalledWith(expect.not.objectContaining({ id: expect.anything() }), 'base');
  });

  test('swapping: one of your own scents, never the same or one that is already in', async () => {
    const user = userEvent.setup();
    const { props } = ui({ swap: chosen[0], chosen: [chosen[0], chosen[1]], goesWith: [{ id: 'rose', reason: 'x' }] });
    expect(screen.getByRole('dialog', { name: 'Swap Bergamot' })).toBeInTheDocument();
    expect(names()).toEqual(['Rose', 'Mystery']);
    expect(photo('Mystery')).toHaveAttribute('aria-disabled', 'true');
    await user.click(photo('Mystery'));
    expect(props.onSwap).not.toHaveBeenCalled();
    fireEvent.keyDown(photo('Rose'), { key: '1' });
    expect(props.onPut).not.toHaveBeenCalled();
    await user.click(photo('Rose'));
    expect(props.onSwap).toHaveBeenCalledWith(WALL[1]);
    expect(screen.queryByRole('region', { name: L.noteTop })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(l.lHintSwap);
    await user.type(search(), 'zzz');
    await user.click(screen.getByRole('button', { name: l.lClear }));
    expect(names()).toEqual(['Rose', 'Mystery']);
    await user.click(screen.getByRole('button', { name: l.lCancel }));
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe('ChooseScents: Lumen', () => {
  const note = { say: 'These feel warm.' };
  const picks = [
    { name: 'rose', position: 'base' as const, family: null, reason: 'warm petals' },
    { name: 'Bergamot', position: 'heart' as const, family: null, reason: 'lifts it' },
    { name: 'Unknown', position: 'top' as const, family: null, reason: 'x' },
  ];
  const ask = async (onAsk: NonNullable<ChooseScentsProps['onAsk']>, over: Partial<ChooseScentsProps> = {}) => {
    const user = userEvent.setup();
    const out = ui({ onAsk, ...over });
    await user.type(search(), 'warm');
    await user.click(screen.getByRole('button', { name: 'Ask Lumen for “warm”' }));
    return { user, ...out };
  };

  test('suggests from your collection with a reason; add one, add all, or dismiss', async () => {
    const { user, props } = await ask(vi.fn(async () => ({ picks, note })), { chosen: [scent()] });
    const part = (await screen.findByRole('heading', { name: 'Lumen suggests for “warm”' })).closest('section')!;
    expect(within(part).getAllByRole('listitem')).toHaveLength(2);
    expect(within(part).getByText('warm petals')).toBeInTheDocument();
    await user.click(within(part).getByRole('button', { name: /^Rose/ }));
    expect(props.onPut).toHaveBeenCalledWith(WALL[1], 'base');
    await user.click(within(part).getByRole('button', { name: /^Bergamot/ }));
    expect(props.onRemove).toHaveBeenCalledWith('r1');
    await user.click(within(part).getByRole('button', { name: l.lAddAll }));
    expect(props.onPutAll).toHaveBeenCalledWith([{ scent: WALL[1], tier: 'base' }]);
    await user.click(within(part).getByRole('button', { name: l.lDismiss }));
    expect(screen.queryByText(/Lumen suggests/)).toBeNull();
  });

  test('all of it already in your formula: nothing left to add; the note can be closed', async () => {
    const { user } = await ask(vi.fn(async () => ({ picks: [picks[1]], note })), { chosen: [scent()] });
    await screen.findByText(/Lumen suggests/);
    expect(screen.queryByRole('button', { name: l.lAddAll })).toBeNull();
    const close = screen.getAllByRole('button').filter((b) => /dismiss|close|hide/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''));
    await user.click(close[0]);
    expect(screen.queryByText(/Lumen suggests/)).toBeNull();
  });

  test('busy, an error, and saying no to the notice', async () => {
    let done!: (value: null) => void;
    const first = await ask(vi.fn(() => new Promise<null>((resolve) => (done = resolve))));
    expect(screen.getByRole('button', { name: l.lAsking })).toBeDisabled();
    done(null);
    expect(await screen.findByRole('button', { name: /Ask Lumen for/ })).toBeEnabled();
    first.unmount();
    await ask(vi.fn(async () => ({ error: 'Too busy' })));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too busy');
  });
});

describe('ChooseScents: saved accords', () => {
  test('adds one in its own ratio at a weight you choose, or deletes it', async () => {
    const user = userEvent.setup();
    const { props } = ui({ accords: [ACCORD, { ...ACCORD, id: 'a2', name: 'Lost', items: [{ material_id: 'gone', grams: 1 }] }] });
    await user.click(screen.getByRole('button', { name: l.lAccords }));
    expect(screen.getByText('Bergamot 25%, Rose 75%')).toBeInTheDocument();
    const grams = screen.getByRole('textbox', { name: 'Grams of Woods to add' });
    const [add, lost] = screen.getAllByRole('button', { name: l.lAccAdd });
    expect(lost).toBeDisabled();
    await user.clear(grams);
    grams.closest('form')!.requestSubmit();
    expect(props.onInsertAccord).not.toHaveBeenCalled();
    await user.type(grams, '3');
    await user.click(add);
    expect(props.onInsertAccord).toHaveBeenCalledWith(ACCORD, 3);
    await user.click(screen.getByRole('button', { name: 'Delete Woods' }));
    expect(props.onDeleteAccord).toHaveBeenCalledWith('a1');
  });

  test('says where to save one when there are none; searching leaves the accords', async () => {
    const user = userEvent.setup();
    ui({ nl: true });
    await user.click(screen.getByRole('button', { name: 'Bewaarde akkoorden' }));
    expect(screen.getByText(/Nog geen bewaarde akkoorden/)).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox'), 'citrus');
    expect(names()).toContain('Bergamot');
  });

  test('accords in Dutch', async () => {
    ui({ nl: true, accords: [ACCORD] });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Bewaarde akkoorden' }));
    expect(screen.getByRole('button', { name: 'Woods verwijderen' })).toBeInTheDocument();
  });
});
