// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useContext } from 'react';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const confirm = vi.hoisted(() => ({ confirmAction: vi.fn(async (_o: unknown) => true) }));
vi.mock('@/components/ui/Confirm', async (orig) => ({ ...(await orig<object>()), confirmAction: confirm.confirmAction }));
const acts = vi.hoisted(() => ({ setFormulaStatus: vi.fn(async (_id: string, _s: string): Promise<{ ok: boolean }> => ({ ok: true })) }));
vi.mock('@/app/actions/formulas', () => acts);

import IdeaWorkspace, { AtelierTabButton, AtelierTabContext } from '@/components/atelier/IdeaWorkspace';

beforeEach(() => {
  nav.reset();
  window.history.replaceState(null, '', '/app/atelier/f');
});

const labels = { finish: 'Finish idea', finishDone: 'Finished', more: 'More', trialNeedsTwo: 'Needs two lines', finishTitle: 'Finish?', finishBody: 'Sure?', finishConfirm: 'Yes', cancel: 'No', error: 'Failed' };
const tabs = [
  { key: 'inspiration' as const, label: 'Inspiration' },
  { key: 'lab' as const, label: 'Lab' },
  { key: 'iterations' as const, label: 'Iterations' },
  { key: 'settings' as const, label: 'Settings' },
];
function Current() {
  return <span data-testid="ctx">{useContext(AtelierTabContext)}</span>;
}
const ws = (over: Partial<React.ComponentProps<typeof IdeaWorkspace>> = {}) => (
  <IdeaWorkspace
    formulaId="f"
    formulaName="Rain"
    formulaCode="F-1"
    versionNumber={2}
    initialTab="inspiration"
    sub="Draft"
    navLabel="Idea tabs"
    backLabel="All ideas"
    batchNewLabel="New batch"
    roundLabel="Compare"
    tabs={tabs}
    closeButton={<button type="button">Reopen</button>}
    lines={3}
    finishMode="direct"
    finishNeedsConfirm={false}
    labels={labels}
    closedBanner={<p>Closed banner</p>}
    journey={<p>Journey</p>}
    inspirationPanel={<Current />}
    labPanel={<p>Lab panel</p>}
    iterationsPanel={<p>Iterations panel</p>}
    settingsPanel={<AtelierTabButton targetTab="lab">Go to lab</AtelierTabButton>}
    {...over}
  />
);
const panel = (text: string) => screen.getByText(text).closest('[role=tabpanel]')!;

describe('IdeaWorkspace', () => {
  test('tabs switch and sync the URL; events, popstate and new initial tab', async () => {
    const user = userEvent.setup();
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { rerender } = render(ws());
    expect(screen.getByRole('heading', { name: /Rain\s*F-1/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All ideas' })).toHaveAttribute('href', '/app/atelier');
    expect(screen.getByText('Journey')).toBeInTheDocument();
    expect(screen.getByTestId('ctx')).toHaveTextContent('inspiration');
    await user.click(screen.getByRole('tab', { name: 'Iterations' }));
    expect(window.location.search).toBe('?tab=iterations&v=2');
    expect(panel('Iterations panel')).not.toHaveAttribute('hidden');
    await user.click(screen.getByRole('tab', { name: 'Iterations' }));
    expect(screen.getByRole('tab', { name: 'Iterations' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Go to lab' }));
    expect(panel('Lab panel')).not.toHaveAttribute('hidden');
    expect(scroll).toHaveBeenCalled();
    act(() => window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'bogus' })));
    expect(screen.getByRole('tab', { name: 'Inspiration' })).toHaveAttribute('aria-selected', 'true');

    window.history.replaceState(null, '', '/app/atelier/f?tab=settings');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    window.history.replaceState(null, '', '/app/atelier/f');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('tab', { name: 'Inspiration' })).toHaveAttribute('aria-selected', 'true');

    rerender(ws({ initialTab: 'iterations' }));
    expect(screen.getByRole('tab', { name: 'Iterations' })).toHaveAttribute('aria-selected', 'true');
    rerender(ws({ initialTab: 'iterations', sub: 'changed' }));
    expect(screen.getByRole('tab', { name: 'Iterations' })).toHaveAttribute('aria-selected', 'true');
  });

  test('batch and round buttons jump to the lab and open the dialog', async () => {
    const user = userEvent.setup();
    const events: string[] = [];
    const add = (name: string) => {
      const fn = () => events.push(name);
      window.addEventListener(name, fn);
      return () => window.removeEventListener(name, fn);
    };
    const off = [add('scentlab:open-batch'), add('scentlab:open-round')];
    try {
      render(ws());
      await user.click(screen.getByRole('button', { name: 'New batch' }));
      expect(screen.getByRole('tab', { name: 'Lab' })).toHaveAttribute('aria-selected', 'true');
      await user.click(screen.getByRole('button', { name: 'New batch' }));
      await user.click(screen.getByRole('button', { name: 'Compare' }));
      await user.click(screen.getByRole('tab', { name: 'Inspiration' }));
      await user.click(screen.getByRole('button', { name: 'Compare' }));
      expect(screen.getByRole('tab', { name: 'Lab' })).toHaveAttribute('aria-selected', 'true');
      expect(events).toEqual(['scentlab:open-batch', 'scentlab:open-batch', 'scentlab:open-round', 'scentlab:open-round']);
    } finally {
      off.forEach((fn) => fn());
    }
  });

  test('finish directly: confirm when needed, cancel, failure, success', async () => {
    const user = userEvent.setup();
    const { rerender } = render(ws({ finishNeedsConfirm: true }));
    confirm.confirmAction.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Finish idea' }));
    expect(confirm.confirmAction).toHaveBeenCalledWith({ title: 'Finish?', body: 'Sure?', confirmLabel: 'Yes', cancelLabel: 'No' });
    expect(acts.setFormulaStatus).not.toHaveBeenCalled();
    let done: (v: { ok: boolean }) => void = () => {};
    acts.setFormulaStatus.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
    await user.click(screen.getByRole('button', { name: 'Finish idea' }));
    expect(screen.getByRole('button', { name: 'Finish idea' })).toBeDisabled();
    await act(async () => done({ ok: false }));
    expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Failed', tone: 'bad' });
    rerender(ws());
    await user.click(screen.getByRole('button', { name: 'Finish idea' }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Finished', tone: 'ok' }));
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('finish from the More menu; trial needs two lines; closed and empty states', async () => {
    const user = userEvent.setup();
    const { rerender } = render(ws({ finishMode: 'more', lines: 1 }));
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-describedby', 'trial-help');
    expect(screen.getByText('Needs two lines')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Finish idea…' }));
    await waitFor(() => expect(acts.setFormulaStatus).toHaveBeenCalledWith('f', 'approved'));

    rerender(ws({ closed: true, roundLabel: undefined, journey: undefined, closedBanner: undefined }));
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finish idea' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compare' })).toBeNull();
    expect(screen.queryByText('Journey')).toBeNull();
    rerender(ws({ lines: 0 }));
    expect(screen.queryByRole('button', { name: 'New batch' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Finish idea' })).toBeNull();
    rerender(ws({ finishMode: 'hidden' }));
    expect(screen.queryByRole('button', { name: 'Finish idea' })).toBeNull();
    expect(screen.queryByRole('button', { name: /More/ })).toBeNull();
  });

  test('in the lab the header is one row, with one button for the rest on a phone', async () => {
    const user = userEvent.setup();
    const opened = vi.fn();
    window.addEventListener('scentlab:open-round', opened);
    const { rerender } = render(ws({ initialTab: 'lab', finishMode: 'more', lines: 1 }));
    expect(screen.getByRole('link', { name: 'All ideas' })).toHaveAttribute('href', '/app/atelier');
    const phone = () => screen.getAllByRole('button', { name: 'More' })[0];
    await user.click(phone());
    expect(screen.getByRole('menuitem', { name: /Compare\s*Needs two lines/ })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Finish idea…' }));
    await waitFor(() => expect(acts.setFormulaStatus).toHaveBeenCalledWith('f', 'approved'));
    rerender(ws({ initialTab: 'lab', finishMode: 'hidden' }));
    await user.click(phone());
    await user.click(screen.getByRole('menuitem', { name: 'Compare' }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener('scentlab:open-round', opened);
    rerender(ws({ initialTab: 'lab', closed: true, roundLabel: undefined }));
    expect(screen.getAllByRole('button', { name: 'Reopen' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  });
});
