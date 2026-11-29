'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addEvaluation, deleteEvaluation } from '@/app/actions/evaluations';
import { num } from '@/lib/materials';
import { useToast } from './useToast';

export interface EvalRow { id: string; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }
const CHIPS = [1, 4, 8, 24];
const MATURE = [{ h: 168, n: 1 }, { h: 336, n: 2 }, { h: 672, n: 4 }];

export default function BatchEvaluations({ batchId, rows, L, locale }: { batchId: string; rows: EvalRow[]; L: Record<string, string>; locale: string }) {
  const router = useRouter(); const { flash, node } = useToast();
  const [hours, setHours] = useState(''); const [intensity, setIntensity] = useState('3'); const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  /* Na een dag leest niemand nog "168 uur": rijping denk je in dagen en weken. */
  const when = (min: number) => { const h = min / 60; if (h >= 24) { const d = Math.round((h / 24) * 10) / 10; return `${d} ${d === 1 ? L.day : L.days}`; } const n = Math.round(h * 10) / 10; return `${n} ${L.hours}`; };
  const add = async () => {
    const h = num(hours);
    if (h == null || h < 0) return setErr(L.evalErr);
    setErr(''); setBusy(true);
    const r = await addEvaluation(batchId, { timepoint_min: Math.round(h * 60), intensity: Number(intensity), notes });
    setBusy(false);
    if (!r.ok) return setErr(L.evalErr);
    setHours(''); setNotes(''); flash(L.evalSaved); router.refresh();
  };
  const remove = async (id: string) => {
    if (!(await deleteEvaluation(id)).ok) return flash(L.errSave);
    flash(L.evalDeleted); router.refresh();
  };
  return (
    <section className="section" aria-labelledby="ev">
      <h2 id="ev">{L.evalTitle}</h2>
      <p className="help" style={{ marginTop: 0 }}>{L.evalHelp}</p>
      {rows.length ? <div className="tbl"><table>
        <thead><tr><th scope="col">{L.evalWhen}</th><th scope="col">{L.evalIntensity}</th><th scope="col">{L.evalNotes}</th><th scope="col"><span className="sr">{L.del}</span></th></tr></thead>
        <tbody>{rows.map((e) => <tr key={e.id}>
          <td><strong>{when(e.timepoint_min)}</strong><small>{new Date(e.created_at).toLocaleDateString(loc)}</small></td>
          <td>{e.intensity != null ? `${e.intensity}/5` : <span className="slate">—</span>}</td>
          <td>{e.notes || <span className="slate">—</span>}</td>
          <td className="acts"><button className="btn sm bad" onClick={() => remove(e.id)}>{L.del}</button></td>
        </tr>)}</tbody></table></div> : <p className="slate" style={{ margin: 0 }}>{L.evalEmpty}</p>}
      <div className="two" style={{ marginTop: 16 }}>
        <div className="field"><label htmlFor="ev-h">{L.evalWhen}</label>
          <input id="ev-h" type="text" inputMode="decimal" value={hours} onChange={(e) => { setHours(e.target.value); if (err) setErr(''); }} aria-invalid={!!err} placeholder={L.hours} />
          <div className="chips" style={{ marginTop: 8 }}>{CHIPS.map((h) => <button key={h} type="button" className="btn sm" onClick={() => setHours(String(h))}>{when(h * 60)}</button>)}</div>
          <div className="chips" style={{ marginTop: 6 }}>{MATURE.map((x) => <button key={x.h} type="button" className="btn sm" onClick={() => setHours(String(x.h))}>{x.n} {x.n === 1 ? L.week : L.weeks}</button>)}</div>
          <p className="help" style={{ margin: '8px 0 0' }}>{L.evalMatureHelp}</p>
          {err && <p className="err" role="alert">{err}</p>}</div>
        <div className="field"><label htmlFor="ev-i">{L.evalIntensity}</label>
          <select id="ev-i" value={intensity} onChange={(e) => setIntensity(e.target.value)}>{[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="ev-n">{L.evalNotes}</label><textarea id="ev-n" value={notes} maxLength={500} rows={3} style={{ fontFamily: 'inherit', fontSize: 'inherit' }} onChange={(e) => setNotes(e.target.value)} /></div>
      <button className="btn primary" onClick={add} aria-busy={busy}>{L.evalAdd}</button>
      {node}
    </section>
  );
}
