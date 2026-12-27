import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { cookieJar, RedirectError } from '@/test/next';
import { createDb } from '@/test/supabase';
import { propsOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  jar: null as Any,
  db: null as Any,
  user: null as Any,
  notifications: vi.fn(async (..._a: unknown[]): Promise<Any[]> => []),
  modules: { nose: true, collection: false } as Record<string, boolean>,
}));
vi.mock('next/headers', () => ({ cookies: async () => h.jar }));
vi.mock('next/navigation', async () => {
  const { RedirectError: R } = await import('@/test/next');
  return {
    redirect: (url: string) => {
      throw new R(url);
    },
  };
});
vi.mock('@/lib/db/server', () => ({ getUser: async () => h.user, createClient: async () => h.db.client }));
vi.mock('@/lib/notifications', () => ({ loadNotifications: h.notifications }));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));

import AppLayout from '@/app/app/layout';
import { GET } from '@/app/auth/callback/route';
import AppSidebar from '@/components/AppSidebar';
import LumenProvider from '@/components/ai/LumenProvider';
import LookSync from '@/components/layout/LookSync';
import { AiNoticeHost } from '@/components/ai/AiNotice';
import CreateDrawers from '@/components/common/CreateDrawers';

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'k');
  h.jar = cookieJar();
  h.db = createDb();
  h.user = { id: 'u1', email: 'me@example.com', user_metadata: {} };
  h.notifications.mockImplementation(async () => []);
});

describe('app layout', () => {
  test('sends you to log in without a session', async () => {
    h.user = null;
    await expect(AppLayout({ children: null })).rejects.toBeInstanceOf(RedirectError);
  });

  test('builds the sidebar from your profile, modules and notifications', async () => {
    h.db.on('profiles', 'select', { data: { display_name: 'Quinn', ai_enabled: false, layout: { prefs: { look: 'liquid' }, ai_notice_v2: true, families: ['Rose'] } } });
    h.notifications.mockResolvedValue([{ id: 'n1' }]);
    const tree = await AppLayout({ children: <p>page</p> });
    const side = propsOf(tree, AppSidebar);
    expect(side.account).toMatchObject({ name: 'Quinn', email: 'me@example.com', locale: 'en' });
    expect(side.notifications).toEqual([{ id: 'n1' }]);
    expect(side.groups[1].items.map((i: Any) => i.quiet)).toEqual([false, true]);
    expect(propsOf(tree, LookSync).look).toBe('liquid');
    expect(propsOf(tree, AiNoticeHost)).toEqual({ seen: true, aiEnabled: false });
    expect(propsOf(tree, CreateDrawers).locale).toBe('en');
    expect(h.db.queries.some((q: Any) => q.op === 'update')).toBe(false);
  });

  test('fills an empty profile name from the sign-in data and survives failing notifications', async () => {
    h.jar = cookieJar({ locale: 'nl' });
    h.user = { id: 'u1', user_metadata: { display_name: ' ', full_name: `  ${'N'.repeat(90)}  ` } };
    h.notifications.mockRejectedValue(new Error('down'));
    const tree = await AppLayout({ children: null });
    const side = propsOf(tree, AppSidebar);
    expect(side.account).toMatchObject({ name: 'N'.repeat(80), email: '', locale: 'nl' });
    expect(side.notifications).toEqual([]);
    const upd = h.db.queries.find((q: Any) => q.op === 'update');
    expect(upd.payload).toEqual({ display_name: 'N'.repeat(80) });
    expect(propsOf(tree, AiNoticeHost)).toEqual({ seen: false, aiEnabled: true });
  });

  test('Lumen is there with a key on the server and AI on', async () => {
    const enabled = async () => propsOf(await AppLayout({ children: null }), LumenProvider).aiEnabled;
    for (const key of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) vi.stubEnv(key, '');
    expect(await enabled()).toBe(false);
    vi.stubEnv('GROQ_API_KEY', 'k');
    expect(await enabled()).toBe(true);
    h.db.on('profiles', 'select', { data: { ai_enabled: false } });
    expect(await enabled()).toBe(false);
    vi.unstubAllEnvs();
  });

  test('without a name anywhere the name stays empty', async () => {
    h.user = { id: 'u1', email: 'x@y.z' };
    const tree = await AppLayout({ children: null });
    expect(propsOf(tree, AppSidebar).account.name).toBe('');
  });
});

describe('auth callback', () => {
  const req = (qs: string, cookie?: string) =>
    new NextRequest(`https://app.test/auth/callback${qs}`, { headers: { host: 'app.test', ...(cookie ? { cookie } : {}) } });

  test('in a popup it hands the code or the error to the opener', async () => {
    let res = await GET(req('?popup=1&error=access_denied'));
    let html = await res.text();
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('"type":"SCENTLAB_OAUTH_ERROR"');
    expect(html).toContain('"error":"access_denied"');
    expect(html).toContain('/login?error=oauth');
    expect(html).toContain('lang="en"');

    res = await GET(req('?popup=1', 'locale=nl'));
    html = await res.text();
    expect(html).toContain('"error":"oauth"');
    expect(html).toContain('lang="nl"');

    res = await GET(req('?popup=1&code=c<1>&next=/app/x'));
    html = await res.text();
    expect(html).toContain('"code":"c\\u003c1\\u003e"');
    expect(html).toContain('/auth/callback?code=c%3C1%3E\\u0026next=%2Fapp%2Fx');
  });

  test('exchanges the code and goes on, or reports a bad link', async () => {
    let res = await GET(req('?code=ok&next=/app/batches'));
    expect(res.headers.get('location')).toBe('https://app.test/app/batches');

    h.db.auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { message: 'used' } });
    res = await GET(req('?code=bad'));
    expect(res.headers.get('location')).toBe('https://app.test/login?error=link');
    res = await GET(req('?code=bad&next=/reset'));
    expect(res.headers.get('location')).toBe('https://app.test/reset');
    res = await GET(req('?code=x&error=denied'));
    expect(res.headers.get('location')).toBe('https://app.test/login?error=oauth');
    expect(h.db.auth.exchangeCodeForSession).toHaveBeenCalledTimes(3);
  });
});
