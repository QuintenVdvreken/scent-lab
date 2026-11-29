import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import MixLab from '@/components/MixLab';
export default async function MixLabPage({ searchParams }: { searchParams: Promise<{ mix?: string }> }) {
  const { t, l } = await getT(); const s = await createClient(); const sp = await searchParams;
  const [{ data: rows }, { data: prof }, { data: chat }] = await Promise.all([
    s.from('perfumes').select(PERFUME_COLS).order('created_at'),
    s.from('profiles').select('ai_enabled,layout').single(),
    s.from('chat_messages').select('role,content').order('created_at', { ascending: false }).limit(30),
  ]);
  if ((prof?.layout as Record<string, unknown> | null)?.mixlab !== true) redirect('/app');
  const perfumes = (rows ?? []) as unknown as PerfumeRow[];
  let initialMix: Record<string, number> = {};
  if (sp.mix && /^[0-9a-f-]{36}$/i.test(sp.mix)) {
    const { data } = await s.from('mixes').select('items').eq('id', sp.mix).single();
    for (const i of (data?.items ?? []) as { perfume_id: string; sprays: number }[]) if (perfumes.some((p) => p.id === i.perfume_id)) initialMix[i.perfume_id] = i.sprays;
  }
  const initialMsgs = (chat ?? []).reverse().map((m) => ({ r: (m.role === 'user' ? 'u' : 'a') as 'u' | 'a', t: String(m.content) }));
  return (<><div className="head"><h1>{t('mixlab')}</h1></div><MixLab perfumes={perfumes} initialMix={initialMix} initialMsgs={initialMsgs} aiEnabled={prof?.ai_enabled ?? true} L={dict[l]} axes={AXES_NAMES[l]} /></>);
}
