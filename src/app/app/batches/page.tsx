import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/supabase/server';
import BatchBoard, { type BoardItem } from '@/components/BatchBoard';

const KEY: Record<string, 'bsPlanned' | 'bsWeighed' | 'bsMaturing' | 'bsFiltered' | 'bsBottled' | 'bsReleased' | 'bsRejected'> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased', rejected: 'bsRejected' };
interface B { id: string; number: string; product_name: string | null; status: string; target_g: number | null; snapshot: { formula_name?: string; version?: number } | null }

export default async function BatchesPage() {
  const { t, l } = await getT(); const s = await createClient();
  const { data } = await s.from('batches').select('id,number,product_name,status,target_g,snapshot').order('created_at', { ascending: false });
  const rows = (data ?? []) as unknown as B[];
  const ids = rows.map((b) => b.id);
  const { data: lineData } = ids.length ? await s.from('batch_items').select('batch_id,actual_g').in('batch_id', ids) : { data: [] as { batch_id: string; actual_g: number | null }[] };
  const progress = new Map<string, { done: number; total: number }>();
  for (const x of (lineData ?? []) as unknown as { batch_id: string; actual_g: number | null }[]) {
    const p = progress.get(x.batch_id) ?? { done: 0, total: 0 };
    p.total += 1; if (x.actual_g != null) p.done += 1; progress.set(x.batch_id, p);
  }
  const items: BoardItem[] = rows.filter((b) => b.status !== 'rejected').map((b) => {
    const p = progress.get(b.id);
    return { id: b.id, number: b.number, name: b.snapshot?.formula_name ?? b.product_name ?? b.number, version: b.snapshot?.version, status: b.status, target: b.target_g == null ? null : Number(b.target_g), done: p?.done ?? 0, total: p?.total ?? 0 };
  });
  const rejected = rows.filter((b) => b.status === 'rejected');

  return (
    <>
      <div className="head">
        <div><h1>{t('batchesTitle')}</h1><p className="slate" style={{ margin: '4px 0 0' }}>{t('boardHelp')}</p></div>
        <Link className="btn primary" href="/app/atelier">{t('newBatch')}</Link>
      </div>
      {items.length ? <BatchBoard items={items} L={dict[l]} loc={l === 'nl' ? 'nl-BE' : 'en-GB'} /> : (
        <div className="empty board-empty">
          <p>{t('boardEmpty')}</p>
          <div className="steps-intro">
            <div><b>1</b><span>{t('batchEmptyList')}</span></div>
            <div><b>2</b><span>{t('bWeighTitle')}</span></div>
            <div><b>3</b><span>{t('bsMaturing')} → {t('bsFiltered')} → {t('bsBottled')}</span></div>
          </div>
          <Link className="btn primary" href="/app/atelier">{t('batchGoAtelier')}</Link>
        </div>
      )}
      {rejected.length > 0 && <section className="section" style={{ marginTop: 'var(--s5)' }}>
        <div className="rail-head"><h2>{t('bsRejected')}</h2><span className="pill">{rejected.length}</span></div>
        <ul className="rows">{rejected.map((b) => <li key={b.id}><Link href={`/app/batches/${b.id}`}><span className="bno">{b.number}</span><span className="grow">{b.snapshot?.formula_name ?? b.product_name ?? ''}</span><span className="slate">{t(KEY[b.status])}</span></Link></li>)}</ul>
      </section>}
    </>
  );
}
