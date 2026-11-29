import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/supabase/server';

const KEY: Record<string, 'bsPlanned' | 'bsWeighed' | 'bsMaturing' | 'bsFiltered' | 'bsBottled' | 'bsReleased' | 'bsRejected'> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased', rejected: 'bsRejected' };
interface B { id: string; number: string; product_name: string | null; status: string; target_g: number | null; created_at: string; maturation_until: string | null; snapshot: { formula_name?: string; version?: number } | null }

const OPEN = ['planned', 'weighed'];
const REST = ['maturing', 'filtered'];
const DONE = ['bottled', 'released'];

export default async function BatchesPage() {
  const { t, l } = await getT();
  const s = await createClient();
  const { data } = await s.from('batches').select('id,number,product_name,status,target_g,created_at,maturation_until,snapshot').order('created_at', { ascending: false });
  const rows = (data ?? []) as unknown as B[];
  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const ids = rows.map((b) => b.id);
  const { data: lineData } = ids.length ? await s.from('batch_items').select('batch_id,actual_g').in('batch_id', ids) : { data: [] as { batch_id: string; actual_g: number | null }[] };
  const lines = (lineData ?? []) as unknown as { batch_id: string; actual_g: number | null }[];
  const progress = new Map<string, { done: number; total: number }>();
  lines.forEach((x) => { const p = progress.get(x.batch_id) ?? { done: 0, total: 0 }; p.total += 1; if (x.actual_g != null) p.done += 1; progress.set(x.batch_id, p); });

  const open = rows.filter((b) => OPEN.includes(b.status));
  const rest = rows.filter((b) => REST.includes(b.status));
  const done = rows.filter((b) => DONE.includes(b.status));
  const rejected = rows.filter((b) => b.status === 'rejected');

  const card = (b: B) => {
    const p = progress.get(b.id);
    const name = b.snapshot?.formula_name ?? b.product_name ?? b.number;
    const due = b.maturation_until ? new Date(b.maturation_until) : null;
    const overdue = b.status === 'maturing' && due != null && due.getTime() <= Date.now();
    return (
      <Link className="bcard" href={`/app/batches/${b.id}`} key={b.id}>
        <div className="bcard-top"><span className="bno">{b.number}</span><span className="tag">{t(KEY[b.status] ?? 'bsPlanned')}</span></div>
        <strong>{name}{b.snapshot?.version ? <span className="slate" style={{ fontWeight: 400 }}> · v{b.snapshot.version}</span> : null}</strong>
        <span className="meta">{b.target_g ? `${Number(b.target_g).toLocaleString(loc)} g` : '—'}{p ? ` · ${t('progress').replace('{n}', String(p.done)).replace('{m}', String(p.total))}` : ''}</span>
        {OPEN.includes(b.status) && p && p.total > 0 && <div className="bar" aria-hidden="true"><b style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} /></div>}
        {REST.includes(b.status) && due && <span className={overdue ? 'meta err' : 'meta'}>{overdue ? t('duePast') : t('dueFilter').replace('{date}', due.toLocaleDateString(loc))}</span>}
      </Link>
    );
  };

  const stage = (title: string, list: B[]) => list.length ? (
    <section className="stage" aria-label={title}>
      <div className="stage-head"><h2>{title}</h2><span className="count">{list.length}</span></div>
      <div className="stage-list">{list.map(card)}</div>
    </section>
  ) : null;

  return (
    <>
      <div className="head">
        <div><h1>{t('batchesTitle')}</h1><p className="slate" style={{ margin: '4px 0 0' }}>{t('boardHelp')}</p></div>
        <Link className="btn primary" href="/app/atelier">{t('newBatch')}</Link>
      </div>
      {rows.length ? (
        <div className="board">
          {stage(t('boardOpen'), open)}
          {stage(t('boardRest'), rest)}
          {stage(t('boardDone'), done)}
          {rejected.length > 0 && <section className="stage" aria-label={t('bsRejected')}><div className="stage-head"><h2>{t('bsRejected')}</h2><span className="count">{rejected.length}</span></div><div className="stage-list">{rejected.map(card)}</div></section>}
        </div>
      ) : (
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
    </>
  );
}
