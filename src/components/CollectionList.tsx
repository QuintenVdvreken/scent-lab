'use client';
import { useState } from 'react';
import Link from 'next/link';
import { BottleSvg } from './Beaker';
import { useToast } from './useToast';
import { deletePerfume, restorePerfume } from '@/app/actions/perfumes';
import type { PerfumeRow } from '@/lib/types';
export default function CollectionList({ rows, L }: { rows: PerfumeRow[]; L: Record<string, string> }) {
  const { flash, node } = useToast();
  const [hidden, setHidden] = useState<Set<string>>(new Set()); const [tab, setTab] = useState<'main' | 'test'>('main'); const [q, setQ] = useState('');
  const shown = rows.filter((r) => !hidden.has(r.id) && r.is_tester === (tab === 'test') && (!q || `${r.name} ${r.house}`.toLowerCase().includes(q.toLowerCase())));
  const unhide = (id: string) => setHidden((h) => { const n = new Set(h); n.delete(id); return n; });
  const remove = async (r: PerfumeRow) => {
    setHidden((h) => new Set(h).add(r.id));
    const res = await deletePerfume(r.id);
    if (!res.ok) { unhide(r.id); return flash(L.errSave); }
    flash(L.deleted.replace('{name}', r.name), { label: L.undoAction, run: async () => { await restorePerfume(r); unhide(r.id); } });
  };
  return (
    <>
      <div className="head"><div className="seg" role="group"><button aria-pressed={tab === 'main'} onClick={() => setTab('main')}>{L.tabCollection}</button><button aria-pressed={tab === 'test'} onClick={() => setTab('test')}>{L.tabTesters}</button></div>
        <div><label className="sr" htmlFor="cq">{L.searchPerfume}</label><input id="cq" type="text" placeholder={L.searchPerfume} value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 240 }} /></div></div>
      {shown.length ? <div className="list">{shown.map((r) => (
        <div className="row" key={r.id}><BottleSvg color={r.color} seed={r.id} />
          <div className="nm"><strong>{r.name}</strong>{r.note_check && <span className="tag">{L.checkName}</span>}<small>{r.house}</small></div>
          <div className="acts"><Link className="btn sm" href={`/app/collection/edit/${r.id}`}>{L.edit}</Link><button className="btn sm bad" onClick={() => remove(r)}>{L.del}</button></div></div>
      ))}</div> : <div className="empty"><p>{rows.length ? L.noResults : L.emptyShelf}</p>{!rows.length && <Link className="btn primary" href="/app/collection/edit/new">{L.addPerfume}</Link>}</div>}
      {node}
    </>
  );
}
