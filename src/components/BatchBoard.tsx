'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FLOW } from '@/lib/batchcalc';
import { moveBatch } from '@/app/actions/batches';
import { useToast } from './useToast';

export interface BoardItem { id: string; number: string; name: string; version?: number; status: string; target: number | null; done: number; total: number }
const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased' };

export default function BatchBoard({ items, L, loc, variant = 'board' }: { items: BoardItem[]; L: Record<string, string>; loc: string; variant?: 'board' | 'idea' }) {
  const [list, setList] = useState(items);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter(); const { flash, node } = useToast();

  const move = async (id: string, to: string) => {
    const cur = list.find((i) => i.id === id); if (!cur || cur.status === to) return;
    setBusy(id); const r = await moveBatch(id, to); setBusy(null);
    if (!r.ok) return flash(r.reason === 'weigh' ? L.moveNeedWeigh : r.reason === 'release' ? L.moveRelease : r.reason === 'locked' ? L.moveLocked : L.errSave);
    setList((x) => x.map((i) => (i.id === id ? { ...i, status: to } : i)));
    router.refresh();
  };
  const drop = (e: React.DragEvent, to: string) => {
    e.preventDefault(); setOver(null);
    const id = e.dataTransfer.getData('text/plain'); if (id) move(id, to);
  };

  return (
    <>
      <div className="board-cols">
        {FLOW.map((st) => {
          const col = list.filter((i) => i.status === st);
          return (
            <section key={st} className={`bcol${over === st ? ' over' : ''}`} aria-label={L[KEY[st]]}
              onDragOver={(e) => { e.preventDefault(); setOver(st); }}
              onDragLeave={() => setOver((o) => (o === st ? null : o))}
              onDrop={(e) => drop(e, st)}>
              <div className="bcol-head"><span>{L[KEY[st]]}</span><span>{col.length}</span></div>
              <div className="bcol-list">
                {col.map((i) => (
                  <article key={i.id} className="bcard" draggable
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', i.id); e.dataTransfer.effectAllowed = 'move'; }}
                    style={{ opacity: busy === i.id ? 0.5 : 1 }}>
                    <div className="bcard-top"><Link className="bno" href={`/app/batches/${i.id}`}>{i.number}</Link>{i.version ? <span className="tag">v{i.version}</span> : null}</div>
                    <strong><Link href={`/app/batches/${i.id}`}>{variant === 'idea' ? `${L.version} ${i.version ?? 1}` : i.name}</Link></strong>
                    <span className="meta">{i.target ? `${i.target.toLocaleString(loc)} g` : '—'}{i.total ? ` · ${L.progress.replace('{n}', String(i.done)).replace('{m}', String(i.total))}` : ''}</span>
                    {i.total > 0 && <div className="bar" aria-hidden="true"><b style={{ width: `${Math.round((i.done / i.total) * 100)}%` }} /></div>}
                    <select className="move" aria-label={`${L.moveTo} ${i.number}`} value={i.status} disabled={busy === i.id} onChange={(e) => move(i.id, e.target.value)}>
                      {FLOW.map((s) => <option key={s} value={s}>{L[KEY[s]]}</option>)}
                    </select>
                  </article>
                ))}
              </div>
              {!col.length && <p className="drop-hint slate" aria-hidden="true">—</p>}
            </section>
          );
        })}
      </div>
      {node}
    </>
  );
}
