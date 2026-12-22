import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const h = vi.hoisted(() => ({ db: null as Any, take: { ok: true } as Any, facts: null as Any, gemini: vi.fn() }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('@/lib/ai/limit', async (orig) => ({ ...(await orig<object>()), takeAi: async () => h.take }));
vi.mock('@/lib/ai/gemini', async (orig) => ({ ...(await orig<object>()), geminiStructured: h.gemini }));
vi.mock('@/lib/ai/pageContext', () => ({ pageFacts: async () => { if (h.facts instanceof Error) throw h.facts; return h.facts; } }));

import { POST } from '@/app/api/lumen/page/route';
import { AiServiceError } from '@/lib/ai/gemini';

const B = '22222222-2222-4222-8222-222222222222';
let db: Db;
const post = (body: Any) => POST(new Request('https://app.test/api/lumen/page', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
const ask = (over: Any = {}) => post({ message: 'What next?', locale: 'en', page: { path: `/app/batches/${B}`, view: 'on screen words' }, ...over });

beforeEach(() => {
  db = h.db = createDb();
  h.take = { ok: true };
  h.facts = { label: 'Batch B-1', text: 'Next step: weigh', refs: new Map([['b1', { kind: 'batch', id: B }]]), trimmed: true };
  h.gemini.mockReset().mockResolvedValue({ data: { say: ' Weigh. ', offers: [{ kind: 'open', page: 'b1' }] }, model: 'm' });
  vi.stubEnv('GEMINI_API_KEY', 'k');
});
afterEach(() => vi.unstubAllEnvs());

test('answers with facts, screen, history and offers', async () => {
  db.on('profiles', 'select', { data: { ai_enabled: true, layout: null } });
  const res = await ask({ locale: 'nl', history: [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }] });
  expect(await res.json()).toEqual({ say: 'Weigh.', offers: [{ kind: 'open', path: `/app/batches/${B}` }], label: 'Batch B-1', trimmed: true, model: 'm' });
  const { prompt, systemInstruction } = h.gemini.mock.calls[0][0];
  expect(prompt).toBe('PAGE: Batch B-1\n\n<saved_data>\nNext step: weigh\n</saved_data>\n\n<on_screen>\non screen words\n</on_screen>\n\nConversation so far:\nPerson: hi\nLumen: hello\n\nPerson: What next?');
  expect(systemInstruction).toContain('Answer in Dutch');
});

test('switched off: nothing of the page is used', async () => {
  await ask({ page: null });
  const { prompt } = h.gemini.mock.calls[0][0];
  expect(prompt).toBe('The person chose not to share the page. You only see their question.\n\nPerson: What next?');
});

test('failing facts fall back to the screen; long history keeps the newest', async () => {
  h.facts = new Error('db');
  h.gemini.mockResolvedValueOnce({ data: null, model: 'm' });
  const long = (c: string) => ({ role: 'user', text: c.repeat(1000) });
  const res = await ask({ page: { path: '/app/nose', view: null }, history: ['a', 'b', 'c', 'd', 'e'].map(long) });
  expect(await res.json()).toEqual({ say: '...', offers: [], label: null, trimmed: false, model: 'm' });
  const { prompt } = h.gemini.mock.calls[0][0];
  expect(prompt).toMatch(/^PAGE: \/app\/nose\n/);
  expect(prompt).not.toContain('aaaa');
  expect(prompt).toContain('eeee');
});

test('refuses without a session, a valid body, AI on, a key or room in the limit', async () => {
  db.setUser(null);
  expect((await ask()).status).toBe(401);
  db.setUser({ id: 'u' });
  for (const bad of ['{', { locale: 'en', page: null }]) expect((await post(bad)).status).toBe(400);
  expect((await ask({ page: { path: 'https://x', view: null } })).status).toBe(400);
  expect((await ask({ model: 'made-up' })).status).toBe(400);
  db.on('profiles', 'select', { data: { ai_enabled: false } });
  expect((await ask()).status).toBe(403);
  db.on('profiles', 'select', { data: null });
  h.take = { ok: false, scope: 'minute', retryAfter: 9 };
  expect((await ask()).status).toBe(429);
  for (const key of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) vi.stubEnv(key, '');
  expect((await ask()).status).toBe(503);
  expect(h.gemini).not.toHaveBeenCalled();
});

test('provider problems become clear statuses', async () => {
  const fail = async (e: unknown) => {
    h.gemini.mockRejectedValueOnce(e);
    const res = await ask();
    return [res.status, (await res.json()).error];
  };
  expect(await fail(new AiServiceError('no-provider', []))).toEqual([503, 'no-key']);
  expect(await fail(new AiServiceError('quota', []))).toEqual([503, 'provider-quota']);
  expect(await fail(new AiServiceError('auth', []))).toEqual([502, 'provider-auth']);
  expect(await fail(new AiServiceError('unavailable' as Any, []))).toEqual([502, 'unavailable']);
  expect(await fail(new Error('x'))).toEqual([502, 'unavailable']);
});
