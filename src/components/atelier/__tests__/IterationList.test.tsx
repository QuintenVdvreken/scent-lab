// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Move = { ok: boolean; reason?: string; filled?: number };
const acts = vi.hoisted(() => ({ moveBatch: vi.fn(async (_id: string, _to: string): Promise<Move> => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);

import IterationList from '@/components/atelier/IterationList';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
beforeEach(() => nav.reset());

const item = (id: string, over: Record<string, unknown> = {}) => ({ id, number: `B-${id}`, name: 'Rain', version: 2, status: 'planned', label: null, target: 50, done: 2, total: 4, createdAt: '2026-12-01', ...over });
const evaluations = [
  { timepoint_min: 30, intensity: 3, notes: 'fresh', created_at: '' },
  { timepoint_min: 1440, intensity: null, notes: null, created_at: '' },
  { timepoint_min: 2880, intensity: 5, notes: 'deep', created_at: '' },
];
const stages = (li: HTMLElement) => within(li).getAllByRole('button').filter((b) => b.title);

describe('IterationList', () => {
  test('rows, stage bar, moves (ok, filled, locked, error, same stage) and evaluations (English)', async () => {
    const user = userEvent.setup();
    render(
      <IterationList
        items={[item('1'), item('2', { status: 'released', label: { finished_at: '2026-12-02' }, version: undefined, createdAt: undefined, target: null, total: 0 }), item('3', { status: 'rejected' })]}
        evaluations={evaluations}
        L={L}
        loc="en-GB"
        nl={false}
      />,
    );
    expect(screen.getByRole('heading', { name: /^Batches of this idea\s*3$/ })).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem').filter((li) => li.className.includes('animate-enter'));
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByRole('link', { name: `${L.version} 2` })).toHaveAttribute('href', '/app/batches/1');
    expect(rows[0]).toHaveTextContent('1 Dec, 50 g');
    expect(rows[0]).toHaveTextContent(L.progress.replace('{n}', '2').replace('{m}', '4'));
    expect(rows[0]).toHaveTextContent('stage 1 of 6');
    expect(stages(rows[0])[0]).toHaveAttribute('aria-current', 'step');
    expect(within(rows[1]).getByRole('link', { name: `${L.version} 1` })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('stage 6 of 6');
    expect(stages(rows[1])[5]).not.toHaveAttribute('aria-current');
    expect(rows[1]).not.toHaveTextContent('weighed');

    await user.click(stages(rows[0])[0]);
    expect(acts.moveBatch).not.toHaveBeenCalled();
    let finish: (v: Move) => void = () => {};
    acts.moveBatch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(stages(rows[0])[2]);
    expect(stages(rows[0])[3]).toBeDisabled();
    expect(rows[0].className).toContain('opacity-60');
    finish({ ok: true, filled: 3 });
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.moveFilled.replace('{n}', '3'), action: undefined, tone: 'ok' }));
    expect(acts.moveBatch).toHaveBeenCalledWith('1', 'bottled');
    expect(stages(rows[0])[2]).toHaveAttribute('aria-current', 'step');
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    await user.click(stages(rows[0])[5]);
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalledTimes(2));
    expect(stages(rows[0])[5]).not.toHaveAttribute('aria-current');
    acts.moveBatch.mockResolvedValueOnce({ ok: false, reason: 'locked' }).mockResolvedValueOnce({ ok: false, reason: 'db' });
    await user.click(stages(rows[2])[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.moveLocked, action: undefined, tone: 'ok' }));
    await user.click(stages(rows[2])[1]);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));

    const evalList = screen.getByRole('heading', { name: L.evalTitle }).closest('section')!;
    const evals = within(evalList).getAllByRole('listitem');
    expect(evals[0]).toHaveTextContent(`0.5 ${L.hours}fresh`);
    expect(within(evals[0]).getByRole('img', { name: '3/5' })).toBeInTheDocument();
    expect(evals[1]).toHaveTextContent(`1 ${L.day}`);
    expect(within(evals[1]).queryByRole('img')).toBeNull();
    expect(evals[2]).toHaveTextContent(`2 ${L.days}deep`);
  });

  test('custom board: own labels, hidden stages count as the previous visible one; props resync', () => {
    const board = [
      { key: 'planned' as const, hidden: true },
      { key: 'weighed' as const, label: 'Scale' },
      { key: 'bottled' as const, hidden: true },
      { key: 'review' as const },
    ];
    const { rerender } = render(<IterationList items={[item('1'), item('2', { status: 'bottled' }), item('3', { status: 'maturing' })]} evaluations={[]} board={board} L={L} loc="en" nl={false} />);
    const rows = () => screen.getAllByRole('listitem').filter((li) => li.className.includes('animate-enter'));
    expect(stages(rows()[0]).map((b) => b.title)).toEqual(['Scale', L.bsReview]);
    expect(stages(rows()[0])[0]).toHaveAttribute('aria-current', 'step');
    expect(stages(rows()[1])[0]).toHaveAttribute('aria-current', 'step');
    expect(stages(rows()[2])[0]).toHaveAttribute('aria-current', 'step');
    rerender(<IterationList items={[item('1', { status: 'released' })]} evaluations={[]} board={board} L={L} loc="en" nl={false} />);
    expect(rows()).toHaveLength(1);
    expect(stages(rows()[0])[1]).toHaveAttribute('aria-current', 'step');
    rerender(<IterationList items={[item('1')]} evaluations={[]} board={[{ key: 'planned', hidden: true }]} L={L} loc="en" nl={false} />);
    expect(stages(rows()[0]).map((b) => b.title)).toEqual([L.bsPlanned]);
  });

  test('empty states start a batch; Dutch', async () => {
    const user = userEvent.setup();
    const events: string[] = [];
    const tab = (e: Event) => events.push(String((e as CustomEvent).detail));
    const open = () => events.push('open');
    window.addEventListener('scentlab:atelier-tab', tab);
    window.addEventListener('scentlab:open-batch', open);
    try {
      render(<IterationList items={[]} evaluations={[]} board={[]} L={N} loc="nl-BE" nl />);
      expect(screen.getByRole('heading', { name: 'Batches van dit idee' })).toBeInTheDocument();
      expect(screen.getByText('Nog geen batch voor dit idee')).toBeInTheDocument();
      expect(screen.getByText(/Nog geen beoordelingen/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: N.newBatch }));
      expect(events).toEqual(['lab', 'open']);
    } finally {
      window.removeEventListener('scentlab:atelier-tab', tab);
      window.removeEventListener('scentlab:open-batch', open);
    }
  });

  test('English empty state', () => {
    render(<IterationList items={[]} evaluations={[]} L={L} loc="en" nl={false} />);
    expect(screen.getByText('No batch for this idea yet')).toBeInTheDocument();
    expect(screen.getByText(/Make a batch of your formula/)).toBeInTheDocument();
  });

  test('Dutch row text', () => {
    render(<IterationList items={[item('1')]} evaluations={[{ timepoint_min: 90, intensity: 1, notes: null, created_at: '' }]} L={N} loc="nl-BE" nl />);
    expect(screen.getByText(/fase 1 van 6/)).toBeInTheDocument();
    expect(screen.getByText(`1,5 ${N.hours}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alle batches' })).toBeInTheDocument();
  });
});
