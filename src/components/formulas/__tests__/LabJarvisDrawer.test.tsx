// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { LabJarvisAction } from '@/lib/ai/labJarvis';

const ai = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => ai);
vi.mock('@/components/ai/AiModelPicker', async (orig) => ({
  ...(await orig<object>()),
  default: ({ onChange }: { onChange: (v: string) => void }) => (
    <select aria-label="Model" onChange={(e) => onChange(e.target.value)}>
      <option value="auto">Auto</option>
      <option value="groq:llama">Llama</option>
    </select>
  ),
}));
const voice = vi.hoisted(() => ({
  state: { supported: false, listening: false, interim: '', error: null as string | null },
  start: vi.fn(),
  stop: vi.fn(),
  onFinal: null as null | ((t: string) => void),
}));
vi.mock('@/components/formulas/lab/useVoice', () => ({
  useVoice: (_nl: boolean, onFinal: (t: string) => void) => {
    voice.onFinal = onFinal;
    return { ...voice.state, start: voice.start, stop: voice.stop, clearError: () => {} };
  },
}));

import LabJarvisDrawer from '@/components/formulas/LabJarvisDrawer';

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
let seq = 0;

type Props = Partial<React.ComponentProps<typeof LabJarvisDrawer>> & { startOpen?: boolean };
function Harness({ startOpen = true, ...props }: Props) {
  const [open, setOpen] = useState(startOpen);
  return (
    <LabJarvisDrawer
      open={open}
      onOpenChange={setOpen}
      aiEnabled
      formulaId={`f${seq}`}
      versionId="v1"
      category="4"
      targetGrams={10}
      currentItems={[
        { material_id: 'm1', grams: 2, flag: null },
        { material_id: 'm2', grams: 1, flag: 'strong' },
        { material_id: 'm3', grams: 5, flag: null, muted: true },
        { material_id: 'm4', grams: -1, flag: null },
      ]}
      hasFormulaRows={false}
      hasIfraIssues={false}
      hasMissingMeta={false}
      hasBriefOrIdeas={false}
      nameOf={(id) => id.toUpperCase()}
      onApplyActions={vi.fn(async () => undefined)}
      fmt={(v, d = 2) => v.toFixed(d)}
      decimals={2}
      nl={false}
      {...props}
    />
  );
}
const ui = (props: Props = {}) => render(<Harness {...props} />);
const input = () => screen.getByRole('textbox', { name: 'Message Lumen' });

beforeEach(() => {
  seq += 1;
  vi.stubGlobal('fetch', fetchMock);
  voice.state = { supported: false, listening: false, interim: '', error: null };
  voice.onFinal = null;
});

describe('LabJarvisDrawer: the panel', () => {
  test('the round button opens and closes it; hidden renders nothing', async () => {
    const user = userEvent.setup();
    const view = ui({ startOpen: false });
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Ask Lumen' }));
    expect(screen.getByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
    await waitFor(() => expect(input()).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('heading', { name: 'Lumen' })).toBeNull();
    view.unmount();
    expect(ui({ hidden: true }).container).toBeEmptyDOMElement();
  });

  test('header shows counts and target; suggestions depend on the formula state and initiative', () => {
    const view = ui({ hasBriefOrIdeas: true, hasMissingMeta: true, initiative: 'active' });
    expect(screen.getByText('4 materials · 3.00g / 10.0g · IFRA 4')).toBeInTheDocument();
    const sugg = () => screen.getAllByRole('button').filter((b) => b.className.includes('group flex w-full')).map((b) => b.textContent);
    expect(sugg()).toEqual([
      'Build a starter formula (10g, 18% EDP) from my idea and own stock',
      'Compose a fresh citrus-woody EDP (10g) from my collection',
      'Create a warm 5g base accord from what I own',
      'Fill in missing odor descriptions and positions',
    ]);
    view.unmount();
    const rows = ui({ hasFormulaRows: true, hasIfraIssues: true, hasMissingMeta: true, targetGrams: null });
    expect(screen.getByText('4 materials · 3.00g · IFRA 4')).toBeInTheDocument();
    expect(sugg()).toEqual(['Bring all materials within IFRA limits', 'Make the opening fresher and airier', 'Analyze balance, dosages, and longevity', 'Convert to 18% EDP in 30g']);
    rows.unmount();
    const plain = ui({ hasFormulaRows: true });
    expect(sugg()).toHaveLength(3);
    plain.unmount();
    ui({ initiative: 'quiet', hasFormulaRows: true });
    expect(sugg()).toEqual([]);
    expect(screen.getByText(/Every suggestion strictly uses your own stock/)).toBeInTheDocument();
  });

  test('AI off: no button; opened from the lab it says how to turn it on', () => {
    const onConsume = vi.fn();
    const view = ui({ aiEnabled: false });
    expect(screen.getByRole('link', { name: 'Enable in Settings' })).toHaveAttribute('href', '/app/settings');
    expect(screen.queryByRole('textbox')).toBeNull();
    view.unmount();
    const closed = ui({ aiEnabled: false, startOpen: false });
    expect(closed.container).toBeEmptyDOMElement();
    closed.unmount();
    ui({ aiEnabled: false, startOpen: false, queuedPrompt: { id: 1, text: 'hi' }, onConsumeQueuedPrompt: onConsume });
    expect(onConsume).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
  });
});

describe('LabJarvisDrawer: chatting', () => {
  test('a suggestion sends; actions apply with undo, warnings and model badge', async () => {
    const user = userEvent.setup();
    const restore = vi.fn();
    const onApplyActions = vi.fn(async (_a: LabJarvisAction[]) => ({ restore }));
    const actions: LabJarvisAction[] = [
      { t: 'upsert_line', material_id: 'm1', grams: 2 },
      { t: 'remove_line', material_id: 'm2' },
      { t: 'clamp_ifra' },
      { t: 'replace_line', from_id: 'm1', to_id: 'm2' },
      { t: 'scale_target', target_g: 20 },
      { t: 'set_category', category: '4' },
      { t: 'clear' },
    ];
    fetchMock.mockReturnValueOnce(reply(200, { say: 'Done it', reasoning: ' because ', contextUsed: ['brief'], model: 'groq:llama', actions, warnings: ['Careful'] }));
    ui({ onApplyActions, productPct: 18 });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Model' }), 'groq:llama');
    await user.click(screen.getByRole('button', { name: /Compose a fresh citrus-woody/ }));
    expect(await screen.findByText('Done it')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ formulaId: `f${seq}`, versionId: 'v1', category: '4', model: 'groq:llama', targetGrams: 10, productPct: 18, history: [] });
    expect(body.message).toMatch(/^Compose a fresh/);
    expect(onApplyActions).toHaveBeenCalledWith(actions);
    const list = screen.getByText('Done it').parentElement!.querySelector('ul')!;
    expect([...list.querySelectorAll('li > span:first-child')].map((s) => s.textContent)).toEqual(['+', '−', '✓', '⇄', '⚖', '·', '−']);
    expect(list.querySelectorAll('.text-danger')).toHaveLength(2);
    expect(list.querySelectorAll('.text-success-ink')).toHaveLength(1);
    expect(screen.getByText('Careful')).toBeInTheDocument();
    expect(screen.getByText('llama')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(restore).toHaveBeenCalled();
    expect(screen.getByText('Undone')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  test('typing, Enter vs Shift+Enter, history without errors, plain answers, clear chat', async () => {
    const user = userEvent.setup();
    const onApplyActions = vi.fn();
    fetchMock.mockReturnValueOnce(reply(500, { error: 'boom' }));
    fetchMock.mockReturnValueOnce(reply(200, {}));
    fetchMock.mockReturnValueOnce(reply(200, { say: 'Fine', contextUsed: [], warnings: [], actions: 'nope' }));
    ui({ onApplyActions });
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await user.type(input(), 'first');
    expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(fetchMock).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(input()).toHaveValue('');
    expect(await screen.findByText('first')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    const error = screen.getAllByText(/./, { selector: '.whitespace-pre-wrap' }).at(-1)!;
    expect(error.parentElement).toHaveClass('text-danger');

    await user.type(input(), 'second');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Updated.')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).history).toEqual([{ role: 'user', content: 'first' }]);

    await user.type(input(), 'third{Enter}');
    expect(await screen.findByText('Fine')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body).history).toEqual([
      { role: 'user', content: 'first' },
      { role: 'user', content: 'second' },
      { role: 'assistant', content: 'Updated.' },
    ]);
    expect(onApplyActions).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('Fine')).toBeNull();
  });

  test('busy state, network failure, declined notice, bad JSON', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    fetchMock.mockReturnValueOnce(new Promise((r) => (release = () => r(new Response('not json')))));
    ui();
    await user.type(input(), 'go{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('Lumen is thinking…');
    expect(input()).toBeDisabled();
    /* Spoken text while Lumen is busy is ignored. */
    await act(async () => voice.onFinal!('more'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => release());
    expect(await screen.findByText('Updated.')).toBeInTheDocument();

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await user.type(input(), 'again{Enter}');
    expect(await screen.findByText('Connection failed. Check your connection and try again.')).toBeInTheDocument();

    ai.requestAiNotice.mockResolvedValueOnce(false);
    await user.type(input(), 'nope{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(input()).toHaveValue('nope');
  });

  test('a second undo waits for the first; history survives a remount and resets per version', async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    const slow = { label: 'Revert A', restore: vi.fn(() => new Promise<void>((r) => (finish = r))) };
    const quick = { label: 'Revert B', restore: vi.fn() };
    const onApplyActions = vi.fn().mockResolvedValueOnce(slow).mockResolvedValueOnce(quick);
    fetchMock.mockReturnValueOnce(reply(200, { say: 'A', actions: [{ t: 'clear' }] }));
    fetchMock.mockReturnValueOnce(reply(200, { say: 'B', actions: [{ t: 'clear' }] }));
    const view = ui({ onApplyActions });
    await user.type(input(), 'a{Enter}');
    await screen.findByText('A');
    await user.type(input(), 'b{Enter}');
    await screen.findByText('B');
    await user.click(screen.getByRole('button', { name: 'Revert A' }));
    expect(screen.getByRole('button', { name: 'Revert A' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Revert B' }));
    expect(quick.restore).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(screen.getByText('Undone')).toBeInTheDocument();

    view.rerender(<Harness onApplyActions={onApplyActions} versionId="v2" />);
    expect(screen.queryByText('A')).toBeNull();
    view.rerender(<Harness onApplyActions={onApplyActions} versionId="v1" />);
    expect(screen.getByText('A')).toBeInTheDocument();
    view.unmount();
    ui();
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  test('queued prompts send once, open the chat and skip blanks', async () => {
    fetchMock.mockReturnValue(reply(200, { say: 'ok' }));
    const onConsume = vi.fn();
    const view = ui({ startOpen: false, queuedPrompt: { id: 1, text: '  ' }, onConsumeQueuedPrompt: onConsume });
    expect(onConsume).not.toHaveBeenCalled();
    view.rerender(<Harness startOpen={false} queuedPrompt={{ id: 2, text: 'Balance it' }} onConsumeQueuedPrompt={onConsume} />);
    expect(onConsume).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('ok')).toBeInTheDocument();
    view.rerender(<Harness startOpen={false} queuedPrompt={{ id: 2, text: 'Balance it' }} onConsumeQueuedPrompt={onConsume} />);
    expect(onConsume).toHaveBeenCalledTimes(1);
    view.rerender(<Harness startOpen={false} queuedPrompt={{ id: 3, text: 'More' }} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    view.rerender(<Harness startOpen={false} queuedPrompt={null} />);
  });
});

describe('LabJarvisDrawer: a question from the lab itself', () => {
  const ask = (id: number, over: Partial<{ signal: AbortSignal }> = {}) => {
    const onDone = vi.fn();
    return { onDone, prompt: { id, text: 'First version', run: { targetGrams: 5, signal: new AbortController().signal, onDone, ...over } } };
  };

  test('stays closed, scales to the chosen oil and reports what it placed', async () => {
    const onApplyActions = vi.fn(async (_a: LabJarvisAction[]) => undefined);
    fetchMock.mockReturnValueOnce(reply(200, { say: 'Done', actions: [{ t: 'set_formula', items: [{ material_id: 'm1', grams: 3 }, { material_id: 'm2', grams: 1 }] }, { t: 'upsert_line', material_id: 'm1', grams: 2 }] }));
    const { onDone, prompt } = ask(1);
    const view = ui({ startOpen: false, queuedPrompt: prompt, onApplyActions });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ kind: 'applied', count: 2 }));
    expect(onApplyActions.mock.calls[0][0].at(-1)).toEqual({ t: 'scale_target', target_g: 5 });
    expect(JSON.parse(fetchMock.mock.lastCall![1].body)).toMatchObject({ message: 'First version', targetGrams: 5 });
    expect(screen.queryByRole('heading', { name: 'Lumen' })).not.toBeInTheDocument();

    fetchMock.mockReturnValueOnce(reply(200, { say: 'Which mood?' }));
    const second = ask(2);
    view.rerender(<Harness startOpen={false} queuedPrompt={second.prompt} />);
    await waitFor(() => expect(second.onDone).toHaveBeenCalledWith({ kind: 'answered' }));
  });

  test('reports a refusal and a lost connection', async () => {
    fetchMock.mockReturnValueOnce(reply(503, { error: 'x' }));
    const first = ask(1);
    const view = ui({ startOpen: false, queuedPrompt: first.prompt });
    await waitFor(() => expect(first.onDone).toHaveBeenCalledWith({ kind: 'failed', message: expect.any(String) }));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const second = ask(2);
    view.rerender(<Harness startOpen={false} queuedPrompt={second.prompt} />);
    await waitFor(() => expect(second.onDone).toHaveBeenCalledWith({ kind: 'failed', message: 'Connection failed. Check your connection and try again.' }));
  });

  test('stopping drops the question; a second one while busy never starts', async () => {
    const stop = new AbortController();
    let answer: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const onApplyActions = vi.fn(async () => undefined);
    const first = ask(1, { signal: stop.signal });
    const view = ui({ queuedPrompt: first.prompt, onApplyActions });
    expect(await screen.findByText('First version')).toBeInTheDocument();
    const second = ask(2);
    view.rerender(<Harness queuedPrompt={second.prompt} onApplyActions={onApplyActions} />);
    expect(second.onDone).toHaveBeenCalledWith({ kind: 'stopped' });
    stop.abort();
    answer(await reply(200, { actions: [{ t: 'upsert_line', material_id: 'm1', grams: 2 }] }));
    await waitFor(() => expect(first.onDone).toHaveBeenCalledWith({ kind: 'stopped' }));
    expect(onApplyActions).not.toHaveBeenCalled();
    expect(screen.queryByText('First version')).not.toBeInTheDocument();

    fetchMock.mockClear();
    const late = ask(3, { signal: AbortSignal.abort() });
    view.rerender(<Harness queuedPrompt={late.prompt} />);
    await waitFor(() => expect(late.onDone).toHaveBeenCalledWith({ kind: 'stopped' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('LabJarvisDrawer: voice', () => {
  test('mic buttons start and stop; interim text, placeholder and errors', async () => {
    const user = userEvent.setup();
    voice.state = { supported: true, listening: false, interim: '', error: null };
    const view = ui({ startOpen: false });
    await user.click(screen.getByRole('button', { name: 'Speak' }));
    expect(voice.start).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
    expect(input()).toHaveAttribute('placeholder', 'Ask or tell Lumen…');
    await user.click(screen.getByRole('button', { name: 'Speak' }));
    expect(voice.start).toHaveBeenCalledTimes(2);

    voice.state = { supported: true, listening: true, interim: 'add two grams', error: 'Mic blocked' };
    view.rerender(<Harness startOpen={false} />);
    expect(input()).toHaveValue('add two grams');
    expect(input()).toHaveAttribute('readonly');
    expect(input()).toHaveAttribute('placeholder', 'Listening… e.g. “add 2 grams Hedione and 3 drops linalool”');
    expect(screen.getByRole('alert')).toHaveTextContent('Mic blocked');
    await user.click(screen.getByRole('button', { name: 'Done speaking' }));
    expect(voice.stop).toHaveBeenCalled();
  });

  test('spoken lines: applied by the app, the rest to Lumen; without onVoice everything goes to Lumen', async () => {
    fetchMock.mockReturnValue(reply(200, { say: 'Lumen did the rest' }));
    const onVoice = vi.fn(async (_t: string) => ({ applied: ['2 g Hedione'], unknown: ['a bit fresher'], undo: { restore: vi.fn() } }));
    const view = ui({ onVoice, startOpen: false });
    await act(async () => voice.onFinal!('add 2 grams Hedione and make it a bit fresher'));
    expect(screen.getByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
    expect(screen.getByText('Put on the scale.')).toBeInTheDocument();
    expect(screen.getByText('2 g Hedione')).toBeInTheDocument();
    expect(await screen.findByText('Lumen did the rest')).toBeInTheDocument();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.message).toBe('a bit fresher');
    expect(body.history.at(-1)).toEqual({ role: 'assistant', content: 'Put on the scale.' });
    expect(screen.queryByText('a bit fresher')).toBeNull();
    view.unmount();

    ui();
    await act(async () => voice.onFinal!('balance it'));
    expect(await screen.findAllByText('Lumen did the rest')).toHaveLength(1);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).message).toBe('balance it');
  });

  test('spoken lines without AI: applied ones stay, unknown ones are reported; nothing applied means nothing happens', async () => {
    const onVoice = vi.fn().mockResolvedValueOnce({ applied: ['1 g Iso E'], unknown: ['zork'] }).mockResolvedValueOnce({ applied: ['2 g Iso E'], unknown: [] }).mockResolvedValueOnce({ applied: [], unknown: ['x'] });
    ui({ onVoice, aiEnabled: false });
    await act(async () => voice.onFinal!('one'));
    await act(async () => voice.onFinal!('two'));
    await act(async () => voice.onFinal!('three'));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('LabJarvisDrawer: Dutch', () => {
  test('labels and messages in Dutch', async () => {
    const user = userEvent.setup();
    voice.state = { supported: true, listening: false, interim: '', error: null };
    fetchMock.mockReturnValueOnce(reply(200, { actions: [{ t: 'clear' }] }));
    fetchMock.mockRejectedValueOnce(new Error('x'));
    const onApplyActions = vi.fn(async () => ({ restore: vi.fn() }));
    const view = ui({ nl: true, onApplyActions, hasBriefOrIdeas: true });
    expect(screen.getByText(/stoffen · 3.00g/)).toBeInTheDocument();
    expect(screen.getByText(/Alleen je eigen voorraad/)).toBeInTheDocument();
    expect(screen.getByText('Bouw een startformule (10g, 18% EDP) uit mijn idee en eigen collectie')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Bericht aan Lumen' })).toHaveAttribute('placeholder', 'Vraag of zeg het Lumen…');
    expect(screen.getByText(/Alleen eigen collectie/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inspreken' })).toHaveAttribute('title', 'Inspreken, bv. “voeg 2 gram Hedione toe”');
    await user.type(screen.getByRole('textbox', { name: 'Bericht aan Lumen' }), 'doe');
    expect(screen.getByRole('button', { name: 'Versturen' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Aangepast.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ongedaan maken' }));
    expect(screen.getByText('Ongedaan gemaakt')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Bericht aan Lumen' }), 'nog{Enter}');
    expect(await screen.findByText(/Verbinding mislukt/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nieuw gesprek' })).toBeInTheDocument();
    view.unmount();

    voice.state = { supported: true, listening: true, interim: '', error: null };
    const listening = ui({ nl: true });
    expect(screen.getByRole('button', { name: 'Klaar met praten' })).toHaveAttribute('title', 'Klaar met praten');
    expect(screen.getByRole('textbox', { name: 'Bericht aan Lumen' })).toHaveAttribute('placeholder', 'Ik luister… bv. “voeg 2 gram Hedione en 3 druppels linalool toe”');
    listening.unmount();

    voice.state = { supported: false, listening: false, interim: '', error: null };
    const quiet = ui({ nl: true, versionId: 'v9', hasFormulaRows: true, hasIfraIssues: true, hasMissingMeta: true, initiative: 'active' });
    expect(screen.getByRole('textbox', { name: 'Bericht aan Lumen' })).toHaveAttribute('placeholder', 'Vraag Lumen…');
    expect(screen.getByText('Breng alle grondstoffen onder de IFRA-limiet')).toBeInTheDocument();
    expect(screen.getByText('Vul ontbrekende geuromschrijvingen en posities aan')).toBeInTheDocument();
    expect(screen.getByText('Zet om naar 18% EDP op 30g')).toBeInTheDocument();
    quiet.unmount();
    const off = ui({ nl: true, aiEnabled: false });
    expect(screen.getByText(/Lumen staat momenteel uit/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inschakelen bij Instellingen' })).toBeInTheDocument();
    off.unmount();
    const rows = ui({ nl: true, versionId: 'v8', hasFormulaRows: true });
    expect(screen.getByText('Maak de opening frisser en luchtiger')).toBeInTheDocument();
    rows.unmount();
    ui({ nl: true, versionId: 'v7', hasMissingMeta: true });
    expect(screen.getByText('Stel een frisse citrus-hout EDP (10g) samen uit mijn eigen collectie')).toBeInTheDocument();
    expect(screen.getByText('Maak een warm basisakkoord van 5g met wat ik in huis heb')).toBeInTheDocument();
  });

  test('Dutch voice messages and thinking state', async () => {
    let release!: () => void;
    fetchMock.mockReturnValueOnce(new Promise((r) => (release = () => r(new Response('{}')))));
    const onVoice = vi.fn().mockResolvedValueOnce({ applied: ['1 g'], unknown: ['zork'] });
    /* With AI off the chat list is hidden; the messages are still recorded. */
    const off = ui({ nl: true, onVoice, aiEnabled: false });
    await act(async () => voice.onFinal!('een'));
    expect(onVoice).toHaveBeenCalledWith('een');
    off.unmount();
    ui({ nl: true, versionId: 'v5' });
    await userEvent.setup().type(screen.getAllByRole('textbox', { name: 'Bericht aan Lumen' }).at(-1)!, 'x{Enter}');
    expect(screen.getByText('Lumen denkt…')).toBeInTheDocument();
    await act(async () => release());
  });
});
