import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';
const KEY: Record<string, 'bsPlanned' | 'bsWeighed' | 'bsMaturing' | 'bsFiltered' | 'bsBottled' | 'bsReleased' | 'bsRejected'> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased', rejected: 'bsRejected' };
interface B { id: string; number: string; product_name: string | null; status: string; target_g: number | null; created_at: string; maturation_until: string | null }
export default async function BatchesPage() {
  const { t, l } = await getT();
  const { data } = await (await createClient()).from('batches').select('id,number,product_name,status,target_g,created_at,maturation_until').order('created_at', { ascending: false });
  const rows = (data ?? []) as unknown as B[]; const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  return (
    <>
      <div className="head"><h1>{t('batchesTitle')}</h1><span className="slate">{t('batchCount').replace('{n}', String(rows.length))}</span></div>
      {rows.length ? <div className="list">{rows.map((b) => (
        <div className="row" key={b.id} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="nm"><Link href={`/app/batches/${b.id}`}><strong className="mono" style={{ fontSize: '.95rem' }}>{b.number}</strong></Link><small>{b.product_name ?? ''}{b.target_g ? `, ${b.target_g} g` : ''}, {new Date(b.created_at).toLocaleDateString(loc)}{b.maturation_until && ['maturing', 'filtered'].includes(b.status) ? `, ${t('matUntil').replace('{date}', new Date(b.maturation_until).toLocaleDateString(loc))}` : ''}</small></div>
          <span className="tag">{t(KEY[b.status] ?? 'bsPlanned')}</span></div>))}</div>
        : <div className="empty"><p>{t('batchEmptyList')}</p><Link className="btn primary" href="/app/atelier">{t('batchGoAtelier')}</Link></div>}
    </>
  );
}
