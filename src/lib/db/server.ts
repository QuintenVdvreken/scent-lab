import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { isHttpsOrigin, resolveOrigin, sessionCookieOptions } from '@/lib/db/origin';

export async function createClient() {
  const [store, h] = await Promise.all([cookies(), headers()]);
  const https = isHttpsOrigin(resolveOrigin(h));
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, sessionCookieOptions(options, https)));
        } catch {
          /* server component: middleware ververst de sessie */
        }
      },
    },
  });
}

export async function getUser() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  try { return (await (await createClient()).auth.getUser()).data.user; } catch { return null; }
}
