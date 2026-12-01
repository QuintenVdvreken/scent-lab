import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import MixLab from '@/components/MixLab';
import { PageHeader } from '@/components/ui';

export default async function MixLabPage({ searchParams }: { searchParams: Promise<{ mix?: string }> }) {
  const { t, l } = await getT();
  const supabase = await createClient();
  const sp = await searchParams;

  const [{ data: rows }, { data: profile }, { data: chat }] = await Promise.all([
    supabase.from('perfumes').select(PERFUME_COLS).order('created_at'),
    supabase.from('profiles').select('ai_enabled,layout').single(),
    supabase.from('chat_messages').select('role,content').order('created_at', { ascending: false }).limit(30),
  ]);

  if ((profile?.layout as Record<string, unknown> | null)?.mixlab !== true) redirect('/app');

  const perfumes = (rows ?? []) as unknown as PerfumeRow[];
  let initialMix: Record<string, number> = {};
  if (sp.mix && /^[0-9a-f-]{36}$/i.test(sp.mix)) {
    const { data } = await supabase.from('mixes').select('items').eq('id', sp.mix).single();
    for (const item of (data?.items ?? []) as { perfume_id: string; sprays: number }[]) {
      if (perfumes.some((perfume) => perfume.id === item.perfume_id)) initialMix[item.perfume_id] = item.sprays;
    }
  }

  const initialMsgs = (chat ?? [])
    .reverse()
    .map((message) => ({ r: (message.role === 'user' ? 'u' : 'a') as 'u' | 'a', t: String(message.content) }));

  return (
    <>
      <PageHeader title={t('mixlab')} />
      <MixLab perfumes={perfumes} initialMix={initialMix} initialMsgs={initialMsgs} aiEnabled={profile?.ai_enabled ?? true} L={dict[l]} axes={AXES_NAMES[l]} />
    </>
  );
}
