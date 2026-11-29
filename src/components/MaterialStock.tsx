'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addLot, deleteLot } from '@/app/actions/atelier';
import { num } from '@/lib/materials';
import { useToast } from './useToast';

export interface Lot { id: string; qty_g: number; lot_code: string | null; received_on: string | null; opened_on: string | null; expires_on: string | null }
const total = (lots: Lot[]) => lots.reduce((a, l) => a + Number(l.qty_g ?? 0), 0);
const shortDate = (d: string | null, loc: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(loc) : '—');

export default function MaterialStock({ materialId, lots, L, locale }: { materialId: string; lots: Lot[]; L: Record<string, string>; locale: string }) {
  const router = useRouter(); const { flash, node } = useToast();
  const [v, setV] = useState({ qty_g: '', lot_code: '', received_on: '', opened_on: '', expires_on: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => { setV({ ...v, [k]: e.target.value }); if (err) setErr(''); };
  const add = async () => {
    const q = num(v.qty_g);
    if (q == null || q <= 0) return setErr(L.stockErr);
    setErr(''); setBusy(true);
    const r = await addLot(materialId, { qty_g: q, lot_code: v.lot_code.trim(), received_on: v.received_on || null, opened_on: v.opened_on || null, expires_on: v.expires_on || null });
    setBusy(false);
    if (!r.ok) return setErr(L.stockErr);
    setV({ qty_g: '', lot_code: '', received_on: '', opened_on: '', expires_on: '' });
    flash(L.stockAdded.replace('{n}', String(q))); router.refresh();
  };
  const remove = async (lot: Lot) => {
    if (!(await deleteLot(lot.id)).ok) return flash(L.errSave);
    flash(L.deleted.replace('{name}', lot.lot_code || `${lot.qty_g} g`)); router.refresh();
  };
  return (
    <section className="section" aria-labelledby="stock">
      <h2 id="stock">{L.stockTitle}</h2>
      <p className="help" style={{ marginTop: 0 }}>{L.stockHelp}</p>
      <p style={{ margin: '0 0 12px' }}>{L.stockTotal}: <strong>{Math.round(total(lots) * 1000) / 1000} g</strong></p>
      {lots.length ? <div className="tbl"><table>
        <thead><tr><th scope="col">{L.stockQty}</th><th scope="col">{L.stockCode}</th><th scope="col" className="hide-sm">{L.stockReceived}</th><th scope="col" className="hide-sm">{L.stockOpened}</th><th scope="col" className="hide-sm">{L.stockExpires}</th><th scope="col"><span className="sr">{L.stockDelete}</span></th></tr></thead>
        <tbody>{lots.map((l) => <tr key={l.id}>
          <td>{Math.round(Number(l.qty_g) * 1000) / 1000} g</td>
          <td>{l.lot_code || <span className="slate">—</span>}</td>
          <td className="hide-sm">{shortDate(l.received_on, loc)}</td>
          <td className="hide-sm">{shortDate(l.opened_on, loc)}</td>
          <td className="hide-sm">{shortDate(l.expires_on, loc)}</td>
          <td className="acts"><button className="btn sm bad" onClick={() => remove(l)}>{L.del}</button></td>
        </tr>)}</tbody></table></div> : <p className="slate" style={{ margin: 0 }}>{L.stockEmpty}</p>}
      <div className="two" style={{ marginTop: 16 }}>
        <div className="field"><label htmlFor="lot-qty">{L.stockQty}</label><input id="lot-qty" type="text" inputMode="decimal" value={v.qty_g} onChange={set('qty_g')} aria-invalid={!!err} /></div>
        <div className="field"><label htmlFor="lot-code">{L.stockCode}</label><input id="lot-code" type="text" value={v.lot_code} onChange={set('lot_code')} autoComplete="off" /></div>
        <div className="field"><label htmlFor="lot-rec">{L.stockReceived}</label><input id="lot-rec" type="date" value={v.received_on} onChange={set('received_on')} /></div>
        <div className="field"><label htmlFor="lot-open">{L.stockOpened}</label><input id="lot-open" type="date" value={v.opened_on} onChange={set('opened_on')} /></div>
        <div className="field"><label htmlFor="lot-exp">{L.stockExpires}</label><input id="lot-exp" type="date" value={v.expires_on} onChange={set('expires_on')} /></div>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn primary" onClick={add} aria-busy={busy}>{L.stockAdd}</button>
      {node}
    </section>
  );
}
