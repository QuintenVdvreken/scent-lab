'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getT } from '@/lib/i18n';
export type FormState = { error?: string; info?: string };
const creds = z.object({ email: z.string().email(), password: z.string().min(8) });
async function origin() { const h = await headers(); return h.get('origin') ?? `https://${h.get('host')}`; }

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = creds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errValid') };
  const { error } = await (await createClient()).auth.signInWithPassword(p.data);
  if (error) return { error: t('errCreds') };
  redirect('/app');
}
export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const p = creds.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!p.success) return { error: t('errValid') };
  const { data, error } = await (await createClient()).auth.signUp({ ...p.data, options: { emailRedirectTo: `${await origin()}/auth/callback` } });
  if (error) return { error: t('errGeneric') };
  if (data.session) redirect('/app');
  return { info: t('checkEmail') };
}
export async function forgot(_: FormState, fd: FormData): Promise<FormState> {
  const { t } = await getT();
  const email = z.string().email().safeParse(fd.get('email'));
  if (!email.success) return { error: t('errValid') };
  await (await createClient()).auth.resetPasswordForEmail(email.data, { redirectTo: `${await origin()}/auth/callback?next=/app/settings` });
  return { info: t('resetSent') };
}
export async function logout() { await (await createClient()).auth.signOut(); redirect('/'); }
