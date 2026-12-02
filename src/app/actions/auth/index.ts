'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { getT } from '@/lib/i18n';
import { isIntent, isLevel } from '@/lib/experience';
export type FormState = { error?: string; info?: string };
export type SocialProvider = 'apple' | 'google';
const creds = z.object({ email: z.string().email(), password: z.string().min(8) });
async function origin() { const h = await headers(); return h.get('origin') ?? `https://${h.get('host')}`; }

const hasSupabase = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = creds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errValid') };
  if (!hasSupabase()) return { error: t('errGeneric') };
  const { error } = await (await createClient()).auth.signInWithPassword(p.data);
  if (error) return { error: t('errCreds') };
  redirect('/app');
}

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = creds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errValid') };
  if (!hasSupabase()) return { error: t('errGeneric') };
  const name = String(fd.get('name') ?? '').trim().slice(0, 80);
  /* Wie de laatste stap overslaat, krijgt geen niveau of doel mee. */
  const skipped = fd.get('skip') === '1';
  const experience = !skipped && isLevel(fd.get('experience')) ? String(fd.get('experience')) : null;
  const intent = !skipped && isIntent(fd.get('intent')) ? String(fd.get('intent')) : null;
  /* Niveau en doel leven in de accountmetadata: geen migratie nodig en meteen beschikbaar na bevestiging. */
  const meta = { ...(name ? { display_name: name } : {}), ...(experience ? { experience } : {}), ...(intent ? { intent } : {}) };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ ...p.data, options: { emailRedirectTo: `${await origin()}/auth/callback`, data: meta } });
  if (error) return { error: t('errGeneric') };
  if (data.session && data.user) {
    if (name) await supabase.from('profiles').update({ display_name: name }).eq('id', data.user.id);
    redirect('/app');
  }
  return { info: t('checkEmail') };
}

/* Staat de provider aan in dit Supabase-project? Zo niet, dan melden we dat vriendelijk in plaats van de bezoeker naar een foutpagina te sturen. */
async function providerEnabled(provider: SocialProvider) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: 'no-store' });
    if (!res.ok) return true;
    const json = (await res.json()) as { external?: Record<string, boolean> };
    return json.external?.[provider] === true;
  } catch { return true; }
}

export async function startOAuth(provider: SocialProvider): Promise<{ url?: string; error?: string }> {
  const { t } = await getT();
  if (provider !== 'google' && provider !== 'apple') return { error: t('oauthFail') };
  if (!(await providerEnabled(provider))) return { error: t('oauthFail') };
  const { data, error } = await (await createClient()).auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${await origin()}/auth/callback?next=/app` },
  });
  if (error || !data?.url) return { error: t('oauthFail') };
  return { url: data.url };
}

export async function forgot(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const email = z.string().email().safeParse(fd.get('email'));
  if (!email.success) return { error: t('errValid') };
  if (!hasSupabase()) return { error: t('errGeneric') };
  await (await createClient()).auth.resetPasswordForEmail(email.data, { redirectTo: `${await origin()}/auth/callback?next=/app/settings` });
  return { info: t('resetSent') };
}

export async function logout() {
  if (hasSupabase()) await (await createClient()).auth.signOut();
  redirect('/');
}
