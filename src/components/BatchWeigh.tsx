'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveWeights } from '@/app/actions/batches';
import { deviationPct, devLevel } from '@/lib/batchcalc';
import { num } from '@/lib/materials';
import { useToast } from './useToast';
export interface WeighItem { id: string; name: string; dilution: number; isSolvent: boolean; planned: number; actual: number | null; lot: string | null }
export default function BatchWeigh({ batchId, items, notes, locked, L, decimals, locale, tolerance = 1 }: { batchId: string; items: WeighItem[]; notes: string; locked: boolean; L: Record<string, string>; decimals: number; locale: string; tolerance?: number }) {
  const router = useRouter(); const { flash, node } = useToast();
  const [rows, setRows] = useState(() => items.map((i) => ({ id: i.id, actual: i.actual == null ? '' : String(i.actual), lot: i.lot ?? '' })));
  const [note, setNote] = useState(notes); const [big, setBig] = useState(false); const [dirty, setDirty] = useState(false); const [saving, setSaving] = useState(false); const [errs, setErrs] = useState<Record<string, string>>({});
  const draftKey = `geurlab.weigh.${batchId}`; const [restored, setRestored] = useState(false);
  /* Een half ingevulde weging mag een refresh niet kosten. */
  useEffect(() => {
    if (locked) return;
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as { rows?: { id: string; actual: string; lot: string }[]; note?: string } | null;
      if (d?.rows && d.rows.length === rows.length) { setRows(d.rows); if (typeof d.note === 'string') setNote(d.note); setDirty(true); setRestored(true); }
    } catch { /* geen concept */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    try { localStorage.setItem(draftKey, JSON.stringify({ rows, note })); } catch { /* vol of geblokkeerd */ }
  }, [dirty, rows, note, draftKey]);
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB'; const fmt = (n: number, d = decimals) => n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  const set = (id: string, p: Partial<{ actual: string; lot: string }>) => { setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r))); setDirty(true); };
  const check = (id: string, v: string) => setErrs((e) => { const n = { ...e }; const x = num(v); if (v.trim() && (x == null || x < 0)) n[id] = L.errMatNum; else delete n[id]; return n; });
  const filled = rows.filter((r) => num(r.actual) != null).length;
  const plannedTotal = items.reduce((a, i) => a + i.planned, 0); const actualTotal = rows.reduce((a, r) => a + (num(r.actual) ?? 0), 0);
  const symbol = { ok: '✓', warn: '!', over: '✕' } as const; const label = { ok: L.devOk, warn: L.devWarn, over: L.devOver } as const;
  async function save() {
    if (Object.keys(errs).length) { document.getElementById(`a-${Object.keys(errs)[0]}`)?.focus(); return; }
    setSaving(true);
    const r = await saveWeights(batchId, { items: rows.map((x) => ({ id: x.id, actual_g: num(x.actual), lot_code: x.lot })), notes: note });
    setSaving(false);
    if (!r.ok) return flash(L.errSave);
    setDirty(false); setRestored(false);
    try { localStorage.removeItem(draftKey); } catch { /* niets */ }
    if (r.short) flash(L.stockDeductShort.replace('{n}', String(r.short))); else flash(L.bWeightsSaved);
    router.refresh();
  }
  const next = (i: number) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); document.getElementById(`a-${rows[i + 1]?.id}`)?.focus(); } };
  /* Bij een exacte weging is dit één klik in plaats van elke regel overtypen. */
  const fillPlanned = () => { setRows((rs) => rs.map((r, i) => (num(r.actual) == null ? { ...r, actual: String(items[i].planned) } : r))); setErrs({}); setDirty(true); };
  /* Afvinken = toegevoegd. Het plan wordt ingevuld en blijft aanpasbaar. */
  const toggleAdded = (i: number, on: boolean) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, actual: on ? (num(r.actual) != null ? r.actual : String(items[i].planned)) : '' } : r)));
    setErrs((e) => { const n = { ...e }; delete n[items[i].id]; return n; });
    setDirty(true);
  };
  const devTotal = plannedTotal > 0 ? ((actualTotal - plannedTotal) / plannedTotal) * 100 : null;
  const lvTotal = devTotal == null ? null : devLevel(devTotal, tolerance);
  return (
    <section className={big ? 'weigh weigh-big' : 'weigh'} aria-labelledby="wh">
      <div className="head" style={{ marginBottom: 8 }}><h2 id="wh">{L.bWeighTitle}</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><span className="slate">{L.bTolerance.replace('{n}', String(tolerance))}</span><button className="btn sm" onClick={fillPlanned} disabled={locked}>{L.bFillPlanned}</button><button className="btn sm" aria-pressed={big} onClick={() => setBig(!big)}>{big ? L.weighModeOff : L.weighMode}</button></div></div>
      <div className="list tbl"><table>
        <thead><tr><th scope="col">{L.colMaterial}</th><th scope="col">{L.bPlanned}</th><th scope="col">{L.bActual}</th><th scope="col">{L.bDeviation}</th><th scope="col">{L.bAdded}</th></tr></thead>
        <tbody>{items.map((it, i) => { const r = rows[i]; const a = num(r.actual); const d = deviationPct(it.planned, a); const lv = d == null ? null : devLevel(d, tolerance); return (
          <tr key={it.id}>
            <td><strong>{it.name}</strong>{it.dilution < 100 && <small>{it.dilution}%</small>}</td>
            <td className="planned">{fmt(it.planned)}</td>
            <td><label className="sr" htmlFor={`a-${it.id}`}>{L.bActual}: {it.name}</label><input id={`a-${it.id}`} type="text" inputMode="decimal" value={r.actual} disabled={locked} aria-invalid={!!errs[it.id]} aria-describedby={`e-${it.id}`} onChange={(e) => { set(it.id, { actual: e.target.value }); if (errs[it.id]) check(it.id, e.target.value); }} onBlur={(e) => check(it.id, e.target.value)} onKeyDown={next(i)} /><p className="err" id={`e-${it.id}`}>{errs[it.id]}</p></td>
            <td>{d != null && lv ? <span className={`dev dev-${lv}`}><span aria-hidden="true">{symbol[lv]}</span> {d > 0 ? '+' : ''}{d.toFixed(1)}% <span className="sr">{label[lv]}</span></span> : <span className="slate">-</span>}</td>
            <td><label className="check check-inline"><input type="checkbox" checked={a != null} disabled={locked} onChange={(e) => toggleAdded(i, e.target.checked)} /><span className="sr">{L.bAdded}: {it.name}</span></label></td></tr>); })}</tbody>
        <tfoot><tr><td>{L.bTotal}</td><td>{fmt(plannedTotal)}</td><td>{fmt(actualTotal)}</td><td>{devTotal != null && actualTotal > 0 && lvTotal ? <span className={`dev dev-${lvTotal}`}>{devTotal > 0 ? '+' : ''}{devTotal.toFixed(1)}%</span> : <span className="slate">-</span>}</td><td>{filled} / {items.length}</td></tr></tfoot></table></div>
      <p className="help">{L.bAddedHelp}</p>
      <div className="field" style={{ marginTop: 16 }}><label htmlFor="bn">{L.bNotes}</label><textarea id="bn" value={note} disabled={locked} rows={3} style={{ fontFamily: 'inherit', fontSize: 'inherit' }} onChange={(e) => { setNote(e.target.value); setDirty(true); }} /></div>
      {restored && dirty && <p className="help" role="status">{L.draftRestored}</p>}
      {locked ? <div className="note-ok">{L.bLocked}</div> : <div className="savebar"><span className="slate" role="status">{dirty ? L.unsavedFormula : ''}</span><button className="btn primary" onClick={save} aria-busy={saving} disabled={!dirty && !saving}>{saving ? L.loading : L.bSaveWeights}</button></div>}
      {node}
    </section>
  );
}
