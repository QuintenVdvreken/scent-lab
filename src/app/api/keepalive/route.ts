import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
// Een dagelijkse ping (vercel.json) voorkomt dat een gratis Supabase-project na een week pauzeert.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return new NextResponse('Unauthorized', { status: 401 });
  const { error } = await (await createClient()).rpc('ping');
  return NextResponse.json({ ok: !error });
}
