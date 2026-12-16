import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
import { RedirectError, cookieJar } from '@/test/next';

const h = vi.hoisted(() => ({ db: null as any, cookies: null as any, headers: new Headers({ host: 'app.test', 'x-forwarded-proto': 'https' }) }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('next/headers', () => ({ cookies: async () => h.cookies, headers: async () => h.headers }));
vi.mock('next/navigation', async () => {
  const { RedirectError } = await import('@/test/next');
  return { redirect: (u: string) => { throw new RedirectError(u); } };
});

import { completeOAuth, forgot, login, logout, resendConfirmation, resetPassword, signup, startOAuth } from '@/app/actions/auth';
import { getT } from '@/lib/utils/i18n';

let db: Db;
let t: (k: any) => string;
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const fetchMock = vi.fn();

beforeEach(async () => {
  db = createDb();
  h.db = db;
  h.cookies = cookieJar({ locale: 'en' });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://sb.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  t = (await getT()).t;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const noSupabase = () => vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
const redirectOf = async (p: Promise<unknown>) => ((await p.then(() => null, (e) => e)) as RedirectError | null)?.url;

describe('login', () => {
  test('validation, missing config and errors', async () => {
    expect(await login({}, fd({ email: 'x', password: 'p' }))).toEqual({ error: t('errLoginValid') });
    noSupabase();
    expect(await login({}, fd({ email: 'a@b.co', password: 'p' }))).toEqual({ error: t('errUnavailable') });
  });
  test.each([
    [{ code: 'email_not_confirmed' }, { error: 'errUnconfirmed', unconfirmed: true }],
    [{ code: 'over_request_rate_limit' }, { error: 'errRateLimit' }],
    [{ status: 429 }, { error: 'errRateLimit' }],
    [{ code: 'weak_password' }, { error: 'errPasswordWeak' }],
    [{ code: 'same_password' }, { error: 'errSamePassword' }],
    [{ code: 'user_already_exists' }, { error: 'errExists' }],
    [{ code: 'email_exists' }, { error: 'errExists' }],
    [{ code: 'invalid_credentials' }, { error: 'errCreds' }],
    [{}, { error: 'errCreds' }],
  ])('explains %o', async (error, out) => {
    db.auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error } as any);
    const r = await login({}, fd({ email: 'A@B.co', password: 'p' }));
    expect(r).toEqual({ ...out, error: t(out.error) });
  });
  test('redirects to the start page or a safe next, and stores the account language', async () => {
    db.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null } as any);
    db.on('profiles', 'select', { data: { layout: null, locale: 'nl' } }, { data: null });
    expect(await redirectOf(login({}, fd({ email: 'a@b.co', password: 'p' })))).toMatch(/^\/app/);
    expect(h.cookies.sets.at(-1)).toMatchObject({ name: 'locale', value: 'nl' });
    expect(await redirectOf(login({}, fd({ email: 'a@b.co', password: 'p', next: '/app/materials' })))).toBe('/app/materials');
    expect(await redirectOf(login({}, fd({ email: 'a@b.co', password: 'p', next: '/evil' })))).not.toBe('/evil');
    expect(await redirectOf(login({}, fd({ email: 'a@b.co', password: 'p', next: '/app?x=1' })))).toBe('/app?x=1');
  });
});

describe('resendConfirmation', () => {
  test('all outcomes', async () => {
    expect(await resendConfirmation('x')).toEqual({ error: t('errEmail') });
    expect(await resendConfirmation('a@b.co')).toEqual({ info: t('authResent') });
    expect(db.auth.resend.mock.calls[0][0]).toMatchObject({ options: { emailRedirectTo: 'https://app.test/auth/callback' } });
    db.auth.resend.mockResolvedValueOnce({ data: {}, error: { code: 'over_email_send_rate_limit' } } as any);
    expect(await resendConfirmation('a@b.co')).toEqual({ error: t('errRateLimit') });
    db.auth.resend.mockResolvedValueOnce({ data: {}, error: { status: 429 } } as any);
    expect(await resendConfirmation('a@b.co')).toEqual({ error: t('errRateLimit') });
    db.auth.resend.mockResolvedValueOnce({ data: {}, error: { message: 'x' } } as any);
    expect(await resendConfirmation('a@b.co')).toEqual({ info: t('authResent') });
    noSupabase();
    expect(await resendConfirmation('a@b.co')).toEqual({ error: t('errUnavailable') });
  });
});

describe('signup', () => {
  test('validation and missing config', async () => {
    expect(await signup({}, fd({ email: 'a@b.co', password: 'short' }))).toEqual({ error: t('errValid') });
    noSupabase();
    expect(await signup({}, fd({ email: 'a@b.co', password: 'longenough' }))).toEqual({ error: t('errUnavailable') });
  });
  test('confirmation mail, metadata and errors', async () => {
    expect(await signup({}, fd({ email: 'a@b.co', password: 'longenough', name: ' Q ', experience: 'hobby', intent: 'gift' }))).toEqual({ info: t('checkEmail') });
    const meta = db.auth.signUp.mock.calls[0][0].options.data;
    expect(meta.display_name).toBe('Q');
    expect(meta).toEqual({ locale: 'en', display_name: 'Q', experience: 'hobby', intent: 'gift' });
    await signup({}, fd({ email: 'a@b.co', password: 'longenough', experience: 'beginner', skip: '1' }));
    expect(db.auth.signUp.mock.calls[1][0].options.data).toEqual({ locale: 'en' });
    db.auth.signUp.mockResolvedValueOnce({ data: {}, error: { code: 'email_exists' } } as any);
    expect(await signup({}, fd({ email: 'a@b.co', password: 'longenough' }))).toEqual({ error: t('errExists') });
  });
  test('an instant session updates the profile and opens the app', async () => {
    db.auth.signUp.mockResolvedValue({ data: { session: {}, user: { id: 'u1' } }, error: null } as any);
    expect(await redirectOf(signup({}, fd({ email: 'a@b.co', password: 'longenough', name: 'Q' })))).toBe('/app');
    expect(db.find('profiles', 'update')[0].payload).toEqual({ locale: 'en', display_name: 'Q' });
    await redirectOf(signup({}, fd({ email: 'a@b.co', password: 'longenough' })));
    expect(db.find('profiles', 'update')[1].payload).toEqual({ locale: 'en' });
  });
});

describe('OAuth', () => {
  test('provider checks', async () => {
    expect(await startOAuth('apple' as any)).toEqual({ error: t('oauthFail') });
    noSupabase();
    expect(await startOAuth('google')).toEqual({ error: t('errUnavailable') });
  });
  test('provider disabled or settings unreadable', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ external: { google: false } }) });
    expect(await startOAuth('google')).toEqual({ error: t('oauthFail') });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    expect(await startOAuth('google')).toEqual({ error: t('oauthFail') });
    fetchMock.mockResolvedValueOnce({ ok: false });
    expect(await startOAuth('google', true, '/app/x')).toEqual({ url: 'https://oauth' });
    expect(db.auth.signInWithOAuth.mock.calls[0][0].options.redirectTo).toBe('https://app.test/auth/callback?next=%2Fapp%2Fx&popup=1');
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await startOAuth('google')).toEqual({ url: 'https://oauth' });
    expect(db.auth.signInWithOAuth.mock.calls[1][0].options.redirectTo).toBe('https://app.test/auth/callback?next=%2Fapp');
  });
  test('sign-in errors', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ external: { google: true } }) });
    db.auth.signInWithOAuth.mockResolvedValueOnce({ data: null, error: { message: 'x' } } as any);
    expect(await startOAuth('google')).toEqual({ error: t('oauthFail') });
    db.auth.signInWithOAuth.mockResolvedValueOnce({ data: { url: null }, error: null } as any);
    expect(await startOAuth('google')).toEqual({ error: t('oauthFail') });
  });
  test('completeOAuth', async () => {
    expect(await completeOAuth('')).toEqual({ error: t('errOauth') });
    expect(await completeOAuth('code')).toEqual({});
    db.auth.exchangeCodeForSession.mockResolvedValueOnce({ data: {}, error: { message: 'x' } } as any);
    expect(await completeOAuth('code')).toEqual({ error: t('errOauth') });
    noSupabase();
    expect(await completeOAuth('code')).toEqual({ error: t('errUnavailable') });
  });
});

describe('password reset', () => {
  test('forgot', async () => {
    expect(await forgot({}, fd({ email: 'x' }))).toEqual({ error: t('errEmail') });
    expect(await forgot({}, fd({ email: 'a@b.co' }))).toEqual({ info: t('resetSent') });
    db.auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: { code: 'over_x' } } as any);
    expect(await forgot({}, fd({ email: 'a@b.co' }))).toEqual({ error: t('errRateLimit') });
    db.auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: { status: 429 } } as any);
    expect(await forgot({}, fd({ email: 'a@b.co' }))).toEqual({ error: t('errRateLimit') });
    db.auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: { status: 500 } } as any);
    expect(await forgot({}, fd({ email: 'a@b.co' }))).toEqual({ info: t('resetSent') });
    noSupabase();
    expect(await forgot({}, fd({ email: 'a@b.co' }))).toEqual({ error: t('errUnavailable') });
  });
  test('resetPassword', async () => {
    expect(await resetPassword({}, fd({ password: 'x' }))).toEqual({ error: t('errPassword') });
    db.setUser(null);
    expect(await resetPassword({}, fd({ password: 'longenough' }))).toEqual({ error: t('authResetExpired'), expired: true });
    db.setUser({ id: 'u1' });
    db.auth.updateUser.mockResolvedValueOnce({ data: {}, error: { code: 'same_password' } } as any);
    expect(await resetPassword({}, fd({ password: 'longenough' }))).toEqual({ error: t('errSamePassword') });
    db.on('profiles', 'select', { data: { layout: null, locale: 'xx' } });
    expect(await redirectOf(resetPassword({}, fd({ password: 'longenough' })))).toMatch(/^\/app/);
    noSupabase();
    expect(await resetPassword({}, fd({ password: 'longenough' }))).toEqual({ error: t('errUnavailable') });
  });
  test('logout', async () => {
    expect(await redirectOf(logout())).toBe('/');
    expect(db.auth.signOut).toHaveBeenCalled();
    noSupabase();
    db.auth.signOut.mockClear();
    expect(await redirectOf(logout())).toBe('/');
    expect(db.auth.signOut).not.toHaveBeenCalled();
  });
});
