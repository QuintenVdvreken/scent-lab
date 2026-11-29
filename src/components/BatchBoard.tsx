'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DEFAULT_BOARD, DB_STATUS, stageOf, type BoardStage, type Stage } from '@/lib/batchcalc';
import { moveBatch } from '@/app/actions/batches';
import { useToast } from './useToast';

export interface BoardItem { id: string; number: string; name: string; version?: number; status: string; target: number | null; done: number; total: number }
const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', bottled: 'bsBottled', macerating: 'bsMacerating', review: 'bsReview' };

export default function BatchBoard({ items, L, loc, board, variant = 'board' }: { items: BoardItem[]; L: Record<string, string>; loc: string; board?: BoardStage[]; variant?: 'board' | 'idea' }) {
  const [list, setList] = useState(items);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter(); const { flash, node } = useToast();

  const config = board?.length ? board : DEFAULT_BOARD;
  const visible = config.filter((s) => !s.hidden);
  const columns = visible.length ? visible : config.slice(0, 1);
  const label = (s: BoardStage) => s.label || L[KEY[s.key]] || s.key;
  const stageOfItem = (i: BoardItem): Stage => stageOf(i.status) ?? 'planned';
  /* Een verborgen fase blijft bestaan: de kaart staat dan in de vorige zichtbare kolom. */
  const columnFor = (stage: Stage) => {
    const pos = config.findIndex((s) => s.key === stage);
    for (let i = pos >= 0 ? pos : 0; i >= 0; i--) if (!config[i].hidden) return config[i].key;
    return columns[0].key;
  };
  const stageLabel = (stage: Stage) => {
    const s = config.find((x) => x.key === stage);
    return s ? label(s) : (L[KEY[stage]] ?? stage);
  };

  const move = async (id: string, to: Stage) => {
    const cur = list.find((i) => i.id === id); if (!cur || stageOfItem(cur) === to) return;
    setBusy(id); const r = await moveBatch(id, to); setBusy(null);
    if (!r.ok) return flash(r.reason === 'locked' ? L.moveLocked : L.errSave);
    setList((x) => x.map((i) => (i.id === id ? { ...i, status: DB_STATUS[to] } : i)));
    if (r.filled) flash((L.moveFilled ?? '').replace('{n}', String(r.filled)));
    router.refresh();
  };
  const drop = (e: React.DragEvent, to: Stage) => {
    e.preventDefault(); setOver(null);
    const id = e.dataTransfer.getData('text/plain'); if (id) move(id, to);
  };

  return (
    <>
      <div className="board-cols" style={{ gridAutoColumns: `minmax(225px, 1fr)` }}>
        {columns.map((st) => {
          const col = list.filter((i) => columnFor(stageOfItem(i)) === st.key);
          return (
            <section key={st.key} className={`bcol${over === st.key ? ' over' : ''}`} aria-label={label(st)}
              onDragOver={(e) => { e.preventDefault(); setOver(st.key); }}
              onDragLeave={() => setOver((o) => (o === st.key ? null : o))}
              onDrop={(e) => drop(e, st.key)}>
              <div className="bcol-head"><span>{label(st)}</span><span>{col.length}</span></div>
              <div className="bcol-list">
                {col.map((i) => {
                  const actual = stageOfItem(i);
                  const options = config.filter((s) => !s.hidden || s.key === actual);
                  return (
                    <article key={i.id} className="bcard" draggable
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', i.id); e.dataTransfer.effectAllowed = 'move'; }}
                      style={{ opacity: busy === i.id ? 0.5 : 1 }}>
                      <div className="bcard-top"><Link className="bno" href={`/app/batches/${i.id}`}>{i.number}</Link>{i.version ? <span className="tag">v{i.version}</span> : null}</div>
                      {actual !== st.key && <span className="tag">{stageLabel(actual)}</span>}
                      <strong><Link href={`/app/batches/${i.id}`}>{variant === 'idea' ? `${L.version} ${i.version ?? 1}` : i.name}</Link></strong>
                      <span className="meta">{i.target ? `${i.target.toLocaleString(loc)} g` : '—'}{i.total ? ` · ${L.progress.replace('{n}', String(i.done)).replace('{m}', String(i.total))}` : ''}</span>
                      {i.total > 0 && <div className="bar" aria-hidden="true"><b style={{ width: `${Math.round((i.done / i.total) * 100)}%` }} /></div>}
                      <select className="move" aria-label={`${L.moveTo} ${i.number}`} value={actual} disabled={busy === i.id} onChange={(e) => move(i.id, e.target.value as Stage)}>
                        {options.map((s) => <option key={s.key} value={s.key}>{label(s)}</option>)}
                      </select>
                    </article>
                  );
                })}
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
