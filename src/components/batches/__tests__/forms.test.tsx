// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const cards = vi.hoisted(() => ({
  sendFeedback: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  saveBatchCard: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
  deleteFeedback: vi.fn(async (..._a: unknown[]) => ({ ok: true })),
}));
const ui = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: ui.pushToast }));
vi.mock('@/app/actions/cards', () => cards);
const prefs = vi.hoisted(() => ({ saveBatchWorkflow: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/prefs', () => prefs);
const batches = vi.hoisted(() => ({ saveBatchWorkflowOverride: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => batches);
const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));
const kids = vi.hoisted(() => ({ editor: null as Any }));
vi.mock('@/components/batches/WorkflowLayoutEditor', async (orig) => ({
  ...(await orig<object>()),
  default: (props: Any) => {
    kids.editor = props;
    return <div data-testid="editor">{props.selectedStage}</div>;
  },
}));

import { FeedbackForm } from '@/components/batches/FeedbackForm';
import { BatchWorkflowButton, BatchWorkflowDialog } from '@/components/batches/BatchWorkflowDialog';
import { BatchCardPanel } from '@/components/batches/BatchCardPanel';

beforeEach(() => {
  nav.reset();
  localStorage.clear();
});

describe('FeedbackForm', () => {
  test('stars are required; hover previews; sending stores a mark and thanks', async () => {
    const user = userEvent.setup();
    let release: (v: { ok: boolean }) => void = () => {};
    cards.sendFeedback.mockReturnValueOnce(new Promise((r) => (release = r)));
    render(<FeedbackForm token="t1" maker="  Quinten " nl={false} />);
    expect(screen.getByRole('heading', { name: 'Tell Quinten what you think' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send your note' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a number of stars first.');
    const stars = screen.getByRole('radiogroup', { name: 'Stars' });
    fireEvent.mouseEnter(screen.getByRole('radio', { name: '2 — It’s okay' }));
    expect(screen.getByText('It’s okay')).toBeInTheDocument();
    fireEvent.mouseLeave(stars);
    expect(screen.queryByText('It’s okay')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '5 — My favourite' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '5 — My favourite' })).toHaveAttribute('aria-checked', 'true');
    await user.type(screen.getByLabelText('What do you smell, what does it remind you of?'), 'Rain');
    await user.type(screen.getByLabelText(/Your name/), 'Ann');
    fireEvent.change(screen.getByLabelText('Website', { selector: 'input' }), { target: { value: 'bot' } });
    await user.click(screen.getByRole('button', { name: 'Send your note' }));
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
    expect(cards.sendFeedback).toHaveBeenCalledWith({ token: 't1', name: 'Ann', rating: 5, words: 'Rain', website: 'bot' });
    await act(async () => release({ ok: true }));
    expect(screen.getByRole('heading', { name: 'Thanks for your note' })).toBeInTheDocument();
    expect(screen.getByText('Quinten reads every one of them.')).toBeInTheDocument();
    expect(localStorage.getItem('scentlab:feedback:t1')).toBeTruthy();
  });

  test('a failed send shows an error; a stored mark shows thanks at once (Dutch)', async () => {
    const user = userEvent.setup();
    cards.sendFeedback.mockResolvedValueOnce({ ok: false });
    const { unmount } = render(<FeedbackForm token="t2" maker={null} nl />);
    expect(screen.getByRole('heading', { name: 'Laat de maker weten wat je ervan vindt' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Verstuur je reactie' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Kies eerst een aantal sterren.');
    await user.click(screen.getByRole('radio', { name: '3 — Fijn' }));
    expect(screen.getByText('Fijn')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Verstuur je reactie' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Je reactie is niet verstuurd.');
    expect(screen.getByText('(mag leeg)')).toBeInTheDocument();
    unmount();
    localStorage.setItem('scentlab:feedback:t3', 'x');
    render(<FeedbackForm token="t3" maker="" nl />);
    expect(screen.getByRole('heading', { name: 'Bedankt voor je reactie' })).toBeInTheDocument();
    expect(screen.getByText('de maker leest ze allemaal.')).toBeInTheDocument();
  });

  test('sending also works when storage is blocked', async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    cards.sendFeedback.mockResolvedValueOnce({ ok: false });
    render(<FeedbackForm token="t4" maker={null} nl={false} />);
    await user.click(screen.getByRole('radio', { name: '1 — Not for me' }));
    await user.click(screen.getByRole('button', { name: 'Send your note' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your note wasn’t sent.');
    await user.click(screen.getByRole('button', { name: 'Send your note' }));
    expect(await screen.findByRole('heading', { name: 'Thanks for your note' })).toBeInTheDocument();
    expect(screen.getByText('the maker reads every one of them.')).toBeInTheDocument();
  });
});

describe('BatchWorkflowDialog', () => {
  const L = { wfTitle: 'Process', wfHelp: 'Choose stages', wfResetToInherited: 'Use account process', cancel: 'Cancel', save: 'Save', wfBatchScopeHelp: 'Only this batch', errSave: 'Could not save', wfSaved: 'Saved', wfCustomize: 'Customize process' };
  const stages = [{ key: 'planned' as const, label: '  Plan it  ' }, { key: 'weighed' as const, hidden: true }, { key: 'bottled' as const, label: ' ' }];
  const modules = { planned: ['notes'], weighed: ['weigh'], bottled: [], macerating: [], review: [], finished: [] } as Any;

  test('account scope: opens with the first stage, saves a clean payload, closes', async () => {
    const user = userEvent.setup();
    render(<BatchWorkflowButton stages={stages} modules={modules} L={L} />);
    await user.click(screen.getByRole('button', { name: 'Customize process' }));
    expect(screen.getByRole('dialog', { name: 'Process' })).toBeInTheDocument();
    expect(screen.getByTestId('editor')).toHaveTextContent('planned');
    expect(screen.queryByText('Only this batch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use account process' })).not.toBeInTheDocument();
    act(() => kids.editor.onSelectStage('bottled'));
    act(() => kids.editor.onStagesChange([...stages, { key: 'review', label: 'x'.repeat(30) }]));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(prefs.saveBatchWorkflow).toHaveBeenCalled());
    const payload = prefs.saveBatchWorkflow.mock.calls[0][0] as Any;
    expect(payload.stages).toEqual([{ key: 'planned', label: 'Plan it' }, { key: 'weighed', hidden: true }, { key: 'bottled' }, { key: 'review', label: 'x'.repeat(24) }]);
    expect(payload.modules.planned).toEqual(['notes']);
    expect(payload.modules.finished).toEqual([]);
    expect(toast.flash).toHaveBeenCalledWith('Saved');
    expect(nav.router.refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('a failed save keeps it open; cancel closes', async () => {
    const user = userEvent.setup();
    prefs.saveBatchWorkflow.mockResolvedValueOnce({ ok: false });
    render(<BatchWorkflowButton stages={[]} modules={modules} L={L} />);
    await user.click(screen.getByRole('button', { name: 'Customize process' }));
    expect(screen.getByTestId('editor')).toHaveTextContent('planned');
    act(() => kids.editor.onModulesChange({ planned: ['label'] }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Could not save'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('batch scope: starts at the active stage, saves an override, resets it; failures stay open', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    batches.saveBatchWorkflowOverride.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: false });
    render(<BatchWorkflowDialog open onClose={onClose} initialStages={stages} initialModules={modules} activeStage="weighed" scope="batch" batchId="b1" hasOverride L={L} />);
    expect(screen.getByText('Only this batch')).toBeInTheDocument();
    expect(screen.getByTestId('editor')).toHaveTextContent('weighed');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast.flash).toHaveBeenCalledWith('Could not save'));
    expect(batches.saveBatchWorkflowOverride.mock.calls[0][0]).toBe('b1');
    await user.click(screen.getByRole('button', { name: 'Use account process' }));
    await waitFor(() => expect(batches.saveBatchWorkflowOverride).toHaveBeenLastCalledWith('b1', null));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Use account process' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast.flash).toHaveBeenLastCalledWith('Saved');
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('batch scope without a batch id saves to the account and cannot reset', async () => {
    const user = userEvent.setup();
    render(<BatchWorkflowDialog open onClose={() => {}} initialStages={stages} initialModules={modules} scope="batch" hasOverride L={L} />);
    await user.click(screen.getByRole('button', { name: 'Use account process' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(prefs.saveBatchWorkflow).toHaveBeenCalled());
    expect(batches.saveBatchWorkflowOverride).not.toHaveBeenCalled();
  });

  test('closed: nothing is reset until it opens', () => {
    const { rerender } = render(<BatchWorkflowDialog open={false} onClose={() => {}} initialStages={stages} initialModules={modules} L={L} />);
    expect(screen.queryByTestId('editor')).not.toBeInTheDocument();
    rerender(<BatchWorkflowDialog open onClose={() => {}} initialStages={[]} initialModules={modules} activeStage={null} L={L} />);
    expect(screen.getByTestId('editor')).toHaveTextContent('planned');
  });
});

describe('BatchCardPanel', () => {
  const fb = [
    { id: 'f1', name: 'Ann', rating: 5, words: 'Lovely\nrain', created_at: '2026-12-01T10:00:00Z' },
    { id: 'f2', name: null, rating: 2, words: '', created_at: '2026-12-02T10:00:00Z' },
  ];
  const base = { batchId: 'b1', publicPath: '/b/tok', story: '', maker: '', feedbackOpen: true, fallbackStory: null, feedback: fb, canReact: true, nl: false };

  test('edit the story and maker, save; copy the link; feedback with average and delete confirm', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<BatchCardPanel {...base} />);
    expect(screen.getByText('0 / 1200')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(screen.getByLabelText('The story behind this scent'), 'Rain');
    await user.type(screen.getByLabelText(/Made by/), 'Q');
    expect(screen.getByText('4 / 1200')).toBeInTheDocument();
    let release: (v: { ok: boolean }) => void = () => {};
    cards.saveBatchCard.mockReturnValueOnce(new Promise((r) => (release = r)));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await act(async () => release({ ok: true }));
    expect(cards.saveBatchCard).toHaveBeenCalledWith('b1', { story: 'Rain', maker: 'Q', feedbackOpen: true });
    expect(ui.pushToast).toHaveBeenCalledWith({ message: 'Scent card saved', tone: 'ok' });
    expect(nav.router.refresh).toHaveBeenCalled();
    // copy
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/b/tok`);
    expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Link copied', tone: 'ok' });
    writeText.mockRejectedValueOnce(new Error('no'));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Couldn’t copy. Open the card and copy the address.', tone: 'bad' });
    expect(screen.getByRole('link', { name: 'View card' })).toHaveAttribute('href', '/b/tok');
    // feedback
    expect(screen.getByRole('heading', { name: /^Notes from people\s*2$/ })).toBeInTheDocument();
    expect(screen.getByText('3.5 average')).toBeInTheDocument();
    expect(screen.getByText('Anonymous')).toBeInTheDocument();
    expect(screen.getByText(/Lovely/)).toBeInTheDocument();
    const del = screen.getAllByRole('button', { name: 'Delete note' });
    await user.click(del[0]);
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await user.click(screen.getAllByRole('button', { name: 'Delete note' })[0]);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(cards.deleteFeedback).toHaveBeenCalledWith('f1', 'b1'));
    expect(nav.router.refresh).toHaveBeenCalledTimes(2);
    cards.deleteFeedback.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: 'Delete note' })[1]);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Note not deleted. Try again.', tone: 'bad' }));
  });

  test('the feedback switch saves the stored card and rolls back on failure; a failed save', async () => {
    const user = userEvent.setup();
    render(<BatchCardPanel {...base} story="Old" maker="M" feedback={[]} canReact={false} fallbackStory="Idea" />);
    expect(screen.getByText('Leave it empty to show the notes from your idea.')).toBeInTheDocument();
    expect(screen.getByText('The form appears once the batch is bottled.')).toBeInTheDocument();
    expect(screen.getByText(/No notes yet/)).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: 'Let people leave a note' });
    cards.saveBatchCard.mockResolvedValueOnce({ ok: false });
    await user.click(box);
    await waitFor(() => expect(ui.pushToast).toHaveBeenCalledWith({ message: 'Not saved. Check your connection and try again.', tone: 'bad' }));
    expect(box).toBeChecked();
    await user.click(box);
    await waitFor(() => expect(cards.saveBatchCard).toHaveBeenLastCalledWith('b1', { story: 'Old', maker: 'M', feedbackOpen: false }));
    await waitFor(() => expect(box).not.toBeChecked());
    expect(screen.queryByText(/form appears/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('The story behind this scent'), '!');
    cards.saveBatchCard.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(ui.pushToast).toHaveBeenCalledTimes(2));
    expect(ui.pushToast).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'Scent card saved' }));
  });

  test('in Dutch with a fallback story', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
    render(<BatchCardPanel {...base} nl fallbackStory="Idea notes" canReact={false} />);
    expect(screen.getByRole('heading', { name: 'Geurkaart' })).toBeInTheDocument();
    expect(screen.getByLabelText('Het verhaal achter deze geur')).toHaveAttribute('placeholder', 'Idea notes');
    expect(screen.getByText('Laat je dit leeg, dan tonen we de notities van je idee.')).toBeInTheDocument();
    expect(screen.getByText('Het formulier verschijnt zodra de batch gebotteld is.')).toBeInTheDocument();
    expect(screen.getByText('3,5 gemiddeld')).toBeInTheDocument();
    expect(screen.getByText('Anoniem')).toBeInTheDocument();
    expect(screen.getByText('(mag leeg)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bekijk kaart' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kopieer link' }));
    expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Link gekopieerd', tone: 'ok' });
    (navigator.clipboard.writeText as Any).mockRejectedValueOnce(new Error('no'));
    await user.click(screen.getByRole('button', { name: 'Kopieer link' }));
    expect(ui.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringMatching(/^Kopiëren lukte niet/) }));
    await user.click(screen.getAllByRole('button', { name: 'Reactie verwijderen' })[0]);
    await user.click(screen.getByRole('button', { name: 'Houden' }));
    cards.deleteFeedback.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getAllByRole('button', { name: 'Reactie verwijderen' })[0]);
    await user.click(screen.getByRole('button', { name: 'Verwijder' }));
    await waitFor(() => expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Reactie niet verwijderd. Probeer opnieuw.', tone: 'bad' }));
    cards.saveBatchCard.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('checkbox', { name: 'Mensen mogen reageren' }));
    await waitFor(() => expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Niet bewaard. Controleer je verbinding en probeer opnieuw.', tone: 'bad' }));
    let release: (v: { ok: boolean }) => void = () => {};
    cards.saveBatchCard.mockReturnValueOnce(new Promise((r) => (release = r)));
    await user.type(screen.getByLabelText('Het verhaal achter deze geur'), 'x');
    expect(screen.getByRole('button', { name: 'Bewaar' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Bewaar' }));
    expect(screen.getByRole('button', { name: 'Bewaren…' })).toBeInTheDocument();
    await act(async () => release({ ok: true }));
    expect(ui.pushToast).toHaveBeenLastCalledWith({ message: 'Geurkaart bewaard', tone: 'ok' });
  });

  test('Dutch placeholder without a fallback; the switch while saving keeps the plain label', async () => {
    const user = userEvent.setup();
    let release: (v: { ok: boolean }) => void = () => {};
    cards.saveBatchCard.mockReturnValueOnce(new Promise((r) => (release = r)));
    render(<BatchCardPanel {...base} nl feedback={[]} feedbackOpen={false} />);
    expect(screen.getByLabelText('Het verhaal achter deze geur')).toHaveAttribute('placeholder', 'Waar komt deze geur vandaan? Voor wie maakte je hem?');
    expect(screen.getByText(/Nog geen reacties/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Mensen mogen reageren' }));
    expect(screen.getByRole('button', { name: 'Bewaar' })).toBeDisabled();
    await act(async () => release({ ok: true }));
  });
});
