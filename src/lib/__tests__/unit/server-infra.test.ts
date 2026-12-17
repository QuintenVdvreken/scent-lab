import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cookieJar } from '@/test/next';

const h = vi.hoisted(() => ({
  cookies: null as any,
  headers: new Headers(),
  ssrCalls: [] as any[],
  user: { id: 'u1' } as any,
}));

vi.mock('next/headers', () => ({
  cookies: async () => h.cookies,
  headers: async () => h.headers,
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (url: string, key: string, opts: any) => {
    h.ssrCalls.push({ url, key, opts });
    return { auth: { getUser: vi.fn(async () => { if (h.user === 'throw') throw new Error('x'); return { data: { user: h.user } }; }) } };
  },
}));

import { createClient, getUser } from '@/lib/db/server';
import { getT } from '@/lib/utils/i18n';
import { userTimeZone, DEFAULT_TZ } from '@/lib/utils/tz';
import { resolveOrigin, isHttpsOrigin, safeNextPath, publicOrigin, sessionCookieOptions } from '@/lib/db/origin';

beforeEach(() => {
  h.cookies = cookieJar();
  h.headers = new Headers();
  h.ssrCalls = [];
  h.user = { id: 'u1' };
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubEnv('APP_URL', '');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
  vi.stubEnv('EMBED_COOKIES', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('db/server', () => {
  test('createClient wires cookies with session options', async () => {
    h.cookies = cookieJar({ a: '1' });
    await createClient();
    const { url, key, opts } = h.ssrCalls[0];
    expect([url, key]).toEqual(['https://sb', 'anon']);
    expect(opts.cookies.getAll()).toEqual([{ name: 'a', value: '1' }]);
    opts.cookies.setAll([{ name: 'b', value: '2', options: { path: '/' } }]);
    expect(h.cookies.sets[0]).toEqual({ name: 'b', value: '2', options: { path: '/' } });
  });
  test('setAll swallows errors from read-only cookie stores', async () => {
    h.cookies = { getAll: () => [], set: () => { throw new Error('read-only'); } };
    await createClient();
    expect(() => h.ssrCalls[0].opts.cookies.setAll([{ name: 'x', value: 'y', options: {} }])).not.toThrow();
  });
  test('getUser returns the user, null without env, null on failure', async () => {
    expect(await getUser()).toEqual({ id: 'u1' });
    h.user = 'throw';
    expect(await getUser()).toBeNull();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    expect(await getUser()).toBeNull();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(await getUser()).toBeNull();
  });
});

test('getT defaults to English, honours the nl cookie', async () => {
  let r = await getT();
  expect(r.l).toBe('en');
  expect(typeof r.t('lvlPro' as any)).toBe('string');
  h.cookies = cookieJar({ locale: 'nl' });
  r = await getT();
  expect(r.l).toBe('nl');
});

test('userTimeZone reads the Vercel header', async () => {
  expect(await userTimeZone()).toBe(DEFAULT_TZ);
  h.headers = new Headers({ 'x-vercel-ip-timezone': 'America/New_York' });
  expect(await userTimeZone()).toBe('America/New_York');
  h.headers = new Headers({ 'x-vercel-ip-timezone': 'Nowhere/Zone' });
  expect(await userTimeZone()).toBe(DEFAULT_TZ);
});

describe('origin', () => {
  const H = (o: Record<string, string>) => new Headers(o);
  test('forwarded host first', () => {
    expect(resolveOrigin(H({ 'x-forwarded-host': 'app.com, other', 'x-forwarded-proto': 'http' }))).toBe('http://app.com');
    expect(resolveOrigin(H({ 'x-forwarded-host': 'app.com', 'x-forwarded-proto': 'ftp' }))).toBe('https://app.com');
    expect(resolveOrigin(H({ 'x-forwarded-host': 'app.com' }))).toBe('https://app.com');
  });
  test('host header next', () => {
    expect(resolveOrigin(H({ host: 'site.io', 'x-forwarded-proto': 'https' }))).toBe('https://site.io');
    expect(resolveOrigin(H({ host: 'site.io', 'x-forwarded-proto': 'http' }))).toBe('http://site.io');
    expect(resolveOrigin(H({ host: 'site.io' }))).toBe('https://site.io');
    expect(resolveOrigin(H({ 'x-forwarded-host': 'bad host!', host: 'site.io' }))).toBe('https://site.io');
  });
  test('configured app url beats local hosts', () => {
    vi.stubEnv('APP_URL', 'https://conf.app/path');
    expect(resolveOrigin(H({ host: 'localhost:3000' }))).toBe('https://conf.app');
    vi.stubEnv('APP_URL', 'ftp://x');
    expect(resolveOrigin(H({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
    vi.stubEnv('APP_URL', 'not a url');
    expect(resolveOrigin(H({ host: 'localhost:3000' }))).toBe('http://localhost:3000');
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://pub.app');
    expect(resolveOrigin(H({}))).toBe('http://pub.app');
  });
  test('local hosts and fallbacks', () => {
    expect(resolveOrigin(H({ 'x-forwarded-host': 'localhost:3000' }))).toBe('http://localhost:3000');
    expect(resolveOrigin(H({ 'x-forwarded-host': '127.0.0.1', 'x-forwarded-proto': 'https' }))).toBe('https://127.0.0.1');
    expect(resolveOrigin(H({ host: '0.0.0.0:80' }))).toBe('http://0.0.0.0:80');
    expect(resolveOrigin(H({ host: 'localhost', 'x-forwarded-proto': 'https' }))).toBe('https://localhost');
    expect(resolveOrigin(H({ 'x-forwarded-host': ', x' }), 'https://fb.dev/x')).toBe('https://fb.dev');
    expect(resolveOrigin(H({}), 'not a url')).toBe('http://localhost:3000');
    expect(resolveOrigin(H({}))).toBe('http://localhost:3000');
  });
  test('helpers', () => {
    expect(isHttpsOrigin('https://a')).toBe(true);
    expect(isHttpsOrigin('http://a')).toBe(false);
    expect(safeNextPath(null)).toBe('/app');
    expect(safeNextPath('/x?y')).toBe('/x?y');
    expect(safeNextPath('//evil')).toBe('/app');
    expect(safeNextPath('/a\\b', '/f')).toBe('/f');
    expect(safeNextPath('http://evil')).toBe('/app');
    vi.stubEnv('APP_URL', 'https://conf.app');
    expect(publicOrigin(H({ host: 'attacker.com' }))).toBe('https://conf.app');
    vi.stubEnv('APP_URL', '');
    expect(publicOrigin(H({ host: 'site.io' }))).toBe('https://site.io');
  });
  test('cookie options', () => {
    expect(sessionCookieOptions({ a: 1 }, true)).toEqual({ a: 1 });
    vi.stubEnv('EMBED_COOKIES', '1');
    expect(sessionCookieOptions({ a: 1 }, false)).toEqual({ a: 1 });
    expect(sessionCookieOptions({ a: 1 }, true)).toEqual({ a: 1, sameSite: 'none', secure: true, partitioned: true });
  });
});
