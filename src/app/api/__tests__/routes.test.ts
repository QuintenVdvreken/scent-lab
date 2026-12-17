import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';

const h = vi.hoisted(() => ({ db: null as any, admin: null as any, adminArgs: [] as unknown[], notes: [] as unknown, notesError: null as unknown, take: { ok: true } as any, gemini: null as any, geminiArgs: [] as unknown[][] }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => { h.adminArgs = a; return h.admin.client; } }));
vi.mock('@/lib/notifications', () => ({ loadNotifications: async () => { if (h.notesError) throw h.notesError; return h.notes; } }));
vi.mock('@/lib/ai/limit', async (orig) => ({ ...(await orig<typeof import('@/lib/ai/limit')>()), takeAi: async () => h.take }));
vi.mock('@/lib/ai/gemini', async (orig) => ({
  ...(await orig<typeof import('@/lib/ai/gemini')>()),
  geminiJson: async (...a: unknown[]) => { h.geminiArgs.push(a); if (h.gemini instanceof Error) throw h.gemini; return h.gemini; },
}));

import { GET as exportAll } from '@/app/api/export/route';
import { GET as keepalive } from '@/app/api/keepalive/route';
import { GET as exportMaterials } from '@/app/api/materials/export/route';
import { GET as calendar } from '@/app/api/calendar/[token]/route';
import { GET as notify } from '@/app/api/cron/notify/route';
import { GET as aiConfigGet, POST as aiConfigPost } from '@/app/api/ai/config/route';
import { POST as jarvis } from '@/app/api/jarvis/route';
import { AiServiceError } from '@/lib/ai/gemini';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
let db: Db;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.admin = createDb();
  (h.admin.client.auth as any).admin = { getUserById: vi.fn(async (id: string) => ({ data: { user: id === 'nomail' ? null : { email: `${id}@x.test` } } })) };
  h.notes = [];
  h.notesError = null;
  h.take = { ok: true };
  h.gemini = null;
  h.geminiArgs = [];
  for (const k of KEYS) vi.stubEnv(k, '');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const req = (url = 'https://app.test/x', init: RequestInit & { headers?: Record<string, string> } = {}) => new Request(url, init);

describe('data export', () => {
  test('requires a user, exports every table', async () => {
    db.setUser(null);
    expect((await exportAll()).status).toBe(401);
    db.setUser({ id: 'u' });
    db.on('materials', 'select', { data: [{ id: 1 }] });
    const res = await exportAll();
    expect(res.headers.get('content-disposition')).toContain('scent-lab-export.json');
    const body = await res.json();
    expect(body.materials).toEqual([{ id: 1 }]);
    expect(body.perfumes).toEqual([]);
    expect(body.ai_usage).toBeUndefined();
  });
});

describe('keepalive', () => {
  test('with and without a secret', async () => {
    expect(await (await keepalive(req())).json()).toEqual({ ok: true });
    vi.stubEnv('CRON_SECRET', 's');
    expect((await keepalive(req())).status).toBe(401);
    db.on('rpc:ping', 'rpc', { error: { message: 'x' } });
    expect(await (await keepalive(req('https://a', { headers: { authorization: 'Bearer s' } }))).json()).toEqual({ ok: false });
  });
});

describe('materials CSV export', () => {
  test('requires a user; quotes and IFRA columns', async () => {
    db.setUser(null);
    expect((await exportMaterials()).status).toBe(401);
    db.setUser({ id: 'u' });
    db.on('materials', 'select', { data: [
      { name: 'Rose, "red"', cas: null, ifra: { '4': 1, '1': 0.5 }, is_solvent: true, allergens: [{ name: 'Lin', cas: '78-70-6', pct: 2 }] },
      { name: 'Plain', ifra: null, allergens: null },
    ] });
    const text = await (await exportMaterials()).text();
    const [head, a, b] = text.split('\n');
    expect(head.endsWith('is_solvent,ifra_1,ifra_4,allergens')).toBe(true);
    expect(a.startsWith('"Rose, ""red""",,')).toBe(true);
    expect(a.endsWith('ja,0.5,1,Lin|78-70-6|2')).toBe(true);
    expect(b.endsWith(',,,,')).toBe(true);
    db.on('materials', 'select', { data: null });
    expect((await (await exportMaterials()).text()).split('\n')).toHaveLength(1);
  });
});

describe('calendar feed', () => {
  const TOKEN = '00000000-0000-4000-8000-000000000001';
  const call = (token: string) => calendar(req(), { params: Promise.resolve({ token }) });
  test('token, errors and events', async () => {
    expect((await call('nope')).status).toBe(404);
    db.on('rpc:calendar_feed', 'rpc', { error: { message: 'x' } }, { data: [{ number: 'B1', product_name: null, maturation_until: '2026-01-02', status: 'maturing' }, { number: 'B2', product_name: 'Rose', maturation_until: '2026-01-03', status: 'maturing' }] }, { data: null });
    expect((await call(TOKEN)).status).toBe(503);
    const ics = await (await call(`${TOKEN}.ics`)).text();
    expect(ics).toContain('Rijping klaar: B1');
    expect(ics).toContain('Rijping klaar: Rose');
    expect(await (await call(TOKEN)).text()).toContain('BEGIN:VCALENDAR');
  });
});

describe('daily notification mail', () => {
  const auth = { headers: { authorization: 'Bearer s' } };
  const configure = () => { vi.stubEnv('CRON_SECRET', 's'); vi.stubEnv('RESEND_API_KEY', 'r'); vi.stubEnv('NOTIFY_FROM_EMAIL', 'Lab <l@x.test>'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb'); };
  test('configuration guards', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect(await (await notify(req())).json()).toEqual({ ok: false, reason: 'no-cron-secret' });
    vi.stubEnv('CRON_SECRET', 's');
    expect((await notify(req())).status).toBe(401);
    vi.stubEnv('RESEND_API_KEY', '');
    expect(await (await notify(req('https://a', auth))).json()).toEqual({ ok: false, reason: 'email-not-configured' });
    configure();
    h.admin.on('profiles', 'select', { error: { message: 'x' } });
    expect((await notify(req('https://a', auth))).status).toBe(500);
    expect(h.adminArgs.slice(0, 2)).toEqual(['https://sb', 'k']);
  });

  test('sends fresh items, remembers them, counts failures', async () => {
    configure();
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const item = (id: string) => ({ id, title: id, body: '', href: '/app', kind: 'stock' });
    h.admin.on('profiles', 'select', { data: [
      { id: 'a', locale: 'en', display_name: 'A', layout: null },
      { id: 'b', locale: 'nl', layout: { notify_sent: ['n1'] } },
      { id: 'nomail', locale: 'nl', layout: {} },
      { id: 'c', locale: 'nl', layout: { notify_sent: ['n1', 'n2'] } },
      { id: 'd', locale: 'nl', layout: {} },
      { id: 'e', locale: 'nl', layout: { notify_sent: ['n1', 'n2'] } },
    ] });
    h.notes = [item('n1'), item('n2')];
    fetchMock.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
    const origNotes = h.notes;
    let calls = 0;
    Object.defineProperty(h, 'notes', { configurable: true, get: () => { calls++; return calls === 6 ? [item('n1')] : origNotes; } });
    const body = await (await notify(req('https://app.test/api/cron/notify', auth))).json();
    expect(body).toEqual({ ok: true, users: 6, sent: 2, failed: 1 });
    const sentTo = fetchMock.mock.calls.map((c: any) => JSON.parse(c[1].body).to[0]);
    expect(sentTo).toEqual(['a@x.test', 'b@x.test', 'd@x.test']);
    const updates = h.admin.find('profiles', 'update').map((q: any) => q.payload.layout.notify_sent);
    expect(updates).toEqual([['n1', 'n2'], ['n1', 'n2'], ['n1']]);
    Object.defineProperty(h, 'notes', { configurable: true, writable: true, value: [] });
  });

  test('errors per user and an empty list', async () => {
    configure();
    h.admin.on('profiles', 'select', { data: [{ id: 'a', locale: 'nl', layout: null }] }, { data: null });
    h.notesError = new Error('boom');
    expect(await (await notify(req('https://a', auth))).json()).toEqual({ ok: true, users: 1, sent: 0, failed: 1 });
    expect(await (await notify(req('https://a', auth))).json()).toEqual({ ok: true, users: 0, sent: 0, failed: 0 });
  });
});

describe('AI config', () => {
  test('GET', async () => {
    db.setUser(null);
    expect((await aiConfigGet()).status).toBe(401);
    db.setUser({ id: 'u' });
    vi.stubEnv('GROQ_API_KEY', 'g');
    db.on('profiles', 'select', { data: null }, { data: { ai_enabled: false, layout: { ai_model: 'auto' } } });
    let body = await (await aiConfigGet()).json();
    expect(body).toMatchObject({ aiEnabled: true, preferredModel: 'auto' });
    expect(body.providers.find((p: any) => p.provider === 'groq').configured).toBe(true);
    expect(body.models.length).toBeGreaterThan(0);
    body = await (await aiConfigGet()).json();
    expect(body.aiEnabled).toBe(false);
  });

  test('POST', async () => {
    const post = (body: unknown, headers: Record<string, string> = {}) => aiConfigPost(new Request('https://app.test/api/ai/config', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    expect((await post({}, { origin: 'https://evil.test', host: 'app.test' })).status).toBe(403);
    expect((await post({}, { origin: 'not a url', host: 'app.test' })).status).toBe(403);
    db.setUser(null);
    expect((await post({}, { origin: 'https://app.test', 'x-forwarded-host': 'app.test, other' })).status).toBe(401);
    db.setUser({ id: 'u' });
    expect((await post('nope', { origin: 'https://x.test' })).status).toBe(400);
    expect((await post({ preferredModel: 'bad' })).status).toBe(400);
    db.on('profiles', 'select', { data: { layout: { x: 1 } } }, { data: null });
    expect(await (await post({ preferredModel: 'auto' })).json()).toEqual({ ok: true, preferredModel: 'auto' });
    expect(db.find('profiles', 'update')[0].payload).toEqual({ layout: { x: 1, ai_model: 'auto' } });
    db.on('profiles', 'update', { error: { message: 'x' } });
    expect((await post({ preferredModel: 'auto' })).status).toBe(500);
    expect(db.find('profiles', 'update')[1].payload).toEqual({ layout: { ai_model: 'auto' } });
  });
});

describe('Lumen chat (jarvis)', () => {
  const post = (body: unknown) => jarvis(new Request('https://app.test/api/jarvis', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
  const P1 = '00000000-0000-4000-8000-000000000001';
  test('guards', async () => {
    db.setUser(null);
    expect((await post({ message: 'hi' })).status).toBe(401);
    db.setUser({ id: 'u' });
    expect((await post('x')).status).toBe(400);
    db.on('profiles', 'select', { data: { ai_enabled: false } });
    expect(await (await post({ message: 'hi' })).json()).toEqual({ error: 'ai-off' });
    db.on('profiles', 'select', { data: null });
    db.on('chat_messages', 'select', { count: 24 });
    expect((await post({ message: 'hi' })).status).toBe(429);
    db.on('chat_messages', 'select', { count: null });
    h.take = { ok: false, scope: 'day', retryAfter: 60 };
    const limited = await post({ message: 'hi' });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('60');
    h.take = { ok: true };
    expect(await (await post({ message: 'hi' })).json()).toEqual({ error: 'no-key' });
  });

  test('answers, sanitises actions, stores the chat', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    db.on('profiles', 'select', { data: { locale: 'en', layout: null } });
    db.on('perfumes', 'select', { data: [{ id: P1, name: 'A' }] });
    h.gemini = { data: { say: 'Done', actions: [{ t: 'clear' }, { t: 'edit', id: 'unknown', patch: {} }] }, model: 'm1' };
    const res = await (await post({ message: ' mix it ', mix: { [P1]: 2 }, history: [{ role: 'user', content: 'u' }, { role: 'assistant', content: 'a' }], model: 'auto' })).json();
    expect(res).toEqual({ say: 'Done', actions: [{ t: 'clear' }], model: 'm1' });
    const prompt = h.geminiArgs[0][0] as string;
    expect(prompt).toContain('Engels');
    expect(prompt).toContain('Gebruiker: u\nLumen: a\nGebruiker: mix it');
    expect(h.geminiArgs[0][1]).toBe('auto');
    expect(db.find('chat_messages', 'insert')[0].payload).toEqual([{ role: 'user', content: 'mix it' }, { role: 'assistant', content: 'Done', actions: [{ t: 'clear' }] }]);
  });

  test('empty answers and Dutch', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    h.gemini = { data: null, model: 'm' };
    const res = await (await post({ message: 'hoi' })).json();
    expect(res.say).toBe('...');
    expect(h.geminiArgs[0][0]).toContain('Nederlands');
    h.gemini = { data: { say: '' }, model: 'm' };
    expect((await (await post({ message: 'hoi' })).json()).say).toBe('...');
  });

  test.each([
    [new AiServiceError('no-provider', []), 503, { error: 'no-key' }],
    [new AiServiceError('quota', ['a']), 503, { error: 'provider-quota', tried: ['a'] }],
    [new AiServiceError('auth', ['b']), 502, { error: 'provider-auth', tried: ['b'] }],
    [new AiServiceError('unavailable' as any, []), 502, { error: 'unavailable' }],
    [new Error('x'), 502, { error: 'unavailable' }],
  ])('provider failure %#', async (e, status, body) => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    h.gemini = e;
    const res = await post({ message: 'hi' });
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(body);
  });
});
