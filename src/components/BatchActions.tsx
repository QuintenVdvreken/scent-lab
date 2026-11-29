'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { moveBatch, rejectBatch, saveLabel } from '@/app/actions/batches';
import { STAGES, stageOf } from '@/lib/batchcalc';
import { num } from '@/lib/materials';
import { useToast } from './useToast';

const KEY: Record<string, string> = { planned: 'bsPlanned', weighed: 'bsWeighed', bottled: 'bsBottled', macerating: 'bsMacerating', review: 'bsReview', rejected: 'bsRejected' };
interface SavedLabel { ingredients?: string[]; allergens?: string[] }
interface BatchInfo { id: string; status: string; locked: boolean; maturation_until: string | null; bottles: number | null; bottle_ml: number | null; label: SavedLabel | null }

export default function BatchActions({ batch, suggestion, L }: { batch: BatchInfo; suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null; L: Record<string, string> }) {
  const router = useRouter(); const { flash, node } = useToast();
  const stage = stageOf(batch.status);
  const idx = stage ? STAGES.indexOf(stage) : -1;
  const [days, setDays] = useState('28'); const [busy, setBusy] = useState(false); const [rejecting, setRejecting] = useState(false);
  const [bottles, setBottles] = useState(String(batch.bottles ?? '')); const [ml, setMl] = useState(String(batch.bottle_ml ?? ''));
  /* Kwam de verpakking al mee uit "batch maken"? Dan tonen we ze in plaats van ze opnieuw te vragen. */
  const [editPack, setEditPack] = useState(batch.bottles == null || batch.bottle_ml == null);
  const packReady = !editPack && num(bottles) != null && num(ml) != null;
  const packTotalMl = Math.round((num(bottles) ?? 0) * (num(ml) ?? 0) * 10) / 10;
  const initialIngredients = batch.label?.ingredients?.length ? batch.label.ingredients : (suggestion?.ingredients ?? []);
  const [ingr, setIngr] = useState(initialIngredients.join(', '));
  const [hasLabel, setHasLabel] = useState(!!batch.label?.ingredients?.length);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const rejected = batch.status === 'rejected';

  async function move(to: string) {
    setBusy(true);
    const d = num(days);
    const r = await moveBatch(batch.id, to, to === 'macerating' ? d ?? undefined : undefined); setBusy(false);
    if (!r.ok) return flash(L.stepFail);
    flash(L.stepDone.replace('{s}', L[KEY[to]])); setRejecting(false); router.refresh();
  }
  async function reject() {
    setBusy(true); const r = await rejectBatch(batch.id); setBusy(false);
    if (!r.ok) return flash(L.stepFail);
    flash(L.stepDone.replace('{s}', L.bsRejected)); setRejecting(false); router.refresh();
  }
  async function saveTheLabel() {
    const n: Record<string, string> = {}; const b = num(bottles), v = num(ml);
    if (!(b != null && Number.isInteger(b) && b >= 1)) n.bottles = L.errMatNum;
    if (!(v != null && v > 0)) n.ml = L.errMatNum;
    if (!ingr.trim()) n.ingr = L.errMatName;
    setErrs(n); if (Object.keys(n).length) return;
    const list = ingr.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    setBusy(true);
    const r = await saveLabel(batch.id, { bottles: b as number, bottle_ml: v as number, ingredients: list, allergens: list.filter((x) => (suggestion?.allergens ?? batch.label?.allergens ?? []).includes(x)) });
    setBusy(false);
    if (!r.ok) return flash(L.labelFail);
    setHasLabel(true); setEditPack(false); flash(L.labelSaved); router.refresh();
  }

  return (
    <section className="section" aria-labelledby="ba">
      <div className="rail-head"><h2 id="ba">{L.nextStep}</h2><span className={`pill ${stage === 'review' ? 'ok' : ''}`}>{rejected ? L.bsRejected : L[KEY[stage ?? 'planned'] ?? 'bsPlanned']}</span></div>
      {rejected && <p className="slate">{L.rejectHelp}</p>}
      {stage === 'macerating' && batch.maturation_until && <p>{L.matUntil.replace('{date}', new Date(batch.maturation_until).toLocaleDateString())}</p>}
      {stage === 'planned' && <p className="slate">{L.stageWeighHelp}</p>}
      {stage === 'weighed' && <div><p className="slate">{L.stageBottleHelp}</p><button className="btn primary" onClick={() => move('bottled')} aria-busy={busy}>{L.toBottled}</button></div>}
      {stage === 'bottled' && (
        <div>
          {packReady && <p className="help">{L.batchPack.replace('{n}', bottles).replace('{ml}', ml)}</p>}
          <div className="field"><label htmlFor="md">{L.matDays}</label>
            <div style={{ display: 'flex', gap: 8 }}><input id="md" type="text" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} style={{ width: 110 }} /><button className="btn primary" onClick={() => move('macerating')} aria-busy={busy}>{L.toMacerating}</button></div></div>
        </div>
      )}
      {stage === 'macerating' && <div><p className="slate">{L.stageReviewHelp}</p><button className="btn primary" onClick={() => move('review')} aria-busy={busy}>{L.toReview}</button></div>}
      {stage === 'review' && <p className="note-ok">{L.reviewHelp}</p>}

      {idx >= 2 && (
        <div style={{ marginTop: 20 }}>
          <h3 style={{ margin: '8px 0 12px' }}>{L.labelTitle}</h3>
          {packReady ? (
            <div className="pack-summary">
              <p><strong>{bottles} × {ml} ml</strong> <span className="slate">{L.packTotal.replace('{n}', String(packTotalMl))}</span></p>
              {!batch.locked && <button className="btn sm" onClick={() => setEditPack(true)}>{L.packEdit}</button>}
            </div>
          ) : (
            <div className="two">
              <div className="field"><label htmlFor="rb">{L.bBottles}</label><input id="rb" type="text" inputMode="numeric" value={bottles} disabled={batch.locked} aria-invalid={!!errs.bottles} onChange={(e) => setBottles(e.target.value)} /><p className="err">{errs.bottles}</p></div>
              <div className="field"><label htmlFor="rm">{L.bBottleMl}</label><input id="rm" type="text" inputMode="decimal" value={ml} disabled={batch.locked} aria-invalid={!!errs.ml} onChange={(e) => setMl(e.target.value)} /><p className="err">{errs.ml}</p></div>
            </div>
          )}
          <div className="field"><label htmlFor="ri">{L.labelIngr}</label><textarea id="ri" value={ingr} rows={3} disabled={batch.locked} aria-invalid={!!errs.ingr} aria-describedby="ri-h" style={{ fontFamily: 'inherit', fontSize: 'inherit' }} onChange={(e) => { setIngr(e.target.value); setHasLabel(false); }} /><p className="help" id="ri-h">{L.labelHelp}</p>{!!suggestion?.missing.length && <p className="help">{L.labelMissing.replace('{names}', suggestion.missing.join(', '))}</p>}<p className="err">{errs.ingr}</p></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {!batch.locked && <button className="btn primary" onClick={saveTheLabel} aria-busy={busy}>{L.labelSave}</button>}
            {hasLabel && <Link className="btn" href={`/app/batches/${batch.id}/label`}>{L.labelOpen}</Link>}
          </div>
          {!hasLabel && !batch.locked && <p className="help">{L.labelNeedSave}</p>}
        </div>
      )}

      {!batch.locked && !rejected && (rejecting ? <div className="summary" role="alertdialog" style={{ marginTop: 16 }}><strong>{L.rejectHelp}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><button className="btn bad sm" onClick={reject} aria-busy={busy}>{L.toRejected}</button><button className="btn sm" onClick={() => setRejecting(false)}>{L.cancel}</button></div></div> : <div style={{ marginTop: 16 }}><button className="btn bad sm" onClick={() => setRejecting(true)}>{L.toRejected}</button></div>)}
      {node}
    </section>
  );
}
