'use server';
import { redirect } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { publicOrigin, safeNextPath } from '@/lib/db/origin';
import { getT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/dict';
import { isIntent, isLevel } from '@/lib/experience';
import { START_PAGES, parseAccountPrefs } from '@/lib/prefs';

export type FormState = { error?: string; info?: string; unconfirmed?: boolean; expired?: boolean };
export type SocialProvider = 'google';

const email = z.string().trim().toLowerCase().email().max(254);
/* Inloggen vraagt alleen een ingevuld wachtwoord: de minimumlengte geldt bij het kiezen, niet bij het invullen. */
const loginCreds = z.object({ email, password: z.string().min(1).max(512) });
/* bcrypt leest maximaal 72 bytes: langer zou stilletjes afgekapt worden. */
const newPassword = z.string().min(8).max(72);
const signupCreds = z.object({ email, password: newPassword });

const year = 60 * 60 * 24 * 365;
async function origin() { return publicOrigin(await headers()); }
const hasSupabase = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

function unavailable(t: (k: Key) => string): FormState {
  console.error('[auth] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing');
  return { error: t('errUnavailable') };
}

type AuthErr = { code?: string; status?: number; message?: string };

/* Supabase-fouten omzetten naar een zin die zegt wat de bezoeker kan doen. */
function explain(error: AuthErr, t: (k: Key) => string, fallback: Key): FormState {
  const code = error.code ?? '';
  if (code === 'email_not_confirmed') return { error: t('errUnconfirmed'), unconfirmed: true };
  if (code.startsWith('over_') || error.status === 429) return { error: t('errRateLimit') };
  if (code === 'weak_password') return { error: t('errPasswordWeak') };
  if (code === 'same_password') return { error: t('errSamePassword') };
  if (code === 'user_already_exists' || code === 'email_exists') return { error: t('errExists') };
  if (code === 'invalid_credentials') return { error: t('errCreds') };
  return { error: t(fallback) };
}

/* Alleen een pad binnen de app is een geldige bestemming na het inloggen. */
function appDestination(raw: FormDataEntryValue | string | null | undefined): string | null {
  const next = safeNextPath(typeof raw === 'string' ? raw : null, '');
  return next === '/app' || next.startsWith('/app/') || next.startsWith('/app?') ? next : null;
}

/* Startpagina uit de instellingen, en de taal van het account in de taalcookie. */
async function landing(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data: profile } = await supabase.from('profiles').select('layout, locale').eq('id', userId).single();
  if (profile?.locale === 'nl' || profile?.locale === 'en') (await cookies()).set('locale', profile.locale, { path: '/', maxAge: year, sameSite: 'lax' });
  return START_PAGES[parseAccountPrefs(profile?.layout).startPage];
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = loginCreds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errLoginValid') };
  if (!hasSupabase()) return unavailable(t);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(p.data);
  if (error) return explain(error, t, 'errCreds');
  const start = await landing(supabase, data.user.id);
  redirect(appDestination(fd.get('next')) ?? start);
}

/* Nieuwe bevestigingsmail. Het antwoord is altijd hetzelfde, zodat niemand kan aflezen welke adressen een account hebben. */
export async function resendConfirmation(address: string): Promise<FormState> {
  const { t } = await getT();
  const p = email.safeParse(address);
  if (!p.success) return { error: t('errEmail') };
  if (!hasSupabase()) return unavailable(t);
  const { error } = await (await createClient()).auth.resend({
    type: 'signup',
    email: p.data,
    options: { emailRedirectTo: `${await origin()}/auth/callback` },
  });
  if (error && (error.code?.startsWith('over_') || error.status === 429)) return { error: t('errRateLimit') };
  return { info: t('authResent') };
}

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const { t, l } = await getT();
  const p = signupCreds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errValid') };
  if (!hasSupabase()) return unavailable(t);
  const name = String(fd.get('name') ?? '').trim().slice(0, 80);
  /* Wie de laatste stap overslaat, krijgt geen niveau of doel mee. */
  const skipped = fd.get('skip') === '1';
  const experience = !skipped && isLevel(fd.get('experience')) ? String(fd.get('experience')) : null;
  const intent = !skipped && isIntent(fd.get('intent')) ? String(fd.get('intent')) : null;
  /* Niveau, doel en taal leven in de accountmetadata; de databasetrigger neemt de taal over in het profiel. */
  const meta = { locale: l, ...(name ? { display_name: name } : {}), ...(experience ? { experience } : {}), ...(intent ? { intent } : {}) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ ...p.data, options: { emailRedirectTo: `${await origin()}/auth/callback`, data: meta } });
  if (error) return explain(error, t, 'errGeneric');
  if (data.session && data.user) {
    await supabase.from('profiles').update({ locale: l, ...(name ? { display_name: name } : {}) }).eq('id', data.user.id);
    redirect('/app');
  }
  return { info: t('checkEmail') };
}

/* Staat de provider aan in dit Supabase-project? Zo niet, dan melden we dat vriendelijk in plaats van de bezoeker naar een foutpagina te sturen. */
async function providerEnabled(provider: SocialProvider) {
  /* Only called after hasSupabase(), so both values are set. */
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: 'no-store' });
    if (!res.ok) return true;
    const json = (await res.json()) as { external?: Record<string, boolean> };
    return json.external?.[provider] === true;
  } catch { return true; }
}

export async function startOAuth(provider: SocialProvider, popup = false, next?: string): Promise<{ url?: string; error?: string }> {
  const { t } = await getT();
  if (provider !== 'google') return { error: t('oauthFail') };
  if (!hasSupabase()) return unavailable(t);
  if (!(await providerEnabled(provider))) return { error: t('oauthFail') };
  const callbackParams = new URLSearchParams({ next: appDestination(next) ?? '/app' });
  if (popup) callbackParams.set('popup', '1');
  const { data, error } = await (await createClient()).auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${await origin()}/auth/callback?${callbackParams.toString()}` },
  });
  if (error || !data?.url) return { error: t('oauthFail') };
  return { url: data.url };
}

export async function completeOAuth(code: string): Promise<{ error?: string }> {
  const { t } = await getT();
  if (!hasSupabase()) return unavailable(t);
  const parsed = z.string().min(1).max(2048).safeParse(code);
  if (!parsed.success) return { error: t('errOauth') };
  const { error } = await (await createClient()).auth.exchangeCodeForSession(parsed.data);
  if (error) return { error: t('errOauth') };
  return {};
}

export async function forgot(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = email.safeParse(fd.get('email'));
  if (!p.success) return { error: t('errEmail') };
  if (!hasSupabase()) return unavailable(t);
  const { error } = await (await createClient()).auth.resetPasswordForEmail(p.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset`,
  });
  /* Alleen een limiet melden we; elke andere uitkomst krijgt hetzelfde antwoord, zodat niemand kan aflezen welke adressen een account hebben. */
  if (error && (error.code?.startsWith('over_') || error.status === 429)) return { error: t('errRateLimit') };
  return { info: t('resetSent') };
}

/* Nieuw wachtwoord na de resetlink: de link gaf al een sessie, hier zetten we het wachtwoord. */
export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = newPassword.safeParse(fd.get('password'));
  if (!p.success) return { error: t('errPassword') };
  if (!hasSupabase()) return unavailable(t);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: t('authResetExpired'), expired: true };
  const { error } = await supabase.auth.updateUser({ password: p.data });
  if (error) return explain(error, t, 'errGeneric');
  redirect(await landing(supabase, user.id));
}

export async function logout() {
  if (hasSupabase()) await (await createClient()).auth.signOut();
  redirect('/');
}
