import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { buildIcs } from '@/lib/ics';
// Privé agenda-feed. De token in de link is de enige toegang, deel hem dus niet.
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, '');
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await (await createClient()).rpc('calendar_feed', { p_token: token });
  if (error) return new NextResponse('Unavailable', { status: 503 });
  const events = ((data ?? []) as { number: string; product_name: string | null; maturation_until: string; status: string }[]).map((r) => ({ uid: r.number, date: r.maturation_until, summary: `Rijping klaar: ${r.product_name ?? r.number}`, description: `Batch ${r.number}. Status: ${r.status}.` }));
  return new NextResponse(buildIcs(events, 'Geurlab rijping'), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300' } });
}
