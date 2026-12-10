import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import {
  getAvailableModels,
  getProviderStatuses,
  readPreferredAiModel,
  VALID_AI_MODEL_IDS,
} from '@/lib/ai/providers';

function sameOriginOk(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(',')[0].trim();
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const { data: prof } = await supabase
    .from('profiles')
    .select('ai_enabled,layout')
    .eq('id', user.id)
    .single();

  return NextResponse.json({
    aiEnabled: prof?.ai_enabled ?? true,
    preferredModel: readPreferredAiModel(prof?.layout),
    providers: getProviderStatuses(),
    models: getAvailableModels(),
  });
}

const PatchSchema = z.object({
  preferredModel: z.string().refine((v) => VALID_AI_MODEL_IDS.has(v), 'invalid-model'),
});

export async function POST(req: Request) {
  if (!sameOriginOk(req)) return NextResponse.json({ error: 'forbidden-origin' }, { status: 403 });
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'bad-request' }, { status: 400 });

  const { data: prof } = await supabase.from('profiles').select('layout').eq('id', user.id).single();
  const prev = (prof?.layout as Record<string, unknown> | null) ?? {};
  const { error } = await supabase
    .from('profiles')
    .update({ layout: { ...prev, ai_model: parsed.data.preferredModel } })
    .eq('id', user.id);

  if (error) return NextResponse.json({ error: 'save-failed' }, { status: 500 });
  return NextResponse.json({ ok: true, preferredModel: parsed.data.preferredModel });
}
