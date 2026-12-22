// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const h = vi.hoisted(() => ({ notice: vi.fn(async () => true), idea: vi.fn() }));
vi.mock('@/components/ai/AiNotice', () => ({ requestAiNotice: h.notice }));
vi.mock('@/components/formulas/NewIdeaDialog', () => ({ openNewIdea: h.idea }));

import LumenProvider from '@/components/ai/LumenProvider';
import { HidePageLumen } from '@/components/ai/LumenContext';
import { useOffer } from '@/components/ai/useOffer';
import { Drawer } from '@/components/ui';
import { nav } from '@/test/nav';

const ID = '11111111-1111-4111-8111-111111111111';
const fetchMock = vi.fn();
const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const box = () => screen.getByRole('textbox', { name: 'Message to Lumen' });
const bodyOf = (i: number) => JSON.parse(fetchMock.mock.calls[i][1].body);
const ui = (children: React.ReactNode = null, props = {}) =>
  render(<LumenProvider aiEnabled nl={false} {...props}><main><h1>Batch B-1</h1>{children}</main></LumenProvider>);
const openIt = () => userEvent.click(screen.getByRole('button', { name: 'Ask Lumen' }));

beforeEach(() => {
  nav.reset();
  localStorage.clear();
  window.history.replaceState(null, '', '/app/batches/x?tab=label');
  nav.pathname = '/app/batches/x';
  fetchMock.mockReset();
  h.notice.mockClear();
  h.idea.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

describe('page chat', () => {
  test('AI off: nothing at all', () => {
    ui(<><p>page</p><HidePageLumen /></>, { aiEnabled: false });
    expect(screen.getByText('page')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('sends the page with the question and the talk so far', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { say: 'Weigh it.', trimmed: true })).mockResolvedValueOnce(reply(200, { say: 'Then bottle.' }));
    ui(<textarea aria-label="Notes" defaultValue="unsaved" />);
    await openIt();
    expect(screen.getByText('Sees: Batch B-1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'What should I do next?' }));
    expect(await screen.findByText('Weigh it.')).toBeInTheDocument();
    expect(screen.getByText(/Long page/)).toBeInTheDocument();
    expect(bodyOf(0)).toMatchObject({ message: 'What should I do next?', history: [], locale: 'en', page: { path: '/app/batches/x?tab=label' } });
    expect(bodyOf(0).page.view).toContain('Notes: unsaved');
    await userEvent.type(box(), 'one{Shift>}{Enter}{/Shift}two{Enter}');
    expect(await screen.findByText('Then bottle.')).toBeInTheDocument();
    expect(bodyOf(1)).toMatchObject({ message: 'one\ntwo', history: [{ role: 'user', text: 'What should I do next?' }, { role: 'assistant', text: 'Weigh it.' }] });
    expect(box()).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.getByText('Ask anything about this page.')).toBeInTheDocument();
  });

  test('sharing off sends no page, and is remembered', async () => {
    fetchMock.mockImplementation(async () => reply(200, { say: 'ok' }));
    const view = ui();
    await openIt();
    await userEvent.click(screen.getByRole('button', { name: /Sees/ }));
    expect(screen.getByText(/Sent with your question/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Lumen only sees your question.')).toBeInTheDocument();
    await userEvent.type(box(), 'hi');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('ok');
    expect(bodyOf(0).page).toBeNull();
    view.unmount();
    ui();
    await openIt();
    await userEvent.click(screen.getByRole('button', { name: /only sees/ }));
    await userEvent.click(screen.getByRole('checkbox'));
    expect(localStorage.getItem('scent:lumen-ctx')).toBe('on');
  });

  test('without storage sharing still works for now', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private'); });
    ui();
    await openIt();
    await userEvent.click(screen.getByRole('button', { name: /Sees/ }));
    await userEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('Lumen only sees your question.')).toBeInTheDocument();
    get.mockRestore();
    set.mockRestore();
  });

  test('errors keep the question; try again sends it once more', async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { error: 'ai-off' })).mockResolvedValueOnce(reply(500, 'not json')).mockRejectedValueOnce(new Error('net')).mockResolvedValueOnce(reply(200, { say: 'Back.' }));
    ui();
    await openIt();
    await userEvent.type(box(), 'Hello?{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('AI is disabled');
    const retry = () => userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await retry();
    await waitFor(() => expect(screen.getByRole('alert')).not.toHaveTextContent('AI is disabled'));
    await retry();
    expect(await screen.findByText('No connection to Lumen. Your question is still here.')).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await retry();
    expect(await screen.findByText("You're offline. Your question is still here.")).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    await retry();
    expect(await screen.findByText('Back.')).toBeInTheDocument();
    expect(screen.getAllByText('Hello?')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('stop, clear while busy, a declined notice and an empty question', async () => {
    fetchMock.mockImplementation((_u: string, init: RequestInit) => new Promise((_ok, bad) => init.signal!.addEventListener('abort', () => bad(new Error('aborted')))));
    ui();
    await openIt();
    fireEvent.submit(box().closest('form')!);
    h.notice.mockResolvedValueOnce(false);
    await userEvent.type(box(), 'Later{Enter}');
    expect(box()).toHaveValue('Later');
    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByText('Thinking…')).toBeInTheDocument();
    await userEvent.type(box(), 'x{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(screen.queryByText('Thinking…')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Later')).toBeInTheDocument();
    await userEvent.keyboard('{Enter}');
    await userEvent.type(box(), '{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.getByText('Ask anything about this page.')).toBeInTheDocument();
  });

  test('on a touch screen Enter is a new line; Dutch goes along', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('coarse'), media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    fetchMock.mockResolvedValueOnce(reply(200, { say: 'Dag' }));
    ui(null, { nl: true });
    await userEvent.click(screen.getByRole('button', { name: 'Vraag Lumen' }));
    await userEvent.type(screen.getByRole('textbox'), 'a{Enter}b');
    expect(screen.getByRole('textbox')).toHaveValue('a\nb');
    await userEvent.click(screen.getByRole('button', { name: 'Versturen' }));
    await screen.findByText('Dag');
    expect(bodyOf(0).locale).toBe('nl');
    window.matchMedia = real;
  });

  test('each page has its own chat and suggestions', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { say: 'About the batch' }));
    const tree = <LumenProvider aiEnabled nl={false}><p>no main</p></LumenProvider>;
    const view = render(tree);
    await openIt();
    expect(screen.getByText('Sees: this page')).toBeInTheDocument();
    await userEvent.type(box(), 'q{Enter}');
    await screen.findByText('About the batch');
    for (const [path, text] of [
      ['/app', 'What should I pick up today?'],
      ['/app/materials/edit/m', 'Which dilution is handy to have?'],
      ['/app/rounds/r', 'How do the variants differ?'],
      ['/app/atelier', 'What can I make with what I have?'],
      ['/app/settings', 'What does each setting do?'],
    ]) {
      nav.pathname = path;
      view.rerender(<LumenProvider aiEnabled nl={false}><p>no main</p></LumenProvider>);
      expect(screen.getByRole('button', { name: text })).toBeInTheDocument();
    }
    nav.pathname = '/app/batches/x';
    view.rerender(<LumenProvider aiEnabled nl={false}><p>no main</p></LumenProvider>);
    expect(screen.getByText('About the batch')).toBeInTheDocument();
  });

  test('follows a title that arrives later', async () => {
    const view = render(<LumenProvider aiEnabled nl={false}><main /></LumenProvider>);
    await openIt();
    view.rerender(<LumenProvider aiEnabled nl={false}><main><h1>Fig</h1></main></LumenProvider>);
    expect(await screen.findByText('Sees: Fig')).toBeInTheDocument();
  });

  test('steps aside for a screen with its own Lumen', () => {
    const view = ui(<HidePageLumen />);
    expect(screen.queryByRole('button', { name: 'Ask Lumen' })).toBeNull();
    view.rerender(<LumenProvider aiEnabled nl={false}><main /></LumenProvider>);
    expect(screen.getByRole('button', { name: 'Ask Lumen' })).toBeInTheDocument();
  });
});

describe('offers', () => {
  const dilution = { kind: 'make_dilution', materialId: ID, pct: 10, g: 5 };
  function Taker({ take }: { take: (o: unknown) => boolean }) {
    useOffer('make_dilution', take);
    return null;
  }

  test('new idea opens the dialog, others open here or travel', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { say: 'Try', offers: [{ kind: 'new_idea', name: 'Fig', notes: 'n' }, dilution, { kind: 'open', path: '/app/stock' }] }));
    const take = vi.fn(() => true);
    ui(<Taker take={take} />);
    await openIt();
    await userEvent.type(box(), 'q{Enter}');
    await userEvent.click(await screen.findByRole('button', { name: 'Start this idea' }));
    expect(h.idea).toHaveBeenCalledWith({ name: 'Fig', notes: 'n' });
    await userEvent.click(screen.getByRole('button', { name: 'Make this dilution' }));
    expect(take).toHaveBeenCalledWith(dilution);
    expect(nav.router.push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(nav.router.push).toHaveBeenLastCalledWith('/app/stock');
    take.mockReturnValue(false);
    await userEvent.click(screen.getByRole('button', { name: 'Make this dilution' }));
    expect(nav.router.push).toHaveBeenLastCalledWith(expect.stringContaining(`/app/materials/edit/${ID}#lumen=`));
  });

  test('an offer in the address opens once', () => {
    window.history.replaceState(null, '', `/app/x?y=1#lumen=${encodeURIComponent(JSON.stringify(dilution))}`);
    const no = vi.fn(() => false);
    const first = render(<Taker take={no} />);
    expect(window.location.hash).not.toBe('');
    first.unmount();
    const take = vi.fn(() => true);
    render(<Taker take={take} />);
    expect(take).toHaveBeenCalledTimes(1);
    expect(window.location.href).toMatch(/\/app\/x\?y=1$/);
  });
});

describe('inside a panel', () => {
  function Panel({ ask, side, hideHeader }: { ask?: boolean; side?: 'left'; hideHeader?: boolean }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button onClick={() => setOpen(true)}>reopen</button>
        <Drawer open={open} onClose={() => setOpen(false)} title="Make a batch" footer={<b>footer</b>} ask={ask} side={side} hideHeader={hideHeader}>
          <input aria-label="Grams" />
        </Drawer>
      </>
    );
  }
  const askBtn = () => screen.getByRole('button', { name: 'Ask Lumen' });

  test('answers over the form, which stays as it was', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { say: 'Take 20%.', offers: [{ kind: 'open', path: '/app' }] }));
    ui(<Panel />);
    await userEvent.type(screen.getByLabelText('Grams'), '12');
    await userEvent.click(askBtn());
    expect(screen.getByText('footer').parentElement).not.toBeVisible();
    await userEvent.type(box(), 'How strong?{Enter}');
    expect(await screen.findByText('Take 20%.')).toBeInTheDocument();
    expect(bodyOf(0).page.view).toMatch(/^# Make a batch[\s\S]*Grams: 12/);
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByLabelText('Grams')).toHaveValue('12');
    expect(askBtn()).toHaveFocus();
    await userEvent.click(askBtn());
    expect(screen.getByText('Take 20%.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Back to Make a batch/ }));
    await userEvent.click(askBtn());
    await userEvent.click(askBtn());
    expect(screen.getByLabelText('Grams')).toBeVisible();
    await userEvent.click(askBtn());
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => fireEvent.click(screen.getByText('reopen')));
    expect(await screen.findByLabelText('Grams')).toBeVisible();
  });

  test('not in a menu, a left panel or one without a head; Dutch label', () => {
    for (const props of [{ ask: false }, { side: 'left' as const }, { hideHeader: true }]) {
      const view = ui(<Panel {...props} />);
      expect(screen.queryByRole('button', { name: 'Ask Lumen' })).toBeNull();
      view.unmount();
    }
    document.documentElement.lang = 'nl';
    ui(<Panel />);
    expect(screen.getByRole('button', { name: 'Vraag Lumen' })).toBeInTheDocument();
    document.documentElement.lang = 'en';
  });
});
