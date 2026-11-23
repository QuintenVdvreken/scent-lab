import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
import { SiteHeader } from '@/components/SiteHeader';
// Publieke batchpagina voor de QR-code op het etiket. Toont nooit de formule.
interface Row { number: string; product_name: string | null; volume_ml: number | null; bottles: number | null; released_at: string | null; ifra_category: string; label: { ingredients?: string[]; allergens?: string[] } | null }
export default async function PublicBatch({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const { data } = await (await createClient()).rpc('public_batch', { p_token: token });
  const b = (data as Row[] | null)?.[0]; if (!b) notFound();
  return (
    <>
      <SiteHeader />
      <main className="wrap"><div className="card authbox" style={{ maxWidth: 560 }}>
        <p className="muted" style={{ margin: 0 }}>{t('batchPage')}</p><h1 style={{ fontSize: '1.8rem' }}>{b.product_name ?? b.number}</h1>
        <p className="mono">{b.number}</p>
        <p>{t('volume')}: {b.volume_ml ?? '-'} ml{b.bottles ? `, ${b.bottles} ${t('bottles')}` : ''}<br />{t('released')}: {b.released_at ? new Date(b.released_at).toLocaleDateString(l === 'nl' ? 'nl-BE' : 'en-GB') : '-'}<br />{t('ifraCat')}: {b.ifra_category}</p>
        {b.label ? <><h3>{t('ingredients')}</h3><p className="muted">{b.label.ingredients?.join(', ')}</p>{!!b.label.allergens?.length && <><h3>{t('allergens')}</h3><p className="muted">{b.label.allergens.join(', ')}</p></>}</> : <p className="muted">{t('noLabel')}</p>}
      </div></main>
    </>
  );
}
