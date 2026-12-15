import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isHttpsOrigin, resolveOrigin, sessionCookieOptions } from '@/lib/db/origin';

export async function updateSession(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return res; // zonder Supabase werkt de landingspagina met demo nog
  const https = isHttpsOrigin(resolveOrigin(req.headers, req.url));
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, sessionCookieOptions(options, https)));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  const go = (to: string, keep?: string) => {
    const u = req.nextUrl.clone();
    u.pathname = to;
    u.search = '';
    if (keep) u.searchParams.set('next', keep);
    const out = NextResponse.redirect(u);
    res.cookies.getAll().forEach((cookie) => out.cookies.set(cookie)); // een ververste sessie niet kwijtraken
    return out;
  };
  /* Wie uitgelogd een link in de app opent, komt na het inloggen terug op die pagina. */
  if (!user && path.startsWith('/app')) return go('/login', path + req.nextUrl.search);
  if (user && (path === '/login' || path === '/signup' || path === '/forgot')) return go('/app');
  return res;
}
