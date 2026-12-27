// @vitest-environment jsdom
import { useLayoutEffect } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ScentIdeas from '@/components/atelier/ScentIdeas';
import { InspirationProvider, useInspirationContext } from '@/components/atelier/InspirationContext';
import { ScentChoiceProvider, useScentChoice, type ScentChoiceActions, type ScentChoiceState } from '@/components/atelier/ScentChoice';
import { dict } from '@/lib/i18n/dict';
import { lText } from '@/lib/i18n/wp/m';
import type { ChosenScent } from '@/lib/formulas/scentChoice';

const L = dict.en as Record<string, string>;
const l = lText(false);
const scent = (over: Partial<ChosenScent> = {}): ChosenScent => ({ key: 'r1', scent: 'm:berg', name: 'Bergamot', tier: 'top', photo: 'bergamot', owned: true, solvent: false, family: 'citrus', ...over });
const CHOSEN = [scent(), scent({ key: 'w:1', name: 'Cherry', tier: 'heart', photo: 'cherry', owned: false, href: '/new/cherry', family: undefined }), scent({ key: 'r2', name: 'DPG', tier: null, photo: null, solvent: true }), scent({ key: 'r3', name: 'Mystery', tier: null, photo: null })];

const actions = (): ScentChoiceActions => ({ open: vi.fn(), move: vi.fn(), remove: vi.fn(), retry: vi.fn(), continueInNewVersion: vi.fn() });
/** Speelt The Lab: deelt zijn stand en acties. */
function Lab({ state, act: mine }: { state: ScentChoiceState; act: ScentChoiceActions }) {
  const { publish } = useScentChoice()!;
  useLayoutEffect(() => publish(state, mine));
  return null;
}
let tree: unknown;
function Tree() {
  tree = useInspirationContext()!.tree;
  return null;
}
const ui = (over: Partial<ScentChoiceState> = {}, locale: 'en' | 'nl' = 'en') => {
  const state = { chosen: CHOSEN, locked: false as const, failed: false, ...over };
  const mine = actions();
  const view = render(
    <ScentChoiceProvider initial={state}>
      <ScentIdeas L={locale === 'nl' ? (dict.nl as Record<string, string>) : L} locale={locale} />
      <Lab state={state} act={mine} />
    </ScentChoiceProvider>,
  );
  return { ...view, mine };
};

describe('ScentIdeas', () => {
  test('the photos per layer, and one button to choose', async () => {
    const user = userEvent.setup();
    const { mine } = ui();
    await user.click(screen.getByRole('button', { name: l.lChoose }));
    expect(mine.open).toHaveBeenLastCalledWith(undefined);
    const base = screen.getByRole('region', { name: L.noteBase });
    expect(base).toHaveTextContent(l.lNothing);
    await user.click(within(base).getByRole('button', { name: 'Add to Base' }));
    expect(mine.open).toHaveBeenLastCalledWith('base');
    expect(screen.getByRole('region', { name: L.noteHeart })).toHaveTextContent(`Cherry${l.lNotYoursShort}`);
    expect(screen.getByRole('region', { name: l.lOther })).toHaveTextContent('DPG');
    expect(screen.getByRole('link', { name: 'Add Cherry to your collection' })).toHaveAttribute('href', '/new/cherry');
    await user.click(screen.getByRole('button', { name: 'Bergamot, move or remove' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to Base' }));
    expect(mine.move).toHaveBeenLastCalledWith('r1', 'base');
    await user.click(screen.getByRole('button', { name: 'Cherry, move or remove' }));
    await user.click(await screen.findByRole('menuitem', { name: l.lRemove }));
    expect(mine.remove).toHaveBeenLastCalledWith('w:1');
    const tab = vi.fn();
    window.addEventListener('scentlab:atelier-tab', tab);
    await user.click(screen.getByRole('button', { name: l.lSetAmounts }));
    expect(tab.mock.calls[0][0].detail).toBe('lab');
    window.removeEventListener('scentlab:atelier-tab', tab);
  });

  test('dragging a photo to another layer', async () => {
    const { mine } = ui();
    for (const zone of document.querySelectorAll<HTMLElement>('[data-zone]')) zone.getBoundingClientRect = () => new DOMRect(zone.dataset.zone === 'base' ? 0 : 900, 200, 100, 100);
    const photo = screen.getByRole('button', { name: 'Bergamot, move or remove' });
    fireEvent.pointerDown(photo, { button: 0, clientX: 10, clientY: 100, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 250 });
    fireEvent.pointerUp(window);
    expect(mine.move).toHaveBeenCalledWith('r1', 'base');
    /* De klik na het loslaten wordt even tegengehouden; wacht tot dat voorbij is. */
    await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
  });

  test('a fixed version only shows, with the way on; the reason differs', async () => {
    const { mine, unmount } = ui({ locked: 'batch' });
    expect(screen.getByRole('status')).toHaveTextContent(l.lLockedBatch);
    expect(screen.queryByRole('button', { name: l.lChoose })).toBeNull();
    expect(screen.queryByRole('button', { name: /move or remove/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: l.lContinue }));
    expect(mine.continueInNewVersion).toHaveBeenCalled();
    unmount();
    ui({ locked: 'approved', chosen: [scent()] });
    expect(screen.getByRole('status')).toHaveTextContent(l.lLockedDone);
    expect(screen.queryByRole('link')).toBeNull();
  });

  test('a failed save stays in view with another try', async () => {
    const { mine } = ui({ failed: true, chosen: [] }, 'nl');
    expect(screen.getByRole('alert')).toHaveTextContent('Niet bewaard.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probeer opnieuw' }));
    expect(mine.retry).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Geef de hoeveelheden' })).toBeNull();
  });

  test('Lumen reads the same list', () => {
    render(
      <InspirationProvider formulaId="f" formulaName="F" initialBrief="" initialTree={[]} initialBoard={{ notes: [] }} aiEnabled locale="en">
        <ScentChoiceProvider initial={{ chosen: CHOSEN, locked: false, failed: false }}>
          <ScentIdeas L={L} locale="en" />
          <Tree />
        </ScentChoiceProvider>
      </InspirationProvider>,
    );
    expect(tree).toEqual([{ id: 'r1', name: 'Bergamot', position: 'top', family: 'citrus' }, { id: 'w:1', name: 'Cherry', position: 'heart', family: null }]);
  });
});

describe('ScentChoiceProvider', () => {
  test('before the lab is there nothing breaks; only a real change draws again', () => {
    let seen: ReturnType<typeof useScentChoice> = null;
    let draws = 0;
    const Probe = () => {
      seen = useScentChoice();
      draws += 1;
      return null;
    };
    const state: ScentChoiceState = { chosen: CHOSEN, locked: false, failed: false };
    render(<ScentChoiceProvider initial={state}><Probe /></ScentChoiceProvider>);
    act(() => {
      seen!.actions.open('top');
      seen!.actions.move('a', 'top');
      seen!.actions.remove('a');
      seen!.actions.retry();
      seen!.actions.continueInNewVersion();
    });
    act(() => seen!.publish({ ...state }, actions()));
    expect(draws).toBe(1);
    act(() => seen!.publish({ ...state, locked: 'batch' }, actions()));
    act(() => seen!.publish({ ...state, locked: 'batch', failed: true }, actions()));
    act(() => seen!.publish({ chosen: [], locked: 'batch', failed: true }, actions()));
    expect(draws).toBe(4);
    expect(seen!.chosen).toEqual([]);
  });
});
