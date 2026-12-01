import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get('code'); const next = searchParams.get('next') ?? '/app';
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  if (code) { const { error } = await (await createClient()).auth.exchangeCodeForSession(code); if (!error) return NextResponse.redirect(`${origin}${safe}`); }
  return NextResponse.redirect(`${origin}/login?error=oauth`);
}
