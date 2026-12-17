// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  moveBatch: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; filled?: number }> => ({ ok: true })),
  rejectBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  reopenBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveLabel: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
vi.mock('@/app/actions/batches', () => acts);
const formulas = vi.hoisted(() => ({ setFormulaStatus: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/formulas', () => formulas);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));

import BatchActions from '@/components/batches/BatchActions';
import { LOG_SMELL_EVENT, brusselsDay } from '@/lib/smell';

const L: Record<string, string> = {
  bsPlanned: 'Planned',
  bsWeighed: 'Weighed',
  bsBottled: 'Bottled',
  bsMacerating: 'Macerating',
  bsReview: 'Review',
  bsFinished: 'Finished',
  bsRejected: 'Rejected',
  actWeigh: 'Weigh',
  bMarkWeighed: 'Done weighing',
  actBottle: 'Bottle',
  actMature: 'Start maturing',
  actEvaluate: 'Evaluate',
  actFinish: 'Finish',
  errMatNum: 'Enter a number',
  errMatName: 'Enter ingredients',
  labelFail: 'Label not saved',
  bFillTitle: 'Fill {n} lines?',
  bFillBody: 'Not measured',
  bFillConfirm: 'Fill',
  cancel: 'Cancel',
  stepFail: 'Step failed',
  moveFilled: 'Filled {n}',
  stepDone: 'Now {s}',
  errSave: 'Not saved',
  bReopenIdea: 'Reopen idea',
  bIdeaClosed: 'Idea closed',
  bWeighN: 'Weigh {done}/{total}',
  bEvaluateOn: 'Evaluate on {date}',
  nextStep: 'Next step',
  summaryWeighed: 'Weighed',
  matDays: 'Maturing days',
  matReadyToday: 'Ready',
  matDaysRemaining: '{n} days left',
  bCloseIdea: 'Close the idea',
  bCloseIdeaHint: 'hint',
  openEditor: 'Open editor',
  bSaveToCollection: 'Save to collection',
  fLogSmell: 'Log smell',
  reopenBatch: 'Reopen batch',
  ideaCloseBtn: 'Close idea',
  packTotal: '{n} ml in all',
  labelTitle: 'Label',
  packEdit: 'Edit',
  bVolumeEstHint: '{g} g is about {ml} ml',
  bottles: 'Bottles',
  bIngrEditDone: 'Done',
  bBottles: 'Count',
  bBottleMl: 'ml each',
  ingredients: 'Ingredients',
  bIngrEdit: 'Edit list',
  labelIngr: 'Ingredient list',
  labelHelp: 'Comma separated',
  labelMissing: 'Missing INCI: {names}',
  labelOpen: 'Open label',
  rejectHelp: 'Reject this batch?',
  toRejected: 'Reject',
  bRejectAsk: 'Reject batch…',
};
const day = (offset: number) => {
  const d = new Date(`${brusselsDay(new Date())}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const batch = (over: Any = {}) => ({ id: 'b1', status: 'planned', locked: false, maturation_until: null, bottles: null, bottle_ml: null, label: null, ...over });
const ui = (over: Partial<React.ComponentProps<typeof BatchActions>> = {}) => render(<BatchActions batch={batch()} suggestion={null} L={L} {...over} />);
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const primaryBtn = () => document.querySelector('[aria-labelledby="ba"] .w-full') as HTMLElement;

beforeEach(() => nav.reset());

describe('BatchActions: the stages', () => {
  test('planned: weighing progress, the weigh event and done-weighing with a fill confirmation', async () => {
    const user = userEvent.setup();
    const onWeigh = vi.fn();
    window.addEventListener('scentlab:weigh', onWeigh);
    ui({ weighProgress: { weighed: 1, total: 4 } });
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Weigh 1/4' }));
    expect(onWeigh).toHaveBeenCalled();
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: 'Done weighing' }));
    expect(confirm.fn).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fill 3 lines?' }));
    expect(acts.moveBatch).not.toHaveBeenCalled();
    acts.moveBatch.mockResolvedValueOnce({ ok: true, filled: 3 });
    await user.click(screen.getByRole('button', { name: 'Done weighing' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'weighed', undefined));
    expect(toast.flash).toHaveBeenCalledWith('Filled 3');
    expect(nav.router.refresh).toHaveBeenCalled();
    window.removeEventListener('scentlab:weigh', onWeigh);
  });

  test('planned without lines; a custom flow skips weighed; a failed step', async () => {
    const user = userEvent.setup();
    const board = [{ key: 'planned' as const }, { key: 'weighed' as const, hidden: true }, { key: 'bottled' as const, label: 'Fill bottles' }];
    ui({ board });
    expect(screen.getByRole('button', { name: 'Weigh' })).toBeInTheDocument();
    expect(screen.queryByText('Weighed')).not.toBeInTheDocument();
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Fill bottles' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Step failed'));
    expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined);
    expect(confirm.fn).not.toHaveBeenCalled();
  });

  test('planned with an uncustomised next step uses its verb; a last step has no quiet button', () => {
    const { unmount } = ui({ board: [{ key: 'planned' }, { key: 'weighed', hidden: true }, { key: 'bottled' }] });
    expect(screen.getByRole('button', { name: 'Bottle' })).toBeInTheDocument();
    unmount();
    ui({ board: [{ key: 'planned', label: ' Prep ' }] });
    expect(screen.getByText('Prep')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2); // weigh + reject
  });

  test('weighed: bottle; a custom flow label; skipping bottled goes straight to maturing', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ status: 'weighed' }), weighProgress: { weighed: 4, total: 4 } });
    await user.click(screen.getByRole('button', { name: 'Bottle' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined));
    expect(toast.flash).toHaveBeenCalledWith('Now Bottled');
    unmount();
    ui({ batch: batch({ status: 'weighed' }), board: [{ key: 'weighed' }, { key: 'bottled', hidden: true }, { key: 'macerating', label: 'Rest' }] });
    await user.click(screen.getByRole('button', { name: 'Rest' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'macerating', 28));
  });

  test('weighed at the end of a custom flow falls back to the bottle verb', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ status: 'weighed' }), board: [{ key: 'weighed' }, { key: 'review' }] });
    expect(screen.getByRole('button', { name: 'Evaluate' })).toBeInTheDocument();
    unmount();
    ui({ batch: batch({ status: 'weighed' }), board: [{ key: 'planned' }, { key: 'weighed' }] });
    await user.click(screen.getByRole('button', { name: 'Bottle' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined));
    const { unmount: u2 } = render(<BatchActions batch={batch({ status: 'weighed' })} suggestion={null} L={{ ...L, actEvaluate: '' }} board={[{ key: 'weighed' }, { key: 'review' }]} />);
    expect(screen.getAllByRole('button', { name: 'Bottle' }).length).toBe(2);
    u2();
  });

  test('bottled: maturing days with presets; a custom next step', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ status: 'bottled', bottles: 2, bottle_ml: 30 }), defaultMaturationDays: 21 });
    const days = screen.getByRole('textbox', { name: 'Maturing days' });
    expect(days).toHaveValue('21');
    await user.click(screen.getByRole('button', { name: '42d' }));
    expect(screen.getByRole('button', { name: '42d' })).toHaveAttribute('aria-pressed', 'true');
    await user.clear(days);
    await user.type(days, 'x');
    await user.click(screen.getByRole('button', { name: 'Start maturing' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', undefined));
    await user.clear(days);
    await user.type(days, '30');
    await user.click(screen.getByRole('button', { name: 'Start maturing' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'macerating', 30));
    unmount();
    const second = ui({ batch: batch({ status: 'bottled' }), board: [{ key: 'bottled' }, { key: 'macerating', hidden: true }, { key: 'review', label: 'Taste' }] });
    expect(screen.queryByRole('textbox', { name: 'Maturing days' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Taste' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'review', undefined));
    second.unmount();
    ui({ batch: batch({ status: 'bottled' }), board: [{ key: 'bottled' }, { key: 'macerating', label: 'Rest' }] });
    expect(screen.getByRole('button', { name: 'Rest' })).toBeInTheDocument();
  });

  test('bottled as the last step of a custom flow still offers maturing', async () => {
    const user = userEvent.setup();
    ui({ batch: batch({ status: 'bottled' }), board: [{ key: 'planned' }, { key: 'bottled' }] });
    expect(screen.getByRole('textbox', { name: 'Maturing days' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start maturing' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', 28));
  });

  test('maturing: the end date with days left, evaluate on that date; log a smell; ready today moves to review', async () => {
    const user = userEvent.setup();
    const onLog = vi.fn();
    window.addEventListener(LOG_SMELL_EVENT, onLog);
    const until = day(5);
    const { unmount } = ui({ batch: batch({ status: 'maturing', maturation_until: until }), locale: 'nl' });
    expect(screen.getByText(/days left/)).toBeInTheDocument();
    const evaluateOn = screen.getByRole('button', { name: /Evaluate on/ });
    expect(evaluateOn).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Log smell' }));
    expect(onLog).toHaveBeenCalled();
    unmount();
    const el = document.createElement('textarea');
    el.id = 'ev-n';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);
    ui({ batch: batch({ status: 'maturing', maturation_until: day(-1) }) });
    expect(screen.getByText('Ready')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'review', undefined));
    expect(el).toHaveFocus();
    el.remove();
    window.removeEventListener(LOG_SMELL_EVENT, onLog);
  });

  test('maturing without an end date; the evaluation form appears after a refresh', async () => {
    const user = userEvent.setup();
    ui({ batch: batch({ status: 'maturing' }) });
    expect(screen.queryByText(/days left|Ready/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Evaluate' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalled());
    await wait(200);
    const el = document.createElement('textarea');
    el.id = 'ev-n';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);
    await wait(200);
    expect(el).toHaveFocus();
    el.remove();
  });

  test('the evaluation form never appearing stops looking after a while', async () => {
    vi.useFakeTimers();
    try {
      ui({ batch: batch({ status: 'released' }) });
      await act(async () => {
        screen.getByRole('button', { name: 'Evaluate' }).click();
      });
      await act(async () => {
        vi.advanceTimersByTime(150 * 25);
      });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('review: evaluate focuses the form; finish quietly; with notes, finish and close the idea', async () => {
    const user = userEvent.setup();
    const formula = { id: 'f1', status: 'testing' };
    const { unmount } = ui({ batch: batch({ status: 'released' }), formula, collectionOn: true });
    expect(screen.getByRole('link', { name: 'Save to collection' })).toHaveAttribute('href', '/app/collection/edit/new?fromBatch=b1');
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'finished', undefined));
    expect(formulas.setFormulaStatus).not.toHaveBeenCalled();
    unmount();
    const { rerender } = ui({ batch: batch({ status: 'released' }), formula, evalCount: 2 });
    await user.click(screen.getByRole('checkbox', { name: /Close the idea/ }));
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenCalledWith('f1', 'approved'));
    // the idea closed meanwhile: finishing does not close it again
    rerender(<BatchActions batch={batch({ status: 'released' })} suggestion={null} L={L} formula={{ id: 'f1', status: 'approved' }} evalCount={2} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledTimes(3));
    expect(formulas.setFormulaStatus).toHaveBeenCalledTimes(1);
    rerender(<BatchActions batch={batch({ status: 'released' })} suggestion={null} L={L} evalCount={2} />);
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Step failed'));
  });

  test('finished: reopen the batch, close or reopen the idea, save to collection', async () => {
    const user = userEvent.setup();
    const done = { status: 'released', label: { finished_at: '2026-01-01' } };
    const { unmount } = ui({ batch: batch(done), formula: { id: 'f1', status: 'testing' }, collectionOn: true });
    expect(screen.getByRole('link', { name: 'Save to collection' })).toHaveClass('w-full');
    await user.click(screen.getByRole('button', { name: 'Reopen batch' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Now Review'));
    acts.reopenBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Reopen batch' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Step failed'));
    await user.click(screen.getByRole('button', { name: 'Close idea' }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenCalledWith('f1', 'approved'));
    expect(toast.flash).toHaveBeenLastCalledWith('Idea closed');
    formulas.setFormulaStatus.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Close idea' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Not saved'));
    unmount();
    ui({ batch: batch({ ...done, locked: true }), formula: { id: 'f1', status: 'archived' } });
    expect(screen.queryByRole('button', { name: 'Reopen batch' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reopen idea' }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenLastCalledWith('f1', 'testing'));
    expect(toast.flash).toHaveBeenLastCalledWith('Reopen idea');
    expect(screen.queryByText('Reject batch…')).not.toBeInTheDocument();
  });

  test('rejected: open the editor or nothing; reject flow with cancel and failure', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: batch({ status: 'rejected' }), formula: { id: 'f1', status: 'testing' } });
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open editor' })).toHaveAttribute('href', '/app/atelier/f1?tab=lab');
    unmount();
    const second = ui({ batch: batch({ status: 'rejected' }) });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    second.unmount();
    ui({ batch: batch({ status: 'weighed' }) });
    await user.click(screen.getByRole('button', { name: 'Reject batch…' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Reject this batch?');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Reject batch…' }));
    acts.rejectBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Step failed'));
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Now Rejected'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  test('a locked batch disables the main button; a finished batch without collection has none', () => {
    const { unmount } = ui({ batch: batch({ status: 'weighed', locked: true }) });
    expect(screen.getByRole('button', { name: 'Bottle' })).toBeDisabled();
    unmount();
    ui({ batch: batch({ status: 'released', label: { finished_at: 'x' } }) });
    expect(primaryBtn()).toHaveTextContent('Reopen batch');
  });

  test('an unknown status shows planned with no main action', () => {
    ui({ batch: batch({ status: 'odd' }) });
    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Weigh/ })).not.toBeInTheDocument();
  });
});

describe('BatchActions: packaging and label', () => {
  const bottled = (over: Any = {}) => batch({ status: 'bottled', ...over });

  test('an early summary of chosen bottles before bottling', () => {
    ui({ batch: batch({ bottles: 2, bottle_ml: 15 }) });
    expect(screen.getByText('2 × 15 ml')).toBeInTheDocument();
    expect(screen.getByText('30 ml in all')).toBeInTheDocument();
  });

  test('bottle count spreads the estimate; ml edits stop that; autosave after 0.65 s with validation', async () => {
    const user = userEvent.setup();
    ui({ batch: bottled(), estimatedMl: 31, totalGrams: 25, suggestion: { ingredients: ['ALCOHOL', 'LIMONENE'], allergens: ['LIMONENE'], missing: ['Rose'] } });
    expect(screen.getByText('Missing INCI: Rose')).toBeInTheDocument();
    expect(screen.getByText('ALCOHOL, LIMONENE')).toBeInTheDocument();
    expect(screen.getByText('1 × 31 ml')).toBeInTheDocument();
    expect(screen.getByText('25 g is about 31 ml')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByText('25 g is about 31 ml')).toBeInTheDocument();
    const count = screen.getByRole('textbox', { name: 'Count' });
    const ml = screen.getByRole('textbox', { name: 'ml each' });
    await user.clear(count);
    await user.type(count, '2');
    expect(ml).toHaveValue('15.5');
    await user.clear(count);
    await user.type(count, '1');
    expect(ml).toHaveValue('31');
    await wait(750);
    expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', { bottles: 1, bottle_ml: 31, ingredients: ['ALCOHOL', 'LIMONENE'], allergens: ['LIMONENE'] });
    expect(nav.router.refresh).toHaveBeenCalled();
    // invalid values
    await user.clear(count);
    await user.type(count, '1.5');
    await wait(750);
    expect(screen.getByText('Enter a number')).toBeInTheDocument();
    await user.clear(count);
    await user.type(count, '3');
    await user.clear(ml);
    await user.type(ml, '0.2');
    await wait(750);
    expect(screen.getAllByText('Enter a number')).toHaveLength(1);
    await user.clear(count);
    await user.type(count, '4');
    expect(ml).toHaveValue('0.2');
    await user.clear(ml);
    await user.type(ml, '10');
    acts.saveLabel.mockResolvedValueOnce({ ok: false });
    await wait(750);
    expect(toast.flash).toHaveBeenCalledWith('Label not saved');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('4 × 10 ml')).toBeInTheDocument();
    expect(screen.getByText('40 ml in all')).toBeInTheDocument();
  });

  test('the ingredient list can be edited; empty is an error; the label page opens after saving', async () => {
    const user = userEvent.setup();
    ui({ batch: bottled({ bottles: 1, bottle_ml: 30, label: { ingredients: ['PARFUM', 'COUMARIN'], allergens: ['COUMARIN'] } }) });
    expect(screen.getByText('PARFUM, COUMARIN')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.clear(screen.getByRole('textbox', { name: 'Ingredient list' }));
    await wait(750);
    expect(screen.getByText('Enter ingredients')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('PARFUM')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.type(screen.getByRole('textbox', { name: 'Ingredient list' }), 'ALCOHOL,\nCOUMARIN, ');
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1/label'));
    expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', { bottles: 1, bottle_ml: 30, ingredients: ['ALCOHOL', 'COUMARIN'], allergens: ['COUMARIN'] });
  });

  test('bottling on the page fills the ingredient list from the snapshot; your own edits stay', async () => {
    const user = userEvent.setup();
    /* Voor het bottelen is er nog geen voorstel: de lijst begint bij PARFUM. */
    const { rerender } = ui({ batch: batch({ status: 'weighed' }) });
    rerender(<BatchActions batch={bottled({ bottles: 1, bottle_ml: 30 })} suggestion={{ ingredients: ['ALCOHOL', 'PARFUM', 'LIMONENE'], allergens: ['LIMONENE'], missing: [] }} L={L} />);
    expect(screen.getByText('ALCOHOL, PARFUM, LIMONENE')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenLastCalledWith('b1', expect.objectContaining({ ingredients: ['ALCOHOL', 'PARFUM', 'LIMONENE'], allergens: ['LIMONENE'] })));
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    await user.type(screen.getByRole('textbox', { name: 'Ingredient list' }), ', MINE');
    rerender(<BatchActions batch={bottled({ bottles: 1, bottle_ml: 30 })} suggestion={{ ingredients: ['OTHER'], allergens: [], missing: [] }} L={L} />);
    expect(screen.getByRole('textbox', { name: 'Ingredient list' })).toHaveValue('ALCOHOL, PARFUM, LIMONENE, MINE');
  });

  test('opening the label saves missing packaging first, or not when complete; no suggestion lists', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: bottled({ label: null }) });
    expect(screen.getByText('PARFUM')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledWith('b1', { bottles: 1, bottle_ml: 10, ingredients: ['PARFUM'], allergens: [] }));
    unmount();
    acts.saveLabel.mockClear();
    const second = ui({ batch: bottled({ bottles: 1, bottle_ml: 30, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledTimes(2));
    expect(acts.saveLabel).not.toHaveBeenCalled();
    second.unmount();
    const third = ui({ batch: bottled({ bottles: null, bottle_ml: 30, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledTimes(1));
    third.unmount();
    ui({ batch: bottled({ bottles: 1, bottle_ml: null, label: { ingredients: ['X'] } }) });
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    await waitFor(() => expect(acts.saveLabel).toHaveBeenCalledTimes(2));
  });

  test('a locked batch: read-only packaging and list, the label opens without saving; no packaging card when hidden', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: bottled({ locked: true, label: { ingredients: [] } }), labelModal: undefined });
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit list' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open label' }));
    expect(acts.saveLabel).not.toHaveBeenCalled();
    unmount();
    const second = ui({ batch: bottled(), labelModal: { title: 'Label', studio: {} as Any } });
    expect(screen.queryByRole('button', { name: 'Open label' })).not.toBeInTheDocument();
    second.unmount();
    ui({ batch: bottled(), showPackaging: false });
    expect(screen.queryByText('Label')).not.toBeInTheDocument();
  });

  test('typing in the packaging while bottled-or-later only; before bottling nothing saves', async () => {
    const user = userEvent.setup();
    ui({ batch: bottled({ bottles: 1 }), estimatedMl: 0 });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.clear(screen.getByRole('textbox', { name: 'Count' }));
    await user.type(screen.getByRole('textbox', { name: 'Count' }), '2');
    expect(screen.getByRole('textbox', { name: 'ml each' })).toHaveValue('10');
    expect(screen.queryByRole('button', { name: 'Done' })).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'ml each' }));
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  test('the estimate fills the bottle size before bottling, per bottle when several were chosen', () => {
    const { unmount } = ui({ batch: batch({ bottles: 3 }), estimatedMl: 31 });
    unmount();
    const { rerender } = ui({ batch: batch(), estimatedMl: 31 });
    rerender(<BatchActions batch={batch()} suggestion={null} L={L} estimatedMl={12.4} />);
    rerender(<BatchActions batch={batch({ status: 'bottled' })} suggestion={null} L={L} estimatedMl={12.4} />);
    expect(screen.getByText('1 × 12 ml')).toBeInTheDocument();
  });
});
