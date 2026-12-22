// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  moveBatch: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; filled?: number }> => ({ ok: true })),
  rejectBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  reopenBatch: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveLabel: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveBatchReview: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveBatchNotes: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  createVersionFromBatchReview: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; formulaId?: string; version?: number }> => ({ ok: true, formulaId: 'f1', version: 5 })),
}));
vi.mock('@/app/actions/batches', () => acts);
const mixActs = vi.hoisted(() => ({ cancelAddition: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; reason?: string }> => ({ ok: true })) }));
vi.mock('@/app/actions/mix', () => mixActs);
const formulas = vi.hoisted(() => ({ setFormulaStatus: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/formulas', () => formulas);
const toast = vi.hoisted(() => ({ flash: vi.fn(), push: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
vi.mock('@/components/ui/ToastProvider', () => ({ pushToast: toast.push }));
const confirm = vi.hoisted(() => ({ fn: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock('@/components/ui/Confirm', () => ({ confirmAction: confirm.fn }));
const kids = vi.hoisted(() => ({ studio: null as Any }));
vi.mock('@/components/batches/BottleLabelStudio', () => ({
  default: (props: Any) => {
    kids.studio = props;
    return <div data-testid="studio" />;
  },
}));

import BatchNow, { STAGE_GUARD_MS } from '@/components/batches/now/BatchNow';
import { onMix, openMix } from '@/components/batches/mix/mixInfo';
import { packStore } from '@/components/batches/packStore';
import { resetReviewStores } from '@/components/batches/reviewStore';
import { resetNotesStores } from '@/components/batches/notesStore';
import { DEFAULT_BOARD, DEFAULT_STAGE_MODULES, STAGES, nextActiveStage, stageOf, type BoardStage } from '@/lib/batches/calc';
import { batchSteps, nowFor } from '@/lib/batches/now';
import { todayIso } from '@/lib/batches/primary';
import { EVALUATE_EVENT, LOG_SMELL_EVENT, addDays } from '@/lib/smell';
import { dict } from '@/lib/i18n/dict';

const L = dict.en;
const day = (offset: number) => addDays(todayIso(), offset);
const batch = (over: Any = {}) => ({ id: 'b1', status: 'planned', locked: false, maturation_until: null, label: null, ...over });
const info = (done: number, total: number) => ({ done, total, grams: done, target: total, lastAt: null, tare: 'line' as const, weighedMaterials: [] });

interface Opts {
  batch?: Any;
  board?: BoardStage[];
  formula?: { id: string; status: string } | null;
  collectionOn?: boolean;
  evalCount?: number;
  weigh?: { done: number; total: number };
  smellDue?: number | null;
  checksOpen?: number;
  locale?: string;
  dayOf?: { n: number; total: number; until: string } | null;
  defaultMaturationDays?: number | null;
  labelModal?: Any;
  missing?: string[] | null;
  notes?: string | null;
  testerNotes?: number;
  fromActuals?: Any;
  estimatedMl?: number;
  L?: Record<string, string>;
  nowMix?: Any;
  mix?: Any;
  canRest?: boolean;
  tune?: Any;
  aiEnabled?: boolean;
}
const props = (o: Opts = {}) => {
  const b = batch(o.batch);
  const stage = stageOf(b.status, b.label);
  const board = o.board ?? DEFAULT_BOARD;
  const w = o.weigh ?? { done: 0, total: 4 };
  const dayOf = o.dayOf ?? (stage === 'macerating' && b.maturation_until ? { n: 3, total: 28, until: b.maturation_until } : null);
  const now = nowFor(stage, {
    rejected: b.status === 'rejected',
    locked: b.locked,
    done: w.done,
    total: w.total,
    next: w.done < w.total ? w.done + 1 : null,
    maturationUntil: b.maturation_until,
    today: todayIso(),
    evalCount: o.evalCount ?? 0,
    collectionOn: o.collectionOn ?? false,
    hasFormula: Boolean(o.formula),
    smellDue: o.smellDue ?? null,
    nextFlow: stage ? nextActiveStage(stage, board) : null,
    checksOpen: o.checksOpen ?? 0,
    dayOf,
    notesOn: o.notes != null,
    fromActuals: Boolean(o.fromActuals),
    mix: o.nowMix,
    canRest: o.canRest,
  });
  return {
    batch: b,
    now,
    steps: batchSteps(b.status, b.label, board, L),
    board: o.board,
    formula: o.formula ?? null,
    collectionOn: o.collectionOn,
    evalCount: o.evalCount,
    defaultMaturationDays: o.defaultMaturationDays,
    weigh: info(w.done, w.total),
    concentrate: { grams: 4, target: 4, deltaPct: 0, out: [], unmeasured: 0, skipped: 0 },
    labelModal: o.labelModal,
    missing: o.missing,
    dayOf,
    notes: o.notes,
    testerNotes: o.testerNotes,
    fromActuals: o.fromActuals,
    estimatedMl: o.estimatedMl,
    mix: o.mix,
    tune: o.tune,
    aiEnabled: o.aiEnabled,
    locale: o.locale,
    L: o.L ?? L,
  };
};
const ui = (o: Opts = {}) => render(<BatchNow {...props(o)} />);
/* Elementen met de klassen van een primaire knop (chips zijn rond, knoppen niet). */
const primaries = () => [...document.querySelectorAll('button, a')].filter((el) => el.matches('.bg-accent.text-on-accent.rounded-control'));
const lastToast = () => toast.push.mock.calls.at(-1)![0];

beforeEach(() => {
  nav.reset();
  vi.clearAllMocks();
  resetReviewStores();
  resetNotesStores();
});
const keep = { review: { verdict: 'keep' as const, summary: '', items: {} } };

describe('BatchNow: the stages', () => {
  test('planned: weighing progress, the weigh event and done-weighing with a fill confirmation', async () => {
    const user = userEvent.setup();
    const onWeigh = vi.fn();
    window.addEventListener('scentlab:weigh-mode', onWeigh);
    ui({ weigh: { done: 1, total: 4 } });
    expect(screen.getByRole('heading', { name: L.hResume })).toBeInTheDocument();
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resume · line 2 of 4' }));
    expect(onWeigh).toHaveBeenCalled();
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: L.bMarkWeighed }));
    expect(confirm.fn).toHaveBeenCalledWith(expect.objectContaining({ title: plural3() }));
    expect(acts.moveBatch).not.toHaveBeenCalled();
    acts.moveBatch.mockResolvedValueOnce({ ok: true, filled: 3 });
    await user.click(screen.getByRole('button', { name: L.bMarkWeighed }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'weighed', undefined, { from: expect.any(String) }));
    expect(lastToast().message).toBe(`Moved to Weighed. ${L.moveFilled.replace('{n}', '3')} ${L.hUndoKeeps}`);
    expect(nav.router.refresh).toHaveBeenCalled();
    window.removeEventListener('scentlab:weigh-mode', onWeigh);
  });

  test('planned without lines; a custom flow skips weighed; a failed step', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ weigh: { done: 0, total: 0 }, formula: { id: 'f1', status: 'testing' } });
    expect(screen.getByRole('heading', { name: L.hNoLines })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: L.openEditor })).toHaveAttribute('href', '/app/atelier/f1?tab=lab');
    unmount();
    const board: BoardStage[] = [{ key: 'planned' }, { key: 'weighed', hidden: true }, { key: 'bottled', label: 'Fill bottles' }];
    ui({ board });
    expect(screen.getByRole('button', { name: 'Weigh · 4 lines' })).toBeInTheDocument();
    expect(screen.queryByText('Weighed')).not.toBeInTheDocument();
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    confirm.fn.mockResolvedValueOnce(true);
    await user.click(screen.getByRole('button', { name: 'Fill bottles' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith(L.stepFail));
    expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, { from: expect.any(String) });
  });

  test('planned with an uncustomised next step uses its verb; a last step has no quiet button', () => {
    const { unmount } = ui({ board: [{ key: 'planned' }, { key: 'weighed', hidden: true }, { key: 'bottled' }] });
    expect(screen.getByRole('button', { name: L.actBottle })).toBeInTheDocument();
    unmount();
    ui({ board: [{ key: 'planned', label: ' Prep ' }], weigh: { done: 4, total: 4 } });
    expect(screen.getByText('Prep')).toBeInTheDocument();
    /* Alles gewogen maar nog gepland: de teller. Alleen wegen en afdrukken. */
    /* (Zonder de knop die de context op een telefoon in- en uitklapt.) */
    expect(screen.getAllByRole('button').filter((b) => !b.hasAttribute('aria-expanded')).map((b) => b.textContent)).toEqual(['Weigh · 4 of 4', L.bPrintSheet]);
  });

  test('weighed: bottle; a custom flow label; skipping bottled goes straight to maturing', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'weighed' }, weigh: { done: 4, total: 4 } });
    await user.click(screen.getByRole('button', { name: L.actBottle }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, { from: expect.any(String) }));
    expect(confirm.fn).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ message: 'Moved to Bottled', durationMs: 10000, action: { label: L.hUndo } });
    unmount();
    ui({ batch: { status: 'weighed' }, weigh: { done: 4, total: 4 }, board: [{ key: 'weighed' }, { key: 'bottled', hidden: true }, { key: 'macerating', label: 'Rest' }] });
    await user.click(screen.getByRole('button', { name: 'Rest' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'macerating', 28, { from: expect.any(String) }));
    expect(lastToast().message).toBe('Moved to Rest');
  });

  test('weighed at the end of a custom flow falls back to the bottle verb', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'weighed' }, board: [{ key: 'weighed' }, { key: 'review' }] });
    expect(screen.getByRole('button', { name: L.actEvaluate })).toBeInTheDocument();
    unmount();
    const second = ui({ batch: { status: 'weighed' }, board: [{ key: 'planned' }, { key: 'weighed' }] });
    await user.click(screen.getByRole('button', { name: L.actBottle }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, { from: expect.any(String) }));
    second.unmount();
    ui({ batch: { status: 'weighed' }, board: [{ key: 'weighed' }, { key: 'review' }], L: { ...L, actEvaluate: '' } });
    expect(screen.getByRole('button', { name: L.actBottle })).toBeInTheDocument();
  });

  test('bottled: maturing days with presets; a custom next step', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'bottled' }, defaultMaturationDays: 21 });
    const days = screen.getByRole('textbox', { name: L.matDays });
    expect(days).toHaveValue('21');
    await user.click(screen.getByRole('button', { name: '42d' }));
    expect(screen.getByRole('button', { name: '42d' })).toHaveAttribute('aria-pressed', 'true');
    await user.clear(days);
    await user.type(days, 'x');
    await user.click(screen.getByRole('button', { name: L.actMature }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', undefined, { from: expect.any(String) }));
    await user.clear(days);
    await user.type(days, '30');
    await user.click(screen.getByRole('button', { name: L.actMature }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'macerating', 30, { from: expect.any(String) }));
    unmount();
    const second = ui({ batch: { status: 'bottled' }, board: [{ key: 'bottled' }, { key: 'macerating', hidden: true }, { key: 'review', label: 'Taste' }] });
    expect(screen.queryByRole('textbox', { name: L.matDays })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Taste' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'review', undefined, { from: expect.any(String) }));
    second.unmount();
    ui({ batch: { status: 'bottled' }, board: [{ key: 'bottled' }, { key: 'macerating', label: 'Rest' }] });
    expect(screen.getByRole('button', { name: 'Rest' })).toBeInTheDocument();
  });

  test('bottled as the last step of a custom flow still offers maturing', async () => {
    const user = userEvent.setup();
    ui({ batch: { status: 'bottled' }, board: [{ key: 'planned' }, { key: 'bottled' }] });
    expect(screen.getByRole('textbox', { name: L.matDays })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.actMature }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', 28, { from: expect.any(String) }));
  });

  test('maturing: the end date with days left, evaluate on that date; log a smell; ready today moves to review', async () => {
    const user = userEvent.setup();
    const onLog = vi.fn();
    const onEval = vi.fn();
    window.addEventListener(LOG_SMELL_EVENT, onLog);
    window.addEventListener(EVALUATE_EVENT, onEval);
    const until = day(5);
    /* Voor de einddatum en zonder ruikmoment: geen hoofdactie (ook geen uitgeschakelde), wel vroeg ruiken. */
    const { unmount } = ui({ batch: { status: 'maturing', maturation_until: until }, dayOf: { n: 23, total: 28, until } });
    expect(screen.getByRole('heading', { name: 'Day 23 of 28' })).toBeInTheDocument();
    expect(screen.getByText(/5 days left/)).toBeInTheDocument();
    expect(primaries()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: L.hLogSmellNow }));
    expect(onLog).toHaveBeenCalledTimes(1);
    unmount();
    /* Een ruikmoment is aan de beurt: dat is de hoofdactie. */
    const second = ui({ batch: { status: 'maturing', maturation_until: until }, smellDue: 7 });
    expect(screen.getByRole('heading', { name: 'Time to smell (day 7)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.fLogSmell }));
    expect(onLog).toHaveBeenCalledTimes(2);
    second.unmount();
    ui({ batch: { status: 'maturing', maturation_until: day(-1) } });
    expect(screen.getByRole('heading', { name: L.hMatured })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.fLogSmell }));
    expect(onLog).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole('button', { name: L.actEvaluate }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'review', undefined, { from: expect.any(String) }));
    expect(onEval).toHaveBeenCalled();
    window.removeEventListener(LOG_SMELL_EVENT, onLog);
    window.removeEventListener(EVALUATE_EVENT, onEval);
  });

  test('maturing without an end date: Evaluate moves on and opens the evaluation drawer', async () => {
    const user = userEvent.setup();
    const onEval = vi.fn();
    window.addEventListener(EVALUATE_EVENT, onEval);
    ui({ batch: { status: 'maturing' } });
    expect(screen.queryByText(/days left/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.actEvaluate }));
    await waitFor(() => expect(onEval).toHaveBeenCalled());
    expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'review', undefined, { from: expect.any(String) });
    window.removeEventListener(EVALUATE_EVENT, onEval);
  });

  test('review: evaluate focuses the form; finish quietly; with notes, finish and close the idea', async () => {
    const user = userEvent.setup();
    const onEval = vi.fn();
    window.addEventListener(EVALUATE_EVENT, onEval);
    const formula = { id: 'f1', status: 'testing' };
    const { unmount } = ui({ batch: { status: 'released', label: keep }, formula, collectionOn: true });
    expect(screen.getByRole('link', { name: L.bSaveToCollection })).toHaveAttribute('href', '/app/collection/edit/new?fromBatch=b1');
    await user.click(screen.getByRole('button', { name: L.actEvaluate }));
    expect(onEval).toHaveBeenCalled();
    expect(acts.moveBatch).not.toHaveBeenCalled();
    /* Afronden zonder beoordeling vraagt eerst. */
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(screen.getByRole('button', { name: L.hFinishNoEval }));
    expect(confirm.fn).toHaveBeenLastCalledWith(expect.objectContaining({ title: L.hFinishNoEval }));
    expect(acts.moveBatch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: L.hFinishNoEval }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'finished', undefined, { from: expect.any(String) }));
    expect(formulas.setFormulaStatus).not.toHaveBeenCalled();
    unmount();
    const { rerender } = ui({ batch: { status: 'released', label: keep }, formula, evalCount: 2 });
    await user.click(screen.getByRole('button', { name: L.hEvalAgain }));
    expect(onEval).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('checkbox', { name: new RegExp(L.bCloseIdea) }));
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenCalledWith('f1', 'approved'));
    // the idea closed meanwhile: finishing does not close it again
    rerender(<BatchNow {...props({ batch: { status: 'released', label: keep }, formula: { id: 'f1', status: 'approved' }, evalCount: 2 })} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledTimes(3));
    expect(formulas.setFormulaStatus).toHaveBeenCalledTimes(1);
    rerender(<BatchNow {...props({ batch: { status: 'released', label: keep }, evalCount: 2 })} />);
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail));
    window.removeEventListener(EVALUATE_EVENT, onEval);
  });

  test('finished: reopen the batch, close or reopen the idea, save to collection', async () => {
    const user = userEvent.setup();
    const done = { status: 'released', label: { finished_at: '2026-01-01' } };
    const { unmount } = ui({ batch: done, formula: { id: 'f1', status: 'testing' }, collectionOn: true });
    expect(screen.getByText(L.hFinishedOn.replace('{date}', '1 Jan 2026'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: L.bSaveToCollection })).toHaveClass('bg-accent');
    await user.click(screen.getByRole('button', { name: L.reopenBatch }));
    /* Heropenen is ook een verplaatsing: dezelfde meldingsplek, die een oude Ongedaan maken vervangt (B3). */
    await waitFor(() => expect(lastToast()).toMatchObject({ id: 'batch-move:b1', message: L.stepDone.replace('{s}', L.bsReview) }));
    acts.reopenBatch.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.reopenBatch }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail));
    await user.click(screen.getByRole('button', { name: L.ideaCloseBtn }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenCalledWith('f1', 'approved'));
    expect(toast.flash).toHaveBeenLastCalledWith(L.bIdeaClosed);
    formulas.setFormulaStatus.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.ideaCloseBtn }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.errSave));
    unmount();
    ui({ batch: { ...done, locked: true }, formula: { id: 'f1', status: 'archived' } });
    expect(screen.queryByRole('button', { name: L.reopenBatch })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.bReopenIdea }));
    await waitFor(() => expect(formulas.setFormulaStatus).toHaveBeenLastCalledWith('f1', 'testing'));
    expect(toast.flash).toHaveBeenLastCalledWith(L.bReopenIdea);
  });

  test('rejected: open the editor or nothing; reject flow with cancel and failure', () => {
    /* Afkeuren zit nu in het Meer-menu (small.test.tsx). */
    const { unmount } = ui({ batch: { status: 'rejected' }, formula: { id: 'f1', status: 'testing' } });
    expect(screen.getByRole('heading', { name: L.hRejected })).toHaveClass('text-danger');
    expect(screen.getByText(L.rejectHelp)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: L.openEditor })).toHaveAttribute('href', '/app/atelier/f1?tab=lab');
    unmount();
    ui({ batch: { status: 'rejected' } });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('a locked batch disables the main button; a finished batch without collection has none', () => {
    /* Vergrendeld: geen hoofdactie (nooit een uitgeschakelde), wel de reden. */
    const { unmount } = ui({ batch: { status: 'weighed', locked: true } });
    expect(screen.getByText(L.hLocked)).toBeInTheDocument();
    expect(screen.getByText(L.hLockedHelp)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: L.actBottle })).not.toBeInTheDocument();
    unmount();
    ui({ batch: { status: 'released', label: { finished_at: '2026-02-01' } } });
    expect(primaries()).toHaveLength(0);
    expect(screen.getByRole('button', { name: L.reopenBatch })).not.toHaveClass('bg-accent');
  });

  test('open checks in the headline, Dutch dates; an old "finished" status without a date', () => {
    const { unmount } = ui({ checksOpen: 2, locale: 'nl' });
    expect(screen.getByRole('heading', { name: L.hChecksOpen.replace('{n}', '2') })).toBeInTheDocument();
    unmount();
    ui({ batch: { status: 'finished' } });
    expect(screen.getByRole('heading', { name: L.bsFinished })).toBeInTheDocument();
    expect(screen.queryByText(/Finished on/)).not.toBeInTheDocument();
  });

  test('an unknown status shows planned with no main action', () => {
    ui({ batch: { status: 'odd' } });
    expect(screen.getByRole('heading', { name: L.bsPlanned })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Weigh/ })).not.toBeInTheDocument();
  });
});

describe('BatchNow: one primary, undo and the double-click guard', () => {
  afterEach(() => vi.restoreAllMocks());

  test('every stage, custom flows, rejected and locked: exactly one primary or none, never disabled', () => {
    const cases: [Opts, number][] = [
      ...STAGES.map((s): [Opts, number] => {
        const status = { planned: 'planned', weighed: 'weighed', bottled: 'bottled', macerating: 'maturing', review: 'released', finished: 'released' }[s];
        return [{ batch: { status, label: s === 'finished' ? { finished_at: '2026-02-01' } : null } }, s === 'finished' ? 0 : 1];
      }),
      [{ batch: { status: 'maturing', maturation_until: day(4) } }, 0],
      [{ batch: { status: 'maturing', maturation_until: day(4) }, smellDue: 1 }, 1],
      [{ batch: { status: 'released' }, evalCount: 2, collectionOn: true }, 1],
      [{ batch: { status: 'released', label: { finished_at: '2026-02-01' } }, collectionOn: true }, 1],
      [{ batch: { status: 'rejected' }, formula: { id: 'f', status: 'testing' } }, 1],
      [{ batch: { status: 'rejected' } }, 0],
      [{ batch: { status: 'planned', locked: true } }, 0],
      [{ batch: { status: 'bottled', locked: true } }, 0],
      [{ batch: { status: 'weighed' }, board: [{ key: 'planned' }, { key: 'weighed', label: 'Mixed' }, { key: 'bottled', hidden: true }, { key: 'macerating' }] }, 1],
      [{ batch: { status: 'planned' }, weigh: { done: 0, total: 0 } }, 0],
    ];
    expect(Object.keys(DEFAULT_STAGE_MODULES)).toEqual([...STAGES]);
    for (const [opts, expected] of cases) {
      const { unmount } = ui(opts);
      const found = primaries();
      expect(found, JSON.stringify(opts)).toHaveLength(expected);
      for (const el of found) expect(el).not.toBeDisabled();
      unmount();
    }
  });

  test('Undo after a move goes back to the previous stage; undoing a finish reopens; a failed undo says so', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'bottled' } });
    await user.click(screen.getByRole('button', { name: L.actMature }));
    await waitFor(() => expect(lastToast()).toMatchObject({ id: 'batch-move:b1', message: 'Moved to Maturing', durationMs: 10_000 }));
    await act(async () => lastToast().action.run());
    expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'bottled', undefined, { from: 'macerating' });
    expect(nav.router.refresh).toHaveBeenCalledTimes(2);
    /* Ongedaan maken meldt zich op dezelfde plek, zonder nieuwe Ongedaan maken. */
    expect(lastToast()).toMatchObject({ id: 'batch-move:b1', message: 'Moved to Bottled' });
    expect(lastToast().action).toBeUndefined();
    unmount();
    const second = ui({ batch: { status: 'released', label: keep }, evalCount: 1 });
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    await waitFor(() => expect(lastToast().message).toBe('Moved to Finished'));
    await act(async () => lastToast().action.run());
    expect(acts.reopenBatch).toHaveBeenCalledWith('b1', { from: 'finished' });
    second.unmount();
    ui({ batch: { status: 'weighed' } });
    await user.click(screen.getByRole('button', { name: L.actBottle }));
    await waitFor(() => expect(lastToast().message).toBe('Moved to Bottled'));
    acts.moveBatch.mockResolvedValueOnce({ ok: false });
    await act(async () => lastToast().action.run());
    expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'weighed', undefined, { from: 'bottled' });
    expect(toast.flash).toHaveBeenLastCalledWith(L.stepFail);
  });

  test('G2: after Undo the restored primary has focus, also when the page never showed the stage in between', async () => {
    const user = userEvent.setup();
    ui({ batch: { status: 'bottled' } });
    const primary = screen.getByRole('button', { name: L.actMature });
    await user.click(primary);
    await waitFor(() => expect(lastToast().message).toBe('Moved to Maturing'));
    /* The toast's Undo button had focus and is gone with its toast: focus is on <body>. */
    primary.blur();
    expect(document.body).toHaveFocus();
    await act(async () => lastToast().action.run());
    expect(primary).toHaveFocus();
    /* Focus the user moved elsewhere (a field) stays where it is. */
    await user.click(primary);
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledTimes(3));
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    await act(async () => lastToast().action.run());
    expect(field).toHaveFocus();
    field.remove();
  });

  test('a stale Undo (the batch moved on since) does nothing and says so (B3)', async () => {
    const user = userEvent.setup();
    const { rerender } = ui({ batch: { status: 'weighed' } });
    await user.click(screen.getByRole('button', { name: L.actBottle }));
    await waitFor(() => expect(lastToast().message).toBe('Moved to Bottled'));
    const stale = lastToast();
    /* Intussen ging de batch verder (de pagina toont nu rijpen). */
    rerender(<BatchNow {...props({ batch: { status: 'maturing', maturation_until: day(10) } })} />);
    const calls = acts.moveBatch.mock.calls.length;
    act(() => stale.action.run());
    expect(acts.moveBatch).toHaveBeenCalledTimes(calls);
    expect(lastToast()).toMatchObject({ id: 'batch-move:b1:changed', message: L.hAlreadyChanged, tone: 'warn' });
  });

  test('after a stage change the focus lands on the new primary, or the headline without one (B4)', async () => {
    const { rerender } = ui({ batch: { status: 'weighed' } });
    expect(document.body).toHaveFocus();
    rerender(<BatchNow {...props({ batch: { status: 'bottled' } })} />);
    await waitFor(() => expect(screen.getByRole('button', { name: L.actMature })).toHaveFocus());
    /* Rijpen zonder ruikmoment: geen hoofdactie, dan de kop. */
    rerender(<BatchNow {...props({ batch: { status: 'maturing', maturation_until: day(10) } })} />);
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-now-headline'));
    /* Niet weg uit een venster of een veld buiten het Nu-paneel. */
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    outside.focus();
    rerender(<BatchNow {...props({ batch: { status: 'released' } })} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(outside).toHaveFocus();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    dialog.appendChild(button);
    document.body.appendChild(dialog);
    button.focus();
    rerender(<BatchNow {...props({ batch: { status: 'released' }, evalCount: 1 })} />);
    rerender(<BatchNow {...props({ batch: { status: 'released', label: { finished_at: '2026-12-01' } } })} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(button).toHaveFocus();
    /* Een veld in het Nu-paneel zelf: de focus gaat wel mee. */
    dialog.remove();
    outside.remove();
    rerender(<BatchNow {...props({ batch: { status: 'bottled' } })} />);
    await waitFor(() => expect(screen.getByRole('button', { name: L.actMature })).toHaveFocus());
    screen.getByRole('textbox', { name: L.matDays }).focus();
    rerender(<BatchNow {...props({ batch: { status: 'weighed' } })} />);
    await waitFor(() => expect(screen.getByRole('button', { name: L.actBottle })).toHaveFocus());
  });

  test('a click within 600 ms of a stage change does nothing; after that it acts', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    const { rerender } = ui({ batch: { status: 'weighed' } });
    rerender(<BatchNow {...props({ batch: { status: 'bottled' } })} />);
    now.mockReturnValue(10_000 + STAGE_GUARD_MS - 1);
    await act(async () => screen.getByRole('button', { name: L.actMature }).click());
    expect(acts.moveBatch).not.toHaveBeenCalled();
    now.mockReturnValue(10_000 + STAGE_GUARD_MS);
    await act(async () => screen.getByRole('button', { name: L.actMature }).click());
    expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', 28, { from: expect.any(String) });
    /* The same stage again does not restart the guard. */
    rerender(<BatchNow {...props({ batch: { status: 'bottled' }, defaultMaturationDays: 14 })} />);
    await act(async () => screen.getByRole('button', { name: L.actMature }).click());
    expect(acts.moveBatch).toHaveBeenCalledTimes(2);
  });

  test('a stage change announces "Step reached", lights up the new step for a moment, and not on first paint', () => {
    vi.useFakeTimers();
    const announce = () => screen.getByTestId('now-announce').textContent;
    const ringed = () => document.querySelectorAll('.animate-pop.ring-4').length;
    const { rerender } = ui({ batch: { status: 'weighed' } });
    expect(announce()).toBe('');
    expect(ringed()).toBe(0);
    rerender(<BatchNow {...props({ batch: { status: 'bottled' } })} />);
    expect(announce()).toBe(L.hStepReached.replace('{stage}', L.bsBottled));
    expect(ringed()).toBe(1);
    act(() => vi.advanceTimersByTime(1200));
    expect(ringed()).toBe(0);
    expect(announce()).toBe(L.hStepReached.replace('{stage}', L.bsBottled));
    /* Finished: no step is running, the last step is the one reached. Rejected: no step at all. */
    rerender(<BatchNow {...props({ batch: { status: 'released', label: { finished_at: '2026-12-01T10:00:00Z' } } })} />);
    expect(announce()).toBe(L.hStepReached.replace('{stage}', L.bsFinished));
    rerender(<BatchNow {...props({ batch: { status: 'rejected' } })} />);
    expect(announce()).toBe(L.hStepReached.replace('{stage}', L.bsRejected));
    expect(ringed()).toBe(0);
    vi.useRealTimers();
  });

  test('the primary carries the marker weigh mode returns focus to', () => {
    ui();
    expect(document.querySelector('[data-now-primary]')).toBe(primaries()[0]);
  });

  test('quiet actions: print, edit weights, make the label as a dialog or through the label page', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const onMode = vi.fn();
    window.addEventListener('scentlab:weigh-mode', onMode);
    const first = ui();
    await user.click(screen.getByRole('button', { name: L.bPrintSheet }));
    expect(print).toHaveBeenCalled();
    first.unmount();
    const second = ui({ batch: { status: 'weighed' } });
    await user.click(screen.getByRole('button', { name: L.hEditWeights }));
    expect((onMode.mock.calls[0][0] as CustomEvent).detail).toEqual({ view: 'lines' });
    second.unmount();
    /* With a public link: the studio as a dialog, with the live bottle size from the pack store. */
    const studio = { batchId: 'b1', bottleMl: 30 } as Any;
    const third = ui({ batch: { status: 'bottled' }, labelModal: { title: 'Label B-1', studio } });
    await user.click(screen.getByRole('button', { name: L.hMakeLabel }));
    expect(await screen.findByTestId('studio')).toBeInTheDocument();
    expect(kids.studio.bottleMl).toBe(30);
    const off = packStore('b1').register({ bottles: vi.fn(), ml: vi.fn(), flush: vi.fn(async () => {}) });
    act(() => packStore('b1').publish({ bottles: '2', ml: '15', save: 'idle' }));
    expect(kids.studio.bottleMl).toBe(15);
    act(() => kids.studio.onClose());
    await waitFor(() => expect(screen.queryByTestId('studio')).not.toBeInTheDocument());
    third.unmount();
    /* Without one: save what is pending, then the label page. */
    const flush = vi.fn(async () => {});
    off();
    const off2 = packStore('b1').register({ bottles: vi.fn(), ml: vi.fn(), flush });
    ui({ batch: { status: 'bottled' }, missing: ['Rose'] });
    await user.click(screen.getByRole('button', { name: L.hMakeLabel }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1/label'));
    expect(flush).toHaveBeenCalled();
    off2();
    window.removeEventListener('scentlab:weigh-mode', onMode);
  });

  test('more bottles than the batch holds warns under the bottle fields, with what fits (B13)', () => {
    const off = packStore('b1').register({ bottles: vi.fn(), ml: vi.fn(), flush: vi.fn(async () => {}) });
    ui({ batch: { status: 'bottled' }, estimatedMl: 55.7 });
    act(() => packStore('b1').publish({ bottles: '2', ml: '30', save: 'idle' }));
    expect(screen.getByTestId('pack-warning')).toHaveTextContent('60 ml planned, about 55.7 ml available. Fits: 1 × 30 + 1 × 25 ml');
    act(() => packStore('b1').publish({ bottles: '1', ml: '56', save: 'idle' }));
    expect(screen.queryByTestId('pack-warning')).not.toBeInTheDocument();
    off();
  });
});

describe('BatchNow: verdict, quick note, calendar, next version (WP3)', () => {
  test('Finish without a verdict shows the message, focuses the verdict and does not move; the verdict keeps summary and items', async () => {
    const user = userEvent.setup();
    const review = { verdict: null, summary: 'Soft', items: { m1: { balance: 'too_weak' as const } } };
    ui({ batch: { status: 'released', label: { review } }, evalCount: 1 });
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    expect(screen.getByRole('alert')).toHaveTextContent(L.hVerdictFirst);
    const group = screen.getByRole('group', { name: L.hVerdict });
    expect(within(group).getAllByRole('button')[0]).toHaveFocus();
    expect(acts.moveBatch).not.toHaveBeenCalled();
    await user.click(within(group).getByRole('button', { name: L.fAdjust }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await waitFor(() => expect(acts.saveBatchReview).toHaveBeenCalledWith('b1', { verdict: 'adjust', summary: 'Soft', items: { m1: { balance: 'too_weak' } } }));
    await user.click(screen.getByRole('button', { name: L.actFinish }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'finished', undefined, { from: expect.any(String) }));
  });

  test('Finish without evaluating asks for the verdict the same way; locked shows no verdict control', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'released' } });
    await user.click(screen.getByRole('button', { name: L.hFinishNoEval }));
    expect(screen.getByRole('alert')).toHaveTextContent(L.hVerdictFirst);
    expect(confirm.fn).not.toHaveBeenCalled();
    unmount();
    ui({ batch: { status: 'released', locked: true, label: keep }, evalCount: 1, testerNotes: 2 });
    expect(screen.queryByRole('group', { name: L.hVerdict })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: L.hTesterNotes.replace('{n}', '2') })).toBeInTheDocument();
  });

  test('finished shows the verdict; Create v{n} from actual weights saves the review, calls the SA with the items and opens the atelier', async () => {
    const user = userEvent.setup();
    const fromActuals = { items: [{ material_id: 'm1', grams: 1.25 }], changes: [{ name: 'Iso E', from: 2.4, to: 2.544 }], kept: 6, allWithin: false, note: 'From B-1.', next: 4 };
    ui({ batch: { status: 'released', label: { finished_at: '2026-12-01', review: { verdict: 'keep', summary: '', items: {} } } }, formula: { id: 'f1', status: 'testing' }, fromActuals });
    expect(screen.getByText(L.fKeep)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Create v4 from actual weights' });
    /* Eerst een voorvertoning (B15); annuleren maakt niets. */
    confirm.fn.mockResolvedValueOnce(false);
    await user.click(button);
    expect(confirm.fn).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Create v4 from actual weights?', body: 'Changes: Iso E 2.400 → 2.544 g. 6 lines within tolerance stay as in the formula.', confirmLabel: 'Create v4' }),
    );
    expect(acts.createVersionFromBatchReview).not.toHaveBeenCalled();
    acts.createVersionFromBatchReview.mockResolvedValueOnce({ ok: false });
    await user.click(button);
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith(L.errSave));
    expect(acts.createVersionFromBatchReview).toHaveBeenCalledWith('b1', { items: fromActuals.items, note: 'From B-1.' });
    await user.click(button);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=5'));
    /* E1: the button stays busy until the atelier is there; a second click makes no second version. */
    expect(button).toHaveAttribute('aria-busy', 'true');
    const calls = acts.createVersionFromBatchReview.mock.calls.length;
    const asked = confirm.fn.mock.calls.length;
    await user.click(button);
    expect(acts.createVersionFromBatchReview).toHaveBeenCalledTimes(calls);
    expect(confirm.fn).toHaveBeenCalledTimes(asked);
  });

  test('E1: without a version number the atelier opens on the formula; a version made from this batch is a link, not a button', async () => {
    const user = userEvent.setup();
    const fromActuals = { items: [{ material_id: 'm1', grams: 1.25 }], changes: [], kept: 0, allWithin: true, note: 'From B-1.', next: 5 };
    const label = { finished_at: '2026-12-01', review: { verdict: 'keep', summary: '', items: {} } };
    const { unmount } = ui({ batch: { status: 'released', label }, formula: { id: 'f1', status: 'testing' }, fromActuals });
    acts.createVersionFromBatchReview.mockResolvedValueOnce({ ok: true, formulaId: 'f2' });
    await user.click(screen.getByRole('button', { name: 'Create v5 from actual weights' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenLastCalledWith('/app/atelier/f2?tab=lab&v='));
    unmount();
    ui({ batch: { status: 'released', label }, formula: { id: 'f1', status: 'testing' }, fromActuals: { ...fromActuals, made: { version: 4, href: '/app/atelier/f1?tab=lab&v=4' } } });
    expect(screen.queryByRole('button', { name: /from actual weights/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'v4 made from this batch · Open' })).toHaveAttribute('href', '/app/atelier/f1?tab=lab&v=4');
  });

  test('a quick note from the Now panel appends through the notes store; without the notes column there is none', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ batch: { status: 'bottled' } });
    expect(screen.queryByRole('button', { name: L.hQuickNote })).not.toBeInTheDocument();
    unmount();
    ui({ batch: { status: 'bottled' }, notes: 'Old' });
    await user.click(screen.getByRole('button', { name: L.hQuickNote }));
    const dialog = await screen.findByRole('dialog', { name: L.hQuickNote });
    await user.type(within(dialog).getByRole('textbox', { name: L.hNote }), 'rested');
    await user.click(within(dialog).getByRole('button', { name: L.hNoteAdd }));
    await waitFor(() => expect(acts.saveBatchNotes).toHaveBeenCalledWith('b1', expect.stringMatching(/^Old\n\[[^\]]+\] rested$/)));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('Add to calendar downloads the smell schedule as .ics, while maturing and from the chosen days when bottled', async () => {
    const user = userEvent.setup();
    const texts: string[] = [];
    Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (void b.text().then((t) => texts.push(t)), 'blob:x')), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    /* Zonder schema: een lege agenda. */
    const empty = ui({ batch: { status: 'maturing', maturation_until: day(14), number: 'B-1' } });
    await user.click(screen.getByRole('button', { name: L.hAddCalendar }));
    await waitFor(() => expect(texts).toHaveLength(1));
    expect(texts.shift()).not.toContain('BEGIN:VEVENT');
    empty.unmount();
    click.mockClear();
    const points = [{ key: 'd14' as const, day: 14, date: day(3), state: 'upcoming' as const, remind: false }];
    const { unmount } = render(<BatchNow {...props({ batch: { status: 'maturing', maturation_until: day(14), number: 'B-1' } })} smell={{ points, next: points[0] }} />);
    await user.click(screen.getByRole('button', { name: L.hAddCalendar }));
    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(texts[0]).toContain('SUMMARY:Smell B-1: day 14'));
    unmount();
    /* Afgevuld: de momenten uit de gekozen rijptijd; zonder geldige rijptijd geen knop. Zonder nummer heet het bestand "batch". */
    ui({ batch: { status: 'bottled' }, defaultMaturationDays: 10 });
    await user.click(screen.getByRole('button', { name: L.hAddCalendar }));
    await waitFor(() => expect(texts).toHaveLength(2));
    expect(texts[1].match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(texts[1]).toContain(`DTSTART;VALUE=DATE:${day(10).replace(/-/g, '')}`);
    const field = screen.getByRole('textbox', { name: L.matDays });
    await user.clear(field);
    expect(screen.queryByRole('button', { name: L.hAddCalendar })).not.toBeInTheDocument();
    await user.type(field, '400');
    expect(screen.queryByRole('button', { name: L.hAddCalendar })).not.toBeInTheDocument();
    click.mockRestore();
  });
});

function plural3() {
  return L.bFillTitle.replace('{n}', '3');
}

describe('BatchNow: round 2 (review fixes)', () => {
  test('C4: when the primary that had focus disappears (Log smell after saving), focus goes to the headline, not <body>', async () => {
    const until = day(21);
    const { rerender } = ui({ batch: { status: 'maturing', maturation_until: until }, smellDue: 7 });
    const logSmell = screen.getByRole('button', { name: L.fLogSmell });
    logSmell.focus();
    /* Saved: nothing is due any more, the primary is gone and the browser drops focus to <body>. */
    rerender(<BatchNow {...props({ batch: { status: 'maturing', maturation_until: until } })} />);
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-now-headline'));
    /* Focus somewhere else on the page: left alone. */
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    rerender(<BatchNow {...props({ batch: { status: 'maturing', maturation_until: until }, smellDue: 7 })} />);
    await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(outside).toHaveFocus();
    outside.remove();
  });

  test('C6: a move the server refuses because the batch moved elsewhere says "Already changed" and refreshes', async () => {
    const user = userEvent.setup();
    acts.moveBatch.mockResolvedValueOnce({ ok: false, reason: 'changed' } as Any);
    ui({ batch: { status: 'weighed' } });
    await user.click(screen.getByRole('button', { name: L.actBottle }));
    await waitFor(() => expect(lastToast()).toMatchObject({ id: 'batch-move:b1', message: L.hAlreadyChanged, tone: 'warn' }));
    expect(nav.router.refresh).toHaveBeenCalled();
    expect(toast.flash).not.toHaveBeenCalled();
  });

  test('C6: the toast Undo sends the expected stage; a stale one (other tab) is refused by the server', async () => {
    const user = userEvent.setup();
    ui({ batch: { status: 'bottled' } });
    await user.click(screen.getByRole('button', { name: L.actMature }));
    await waitFor(() => expect(lastToast().message).toBe('Moved to Maturing'));
    acts.moveBatch.mockResolvedValueOnce({ ok: false, reason: 'changed' } as Any);
    await act(async () => lastToast().action.run());
    expect(acts.moveBatch).toHaveBeenLastCalledWith('b1', 'bottled', undefined, { from: 'macerating' });
    expect(lastToast()).toMatchObject({ id: 'batch-move:b1', message: L.hAlreadyChanged });
    /* Reopen from finished passes `from` too; refused: the same message. */
    acts.reopenBatch.mockResolvedValueOnce({ ok: false, changed: true } as Any);
    ui({ batch: { status: 'released', label: { finished_at: '2026-12-01' } } });
    await user.click(screen.getByRole('button', { name: L.reopenBatch }));
    await waitFor(() => expect(acts.reopenBatch).toHaveBeenCalledWith('b1', { from: 'finished' }));
    await waitFor(() => expect(lastToast().message).toBe(L.hAlreadyChanged));
  });
});

describe('BatchNow: going on with a mixed batch', () => {
  const nowMix = (o: Any = {}) => ({ part: null, adding: null, carrier: false, variants: null, left: 0.27, editable: true, ...o });
  const mix = (o: Any = {}) => ({ left: 0.27, total: 4.02, split: false, part: null, ...o });
  const weighed = { batch: { status: 'weighed' }, weigh: { done: 4, total: 4 } };

  test('weighed: smell and adjust, split, or add alcohol', async () => {
    const user = userEvent.setup();
    const seen: Any[] = [];
    const off = onMix((detail) => seen.push(detail));
    const { unmount } = ui({ ...weighed, nowMix: nowMix(), mix: mix() });
    expect(primaries().map((el) => el.textContent)).toEqual(['Split into variants']);
    expect(screen.getByRole('heading', { name: 'Weighed. Now smell it.' })).toBeInTheDocument();
    for (const name of ['Split into variants', 'Add alcohol']) await user.click(screen.getByRole('button', { name }));
    unmount();
    ui({ ...weighed, nowMix: nowMix({ carrier: true }), mix: mix(), tune: { wish: 'sweeter', log: [] }, aiEnabled: true });
    expect(screen.getByRole('button', { name: 'Ask Lumen what to add' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Pick a material yourself' }));
    await user.click(screen.getByRole('button', { name: 'Split into variants' }));
    expect(seen).toEqual([{ panel: 'split' }, { panel: 'add', focus: 'alcohol' }, { panel: 'add', focus: 'material', lines: [], why: 'sweeter' }, { panel: 'split' }]);
    off();
  });

  test('a variant starts macerating with its own days; a whole batch can too', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ ...weighed, canRest: true, nowMix: nowMix({ variantOf: { roundId: 'r1' } }), mix: mix({ part: { number: 'B-1', mod: 'B', roundId: 'r1' } }), tune: { wish: 'sweeter', log: ['0.05 g Vanillin'] } });
    expect(primaries().map((el) => el.textContent)).toEqual(['Start macerating']);
    expect(screen.getByRole('link', { name: 'All variants' })).toHaveAttribute('href', '/app/rounds/r1');
    /* Something was added already: the wish is done. */
    expect(screen.getByRole('textbox', { name: /What do you smell/ })).toHaveValue('');
    await waitFor(() => expect(document.querySelector('[data-now-primary]')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Start macerating' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '42 days' }));
    acts.moveBatch.mockResolvedValueOnce({ ok: true });
    await user.click(within(dialog).getByRole('button', { name: 'Start macerating' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'macerating', 42, { from: 'weighed' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    unmount();
    ui({ ...weighed, canRest: true, nowMix: nowMix(), mix: mix(), defaultMaturationDays: 21, locale: 'nl' });
    await user.click(screen.getByRole('button', { name: 'In één geheel macereren' }));
    const nl = await screen.findByRole('dialog');
    expect(within(nl).getByRole('textbox', { name: /^Dagen/ })).toHaveValue('21');
    await user.click(within(nl).getByRole('button', { name: 'Annuleer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('split already: to the variants, and what is left', async () => {
    const seen: Any[] = [];
    const off = onMix((detail) => seen.push(detail));
    const { unmount } = ui({ ...weighed, nowMix: nowMix({ variants: { roundId: 'r1' } }), mix: mix({ split: true }) });
    expect(screen.getByRole('link', { name: 'Open the variants' })).toHaveAttribute('href', '/app/rounds/r1');
    expect(screen.getByText('0.27 g left of 4.02 g')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use the last 0.27 g' }));
    expect(seen).toEqual([{ panel: 'split', last: true }]);
    off();
    unmount();
    ui({ ...weighed, nowMix: nowMix({ variants: { roundId: 'r1' }, left: 0 }), mix: mix({ split: true, left: 0 }), locale: 'nl' });
    expect(screen.queryByText(/0,27/)).toBeNull();
  });

  test('a variant that still has to be poured goes to the shared sheet', () => {
    ui({ nowMix: nowMix({ part: { roundId: 'r1' } }), mix: mix({ part: { number: 'B-1', mod: 'B' } }) });
    expect(screen.getByRole('link', { name: /Weigh.*together|variants/i })).toHaveAttribute('href', '/app/rounds/r1');
    expect(screen.getByRole('heading', { name: /B-1/ })).toBeInTheDocument();
  });

  test('an addition: only the new lines, and a way back', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ weigh: { done: 0, total: 2 }, nowMix: nowMix({ adding: { started: false } }), mix: mix() });
    expect(screen.getByRole('heading', { name: 'Weigh 2 more lines' })).toBeInTheDocument();
    unmount();
    ui({ weigh: { done: 0, total: 1 }, nowMix: nowMix({ adding: { started: false } }), mix: mix() });
    expect(screen.getByRole('heading', { name: 'Weigh 1 more line' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Weigh · 1 line' })).toBeInTheDocument();
    const cancel = () => user.click(screen.getByRole('button', { name: 'Cancel addition' }));
    await cancel();
    expect(mixActs.cancelAddition).toHaveBeenCalledWith('b1');
    expect(toast.flash).not.toHaveBeenCalled();
    mixActs.cancelAddition.mockResolvedValueOnce({ ok: false, reason: 'started' });
    await cancel();
    expect(toast.flash).toHaveBeenLastCalledWith('You’ve already weighed part of it.');
    mixActs.cancelAddition.mockRejectedValueOnce(new Error('x'));
    await cancel();
    expect(toast.flash).toHaveBeenLastCalledWith('Couldn’t cancel the addition. Try again.');
  });

  test('bottling from the More menu', async () => {
    ui({ ...weighed, nowMix: nowMix(), mix: mix() });
    act(() => openMix({ panel: 'split' }));
    expect(acts.moveBatch).not.toHaveBeenCalled();
    act(() => openMix({ panel: 'bottle' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, expect.anything()));
  });

  test('bottling when the own process ends here', async () => {
    ui({ ...weighed, board: [{ key: 'planned' }, { key: 'weighed' }], nowMix: nowMix(), mix: mix() });
    act(() => openMix({ panel: 'bottle' }));
    await waitFor(() => expect(acts.moveBatch).toHaveBeenCalledWith('b1', 'bottled', undefined, expect.anything()));
  });
});
