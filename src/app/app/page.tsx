import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
export default async function Home() {
  const { t } = await getT();
  const { count } = await (await createClient()).from('perfumes').select('id', { count: 'exact', head: true });
  if (count) redirect('/app/mixlab');
  return (
    <div className="empty" style={{ maxWidth: 640 }}>
      <h1 style={{ fontSize: '2rem', color: 'var(--ink)' }}>{t('obWelcome')}</h1><p style={{ margin: '12px 0 0' }}>{t('obSub')}</p>
      <div className="cta" style={{ marginTop: 20 }}><Link className="btn primary" href="/app/collection/edit/new">{t('addPerfume')}</Link><Link className="btn" href="/app/settings">{t('obImport')}</Link></div>
    </div>
  );
}
