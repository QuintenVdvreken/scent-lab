import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
export default async function Dashboard() {
  const { t } = await getT(); const s = await createClient();
  const names = [['perfumes', 'statPerfumes'], ['mixes', 'statMixes'], ['materials', 'statMaterials'], ['formulas', 'statFormulas'], ['batches', 'statBatches']] as const;
  const counts = await Promise.all(names.map(async ([tb]) => (await s.from(tb).select('id', { count: 'exact', head: true })).count ?? 0));
  return (
    <>
      <h1>{t('welcome')}</h1><p className="muted">{t('welcomeSub')}</p>
      <div className="stats">{names.map(([, k], i) => <div key={k} className="card stat"><b>{counts[i]}</b><span>{t(k)}</span></div>)}</div>
      <div className="card"><h3>{t('nextTitle')}</h3><ul style={{ margin: '12px 0 0', paddingLeft: 20 }}><li>{t('next1')}</li><li>{t('next2')}</li><li>{t('next3')}</li></ul></div>
    </>
  );
}
