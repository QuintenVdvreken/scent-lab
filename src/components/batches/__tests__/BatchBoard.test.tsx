// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ moveBatch: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; reason?: string; filled?: number }> => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));

import BatchBoard, { type BoardItem } from '@/components/batches/BatchBoard';

const L = {
  bsPlanned: 'Planned',
  bsWeighed: 'Weighed',
  bsBottled: 'Bottled',
  bsMacerating: 'Macerating',
  bsReview: 'Review',
  bsFinished: 'Finished',
  moveLocked: 'Locked',
  errSave: 'Could not save',
  moveFilled: 'Filled {n} lines',
  version: 'Version',
  moveTo: 'Move',
  boardDropHere: 'Drop here',
  hWeighLines: 'Weigh · {n} lines',
  hResumeLine: 'Resume · line {n} of {total}',
  bWeighN: '{done}/{total} weighed',
  hDayOf: 'Day {n} of {total}',
  fLogSmell: 'Log smell',
};
const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ITEMS: BoardItem[] = [
  { id: 'p0', number: 'B-1', name: 'Rain', version: 2, status: 'planned', target: 50, done: 0, total: 3 },
  { id: 'p1', number: 'B-2', name: 'Sun', status: 'planned', target: null, done: 1, total: 3, next: 2 },
  { id: 'w', number: 'B-3', name: 'Snow', status: 'weighed', target: 20, done: 3, total: 3 },
  { id: 'm1', number: 'B-4', name: 'Moss', status: 'maturing', target: null, done: 0, total: 0, maturationUntil: day(1) },
  { id: 'm2', number: 'B-5', name: 'Oak', status: 'maturing', target: null, done: 0, total: 0, maturationUntil: day(5) },
  { id: 'm3', number: 'B-6', name: 'Fern', status: 'maturing', target: null, done: 0, total: 0, maturationUntil: day(-1) },
  { id: 'f', number: 'B-7', name: 'Done', status: 'released', label: { finished_at: '2026-01-01' }, target: null, done: 0, total: 0 },
  { id: 'x', number: 'B-8', name: 'Odd', status: 'rejected', target: null, done: 0, total: 0 },
];
const col = (name: string) => screen.getByRole('region', { name });
const card = (name: string) => screen.getByRole('link', { name }).closest('article') as HTMLElement;

const dataTransfer = () => {
  const store: Record<string, string> = {};
  return { setData: (k: string, v: string) => void (store[k] = v), getData: (k: string) => store[k] ?? '', effectAllowed: '' };
};

beforeEach(() => nav.reset());

describe('BatchBoard', () => {
  test('columns with counts, progress, weights, next steps and maturing days', () => {
    render(<BatchBoard items={ITEMS} L={L} loc="en" />);
    expect(within(col('Planned')).getByText('3')).toBeInTheDocument(); // p0, p1 and the rejected one
    expect(within(card('Rain')).getByRole('link', { name: 'Weigh · 3 lines' })).toHaveAttribute('href', '/app/batches/p0');
    expect(within(card('Rain')).getByText('v2')).toBeInTheDocument();
    expect(within(card('Rain')).getByText('50 g')).toBeInTheDocument();
    expect(within(card('Sun')).getByRole('link', { name: 'Resume · line 2 of 3' })).toBeInTheDocument();
    expect(within(card('Snow')).getByText('3/3')).toBeInTheDocument();
    expect(within(card('Snow')).getByRole('button', { name: 'Bottle' })).toBeInTheDocument();
    expect(within(card('Moss')).getByText('Matures 1 more day')).toBeInTheDocument();
    expect(within(card('Oak')).getByText('Matures 5 more days')).toBeInTheDocument();
    expect(within(card('Fern')).queryByText(/Matures/)).not.toBeInTheDocument();
    expect(within(card('Fern')).getByRole('button', { name: 'Evaluate' })).toBeInTheDocument();
    expect(within(card('Done')).queryByRole('button', { name: /Back|Finish/ })).not.toBeInTheDocument();
    expect(within(col('Bottled')).getByText('Drop here')).toBeInTheDocument();
  });

  test('maturing cards say Day n of N like the batch page, offer Log smell only when due and no early move (B6)', () => {
    const items: BoardItem[] = [
      { id: 'd1', number: 'B-9', name: 'Due', status: 'maturing', target: null, done: 0, total: 0, maturationUntil: day(9), dayOf: { n: 5, total: 14 }, smellDue: 5 },
      { id: 'd2', number: 'B-10', name: 'Quiet', status: 'maturing', target: null, done: 0, total: 0, maturationUntil: day(9), dayOf: { n: 4, total: 14 }, smellDue: null },
      { id: 'd3', number: 'B-11', name: 'Some', status: 'planned', target: null, done: 3, total: 4, next: null },
    ];
    render(<BatchBoard items={items} L={L} loc="en" />);
    expect(within(card('Due')).getByText('Day 5 of 14')).toBeInTheDocument();
    expect(within(card('Due')).getByRole('link', { name: 'Log smell' })).toHaveAttribute('href', '/app/batches/d1#log-smell');
    expect(within(card('Due')).queryByRole('button', { name: 'Evaluate' })).not.toBeInTheDocument();
    expect(within(card('Quiet')).getByText('Day 4 of 14')).toBeInTheDocument();
    expect(within(card('Quiet')).queryByRole('link', { name: 'Log smell' })).not.toBeInTheDocument();
    expect(within(card('Some')).getByRole('link', { name: '3/4 weighed' })).toBeInTheDocument();
  });

  test('the next-step button moves a card; locked, failed and filled answers', async () => {
    const user = userEvent.setup();
    render(<BatchBoard items={ITEMS} L={L} loc="en" />);
    let release: (v: { ok: boolean; filled?: number }) => void = () => {};
    acts.moveBatch.mockReturnValueOnce(new Promise((r) => (release = r)));
    await user.click(within(card('Snow')).getByRole('button', { name: 'Bottle' }));
    expect(card('Snow')).toHaveClass('opacity-50');
    expect(within(card('Snow')).getByRole('button', { name: 'Bottle' })).toBeDisabled();
    await act(async () => release({ ok: true, filled: 2 }));
    expect(acts.moveBatch).toHaveBeenCalledWith('w', 'bottled');
    expect(within(col('Bottled')).getByRole('link', { name: 'Snow' })).toBeInTheDocument();
    expect(toast.flash).toHaveBeenCalledWith('Filled 2 lines');
    expect(nav.router.refresh).toHaveBeenCalled();
    acts.moveBatch.mockResolvedValueOnce({ ok: false, reason: 'locked' });
    await user.click(within(card('Fern')).getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Locked'));
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(within(card('Fern')).getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Could not save'));
    expect(within(col('Macerating')).getByRole('link', { name: 'Fern' })).toBeInTheDocument();
    // to finished sets the finished date
    await user.click(within(card('Fern')).getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(within(col('Review')).getByRole('link', { name: 'Fern' })).toBeInTheDocument());
    await user.click(within(card('Fern')).getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(within(col('Finished')).getByRole('link', { name: 'Fern' })).toBeInTheDocument());
  });

  test('the stage menu: pick a stage, the current one does nothing; Escape and outside clicks close it', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <p>outside</p>
        <BatchBoard items={ITEMS} L={{ ...L, moveFilled: undefined as unknown as string }} loc="en" />
      </div>,
    );
    const trigger = screen.getByRole('button', { name: 'Move B-3' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'Weighed' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('a');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(trigger);
    await user.click(screen.getByText('outside'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(trigger);
    await user.click(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await user.click(trigger);
    await user.click(screen.getByRole('menuitemradio', { name: 'Weighed' }));
    expect(acts.moveBatch).not.toHaveBeenCalled();
    await user.click(trigger);
    acts.moveBatch.mockResolvedValueOnce({ ok: true, filled: 1 });
    await user.click(screen.getByRole('menuitemradio', { name: 'Planned' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('w', 'planned'));
    expect(toast.flash).toHaveBeenCalledWith('');
  });

  test('drag and drop between columns; drag over and leave highlight', () => {
    render(<BatchBoard items={ITEMS} L={L} loc="en" />);
    const dt = dataTransfer();
    fireEvent.dragStart(card('Snow'), { dataTransfer: dt });
    expect(dt.effectAllowed).toBe('move');
    const bottled = col('Bottled');
    fireEvent.dragOver(bottled);
    expect(bottled).toHaveClass('border-accent');
    fireEvent.dragLeave(col('Review'));
    expect(bottled).toHaveClass('border-accent');
    fireEvent.dragLeave(bottled);
    expect(bottled).not.toHaveClass('border-accent');
    fireEvent.drop(bottled, { dataTransfer: dt });
    expect(acts.moveBatch).toHaveBeenCalledWith('w', 'bottled');
    // an empty drag or an unknown card does nothing
    fireEvent.drop(bottled, { dataTransfer: dataTransfer() });
    const unknown = dataTransfer();
    unknown.setData('text/plain', 'nope');
    const ev = createEvent.drop(bottled, { dataTransfer: unknown });
    fireEvent(bottled, ev);
    expect(acts.moveBatch).toHaveBeenCalledTimes(1);
  });

  test('a custom board: own labels, hidden stages fold into the previous column, idea cards, Dutch', async () => {
    const user = userEvent.setup();
    const board = [
      { key: 'planned' as const, label: 'Plan' },
      { key: 'weighed' as const, hidden: true },
      { key: 'bottled' as const },
      { key: 'review' as const, label: 'Taste' },
      { key: 'finished' as const, hidden: true },
    ];
    const { rerender } = render(<BatchBoard items={ITEMS} L={L} loc="nl-BE" board={board} variant="idea" />);
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Plan', 'Bottled', 'Taste']);
    const plan = col('Plan');
    // the weighed card sits under Plan with a pill naming its stage
    const snow = within(plan).getAllByRole('article').find((a) => a.textContent?.includes('B-3'))!;
    expect(within(snow).getByText('Weighed')).toBeInTheDocument();
    expect(within(snow).getByRole('link', { name: 'Version 1' })).toBeInTheDocument();
    expect(within(snow).queryByText(/^v\d/)).not.toBeInTheDocument();
    expect(within(snow).getByText('20 g')).toBeInTheDocument();
    expect(within(snow).getByRole('button', { name: 'Afvullen' })).toBeInTheDocument();
    // maturing is not on the board: its card lands in the first column, labelled by the dictionary
    const moss = within(plan).getAllByRole('article').find((a) => a.textContent?.includes('B-4'))!;
    expect(within(moss).getByText('Macerating')).toBeInTheDocument();
    expect(within(moss).getByText('Rijpt nog 1 dag')).toBeInTheDocument();
    expect(within(moss).queryByRole('button', { name: 'Naar Taste' })).not.toBeInTheDocument(); // no early move while maturing
    const oak = within(plan).getAllByRole('article').find((a) => a.textContent?.includes('B-5'))!;
    expect(within(oak).getByText('Rijpt nog 5 dagen')).toBeInTheDocument();
    const rain = within(plan).getAllByRole('article').find((a) => a.textContent?.includes('B-1'))!;
    expect(within(rain).getByRole('link', { name: 'Weigh · 3 lines' })).toBeInTheDocument();
    expect(within(rain).getByRole('link', { name: 'Version 2' })).toBeInTheDocument();
    const sun = within(plan).getAllByRole('article').find((a) => a.textContent?.includes('B-2'))!;
    expect(within(sun).getByRole('link', { name: 'Resume · line 2 of 3' })).toBeInTheDocument();
    // the finished card folds into Taste; its menu offers its hidden stage too
    const done = within(col('Taste')).getAllByRole('article')[0];
    await user.click(within(done).getByRole('button', { name: 'Move B-7' }));
    expect(within(done).getByText('Andere fase')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitemradio').map((b) => b.textContent)).toEqual(['Plan', 'Bottled', 'Taste', 'Finished']);
    await user.keyboard('{Escape}');
    // the Dutch steps without a custom label
    rerender(<BatchBoard items={ITEMS} L={L} loc="nl" />);
    expect(within(card('Fern')).getByRole('button', { name: 'Beoordelen' })).toBeInTheDocument();
    expect(within(card('Rain')).getByText('50 g')).toBeInTheDocument();
  });

  test('every stage hidden shows the first; a hidden first stage sends cards to it anyway; new items replace the list', () => {
    const board = [
      { key: 'weighed' as const, hidden: true },
      { key: 'planned' as const, hidden: true },
    ];
    const { rerender } = render(<BatchBoard items={ITEMS.slice(0, 3)} L={L} loc="en" board={board} />);
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Weighed']);
    expect(within(col('Weighed')).getAllByRole('article')).toHaveLength(3);
    rerender(<BatchBoard items={[{ ...ITEMS[0], status: 'weighed' }]} L={L} loc="en" board={board} />);
    expect(within(col('Weighed')).getAllByRole('article')).toHaveLength(1);
    rerender(<BatchBoard items={[{ ...ITEMS[0], status: 'weighed' }]} L={{ ...L, bsWeighed: '' }} loc="en" board={[{ key: 'weighed' }]} />);
    expect(screen.getByRole('region', { name: 'weighed' })).toBeInTheDocument();
    // English custom step; a stage missing from the board and the dictionary uses its key
    rerender(
      <BatchBoard
        items={[{ ...ITEMS[2] }, { ...ITEMS[3] }]}
        L={{ ...L, bsMacerating: undefined as unknown as string }}
        loc="en"
        board={[{ key: 'weighed' }, { key: 'bottled', label: 'Bottle it' }]}
      />,
    );
    expect(screen.getByRole('button', { name: 'To Bottle it' })).toBeInTheDocument();
    expect(screen.getByText('macerating')).toBeInTheDocument();
  });
});
