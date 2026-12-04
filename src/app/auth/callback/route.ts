import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/db/server';
import { resolveOrigin, safeNextPath } from '@/lib/db/origin';

function safeJsonForHtml(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function popupHtml(payload: { type: string; code?: string; next?: string; error?: string }, fallbackHref: string): NextResponse {
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Scent Lab</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#222">
    <p style="font-size:14px">Completing sign-in…</p>
    <script>
      (function () {
        var data = ${safeJsonForHtml(payload)};
        var fallback = ${safeJsonForHtml(fallbackHref)};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(data, window.location.origin);
            window.close();
            return;
          }
        } catch (e) {}
        window.location.replace(fallback);
      })();
    </script>
  </body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const origin = resolveOrigin(req.headers, req.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const safe = safeNextPath(searchParams.get('next'), '/app');
  const isPopup = searchParams.get('popup') === '1';

  if (isPopup) {
    if (oauthError || !code) {
      return popupHtml(
        { type: 'SCENTLAB_OAUTH_ERROR', error: oauthError ?? 'oauth' },
        `${origin}/login?error=oauth`,
      );
    }
    const serverExchangeFallback = `${origin}/auth/callback?code=${encodeURIComponent(code)}&next=${encodeURIComponent(safe)}`;
    return popupHtml(
      { type: 'SCENTLAB_OAUTH_CODE', code, next: safe },
      serverExchangeFallback,
    );
  }

  if (code && !oauthError) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safe}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=oauth`);
}
