'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { setBatchStatus, releaseBatch } from '@/app/actions/batches';
import { FLOW } from '@/lib/batchcalc';
import { num } from '@/lib/materials';
import { useToast } from './useToast';
const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', maturing: 'bsMaturing', filtered: 'bsFiltered', bottled: 'bsBottled', released: 'bsReleased', rejected: 'bsRejected' };
export default function BatchActions({ batch, suggestion, L }: { batch: { id: string; status: string; maturation_until: string | null; bottles: number | null; bottle_ml: number | null }; suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null; L: Record<string, string> }) {
  const router = useRouter(); const { flash, node } = useToast();
  const [days, setDays] = useState('28'); const [busy, setBusy] = useState(false); const [rejecting, setRejecting] = useState(false);
  const [bottles, setBottles] = useState(String(batch.bottles ?? '')); const [ml, setMl] = useState(String(batch.bottle_ml ?? '')); const [ingr, setIngr] = useState((suggestion?.ingredients ?? []).join(', '));
  const [errs, setErrs] = useState<Record<string, string>>({}); const [confirm, setConfirm] = useState(false);
  const idx = FLOW.indexOf(batch.status as (typeof FLOW)[number]); const rejected = batch.status === 'rejected'; const done = batch.status === 'released';
  async function move(to: string) {
    setBusy(true); const d = num(days);
    const r = await setBatchStatus(batch.id, to, to === 'maturing' ? d ?? undefined : undefined); setBusy(false);
    if (!r.ok) return flash(L.stepFail);
    flash(L.stepDone.replace('{s}', L[KEY[to]])); setRejecting(false); router.refresh();
  }
  async function release() {
    const n: Record<string, string> = {}; const b = num(bottles), v = num(ml);
    if (!(b != null && Number.isInteger(b) && b >= 1)) n.bottles = L.errMatNum; if (!(v != null && v > 0)) n.ml = L.errMatNum; if (!ingr.trim()) n.ingr = L.errMatName;
    setErrs(n); if (Object.keys(n).length) return;
    const list = ingr.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    setBusy(true); const r = await releaseBatch(batch.id, { bottles: b as number, bottle_ml: v as number, ingredients: list, allergens: list.filter((x) => (suggestion?.allergens ?? []).includes(x)) }); setBusy(false);
    if (!r.ok) return flash(L.releaseFail); flash(L.stepDone.replace('{s}', L.bsReleased)); router.refresh();
  }
  return (
    <section className="section" aria-labelledby="ba">
      <h2 id="ba">{L[KEY[batch.status]]}</h2>
      {rejected ? <p className="slate">{L.rejectHelp}</p> : <ol className="bsteps" aria-label="Status">{FLOW.map((s, i) => <li key={s} className={i < idx ? 'done' : i === idx ? 'now' : ''} aria-current={i === idx ? 'step' : undefined}>{L[KEY[s]]}</li>)}</ol>}
      {batch.maturation_until && ['maturing', 'filtered'].includes(batch.status) && <p>{L.matUntil.replace('{date}', new Date(batch.maturation_until).toLocaleDateString())}</p>}
      {batch.status === 'weighed' && <div className="field"><label htmlFor="md">{L.matDays}</label><div style={{ display: 'flex', gap: 8 }}><input id="md" type="text" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} style={{ width: 110 }} /><button className="btn primary" onClick={() => move('maturing')} aria-busy={busy}>{L.toMaturing}</button></div></div>}
      {batch.status === 'maturing' && <button className="btn primary" onClick={() => move('filtered')} aria-busy={busy}>{L.toFiltered}</button>}
      {batch.status === 'filtered' && <button className="btn primary" onClick={() => move('bottled')} aria-busy={busy}>{L.toBottled}</button>}
      {batch.status === 'bottled' && (
        <div><h3 style={{ margin: '8px 0 12px' }}>{L.releaseTitle}</h3>
          <div className="two">
            <div className="field"><label htmlFor="rb">{L.bBottles}</label><input id="rb" type="text" inputMode="numeric" value={bottles} aria-invalid={!!errs.bottles} onChange={(e) => setBottles(e.target.value)} /><p className="err">{errs.bottles}</p></div>
            <div className="field"><label htmlFor="rm">{L.bBottleMl}</label><input id="rm" type="text" inputMode="decimal" value={ml} aria-invalid={!!errs.ml} onChange={(e) => setMl(e.target.value)} /><p className="err">{errs.ml}</p></div></div>
          <div className="field"><label htmlFor="ri">{L.labelIngr}</label><textarea id="ri" value={ingr} rows={3} aria-invalid={!!errs.ingr} aria-describedby="ri-h" style={{ fontFamily: 'inherit', fontSize: 'inherit' }} onChange={(e) => setIngr(e.target.value)} /><p className="help" id="ri-h">{L.labelHelp}</p>{!!suggestion?.missing.length && <p className="help">{L.labelMissing.replace('{names}', suggestion.missing.join(', '))}</p>}<p className="err">{errs.ingr}</p></div>
          {!confirm ? <button className="btn primary" onClick={() => setConfirm(true)}>{L.releaseBtn}</button> : <div className="summary" role="alertdialog" aria-label={L.releaseBtn}><strong>{L.releaseWarn}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button className="btn primary sm" onClick={release} aria-busy={busy}>{L.releaseBtn}</button><button className="btn sm" onClick={() => setConfirm(false)}>{L.cancel}</button></div></div>}
        </div>)}
      {done && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Link className="btn primary" href={`/app/batches/${batch.id}/label`}>{L.labelOpen}</Link></div>}
      {!done && !rejected && (rejecting ? <div className="summary" role="alertdialog" style={{ marginTop: 16 }}><strong>{L.rejectHelp}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button className="btn bad sm" onClick={() => move('rejected')} aria-busy={busy}>{L.toRejected}</button><button className="btn sm" onClick={() => setRejecting(false)}>{L.cancel}</button></div></div> : <div style={{ marginTop: 16 }}><button className="btn bad sm" onClick={() => setRejecting(true)}>{L.toRejected}</button></div>)}
      {node}
    </section>
  );
}
