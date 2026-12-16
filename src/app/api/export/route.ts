import { NextResponse } from 'next/server';
import { createClient } from '@/lib/db/server';
const TABLES = ['profiles', 'perfumes', 'mixes', 'chat_messages', 'suppliers', 'materials', 'material_lots', 'formulas', 'formula_versions', 'formula_items', 'batches', 'batch_items', 'evaluations',
  /* later toegevoegd; ai_usage hoort er bewust niet bij (alleen tellers, na 2 dagen gewist) */
  'material_documents', 'label_studio', 'batch_label_designs', 'batch_cards', 'batch_feedback', 'material_impressions', 'nose_training', 'blind_tests', 'scent_journal'];
export async function GET() {
  const s = await createClient();
  const { data: { user } } = await s.auth.getUser();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });
  const out: Record<string, unknown> = { exported_at: new Date().toISOString() };
  for (const t of TABLES) out[t] = (await s.from(t).select('*')).data ?? [];
  return new NextResponse(JSON.stringify(out, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="scent-lab-export.json"' } });
}
