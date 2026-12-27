import { titled } from '@/lib/site/meta';
import { lumenReady } from '@/lib/ai/providers';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { PERFUME_COLS, type PerfumeRow } from '@/lib/types';
import MixLab from '@/components/MixLab';
import LogList, { type MixRow } from '@/components/LogList';
import { Empty, PageHeader } from '@/components/ui';
import { loadModules } from '@/lib/modules-server';
import CollectionTabs from '@/components/modules/CollectionTabs';
import TurnOnModule from '@/components/modules/TurnOnModule';

export const generateMetadata = titled('mixlab');

export default async function MixLabPage({ searchParams }: { searchParams: Promise<{ mix?: string }> }) {
  const { t, l } = await getT();
  const modules = await loadModules();
  const header = <PageHeader title={t('mixlab')} />;

  /* Mixlab uit: zeg wat het is en zet hem met één knop aan, in plaats van een doodlopende pagina. */
  if (!modules.mixlab) {
    return (
      <CollectionTabs header={header}>
        <Empty className="max-w-xl">
          <h2 className="m-0 text-md font-semibold text-ink">{t('dMixOffTitle')}</h2>
          <p className="m-0 mt-1 text-sm">{t('dMixOffBody')}</p>
          <TurnOnModule module="mixlab" label={t('dMixOffOn')} errorText={t('dMixOffError')} />
          <p className="m-0 mt-3 text-xs">{t('dMixOffHelp')}</p>
        </Empty>
      </CollectionTabs>
    );
  }

  const supabase = await createClient();
  const sp = await searchParams;

  const [{ data: rows }, { data: profile }, { data: chat }, { data: mixes }] = await Promise.all([
    supabase.from('perfumes').select(PERFUME_COLS).order('created_at'),
    supabase.from('profiles').select('ai_enabled,layout').single(),
    supabase.from('chat_messages').select('role,content').not('content', 'like', '[lab:%').order('created_at', { ascending: false }).limit(30),
    supabase.from('mixes').select('id,name,items,dominant,created_at').order('created_at', { ascending: false }),
  ]);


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
    <CollectionTabs header={header}>
      <MixLab perfumes={perfumes} initialMix={initialMix} initialMsgs={initialMsgs} aiEnabled={(profile?.ai_enabled ?? true) && lumenReady()} L={dict[l]} axes={AXES_NAMES[l]} />
      {mixes && mixes.length > 0 && (
        <section aria-labelledby="saved-mixes" className="mt-10 max-w-[760px]">
          <h2 id="saved-mixes" className="m-0 mb-3 text-md font-semibold tracking-tight">
            {l === 'nl' ? 'Bewaarde mixen' : 'Saved mixes'}
          </h2>
          <LogList rows={mixes as unknown as MixRow[]} names={Object.fromEntries(perfumes.map((perfume) => [perfume.id, perfume.name]))} L={dict[l]} locale={l} />
        </section>
      )}
    </CollectionTabs>
  );
}
