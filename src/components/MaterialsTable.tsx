'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useToast } from './useToast';
import { deleteMaterial, restoreMaterial, makeDilution } from '@/app/actions/atelier';
import type { MaterialRow } from '@/lib/calc/atelier';
type SortKey = 'name' | 'strength' | 'price';
export default function MaterialsTable({ rows, L, category, stock, initial, loadError }: { rows: MaterialRow[]; L: Record<string, string>; category: string; stock: Record<string, number>; initial: { q: string; pos: string; sort: SortKey; dir: 'asc' | 'desc' }; loadError?: boolean }) {
  const { flash, node } = useToast();
  const [q, setQ] = useState(initial.q); const [pos, setPos] = useState(initial.pos); const [sort, setSort] = useState<SortKey>(initial.sort); const [dir, setDir] = useState(initial.dir);
  const [hidden, setHidden] = useState<Set<string>>(new Set()); const [dil, setDil] = useState<Record<string, string>>({});
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const base = rows.filter((r) => !hidden.has(r.id));
  const own = (r: MaterialRow) => (r.price != null && r.pack_g ? r.price / r.pack_g : null);
  const ppg = (r: MaterialRow): number | null => { const o = own(r); if (o != null) return o; const par = r.parent_id ? byId.get(r.parent_id) : undefined; const pp = par ? own(par) : null; return pp != null ? (pp * r.dilution_pct) / 100 : null; };
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const f = base.filter((r) => (!pos || (r.note_position ?? '') === pos) && (!term || `${r.name} ${r.cas ?? ''} ${r.inci ?? ''}`.toLowerCase().includes(term)));
    const val = (r: MaterialRow) => (sort === 'name' ? r.name.toLowerCase() : sort === 'strength' ? r.strength ?? -1 : ppg(r) ?? -1);
    return [...f].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * (dir === 'asc' ? 1 : -1));
  }, [base, q, pos, sort, dir]);
  const sync = (n: { q?: string; pos?: string; sort?: SortKey; dir?: 'asc' | 'desc' }) => {
    const p = new URLSearchParams(); const v = { q, pos, sort, dir, ...n };
    if (v.q) p.set('q', v.q); if (v.pos) p.set('pos', v.pos); if (v.sort !== 'name') p.set('sort', v.sort); if (v.dir !== 'asc') p.set('dir', v.dir);
    window.history.replaceState(null, '', p.size ? `?${p}` : window.location.pathname);
  };
  const toggleSort = (k: SortKey) => { const d = sort === k && dir === 'asc' ? 'desc' : 'asc'; setSort(k); setDir(d); sync({ sort: k, dir: d }); };
  const aria = (k: SortKey) => (sort === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none') as 'ascending' | 'descending' | 'none';
  const arrow = (k: SortKey) => (sort === k ? (dir === 'asc' ? ' ▲' : ' ▼') : '');
  const reset = () => { setQ(''); setPos(''); sync({ q: '', pos: '' }); };
  const remove = async (r: MaterialRow) => {
    setHidden((h) => new Set(h).add(r.id)); const res = await deleteMaterial(r.id);
    const unhide = () => setHidden((h) => { const n = new Set(h); n.delete(r.id); return n; });
    if (!res.ok) { unhide(); return flash(res.inUse ? L.inUse.replace('{name}', r.name) : L.errSave); }
    flash(L.deleted.replace('{name}', r.name), { label: L.undoAction, run: async () => { await restoreMaterial(r); unhide(); } });
  };
  const dilute = async (r: MaterialRow) => {
    const pct = Number((dil[r.id] ?? '').replace(',', '.')); const res = await makeDilution(r.id, pct);
    flash(res.ok ? L.dilDone.replace('{name}', res.name ?? '') : L.errMatPct);
  };
  const filtered = !!(q.trim() || pos);
  if (loadError) return <div className="empty" role="alert"><p>{L.matLoadError}</p><button className="btn" onClick={() => window.location.reload()}>{L.matReload}</button></div>;
  if (!base.length) return <div className="empty"><p>{L.matEmpty}</p><Link className="btn primary" href="/app/materials/edit/new">{L.matNew}</Link></div>;
  return (
    <>
      <div className="toolbar">
        <div><label className="sr" htmlFor="mq">{L.matSearch}</label><input id="mq" type="text" placeholder={L.matSearch} value={q} onChange={(e) => { setQ(e.target.value); sync({ q: e.target.value }); }} /></div>
        <div><label className="sr" htmlFor="mp">{L.mPos}</label><select id="mp" value={pos} onChange={(e) => { setPos(e.target.value); sync({ pos: e.target.value }); }}><option value="">{L.allPositions}</option><option value="top">{L.noteTop}</option><option value="heart">{L.noteHeart}</option><option value="base">{L.noteBase}</option></select></div>
      </div>
      <div className="tags" aria-live="polite"><span className="slate">{L.matCount.replace('{n}', String(shown.length)).replace('{total}', String(base.length))}</span>
        {q.trim() && <button className="tag-btn" onClick={() => { setQ(''); sync({ q: '' }); }}>“{q.trim()}” ×</button>}
        {pos && <button className="tag-btn" onClick={() => { setPos(''); sync({ pos: '' }); }}>{L[pos === 'top' ? 'noteTop' : pos === 'heart' ? 'noteHeart' : 'noteBase']} ×</button>}
        {filtered && <button className="btn quiet sm" onClick={reset}>{L.matReset}</button>}</div>
      {shown.length ? (
        <div className="list tbl"><table>
          <caption className="sr">{L.matTitle}. {L.sortedBy.replace('{col}', sort)} {L[dir]}</caption>
          <thead><tr>
            <th scope="col" aria-sort={aria('name')}><button onClick={() => toggleSort('name')}>{L.colName}{arrow('name')}</button></th>
            <th scope="col" className="hide-md">{L.colPos}</th>
            <th scope="col" className="hide-sm" aria-sort={aria('strength')}><button onClick={() => toggleSort('strength')}>{L.colStrength}{arrow('strength')}</button></th>
            <th scope="col" className="hide-md" aria-sort={aria('price')}><button onClick={() => toggleSort('price')}>{L.colPriceG}{arrow('price')}</button></th>
            <th scope="col" className="hide-sm">{L.colStock}</th>
            <th scope="col" className="hide-md">{L.colIfra} {category}</th><th scope="col"><span className="sr">{L.moreActions}</span></th></tr></thead>
          <tbody>{shown.map((r) => { const p = r.parent_id ? byId.get(r.parent_id) : undefined; const lim = (r.ifra ?? p?.ifra)?.[category]; const pg = ppg(r); return (
            <tr key={r.id}>
              <td><Link href={`/app/materials/edit/${r.id}`}><strong>{r.name}</strong></Link><small>{r.cas ?? ''}{r.parent_id && p ? `${r.cas ? ', ' : ''}${L.dilutionOf.replace('{name}', p.name)}` : ''}</small></td>
              <td className="hide-md">{r.note_position ?? p?.note_position ? L[(r.note_position ?? p?.note_position) === 'top' ? 'noteTop' : (r.note_position ?? p?.note_position) === 'heart' ? 'noteHeart' : 'noteBase'] : <span className="slate">{L.unknown}</span>}</td>
              <td className="hide-sm">{(r.strength ?? p?.strength) ? L[`strength${r.strength ?? p?.strength}`] : <span className="slate">{L.unknown}</span>}</td>
              <td className="hide-md">{pg != null ? pg.toFixed(3) : <span className="slate">{L.unknown}</span>}</td>
              <td className="hide-sm">{stock[r.id] == null ? <span className="slate">{L.stockNotTracked}</span> : `${Math.round(stock[r.id] * 1000) / 1000} g`}</td>
              <td className="hide-md">{lim != null ? `${lim}%` : <span className="slate">{L.unknown}</span>}</td>
              <td className="acts"><Link className="btn sm" href={`/app/materials/edit/${r.id}`}>{L.edit}</Link>
                <details className="menu"><summary className="btn sm quiet" aria-label={`${L.moreActions}: ${r.name}`}>…</summary>
                  <div className="menu-pop">
                    {!r.parent_id && <div className="dilrow"><label htmlFor={`d${r.id}`}>{L.makeDilution}</label><div><input id={`d${r.id}`} type="number" min={1} max={99} step="any" placeholder="10" value={dil[r.id] ?? ''} onChange={(e) => setDil({ ...dil, [r.id]: e.target.value })} /><button className="btn sm" onClick={() => dilute(r)}>{L.dilCreate}</button></div></div>}
                    <button className="btn sm bad" onClick={() => remove(r)}>{L.del}</button></div></details></td></tr>); })}</tbody></table></div>
      ) : <div className="empty"><p>{L.matNoResults.replace('{q}', q.trim() || L[pos === 'top' ? 'noteTop' : pos === 'heart' ? 'noteHeart' : 'noteBase'])}</p><button className="btn" onClick={reset}>{L.matReset}</button></div>}
      {node}
    </>
  );
}
