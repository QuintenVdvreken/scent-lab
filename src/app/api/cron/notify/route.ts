import { NextResponse } from 'next/server';
import { createClient as createAdmin } from '@supabase/supabase-js';
import { resolveOrigin } from '@/lib/db/origin';
import { loadNotifications } from '@/lib/notifications';
import { buildDigestEmail, emailConfigured, freshItems } from '@/lib/notifyEmail';

export const dynamic = 'force-dynamic';

/**
 * Dagelijkse e-mail met meldingen (vercel.json). Per gebruiker met e-mail aan: alleen wat sinds de vorige mail nieuw is.
 * Nodig: CRON_SECRET, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY en NOTIFY_FROM_EMAIL (bv. "Scent Lab <lab@jouwdomein.be>").
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ ok: false, reason: 'no-cron-secret' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', { status: 401 });
  if (!emailConfigured()) return NextResponse.json({ ok: false, reason: 'email-not-configured' }, { status: 503 });

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false },
  });
  const origin = resolveOrigin(req.headers, req.url);

  const { data: profiles, error } = await admin
    .from('profiles')
    .select('id,locale,display_name,layout')
    .filter('layout->prefs->notify->>email', 'eq', 'true');
  if (error) return NextResponse.json({ ok: false, reason: 'profiles' }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const profile of profiles ?? []) {
    const nl = profile.locale !== 'en';
    const layout = (profile.layout as Record<string, unknown> | null) ?? {};
    try {
      const items = await loadNotifications(admin, { nl, userId: String(profile.id) });
      const fresh = freshItems(items, layout.notify_sent);
      if (fresh.length) {
        const { data: user } = await admin.auth.admin.getUserById(String(profile.id));
        const to = user.user?.email;
        if (!to) continue;
        const mail = buildDigestEmail(fresh, { nl, name: profile.display_name as string | null, origin });
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: process.env.NOTIFY_FROM_EMAIL, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
        });
        if (!res.ok) {
          failed += 1;
          continue;
        }
        sent += 1;
      }
      /* Onthoud wat nu speelt; wat verdween valt eruit, zodat het later opnieuw gemeld kan worden. */
      const ids = items.map((item) => item.id);
      const before = Array.isArray(layout.notify_sent) ? (layout.notify_sent as string[]) : [];
      if (ids.length !== before.length || ids.some((id) => !before.includes(id))) {
        await admin.from('profiles').update({ layout: { ...layout, notify_sent: ids } }).eq('id', profile.id);
      }
    } catch {
      failed += 1;
    }
  }
  return NextResponse.json({ ok: true, users: profiles?.length ?? 0, sent, failed });
}
