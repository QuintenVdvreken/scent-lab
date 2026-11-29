'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { saveMaterial, type MatState } from '@/app/actions/atelier';
import { lookupMaterial } from '@/app/actions/lookup';
import { isValidCas } from '@/lib/starter';
import { SCENT_FAMILIES, scentLabel } from '@/lib/scentFamilies';
import type { Locale } from '@/lib/i18n/dict';
import { allergensToText, ifraToText, num } from '@/lib/materials';
import type { MaterialRow } from '@/lib/calc/atelier';
export default function MaterialForm({ L, initial, parents, locale }: { L: Record<string, string>; initial: MaterialRow | null; parents: { id: string; name: string }[]; locale: Locale }) {
  const [state, action, pending] = useActionState<MatState, FormData>(saveMaterial, {});
  const s = (x: unknown) => (x == null ? '' : String(x));
  const [v, setV] = useState({ name: s(initial?.name), inci: s(initial?.inci), cas: s(initial?.cas), supplier_name: s(initial?.supplier_name), price: s(initial?.price), pack_g: s(initial?.pack_g), density: s(initial?.density), family: initial?.family ? scentLabel(initial.family, locale) : '', note_position: s(initial?.note_position), strength: s(initial?.strength), tenacity_hours: s(initial?.tenacity_hours), odor_desc: s(initial?.odor_desc), ifra: ifraToText(initial?.ifra ?? null), allergens: allergensToText(initial?.allergens ?? null), is_solvent: initial?.is_solvent ?? false, dilution_pct: s(initial?.dilution_pct ?? 100), parent_id: s(initial?.parent_id), solvent: s(initial?.solvent) });
  const [errs, setErrs] = useState<Record<string, string>>({}); const [dirty, setDirty] = useState(false); const [leave, setLeave] = useState(false);
  const [look, setLook] = useState(''); const [lookBusy, setLookBusy] = useState(false); const [lookMsg, setLookMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const summary = useRef<HTMLDivElement>(null); const e = { ...errs, ...state.errors };
  useEffect(() => { if (!dirty) return; const h = (ev: BeforeUnloadEvent) => ev.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  useEffect(() => { if (state.errors || state.error) summary.current?.focus(); }, [state]);
  const set = (k: keyof typeof v) => (ev: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setV((x) => ({ ...x, [k]: ev.target.type === 'checkbox' ? (ev.target as HTMLInputElement).checked : ev.target.value })); setDirty(true); if (errs[k] && (ev.target.value || ev.target.type === 'checkbox')) setErrs((x) => { const n = { ...x }; delete n[k]; return n; }); };
  const checkNum = (k: string, min = 0, max = 1e9) => (ev: React.FocusEvent<HTMLInputElement>) => { const raw = ev.target.value.trim(); const n = num(raw); setErrs((x) => { const nx = { ...x }; if (raw && (n == null || n < min || n > max)) nx[k] = L.errMatNum; else delete nx[k]; return nx; }); };
  /* CAS-nummers hebben een controlecijfer: een typefout valt zo meteen op. */
  const checkCas = (ev: React.FocusEvent<HTMLInputElement>) => { const raw = ev.target.value.trim(); setErrs((x) => { const nx = { ...x }; if (raw && !isValidCas(raw)) nx.cas = L.errCas; else delete nx.cas; return nx; }); };
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    const n: Record<string, string> = {};
    if (!v.name.trim()) n.name = L.errMatName;
    if (v.cas.trim() && !isValidCas(v.cas.trim())) n.cas = L.errCas;
    const next = { ...errs, ...n }; if (!n.cas) delete next.cas;
    setErrs(next);
    if (Object.keys(next).length) { ev.preventDefault(); setTimeout(() => summary.current?.focus(), 0); } else setDirty(false);
  };
  /* Naam of CAS bij PubChem opzoeken: de identiteit hoef je niet over te typen. */
  const doLookup = async () => {
    if (!look.trim()) return;
    setLookBusy(true); setLookMsg(null);
    const r = await lookupMaterial(look);
    setLookBusy(false);
    if (!r.ok) return setLookMsg({ ok: false, t: L.lookupNone });
    const next = { ...v }; const filled: string[] = [];
    const casQuery = /^\d{2,7}-\d{2}-\d$/.test(look.trim());
    /* Bij een CAS-zoekopdracht nooit het nummer als naam invullen. */
    if (!next.name.trim() && !casQuery) { next.name = look.trim(); filled.push(L.mName); }
    if (!next.cas.trim() && r.hit.cas) { next.cas = r.hit.cas; filled.push('CAS'); }
    setV(next);
    if (filled.length) setDirty(true);
    const info = [r.hit.iupac, r.hit.formula, r.hit.molWeight != null ? `MW ${r.hit.molWeight}` : null, r.hit.cas ? `CAS ${r.hit.cas}` : null].filter(Boolean).join(' · ');
    setLookMsg({ ok: true, t: `${filled.length ? L.lookupDone.replace('{what}', filled.join(', ')) : L.lookupNothing} ${info}`.trim() });
  };
  const list = Object.entries(e);
  const field = (k: keyof typeof v, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, help?: string, onBlur?: (ev: React.FocusEvent<HTMLInputElement>) => void) => (
    <div className="field"><label htmlFor={`m-${k}`}>{label}</label><input id={`m-${k}`} name={k} type="text" value={String(v[k])} onChange={set(k)} onBlur={onBlur} aria-invalid={!!e[k]} aria-describedby={`m-${k}-h m-${k}-e`} autoComplete="off" {...props} />{help && <p className="help" id={`m-${k}-h`}>{help}</p>}<p className="err" id={`m-${k}-e`}>{e[k]}</p></div>);
  return (
    <form action={action} onSubmit={submit} noValidate className="form">
      {(list.length > 0 || state.error) && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{state.error ?? L.summaryTitle}</strong>{list.length > 0 && <ul>{list.map(([k, m]) => <li key={k}><a href={`#m-${k}`}>{m}</a></li>)}</ul>}</div>}
      <input type="hidden" name="id" value={initial?.id ?? ''} />
      <div className="field"><label htmlFor="m-lookup">{L.lookupTitle}</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input id="m-lookup" type="text" value={look} placeholder={L.lookupPlaceholder} onChange={(ev) => setLook(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); doLookup(); } }} autoComplete="off" style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={doLookup} aria-busy={lookBusy} disabled={lookBusy || !look.trim()}>{lookBusy ? L.lookupBusy : L.lookupBtn}</button>
        </div>
        <p className="help">{L.lookupHelp}</p>
        {lookMsg && <p className={lookMsg.ok ? 'note-ok' : 'note-bad'} role="status">{lookMsg.t}</p>}
      </div>
      <div className="two">{field('name', L.mName, {}, undefined, (ev) => setErrs((x) => { const n = { ...x }; if (!ev.target.value.trim()) n.name = L.errMatName; else delete n.name; return n; }))}{field('cas', L.mCas, {}, undefined, checkCas)}</div>
      <div className="two">{field('inci', L.mInci)}{field('supplier_name', L.mSupplier)}</div>
      <fieldset><legend>{L.mDilution}</legend>
        <div className="two">{field('dilution_pct', L.mDilution, { inputMode: 'decimal' }, L.mDilutionHelp, (ev) => { const n = num(ev.target.value); setErrs((x) => { const nx = { ...x }; if (!(n != null && n > 0 && n <= 100)) nx.dilution_pct = L.errMatPct; else delete nx.dilution_pct; return nx; }); })}
          <div className="field"><label htmlFor="m-parent_id">{L.mParent}</label><select id="m-parent_id" name="parent_id" value={v.parent_id} onChange={set('parent_id')}><option value="">{L.mNone}</option>{parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div></div>
        {field('solvent', L.mSolvent.replace(/^Dit is een /, '').replace(/^This is a /, ''))}
        <div className="check"><input id="m-solv" name="is_solvent" type="checkbox" checked={v.is_solvent} onChange={set('is_solvent')} /><label htmlFor="m-solv">{L.mSolvent}</label></div></fieldset>
      <div className="two">{field('price', L.mPrice, { inputMode: 'decimal' }, undefined, checkNum('price'))}{field('pack_g', L.mPack, { inputMode: 'decimal' }, undefined, checkNum('pack_g'))}</div>
      <div className="two">{field('density', L.mDensity, { inputMode: 'decimal' }, undefined, checkNum('density', 0.01, 5))}{field('tenacity_hours', L.mTenacity, { inputMode: 'decimal' }, undefined, checkNum('tenacity_hours', 0, 1000))}</div>
      <div className="two">
        <div className="field"><label htmlFor="m-note_position">{L.mPos}</label><select id="m-note_position" name="note_position" value={v.note_position} onChange={set('note_position')}><option value="">{L.unknown}</option><option value="top">{L.noteTop}</option><option value="heart">{L.noteHeart}</option><option value="base">{L.noteBase}</option></select></div>
        <div className="field"><label htmlFor="m-strength">{L.mStrength}</label><select id="m-strength" name="strength" value={v.strength} onChange={set('strength')}><option value="">{L.unknown}</option>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{L[`strength${n}`]}</option>)}</select></div></div>
      <div className="two">
        <div className="field"><label htmlFor="m-family">{L.mFamily}</label><input id="m-family" name="family" type="text" list="scent-families" value={v.family} onChange={set('family')} autoComplete="off" aria-describedby="m-family-h" /><datalist id="scent-families">{SCENT_FAMILIES.map((f) => <option key={f.key} value={locale === 'nl' ? f.nl : f.en} />)}</datalist><p className="help" id="m-family-h">{L.mFamilyHelp}</p></div>
        {field('odor_desc', L.mOdor)}
      </div>
      <div className="field"><label htmlFor="m-ifra">{L.mIfra}</label><textarea id="m-ifra" name="ifra" value={v.ifra} onChange={set('ifra')} rows={2} aria-describedby="m-ifra-h" /><p className="help" id="m-ifra-h">{L.mIfraHelp}</p></div>
      <div className="field"><label htmlFor="m-allergens">{L.mAllergens}</label><textarea id="m-allergens" name="allergens" value={v.allergens} onChange={set('allergens')} rows={3} aria-describedby="m-allergens-h" /><p className="help" id="m-allergens-h">{L.mAllergensHelp}</p></div>
      {dirty && !leave && <p className="help" role="status">{L.unsaved}</p>}
      {leave && <div className="summary" role="alertdialog" aria-label={L.unsaved}><strong>{L.unsaved}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Link className="btn bad sm" href="/app/materials">{L.discard}</Link><button type="button" className="btn sm" onClick={() => setLeave(false)}>{L.keepEditing}</button></div></div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" aria-busy={pending}>{pending ? L.loading : L.mSave}</button>{dirty ? <button type="button" className="btn" onClick={() => setLeave(true)}>{L.cancel}</button> : <Link className="btn" href="/app/materials">{L.cancel}</Link>}</div>
    </form>
  );
}
