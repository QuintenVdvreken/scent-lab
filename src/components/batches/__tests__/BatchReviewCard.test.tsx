// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({
  saveBatchReview: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  createVersionFromBatchReview: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; formulaId?: string; version?: number }> => ({ ok: true, formulaId: 'f1', version: 3 })),
}));
vi.mock('@/app/actions/batches', () => acts);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const notice = vi.hoisted(() => ({ ok: true }));
vi.mock('@/components/ai/AiNotice', () => ({ requestAiNotice: async () => notice.ok }));

import BatchReviewCard, { type ReviewIngredient } from '@/components/batches/BatchReviewCard';
import { resetReviewStores } from '@/components/batches/reviewStore';
import { dict } from '@/lib/i18n/dict';

const L: Record<string, string> = {
  fTop: 'Top',
  fHeart: 'Heart',
  fBase: 'Base',
  errSave: 'Not saved',
  revTitle: 'Review',
  revHelp: 'help',
  revFlaggedCount: '{n} flagged',
  revLocked: 'Locked review',
  revVerdictLabel: 'Verdict',
  revVerdictKeep: 'Keep',
  revVerdictAdjust: 'Adjust',
  revVerdictReject: 'Reject',
  revSummaryLabel: 'Summary',
  revSummaryPh: 'How was it?',
  revScentsTitle: 'Per scent',
  bIngrEditDone: 'Hide solvents',
  revShowSolvents: 'Show solvents',
  revTooStrong: 'Too strong',
  revBalanced: 'Balanced',
  revTooWeak: 'Too weak',
  revAddNote: 'Note',
  revNotePh: 'What do you notice?',
  revApplyVersionBusy: 'Making…',
  revApplyVersion: 'Make a new version',
  revApplyVersionHint: 'From v{v} to v{next}',
};
const ITEMS: ReviewIngredient[] = [
  { id: 'i1', materialId: 'iso', name: 'Iso E Super', dilution: 100, isSolvent: false, notePosition: 'base', grams: 5 },
  { id: 'i2', materialId: 'rose', name: 'Rose', dilution: 10, isSolvent: false, notePosition: 'heart', grams: 3 },
  { id: 'i3', materialId: 'alc', name: 'Alcohol', dilution: 100, isSolvent: true, notePosition: null, grams: 2 },
  { id: 'i4', materialId: 'iso', name: 'Iso E Super (2)', dilution: 100, isSolvent: false, notePosition: 'top', grams: 0 },
];
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
const ui = (over: Partial<React.ComponentProps<typeof BatchReviewCard>> = {}) =>
  render(<BatchReviewCard batchId="b1" items={ITEMS} locked={false} L={{ ...(over.locale === 'nl' ? dict.nl : dict.en), ...L }} {...over} />);
const row = (name: string) => screen.getByRole('group', { name }).parentElement!.parentElement as HTMLElement;
const fetchMock = vi.fn();

beforeEach(() => {
  nav.reset();
  resetReviewStores();
  acts.saveBatchReview.mockClear();
  notice.ok = true;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('BatchReviewCard: review', () => {
  test('with the verdict in the Now panel the card only shows it, read-only (B11)', () => {
    const { rerender } = ui({ verdictInPanel: true, initialReview: { verdict: null, summary: '', items: {} } });
    expect(screen.getByTestId('review-verdict-ro')).toHaveTextContent('No verdict yet · choose it in the panel above');
    expect(screen.queryByRole('group', { name: 'Verdict' })).not.toBeInTheDocument();
    for (const [verdict, word] of [['keep', 'Keep'], ['adjust', 'Adjust'], ['reject', 'Reject']] as const) {
      resetReviewStores();
      rerender(<BatchReviewCard key={verdict} batchId={`b-${verdict}`} items={ITEMS} locked={false} verdictInPanel L={{ ...dict.en, ...L }} initialReview={{ verdict, summary: '', items: {} }} />);
      expect(screen.getByTestId('review-verdict-ro')).toHaveTextContent(`Verdict: ${word} · change it in the panel above`);
    }
  });

  test('rows sorted by weight with tier, share and dilution; solvents on request', async () => {
    const user = userEvent.setup();
    ui();
    expect(screen.getAllByRole('group').slice(1).map((g) => g.getAttribute('aria-label'))).toEqual(['Iso E Super', 'Rose', 'Iso E Super (2)']);
    expect(row('Rose')).toHaveTextContent('Heart·30%·10%');
    await user.click(screen.getByRole('button', { name: 'Show solvents' }));
    expect(screen.getByRole('group', { name: 'Alcohol' })).toBeInTheDocument();
    expect(row('Alcohol')).toHaveTextContent('20%');
    await user.click(screen.getByRole('button', { name: 'Hide solvents' }));
    expect(screen.queryByRole('group', { name: 'Alcohol' })).not.toBeInTheDocument();
  });

  test('verdict, balance and notes autosave; toggling off; a flagged count; blur saves at once', async () => {
    const user = userEvent.setup();
    ui();
    const verdict = screen.getByRole('group', { name: 'Verdict' });
    await user.click(within(verdict).getByRole('button', { name: 'Keep' }));
    await wait(200);
    expect(acts.saveBatchReview).toHaveBeenLastCalledWith('b1', { verdict: 'keep', summary: '', items: {} });
    await user.click(within(verdict).getByRole('button', { name: 'Keep' }));
    await user.click(within(verdict).getByRole('button', { name: 'Reject' }));
    await wait(200);
    expect(acts.saveBatchReview).toHaveBeenLastCalledWith('b1', expect.objectContaining({ verdict: 'reject' }));
    await user.click(within(screen.getByRole('group', { name: 'Rose' })).getByRole('button', { name: 'Too weak' }));
    await user.click(within(screen.getByRole('group', { name: 'Iso E Super' })).getByRole('button', { name: 'Too strong' }));
    expect(screen.getByText('2 flagged')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Iso E Super' })).getByRole('button', { name: 'Too strong' }));
    await user.click(within(screen.getByRole('group', { name: 'Iso E Super (2)' })).getByRole('button', { name: 'Balanced' }));
    expect(screen.getByText('1 flagged')).toBeInTheDocument();
    // notes open and close; typing a note keeps it open
    const noteBtn = screen.getByRole('button', { name: 'Note: Rose' });
    await user.click(noteBtn);
    expect(noteBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(noteBtn);
    expect(screen.queryByRole('textbox', { name: 'Note: Rose' })).not.toBeInTheDocument();
    await user.click(noteBtn);
    await user.type(screen.getByRole('textbox', { name: 'Note: Rose' }), 'thin');
    await user.click(noteBtn);
    expect(screen.getByRole('textbox', { name: 'Note: Rose' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), 'Nice');
    await user.tab();
    await waitFor(() =>
      expect(acts.saveBatchReview).toHaveBeenLastCalledWith('b1', {
        verdict: 'reject',
        summary: 'Nice',
        items: { rose: { balance: 'too_weak', note: 'thin' }, iso: { balance: 'balanced' } },
      }),
    );
    // blur with nothing new does nothing
    const count = acts.saveBatchReview.mock.calls.length;
    fireEvent.blur(screen.getByRole('textbox', { name: 'Summary' }));
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(count);
  });

  test('edits during a save are saved after it; a failed save offers a retry', async () => {
    const user = userEvent.setup();
    let release: (v: Any) => void = () => {};
    acts.saveBatchReview.mockReturnValueOnce(new Promise((r) => (release = r)));
    ui();
    await user.click(within(screen.getByRole('group', { name: 'Verdict' })).getByRole('button', { name: 'Adjust' }));
    await wait(200);
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(1);
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), 'x');
    fireEvent.blur(screen.getByRole('textbox', { name: 'Summary' })); // while saving: skipped
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(1);
    await act(async () => release({ ok: true }));
    await waitFor(() => expect(acts.saveBatchReview).toHaveBeenCalledTimes(2));
    acts.saveBatchReview.mockResolvedValueOnce({ ok: false });
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), 'y');
    await wait(700);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument());
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(4);
    // after another failure, leaving the field saves again
    acts.saveBatchReview.mockResolvedValueOnce({ ok: false });
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), 'z');
    await wait(700);
    await screen.findByRole('button', { name: 'Retry' });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Summary' }));
    await waitFor(() => expect(acts.saveBatchReview).toHaveBeenCalledTimes(6));
  });

  test('an earlier review opens its notes; legacy notes by line id; a locked review is read-only', async () => {
    const initialReview = {
      verdict: 'adjust' as const,
      summary: 'Before',
      items: { iso: { balance: 'too_strong' as const, note: ' heavy ' }, i2: { balance: 'balanced' as const, note: '' }, x: { balance: null } },
    };
    const { unmount } = ui({ initialReview, items: [...ITEMS, { id: 'i5', materialId: '', name: 'Loose', dilution: 100, isSolvent: false, notePosition: null, grams: 1 }] });
    expect(screen.getByRole('textbox', { name: 'Note: Iso E Super' })).toHaveValue(' heavy ');
    expect(within(screen.getByRole('group', { name: 'Rose' })).getByRole('button', { name: 'Balanced' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.setup().click(within(screen.getByRole('group', { name: 'Loose' })).getByRole('button', { name: 'Too weak' }));
    await wait(200);
    expect((acts.saveBatchReview.mock.calls[0][1] as Any).items.i5).toEqual({ balance: 'too_weak' });
    unmount();
    ui({ initialReview, locked: true });
    expect(screen.getByText('Locked review')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Verdict' })).getByRole('button', { name: 'Adjust' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Summary' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Note:/ })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Note: Iso E Super' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Summary' }), { target: { value: 'x' } });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Summary' }));
    await wait(700);
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Advice from Lumen/)).not.toBeInTheDocument();
  });

  test('no items: no per-scent list; zero grams show 0%; a note on a fresh row; a pending save survives unmount', async () => {
    const user = userEvent.setup();
    const { unmount } = ui({ items: [] });
    expect(screen.queryByText('Per scent')).not.toBeInTheDocument();
    unmount();
    const second = ui({ items: [{ ...ITEMS[0], grams: 0 }] });
    expect(row('Iso E Super')).toHaveTextContent('0%');
    expect(screen.queryByRole('button', { name: 'Show solvents' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Note: Iso E Super' }));
    await user.type(screen.getByRole('textbox', { name: 'Note: Iso E Super' }), 'a');
    second.unmount();
    expect(acts.saveBatchReview).not.toHaveBeenCalled();
    /* De review staat in een gedeelde winkel: wat je typte, gaat niet verloren als het tabblad verdwijnt. */
    await wait(700);
    expect(acts.saveBatchReview).toHaveBeenCalledWith('b1', { verdict: null, summary: '', items: { iso: { note: 'a' } } });
  });
});

describe('BatchReviewCard: shared review store', () => {
  test('a new server review fills the card, but never over an unsaved edit', async () => {
    const user = userEvent.setup();
    const L2 = { ...dict.en, ...L };
    const { rerender } = render(<BatchReviewCard batchId="b1" items={ITEMS} locked={false} L={L2} initialReview={{ verdict: null, summary: 'one', items: {} }} />);
    rerender(<BatchReviewCard batchId="b1" items={ITEMS} locked={false} L={L2} initialReview={{ verdict: 'keep', summary: 'two', items: {} }} />);
    expect(screen.getByRole('textbox', { name: 'Summary' })).toHaveValue('two');
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), '!');
    rerender(<BatchReviewCard batchId="b1" items={ITEMS} locked={false} L={L2} initialReview={{ verdict: 'keep', summary: 'three', items: {} }} />);
    expect(screen.getByRole('textbox', { name: 'Summary' })).toHaveValue('two!');
    expect(document.getElementById('review')).toBe(screen.getByRole('region', { name: /Review/ }));
  });
});

describe('BatchReviewCard: new versions and Lumen', () => {
  test('the apply call to action appears with adjust or a flag and opens the new version', async () => {
    const user = userEvent.setup();
    ui({ hasFormula: true, formulaVersion: 2, aiEnabled: false });
    expect(screen.queryByRole('button', { name: 'Make a new version' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Rose' })).getByRole('button', { name: 'Too weak' }));
    expect(screen.getByText('From v2 to v3')).toBeInTheDocument();
    let release: (v: Any) => void = () => {};
    acts.createVersionFromBatchReview.mockReturnValueOnce(new Promise((r) => (release = r)));
    await user.click(screen.getByRole('button', { name: 'Make a new version' }));
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(1); // pending edits first
    expect(screen.getByRole('button', { name: 'Making…' })).toBeDisabled();
    await act(async () => release({ ok: true, formulaId: 'f1', version: 3 }));
    expect(acts.createVersionFromBatchReview).toHaveBeenCalledWith('b1');
    expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=3');
    acts.createVersionFromBatchReview.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Make a new version' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Not saved'));
    acts.createVersionFromBatchReview.mockResolvedValueOnce({ ok: true, formulaId: 'f2' });
    await user.click(screen.getByRole('button', { name: 'Make a new version' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenLastCalledWith('/app/atelier/f2?tab=lab&v='));
  });

  test('without a version number there is no hint', async () => {
    ui({ hasFormula: true, aiEnabled: false, initialReview: { verdict: 'adjust', summary: '', items: {} } });
    expect(screen.getByRole('button', { name: 'Make a new version' })).toBeInTheDocument();
    expect(screen.queryByText(/From v/)).not.toBeInTheDocument();
  });

  test('Lumen analyses the batch, shows changes and makes a version from them', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        say: 'Softer heart',
        analysis: 'Rose is thin',
        model: 'groq:llama-3.3',
        changes: [
          { material_id: 'rose', name: 'Rose', action: 'increase', suggested_grams: 4, reason: 'more body' },
          { material_id: 'iso', name: 'Iso E Super', action: 'remove', suggested_grams: 5, reason: '' },
          { material_id: 'new', name: 'Musk', action: 'add', suggested_grams: 1, reason: '' },
        ],
      }),
    });
    ui({ hasFormula: true, formulaVersion: 2, evalCount: 1 });
    expect(screen.getByText('1 evaluation')).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/Focus \(optional\)/), '  longer  ');
    await user.type(screen.getByRole('textbox', { name: 'Summary' }), 'x');
    // a click without leaving the field: the pending save runs first
    fireEvent.click(screen.getByRole('button', { name: 'Analyze batch with AI' }));
    await waitFor(() => expect(screen.getByText('Softer heart')).toBeInTheDocument());
    expect(acts.saveBatchReview).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ task: 'batch_review', batchId: 'b1', instruction: 'longer' });
    expect(screen.getByText('Rose is thin')).toBeInTheDocument();
    expect(screen.getByText('llama-3.3')).toBeInTheDocument();
    const rose = screen.getByText('Rose', { selector: 'span.font-medium' }).closest('li')!;
    expect(rose).toHaveTextContent('more bodyincrease3.00 g → 4.00 g');
    expect(screen.getByText('Musk').closest('li')).toHaveTextContent('add0.00 g → 1.00 g');
    let release: (v: Any) => void = () => {};
    acts.createVersionFromBatchReview.mockReturnValueOnce(new Promise((r) => (release = r)));
    await user.click(screen.getByRole('button', { name: 'Create v3 with AI proposal' }));
    expect(screen.getByRole('button', { name: 'Making…' })).toBeDisabled();
    await act(async () => release({ ok: true, formulaId: 'f1', version: 3 }));
    expect(acts.createVersionFromBatchReview).toHaveBeenCalledWith('b1', {
      items: [
        { material_id: 'rose', grams: 4 },
        { material_id: 'iso', grams: 0 },
        { material_id: 'new', grams: 1 },
      ],
      note: 'Rose is thin',
    });
  });

  test('Lumen errors: a server error, a network error, an empty answer, a declined notice; Dutch texts', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: 'ai-off' }) })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ok: true, json: async () => Promise.reject(new Error('bad json')) });
    ui({ hasFormula: true, evalCount: 3, locale: 'nl' });
    expect(screen.getByText('Advies van Lumen')).toBeInTheDocument();
    expect(screen.getByText('3 beoordelingen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyseer batch met AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI staat uit in je accountinstellingen.');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).instruction).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Analyseer batch met AI' }));
    expect(await screen.findByText('Netwerkfout tijdens batch-analyse.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyseer batch met AI' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Maak v2 met AI-voorstel' })).toBeInTheDocument();
    notice.ok = false;
    await user.click(screen.getByRole('button', { name: 'Analyseer batch met AI' }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test('a busy analysis label; Dutch action words; one evaluation in Dutch', async () => {
    const user = userEvent.setup();
    let release: (v: Any) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((r) => (release = r)));
    ui({ hasFormula: true, evalCount: 1, locale: 'nl' });
    expect(screen.getByText('1 beoordeling')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyseer batch met AI' }));
    expect(screen.getByRole('button', { name: 'Analyseren…' })).toBeDisabled();
    await act(async () =>
      release({
        ok: true,
        json: async () => ({
          say: 'x',
          analysis: '',
          changes: ['increase', 'decrease', 'add', 'remove', 'keep'].map((action, i) => ({ material_id: `m${i}`, name: `M${i}`, action, suggested_grams: 1, reason: '' })),
        }),
      }),
    );
    expect(screen.getAllByRole('listitem').map((li) => li.textContent?.match(/^M\d(\D+?)\d/)?.[1])).toEqual(['Verhoog', 'Verlaag', 'Voeg toe', 'Verwijder', 'Behoud']);
    expect(screen.queryByText('llama')).not.toBeInTheDocument();
  });

  test('an answer without changes as a list', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ say: 'Fine', changes: 'none' }) });
    ui({ hasFormula: true });
    await user.click(screen.getByRole('button', { name: 'Analyze batch with AI' }));
    expect(await screen.findByText('Fine')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+ evaluations?$/)).not.toBeInTheDocument();
  });

  test('English busy label, plural evaluations and a network error', async () => {
    const user = userEvent.setup();
    let fail: (e: Error) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((_, r) => (fail = r)));
    ui({ hasFormula: true, evalCount: 2 });
    expect(screen.getByText('2 evaluations')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Analyze batch with AI' }));
    expect(screen.getByRole('button', { name: 'Analyzing…' })).toBeDisabled();
    await act(async () => fail(new Error('offline')));
    expect(screen.getByRole('alert')).toHaveTextContent('Network error analyzing batch.');
  });
});
