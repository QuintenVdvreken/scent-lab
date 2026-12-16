// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const prefs = vi.hoisted(() => ({ markAiNoticeSeen: vi.fn(), turnOffLumenFromNotice: vi.fn(), saveDashboard: vi.fn() }));
vi.mock('@/app/actions/prefs', () => prefs);

import { AiNote } from '@/components/ai/AiNote';
import AiModelPicker, { formatAiErrorMessage, type AiConfigState } from '@/components/ai/AiModelPicker';

beforeEach(() => { nav.reset(); localStorage.clear(); });

describe('AiNote', () => {
  test('dismiss, model badge, why toggle', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(<AiNote note={{ say: 'Done', reasoning: 'Because', contextUsed: ['a', 'b'], model: 'gemini:gemini-2.5-flash' }} nl={false} onDismiss={onDismiss} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Why?' }));
    expect(screen.getByText('Because')).toBeInTheDocument();
    expect(screen.getByText(/Used: a · b/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide reasoning' })).toBeInTheDocument();
  });

  test('Dutch, only context, nothing extra', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AiNote note={{ say: 'Klaar', contextUsed: ['x'] }} nl />);
    await user.click(screen.getByRole('button', { name: 'Waarom?' }));
    expect(screen.getByText(/Gebruikt: x/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Verberg uitleg' })).toBeInTheDocument();
    rerender(<AiNote note={{ say: 'Klaar', reasoning: 'R', contextUsed: [] }} nl onDismiss={() => {}} />);
    expect(screen.getByRole('button', { name: 'Sluiten' })).toBeInTheDocument();
    expect(screen.queryByText(/Gebruikt/)).toBeNull();
    rerender(<AiNote note={{ say: 'Plain' }} nl />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('formatAiErrorMessage', () => {
  const cases: [number, Parameters<typeof formatAiErrorMessage>[1], RegExp, RegExp][] = [
    [403, null, /AI staat uit/, /AI is disabled/],
    [200, { error: 'ai-off' }, /AI staat uit/, /AI is disabled/],
    [429, { scope: 'day' }, /.+/, /.+/],
    [429, { scope: 'minute', retryAfter: 0.2 }, /1/, /1/],
    [429, { scope: 'minute', retryAfterSec: 12 }, /12/, /12/],
    [429, { scope: 'minute' }, /30/, /30/],
    [400, { error: 'local-rate-limit', retryAfterSec: 9 }, /9 seconden/, /~9s/],
    [400, { error: 'local-rate-limit' }, /20 seconden/, /~20s/],
    [400, { error: 'nothing-yet' }, /Schrijf eerst/, /Write something/],
    [400, { error: 'empty-collection' }, /collectie is nog leeg/, /collection is empty/],
    [400, { error: 'no-key' }, /Geen AI-sleutel/, /No AI API key/],
    [429, { tried: ['gemini:gemini-2.5-flash'] }, /geprobeerd: /, /tried: /],
    [500, { error: 'provider-quota' }, /quota- of limietfout\./, /quota\/limit error\./],
    [401, { error: 'provider-auth', tried: ['groq:llama'] }, /geweigerd \(/, /rejected \(/],
    [401, { error: 'provider-auth' }, /geweigerd\./, /rejected\./],
    [500, { error: 'x', tried: ['groq:llama'] }, /geprobeerd/, /tried/],
    [500, { tried: [] }, /kon nu niet antwoorden\./, /could not respond right now\./],
  ];
  test.each(cases)('%s %j', (status, payload, nlRe, enRe) => {
    expect(formatAiErrorMessage(status, payload, true)).toMatch(nlRe);
    expect(formatAiErrorMessage(status, payload, false)).toMatch(enRe);
  });
});

const cfg: AiConfigState = {
  aiEnabled: true,
  preferredModel: 'm1',
  providers: [{ provider: 'gemini', label: 'Gemini', envKey: 'GEMINI_API_KEY', configured: true }, { provider: 'groq', label: 'Groq', envKey: 'GROQ_API_KEY', configured: false }],
  models: [
    { id: 'm1', provider: 'gemini', model: 'g', label: 'Gemini Flash', tierNoteNl: 'snel', tierNoteEn: 'fast', envKey: 'GEMINI_API_KEY', configured: true },
    { id: 'm2', provider: 'groq', model: 'l', label: 'Llama', tierNoteNl: 'gratis', tierNoteEn: 'free', envKey: 'GROQ_API_KEY', configured: false },
  ],
};

describe('AiModelPicker', () => {
  test('loads the config, saves a choice', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => (init ? new Response('{}') : Response.json(cfg)));
    vi.stubGlobal('fetch', fetch);
    const onChange = vi.fn();
    render(<AiModelPicker nl={false} onChange={onChange} />);
    expect(await screen.findByText('Gemini Flash, fast')).toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith('m1');
    expect(screen.getByText('Llama (GROQ_API_KEY)')).toBeInTheDocument();
    expect(screen.getByText('Available on the server: Gemini')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Choose AI model' }), 'auto');
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetch.mock.calls[1][1]!.body))).toEqual({ preferredModel: 'auto' });
    vi.unstubAllGlobals();
  });

  test('Dutch, compact, controlled, with a name (no save), no keys', async () => {
    const user = userEvent.setup();
    const none = { ...cfg, preferredModel: '', providers: cfg.providers.map((p) => ({ ...p, configured: false })), models: [] };
    const fetch = vi.fn(async () => Response.json(none));
    vi.stubGlobal('fetch', fetch);
    const { rerender } = render(<AiModelPicker nl value="auto" />);
    expect(await screen.findByText(/Er staat nog geen sleutel/)).toBeInTheDocument();
    expect(screen.getByText('Automatisch, met een ander model als reserve')).toBeInTheDocument();
    rerender(<AiModelPicker nl compact value="auto" name="model" />);
    expect(screen.getByText('Automatisch')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox'), 'auto');
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  test('compact English with models; uncontrolled empty preference; failures', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...cfg, preferredModel: '' })));
    const picked = vi.fn();
    const { unmount } = render(<AiModelPicker nl={false} compact onChange={picked} />);
    expect(await screen.findByText('Gemini Flash')).toBeInTheDocument();
    expect(screen.getByText('Automatic')).toBeInTheDocument();
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('auto');
    expect(picked).toHaveBeenCalledWith('auto');
    unmount();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    render(<AiModelPicker nl={false} />);
    await act(async () => {});
    expect(screen.queryByText(/server/)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    render(<AiModelPicker nl={false} />);
    await act(async () => {});
    vi.unstubAllGlobals();
  });

  test('Dutch with models, no onChange; English without keys', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(cfg)));
    const { unmount } = render(<AiModelPicker nl />); // no onChange: the preference is only shown
    expect(await screen.findByText('Gemini Flash, snel')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Klaar voor gebruik' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Nog niet beschikbaar/ })).toBeInTheDocument();
    expect(screen.getByText('Beschikbaar op de server: Gemini')).toBeInTheDocument();
    unmount();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...cfg, providers: [], models: [] })));
    render(<AiModelPicker nl={false} />);
    expect(await screen.findByText(/There is no key on the server yet/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  test('an answer after unmount is ignored; a failed save still settles', async () => {
    const user = userEvent.setup();
    let release: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { release = r; })));
    const { unmount } = render(<AiModelPicker nl={false} />);
    unmount();
    await act(async () => release(Response.json(cfg)));
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => { if (init) throw new Error('x'); return Response.json(cfg); }));
    render(<AiModelPicker nl={false} />);
    await screen.findByText('Gemini Flash, fast');
    await user.selectOptions(screen.getByRole('combobox'), 'auto');
    await waitFor(() => expect(screen.getByRole('combobox')).not.toBeDisabled());
    vi.unstubAllGlobals();
  });
});
