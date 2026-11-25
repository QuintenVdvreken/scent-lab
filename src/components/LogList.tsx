'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useToast } from './useToast';
import { deleteMix, restoreMix } from '@/app/actions/perfumes';
export interface MixRow { id: string; name: string; items: { perfume_id: string; sprays: number }[]; dominant: string | null; created_at: string }
export default function LogList({ rows, names, L, locale }: { rows: MixRow[]; names: Record<string, string>; L: Record<string, string>; locale: string }) {
  const { flash, node } = useToast(); const [hidden, setHidden] = useState<Set<string>>(new Set());
  const unhide = (id: string) => setHidden((h) => { const n = new Set(h); n.delete(id); return n; });
  const remove = async (r: MixRow) => {
    setHidden((h) => new Set(h).add(r.id));
    if (!(await deleteMix(r.id)).ok) { unhide(r.id); return flash(L.errSave); }
    flash(L.mixDeleted.replace('{name}', r.name), { label: L.undoAction, run: async () => { await restoreMix({ id: r.id, name: r.name, items: r.items, dominant: r.dominant }); unhide(r.id); } });
  };
  const shown = rows.filter((r) => !hidden.has(r.id));
  return (
    <>
      {shown.length ? <div className="list">{shown.map((r) => (
        <div className="row" key={r.id} style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
          <div className="nm"><strong>{r.name}</strong><small>{r.items.map((i) => `${i.sprays}× ${names[i.perfume_id] ?? '?'}`).join(' + ')}, {new Date(r.created_at).toLocaleDateString(locale === 'nl' ? 'nl-BE' : 'en-GB')}</small></div>
          <div className="acts"><Link className="btn sm" href={`/app/mixlab?mix=${r.id}`}>{L.openInLab}</Link><button className="btn sm bad" onClick={() => remove(r)}>{L.del}</button></div></div>
      ))}</div> : <div className="empty"><p>{L.logEmpty}</p><Link className="btn primary" href="/app/mixlab">{L.mixlab}</Link></div>}
      {node}
    </>
  );
}
