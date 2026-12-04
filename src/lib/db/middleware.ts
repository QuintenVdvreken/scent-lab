import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isHttpsOrigin, resolveOrigin } from '@/lib/db/origin';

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
        list.forEach(({ name, value, options }) =>
          res.cookies.set(
            name,
            value,
            https ? { ...options, sameSite: 'none', secure: true, partitioned: true } : options,
          ),
        );
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  const go = (to: string) => { const u = req.nextUrl.clone(); u.pathname = to; return NextResponse.redirect(u); };
  if (!user && path.startsWith('/app')) return go('/login');
  if (user && (path === '/login' || path === '/signup')) return go('/app');
  return res;
}
