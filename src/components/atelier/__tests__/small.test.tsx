// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import type { IdeaBoardData } from '@/lib/formulas/ideaBoard';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({
  setFormulaStatus: vi.fn(async (_id: string, _s: string): Promise<{ ok: boolean }> => ({ ok: true })),
  saveBoard: vi.fn(async (_id: string, _b: unknown): Promise<{ ok: boolean }> => ({ ok: true })),
  saveIdeaBoard: vi.fn(async (_id: string, _s: unknown): Promise<{ ok: boolean }> => ({ ok: true })),
}));
vi.mock('@/app/actions/formulas', () => acts);

import { IdeaCloseButton, IdeaClosedBanner } from '@/components/atelier/IdeaCloseControl';
import { MenuButton } from '@/components/atelier/MenuButton';
import { InspirationProvider, useInspirationContext } from '@/components/atelier/InspirationContext';
import IdeaBoardSettings from '@/components/atelier/IdeaBoardSettings';
import IdeaJourney, { type JourneyAction } from '@/components/atelier/IdeaJourney';
import { AtelierTabContext } from '@/components/atelier/IdeaWorkspace';
import { DEFAULT_BOARD } from '@/lib/batches/calc';

const L = dict.en as Record<string, string>;
beforeEach(() => {
  nav.reset();
  window.localStorage.clear();
});

describe('IdeaCloseControl', () => {
  test('close an open idea, reopen a closed one, report failure; banner', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<IdeaCloseButton formulaId="f" status="testing" L={L} />);
    await user.click(screen.getByRole('button', { name: L.ideaCloseBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.bIdeaClosed, action: undefined, tone: 'ok' }));
    expect(acts.setFormulaStatus).toHaveBeenCalledWith('f', 'approved');
    expect(nav.router.refresh).toHaveBeenCalled();
    rerender(<IdeaCloseButton formulaId="f" status="archived" L={L} />);
    await user.click(screen.getByRole('button', { name: L.ideaReopenBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.bReopenIdea, action: undefined, tone: 'ok' }));
    expect(acts.setFormulaStatus).toHaveBeenLastCalledWith('f', 'testing');
    rerender(<IdeaCloseButton formulaId="f" status="approved" L={L} />);
    acts.setFormulaStatus.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.ideaReopenBtn }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));
    render(<IdeaClosedBanner L={L} />);
    expect(screen.getByRole('status')).toHaveTextContent(L.ideaClosedBanner);
  });
});

describe('MenuButton', () => {
  test('opens, moves with arrows, Home and End, selects, Escape and Tab close, outside click', async () => {
    const user = userEvent.setup();
    const pick = vi.fn();
    render(
      <>
        <MenuButton
          label="Actions"
          icon={<span>i</span>}
          align="end"
          size="md"
          items={[
            { key: 'a', label: 'Alpha', onSelect: () => pick('a') },
            { key: 'b', label: 'Beta', onSelect: () => pick('b'), disabled: true },
            { key: 'c', label: 'Gamma', onSelect: () => pick('c'), separator: true, title: 'third', icon: <span>g</span> },
          ]}
        />
        <button type="button">elsewhere</button>
      </>,
    );
    const trigger = screen.getByRole('button', { name: /Actions/ });
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.keyboard('{ArrowDown}');
    const menu = screen.getByRole('menu');
    expect(menu.className).toContain('right-0');
    expect(trigger).toHaveAttribute('aria-controls', menu.id);
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Gamma/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: /Gamma/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: /Gamma/ })).toHaveFocus();
    await user.keyboard('x');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    fireEvent.mouseDown(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /Gamma/ }));
    expect(pick).toHaveBeenCalledWith('c');
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.keyboard('{Tab}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'elsewhere' }));
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(trigger);
    await user.click(trigger);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('all items disabled: nothing to focus or move to; start alignment; disabled trigger', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MenuButton label="Menu" items={[{ key: 'a', label: 'Off', onSelect: () => {}, disabled: true }]} />);
    await user.click(screen.getByRole('button', { name: /Menu/ }));
    const menu = screen.getByRole('menu');
    expect(menu.className).toContain('left-0');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    fireEvent.keyDown(menu, { key: 'Home' });
    fireEvent.keyDown(menu, { key: 'End' });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    rerender(<MenuButton label="Menu" disabled items={[]} />);
    expect(screen.getByRole('button', { name: /Menu/ })).toBeDisabled();
  });
});

function Probe() {
  const ctx = useInspirationContext()!;
  return (
    <div>
      <span data-testid="status">{ctx.boardStatus}</span>
      <span data-testid="context">{ctx.boardContext.join('|')}</span>
      <span data-testid="brief">{ctx.brief}</span>
      <span data-testid="tree">{ctx.tree.length}</span>
      <span data-testid="name">{ctx.formulaName}</span>
      <span data-testid="ai">{String(ctx.aiEnabled)}</span>
      <button type="button" onClick={() => ctx.updateBoard((b) => ({ ...b, answers: { ...b.answers, goal: 'calm' } }))}>answer</button>
      <button type="button" onClick={() => ctx.flushBoard()}>flush</button>
      <button type="button" onClick={() => ctx.setBrief('new brief')}>brief</button>
      <button type="button" onClick={() => ctx.setTree([])}>tree</button>
    </div>
  );
}

describe('InspirationProvider', () => {
  test('debounced save, flush, failures, stale results and save on unmount', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const board = { notes: 'bad', answers: undefined, why: undefined } as unknown as IdeaBoardData;
      const { unmount } = render(
        <InspirationProvider formulaId="f" formulaName="Rain" initialBrief="b" initialTree={[{ id: '1' } as never]} initialBoard={board} aiEnabled locale="nl">
          <Probe />
        </InspirationProvider>,
      );
      const status = () => screen.getByTestId('status').textContent;
      expect(status()).toBe('idle');
      expect(screen.getByTestId('name')).toHaveTextContent('Rain');
      expect(screen.getByTestId('ai')).toHaveTextContent('true');
      fireEvent.click(screen.getByText('brief'));
      fireEvent.click(screen.getByText('tree'));
      expect(screen.getByTestId('brief')).toHaveTextContent('new brief');
      expect(screen.getByTestId('tree')).toHaveTextContent('0');

      fireEvent.click(screen.getByText('flush'));
      await act(async () => {});
      expect(acts.saveBoard).toHaveBeenCalledWith('f', { notes: [], answers: {}, why: {} });
      expect(status()).toBe('saved');

      fireEvent.click(screen.getByText('answer'));
      expect(status()).toBe('pending');
      fireEvent.click(screen.getByText('answer'));
      expect(screen.getByTestId('context').textContent).toContain('calm');
      await act(async () => vi.advanceTimersByTime(650));
      expect(acts.saveBoard).toHaveBeenCalledTimes(2);
      expect(status()).toBe('saved');

      acts.saveBoard.mockRejectedValueOnce(new Error('x'));
      fireEvent.click(screen.getByText('answer'));
      fireEvent.click(screen.getByText('flush'));
      await act(async () => {});
      expect(status()).toBe('error');

      let first: (v: { ok: boolean }) => void = () => {};
      acts.saveBoard.mockReturnValueOnce(new Promise((resolve) => (first = resolve))).mockResolvedValueOnce({ ok: false });
      fireEvent.click(screen.getByText('flush'));
      fireEvent.click(screen.getByText('flush'));
      await act(async () => {});
      expect(status()).toBe('error');
      await act(async () => first({ ok: true }));
      expect(status()).toBe('error');

      fireEvent.click(screen.getByText('answer'));
      unmount();
      expect(acts.saveBoard).toHaveBeenCalledTimes(6);
    } finally {
      vi.useRealTimers();
    }
  });

  test('unmount without a pending save writes nothing; default locale; null board', () => {
    const { unmount } = render(
      <InspirationProvider formulaId="f" formulaName="R" initialBrief="" initialTree={[]} initialBoard={null as unknown as IdeaBoardData} aiEnabled={false}>
        <Probe />
      </InspirationProvider>,
    );
    unmount();
    expect(acts.saveBoard).not.toHaveBeenCalled();
    render(
      <InspirationProvider formulaId="f" formulaName="R" initialBrief="" initialTree={[]} initialBoard={{ notes: [], answers: { goal: 'bright' } } as IdeaBoardData} aiEnabled={false}>
        <Probe />
      </InspirationProvider>,
    );
    expect(screen.getByTestId('context').textContent).toContain('bright');
  });
});

describe('IdeaBoardSettings', () => {
  test('rename, hide, reorder, save, failure, use account board; resync from new props', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<IdeaBoardSettings formulaId="f" initial={DEFAULT_BOARD} inherited={false} L={L} />);
    expect(screen.getByText(L.boardPerIdeaHelp)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: L.save });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: `${L.sBoardUp}: ${L.bsPlanned}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: `${L.sBoardDown}: ${L.bsFinished}` })).toBeDisabled();
    await user.type(screen.getByLabelText(L.bsPlanned), 'Idea');
    await user.click(screen.getAllByRole('checkbox')[1]);
    await user.click(screen.getByRole('button', { name: `${L.sBoardDown}: ${L.bsPlanned}` }));
    await user.click(screen.getByRole('button', { name: `${L.sBoardUp}: ${L.bsFinished}` }));
    acts.saveIdeaBoard.mockResolvedValueOnce({ ok: false });
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));
    const sent = acts.saveIdeaBoard.mock.calls[0][1] as { key: string; label?: string; hidden?: boolean }[];
    expect(sent[0]).toEqual({ key: 'weighed', hidden: true });
    expect(sent[1]).toEqual({ key: 'planned', label: 'Idea' });
    expect(sent.at(-2)!.key).toBe('finished');
    rerender(<IdeaBoardSettings formulaId="f" initial={[{ key: 'review' }] as never} inherited={false} L={L} />);
    expect(screen.getByLabelText(L.bsPlanned)).toHaveValue('Idea');
    await user.click(save);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.boardSaved, action: undefined, tone: 'ok' }));
    expect(nav.router.refresh).toHaveBeenCalled();
    expect(save).toBeDisabled();
    rerender(<IdeaBoardSettings formulaId="f" initial={[{ key: 'review', label: 'Smell' }] as never} inherited={false} L={L} />);
    expect(screen.getAllByRole('textbox')[0]).toHaveValue('Smell');
    await user.click(screen.getByRole('button', { name: L.boardUseAccount }));
    await waitFor(() => expect(acts.saveIdeaBoard).toHaveBeenLastCalledWith('f', null));
  });

  test('inherited board: no account button', () => {
    render(<IdeaBoardSettings formulaId="f" initial={DEFAULT_BOARD} inherited L={L} />);
    expect(screen.getByText(L.boardInherited)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: L.boardUseAccount })).toBeNull();
  });
});

const steps = [
  { id: 's1', label: 'Idea', done: true },
  { id: 's2', label: 'Lab', done: false },
  { id: 's3', label: 'Batch', done: false },
];
const journey = (action: JourneyAction, over: Partial<React.ComponentProps<typeof IdeaJourney>> = {}) => (
  <IdeaJourney formulaId="f" steps={steps} next={{ text: 'Next up', cta: 'Go', action }} nl={false} errorLabel="Failed" {...over} />
);

describe('IdeaJourney', () => {
  test('tab, batch and round actions dispatch events; tab you are on hides the button', async () => {
    const user = userEvent.setup();
    const events: string[] = [];
    const onTab = (e: Event) => events.push(`tab:${(e as CustomEvent).detail}`);
    const onBatch = () => events.push('batch');
    const onRound = () => events.push('round');
    window.addEventListener('scentlab:atelier-tab', onTab);
    window.addEventListener('scentlab:open-batch', onBatch);
    window.addEventListener('scentlab:open-round', onRound);
    try {
      const { rerender } = render(journey({ kind: 'tab', tab: 'iterations' }));
      expect(screen.getByRole('region', { name: 'Progress of this idea' })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Next up');
      await user.click(screen.getByRole('button', { name: 'Go' }));
      rerender(journey({ kind: 'batch' }));
      await user.click(screen.getByRole('button', { name: 'Go' }));
      rerender(journey({ kind: 'round' }));
      await user.click(screen.getByRole('button', { name: 'Go' }));
      expect(events).toEqual(['tab:iterations', 'tab:lab', 'batch', 'tab:lab', 'round']);
      rerender(<AtelierTabContext.Provider value="lab">{journey({ kind: 'tab', tab: 'lab' })}</AtelierTabContext.Provider>);
      expect(screen.queryByRole('button', { name: 'Go' })).toBeNull();
      rerender(journey({ kind: 'none' }));
      expect(screen.queryByRole('button', { name: 'Go' })).toBeNull();
      /* Een leeg lab heeft zijn eigen hoofdknop: daar staat ook geen knop naar een ander tabblad. */
      const quiet = <IdeaJourney formulaId="f" steps={steps} next={{ text: 'Notes', cta: 'Go', action: { kind: 'tab', tab: 'inspiration' } }} nl={false} errorLabel="x" quietOn="lab" />;
      rerender(<AtelierTabContext.Provider value="lab">{quiet}</AtelierTabContext.Provider>);
      expect(screen.queryByRole('button', { name: 'Go' })).toBeNull();
      rerender(<AtelierTabContext.Provider value="iterations">{quiet}</AtelierTabContext.Provider>);
      expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument();
      rerender(<IdeaJourney formulaId="f" steps={steps} next={{ text: 'No cta', action: { kind: 'batch' } }} nl errorLabel="x" />);
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.getByRole('region', { name: 'Voortgang van dit idee' })).toBeInTheDocument();
      rerender(journey({ kind: 'href', href: '/app/batches' }));
      expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/app/batches');
    } finally {
      window.removeEventListener('scentlab:atelier-tab', onTab);
      window.removeEventListener('scentlab:open-batch', onBatch);
      window.removeEventListener('scentlab:open-round', onRound);
    }
  });

  test('in the lab it is one line, and making a batch is left to the lab itself', () => {
    const inLab = (ui: React.ReactNode) => <AtelierTabContext.Provider value="lab">{ui}</AtelierTabContext.Provider>;
    const { rerender } = render(inLab(journey({ kind: 'batch' })));
    expect(screen.getByRole('region', { name: 'Progress of this idea' })).toHaveTextContent('Step 2 of 3: LabNext up');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(inLab(journey({ kind: 'href', href: '/app/batches' }, { nl: true })));
    expect(screen.getByRole('region', { name: 'Voortgang van dit idee' })).toHaveTextContent('Stap 2 van 3: Lab');
    expect(screen.getByRole('link', { name: 'Go' })).toBeInTheDocument();
    rerender(inLab(journey({ kind: 'none' }, { celebrate: false, steps: steps.map((s) => ({ ...s, done: true })) })));
    expect(screen.getByRole('region')).toHaveTextContent(/^Next up$/);
  });

  test('finish: busy, failure toast, success refresh; finished text is bold', async () => {
    const user = userEvent.setup();
    const done = steps.map((s) => ({ ...s, done: true }));
    render(journey({ kind: 'finish' }, { steps: done }));
    expect(screen.getByText('Next up').className).toContain('font-medium');
    let finish: (v: { ok: boolean }) => void = () => {};
    acts.setFormulaStatus.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled();
    await act(async () => finish({ ok: false }));
    expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Failed', tone: 'bad' });
    await user.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
  });

  test('celebrates a newly reached step once, remembers progress per idea, can be turned off', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { rerender, unmount } = render(journey({ kind: 'none' }));
      expect(window.localStorage.getItem('scentlab:journey:f')).toBe('1');
      const two = [steps[0], { ...steps[1], done: true }, steps[2]];
      rerender(journey({ kind: 'none' }, { steps: two }));
      expect(screen.getByRole('status')).toHaveTextContent('Step reached: Lab');
      act(() => vi.advanceTimersByTime(4200));
      expect(screen.getByRole('status')).toHaveTextContent('Next up');
      unmount();

      const nl = render(journey({ kind: 'none' }, { steps: two, nl: true }));
      expect(screen.getByRole('status')).toHaveTextContent('Next up');
      nl.rerender(journey({ kind: 'none' }, { steps: two.map((s) => ({ ...s, done: true })), nl: true }));
      expect(screen.getByRole('status')).toHaveTextContent('Stap gehaald: Batch');
      nl.unmount();

      window.localStorage.setItem('scentlab:journey:g', '0');
      render(journey({ kind: 'none' }, { formulaId: 'g', celebrate: false }));
      expect(screen.getByRole('status')).toHaveTextContent('Next up');
      expect(window.localStorage.getItem('scentlab:journey:g')).toBe('1');
    } finally {
      vi.useRealTimers();
    }
  });
});
