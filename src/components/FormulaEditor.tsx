'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { analyse, resolveMaterials, type Line, type MaterialRow } from '@/lib/calc/atelier';
import { scaleFormula, type FormulaLine } from '@/lib/calc/formula';
import type { AllergenRef } from '@/lib/calc/allergens';
import { IFRA_CATS, num } from '@/lib/materials';
import { COLORS } from '@/lib/types';
import { saveVersion, newVersion, setFormulaStatus } from '@/app/actions/atelier';
import { createBatch } from '@/app/actions/batches';
import { useToast } from './useToast';
interface Row { key: string; material_id: string; grams: string; flag: 'strong' | 'weak' | null }
export interface EditorProps {
  formula: { id: string; code: string; name: string; status: string }; versions: { id: string; version: number }[]; version: { id: string; version: number; notes: string | null; ifra_category: string };
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[]; materials: MaterialRow[]; refs: AllergenRef[]; stock: Record<string, number>; evals: { version: number; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[]; decimals: number; currency: string; locale: string; L: Record<string, string>;
}
let seq = 0; const nk = () => `n${++seq}`;
export default function FormulaEditor({ formula, versions, version, items, materials, refs, stock, evals, decimals, currency, locale, L }: EditorProps) {
  const router = useRouter(); const { flash, node } = useToast();
  const mats = useMemo(() => resolveMaterials(materials), [materials]); const by = useMemo(() => new Map(mats.map((m) => [m.id, m])), [mats]);
  const [rows, setRows] = useState<Row[]>(() => items.map((i, n) => ({ key: `i${n}`, material_id: i.material_id, grams: String(i.grams), flag: i.flag })));
  const [notes, setNotes] = useState(version.notes ?? ''); const [cat, setCat] = useState(version.ifra_category); const [status, setStatus] = useState(formula.status);
  const [dirty, setDirty] = useState(false); const [saving, setSaving] = useState(false); const [errs, setErrs] = useState<Record<string, string>>({}); const summary = useRef<HTMLDivElement>(null);
  const [sMode, setSMode] = useState<'factor' | 'total' | 'conc'>('factor'); const [sVal, setSVal] = useState(''); const [sErr, setSErr] = useState('');
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB'; const fmt = (n: number, d = 2) => n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = (n: number, d = 2) => { try { return new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(n); } catch { return fmt(n, d); } };
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const touch = () => setDirty(true);
  const [bTarget, setBTarget] = useState(''); const [bErr, setBErr] = useState(''); const [bBusy, setBBusy] = useState(false);
  async function makeBatch() { const g = num(bTarget); if (g == null || g <= 0) return setBErr(L.errBatchTarget); setBErr(''); setBBusy(true); const r = await createBatch(version.id, g); setBBusy(false); if (!r.ok || !r.id) return setBErr(L.batchCreateFail); router.push(`/app/batches/${r.id}`); }
  const lines: Line[] = rows.flatMap((r) => { const m = by.get(r.material_id); const g = num(r.grams); return m ? [{ key: r.key, material: m, grams: g != null && g >= 0 ? g : 0, flag: r.flag }] : []; });
  const a = useMemo(() => analyse(lines, cat, refs), [rows, cat, refs, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const color = (key: string) => COLORS[Math.max(0, rows.findIndex((r) => r.key === key)) % COLORS.length];
  const setRow = (key: string, p: Partial<Row>) => { setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r))); touch(); };
  const rowErr = (r: Row) => (!r.material_id ? L.pickMaterial : r.grams.trim() !== '' && (num(r.grams) == null || (num(r.grams) as number) < 0) ? L.errMatNum : '');
  const validate = () => { const n: Record<string, string> = {}; rows.forEach((r) => { const m = rowErr(r); if (m) n[r.key] = m; }); setErrs(n); return n; };
  async function save(): Promise<boolean> {
    const n = validate(); if (Object.keys(n).length) { setTimeout(() => summary.current?.focus(), 0); return false; }
    setSaving(true);
    const r = await saveVersion(version.id, { notes, ifra_category: cat, items: rows.map((x) => ({ material_id: x.material_id, grams: num(x.grams) ?? 0, flag: x.flag })) });
    setSaving(false);
    if (!r.ok) { flash(L.formulaSaveFailed); return false; }
    setDirty(false); flash(L.formulaSaved.replace('{n}', String(version.version))); router.refresh(); return true;
  }
  async function more() { if (dirty && !(await save())) return; const r = await newVersion(version.id); if (!r.ok) return flash(L.formulaSaveFailed); flash(L.versionCreated.replace('{n}', String(r.version ?? ''))); router.push(`/app/atelier/${formula.id}?v=${r.version}`); }
  const addRow = (solvent = false) => { const m = solvent ? mats.find((x) => x.isSolvent) : undefined; setRows((rs) => [...rs, { key: nk(), material_id: m?.id ?? '', grams: '', flag: null }]); touch(); };
  const applyScale = () => {
    const n = num(sVal); if (n == null || n <= 0) return setSErr(L.errMatNum);
    const fl: FormulaLine[] = lines.map((l) => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent }));
    try { const out = scaleFormula(fl, sMode === 'factor' ? { factor: n } : sMode === 'total' ? { totalGrams: n } : { concentratePct: n }, decimals); setRows((rs) => rs.map((r) => { const o = out.find((x) => x.id === r.key); return o ? { ...r, grams: String(o.grams) } : r; })); setSErr(''); touch(); }
    catch (e) { setSErr(L.scaleErr.replace('{msg}', e instanceof Error ? e.message : '')); }
  };
  const t = a.totals; const tiers = [['top', 'noteTop'], ['heart', 'noteHeart'], ['base', 'noteBase']] as const;
  /* Alleen regels waarvan de voorraad bijgehouden wordt, kunnen te kort zijn. */
  const tracked = rows.filter((r) => stock[r.material_id] != null && (num(r.grams) ?? 0) > 0);
  const shorts = tracked.filter((r) => (num(r.grams) ?? 0) > (stock[r.material_id] ?? 0));
  const evalBy = new Map<number, typeof evals>();
  for (const e of evals) evalBy.set(e.version, [...(evalBy.get(e.version) ?? []), e]);
  const badge: Record<string, [string, string]> = { ok: ['✓', L.ifraOk], warn: ['!', L.ifraWarn], over: ['✕', L.ifraOver], unknown: ['?', L.ifraUnknown] };
  const bad = a.ifra.results.filter((r) => r.status !== 'ok').length;
  const errList = Object.entries(errs);
  return (
    <div className="fe">
      <div className="fe-main">
        <div className="head"><div><p className="slate" style={{ margin: 0 }}><Link href="/app/atelier">{L.atTitle}</Link></p><h1>{formula.name} <span className="tag">{formula.code}</span></h1></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="sr" htmlFor="st">{L.stDraft}</label><select id="st" value={status} style={{ width: 'auto' }} onChange={async (e) => { setStatus(e.target.value); const r = await setFormulaStatus(formula.id, e.target.value); if (!r.ok) flash(L.errSave); }}><option value="draft">{L.stDraft}</option><option value="testing">{L.stTesting}</option><option value="approved">{L.stApproved}</option><option value="archived">{L.stArchived}</option></select>
            <label className="sr" htmlFor="ver">{L.version}</label><select id="ver" value={version.version} disabled={dirty} title={dirty ? L.unsavedFormula : undefined} style={{ width: 'auto' }} onChange={(e) => router.push(`/app/atelier/${formula.id}?v=${e.target.value}`)}>{versions.map((v) => <option key={v.id} value={v.version}>{L.version} {v.version}</option>)}</select>
            <button className="btn" onClick={more}>{L.newVersion}</button></div></div>
        {errList.length > 0 && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{L.summaryTitle}</strong><ul>{errList.map(([k, m]) => <li key={k}><a href={`#g-${k}`}>{m}</a></li>)}</ul></div>}
        <div className="stats" role="group" aria-label={L.totalGrams}>
          <div><b>{fmt(t.totalGrams, decimals)} g</b><span className="slate">{L.totalGrams}</span></div><div><b>{fmt(t.concentratePct, 1)}%</b><span className="slate">{L.concentrate}</span></div><div><b>{money(a.cost.total)}</b><span className="slate">{L.costTitle}</span></div></div>
        {tracked.length > 0 && <p className={shorts.length ? 'err' : 'help'} role="status">{shorts.length ? L.stockMissing.replace('{n}', String(shorts.length)) : L.stockOk}</p>}
        {rows.length ? (
          <div className="list tbl"><table>
            <thead><tr><th scope="col">{L.colMaterial}</th><th scope="col">{L.colGrams}</th><th scope="col" className="hide-sm">{L.colPure}</th><th scope="col" className="hide-sm">{L.colStock}</th><th scope="col" className="hide-md">{L.flagStrong} / {L.flagWeak}</th><th scope="col"><span className="sr">{L.removeLine}</span></th></tr></thead>
            <tbody>{rows.map((r) => { const m = by.get(r.material_id); const pure = t.perLine.find((p) => p.id === r.key)?.purePct; return (
              <tr key={r.key}>
                <td><label className="sr" htmlFor={`m-${r.key}`}>{L.colMaterial}</label><select id={`m-${r.key}`} value={r.material_id} aria-invalid={!r.material_id && !!errs[r.key]} onChange={(e) => setRow(r.key, { material_id: e.target.value })}><option value="">{L.pickMaterial}</option>{mats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>{m && m.dilutionPct < 100 && <small>{m.dilutionPct}%</small>}</td>
                <td><label className="sr" htmlFor={`g-${r.key}`}>{L.colGrams}</label><input id={`g-${r.key}`} type="text" inputMode="decimal" value={r.grams} style={{ width: 110 }} aria-invalid={!!errs[r.key] && !!r.material_id} onChange={(e) => { setRow(r.key, { grams: e.target.value }); if (errs[r.key]) setErrs((x) => { const n = { ...x }; delete n[r.key]; return n; }); }} onBlur={() => { const mm = rowErr(r); setErrs((x) => { const n = { ...x }; if (mm && r.material_id) n[r.key] = mm; else delete n[r.key]; return n; }); }} />{errs[r.key] && r.material_id && <p className="err">{errs[r.key]}</p>}</td>
                <td className="hide-sm">{pure != null && m && !m.isSolvent ? `${fmt(pure, 3)}%` : <span className="slate">-</span>}</td>
                <td className="hide-sm">{!m ? null : stock[m.id] == null ? <span className="slate">{L.stockNotTracked}</span> : (num(r.grams) ?? 0) > stock[m.id] ? <span className="stock-short">{fmt(stock[m.id], decimals)} g<small style={{ display: 'block' }}>{L.stockShort.replace('{n}', fmt((num(r.grams) ?? 0) - stock[m.id], decimals))}</small></span> : `${fmt(stock[m.id], decimals)} g`}</td>
                <td className="hide-md"><div className="seg"><button type="button" aria-pressed={r.flag === 'strong'} onClick={() => setRow(r.key, { flag: r.flag === 'strong' ? null : 'strong' })}>{L.flagStrong}</button><button type="button" aria-pressed={r.flag === 'weak'} onClick={() => setRow(r.key, { flag: r.flag === 'weak' ? null : 'weak' })}>{L.flagWeak}</button></div></td>
                <td className="acts"><button className="btn sm bad" onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); touch(); }} aria-label={`${L.removeLine}: ${m?.name ?? ''}`}>{L.del}</button></td></tr>); })}</tbody></table></div>
        ) : <div className="empty"><p>{L.emptyFormula}</p></div>}
        <div style={{ display: 'flex', gap: 8, margin: '12px 0 24px' }}><button className="btn" onClick={() => addRow()}>{L.addLine}</button><button className="btn" onClick={() => addRow(true)}>{L.addSolvent}</button></div>
        <div className="two">
          <div className="field"><label htmlFor="vn">{L.vNotes}</label><textarea id="vn" value={notes} rows={3} onChange={(e) => { setNotes(e.target.value); touch(); }} style={{ fontFamily: 'inherit', fontSize: 'inherit' }} /></div>
          <div className="field"><label htmlFor="cat">{L.ifraCategory}</label><select id="cat" value={cat} onChange={(e) => { setCat(e.target.value); touch(); }}>{IFRA_CATS.map((c) => <option key={c}>{c}</option>)}</select></div></div>
        <details className="section" style={{ padding: 16 }}><summary>{L.scaleTitle}</summary>
          <div className="seg" role="group" style={{ margin: '12px 0' }}>{(['factor', 'total', 'conc'] as const).map((m) => <button key={m} type="button" aria-pressed={sMode === m} onClick={() => setSMode(m)}>{m === 'factor' ? L.scaleFactor : m === 'total' ? L.scaleTotal : L.scaleConc}</button>)}</div>
          <div style={{ display: 'flex', gap: 8 }}><label className="sr" htmlFor="sv">{L.scaleTitle}</label><input id="sv" type="text" inputMode="decimal" value={sVal} onChange={(e) => setSVal(e.target.value)} aria-invalid={!!sErr} style={{ width: 140 }} /><button className="btn" onClick={applyScale}>{L.scaleApply}</button></div>{sErr && <p className="err" role="alert">{sErr}</p>}</details>
        <details className="section" style={{ padding: 16 }}><summary>{L.batchNew}</summary>
          {dirty ? <p className="help">{L.batchSaveFirst}</p> : <><p className="help">{L.batchTargetHelp}</p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><div><label className="sr" htmlFor="bt">{L.batchTarget}</label><input id="bt" type="text" inputMode="decimal" placeholder={`${L.batchTarget} (${fmt(t.totalGrams, decimals)})`} value={bTarget} aria-invalid={!!bErr} onChange={(e) => { setBTarget(e.target.value); setBErr(''); }} style={{ width: 240 }} /><p className="err" role="alert">{bErr}</p></div>
              <button className="btn primary" onClick={makeBatch} aria-busy={bBusy} disabled={!rows.length}>{L.batchCreate}</button></div></>}</details>
        <div className="savebar"><span className="slate" role="status">{dirty ? L.unsavedFormula : ''}</span><button className="btn primary" onClick={save} aria-busy={saving} disabled={!dirty && !saving}>{saving ? L.loading : L.saveFormula}</button></div>
      </div>
      <aside className="fe-side" aria-label={L.notesTitle}>
        <section className="section"><h2>{L.fNotesTitle}</h2>
          {tiers.map(([k, lab], i) => <div key={k} className={`tier${i < 2 ? ` t${i}` : ''}`}><small>{L[lab]}</small>{a.pyramid[k].length ? a.pyramid[k].map((n) => <span key={n.key} className="note" style={{ borderColor: color(n.key), fontSize: `${0.88 + Math.min(n.weight / 10, 1) * 0.3}rem` }}>{n.name}</span>) : <span className="slate" style={{ fontSize: '.86rem' }}>{L.noNotes}</span>}</div>)}
          {a.unplaced.length > 0 && <p className="help">{L.unplaced.replace('{names}', a.unplaced.join(', '))}</p>}</section>
        <section className="section"><h2>{L.influenceTitle}</h2>
          {a.influence.length ? a.influence.map((x) => <div className="meter wide" key={x.key}><span>{x.name}</span><i><b style={{ width: `${x.share * 100}%`, background: color(x.key) }} /></i><em>{Math.round(x.share * 100)}%</em></div>) : <p className="slate">{L.noNotes}</p>}
          {a.projection != null && <div className="meter wide"><span>{L.projectionEst}</span><i><b style={{ width: `${(a.projection / 5) * 100}%` }} /></i><em>{fmt(a.projection, 1)}</em></div>}
          {a.longevityHours != null && <p style={{ margin: '8px 0 0' }}>{L.longevityEst}: <strong>{fmt(a.longevityHours, 1)} {L.hours}</strong></p>}
          {a.missingStrength.length > 0 && <p className="help">{L.noStrength.replace('{names}', a.missingStrength.join(', '))}</p>}<p className="help">{L.influenceNote}</p></section>
        <section className="section"><h2>{L.ifraTitle} {cat}</h2>
          {a.ifra.results.length ? <><p role="status" className={bad ? 'err' : 'help'} style={{ marginTop: 0 }}>{bad ? L.ifraSummaryBad.replace('{n}', String(bad)).replace('{cat}', cat) : L.ifraSummaryOk.replace('{cat}', cat)}</p>
            <table className="mini"><tbody>{a.ifra.results.map((r) => <tr key={r.id}><td>{r.name}</td><td>{fmt(r.actualPct, 3)}%{r.limitPct != null ? ` / ${r.limitPct}%` : ''}</td><td className={`st-${r.status}`}><span aria-hidden="true">{badge[r.status][0]}</span> {badge[r.status][1]}</td></tr>)}</tbody></table></> : <p className="slate">{L.ifraNone}</p>}
          <p className="help">{L.ifraNote}</p></section>
        <section className="section"><h2>{L.allergenTitle}</h2>
          {!refs.length ? <p className="slate">{L.allergenNoRefs} <Link href="/app/atelier">{L.allergenStarter}</Link></p> : a.allergens.declared.length ? <p style={{ margin: 0 }}>{a.allergens.declared.map((d, i) => <span key={d.cas}>{i ? ', ' : ''}<strong>{d.inci}</strong> <span className="slate">({fmt(d.pct, 4)}%)</span></span>)}</p> : <p className="slate">{L.allergenNone}</p>}
          {a.allergens.missing.length > 0 && <p className="help">{L.allergenMissing.replace('{names}', a.allergens.missing.join(', '))}</p>}</section>
        <section className="section"><h2>{L.evalTitle}</h2>
          {evalBy.size ? <>{[...evalBy.entries()].sort((x, y) => y[0] - x[0]).map(([v, list]) => {
            const rated = list.filter((x) => x.intensity != null);
            const avg = rated.length ? rated.reduce((sum, x) => sum + (x.intensity ?? 0), 0) / rated.length : null;
            return <div key={v} style={{ marginBottom: 12 }}>
              <p style={{ margin: 0 }}><strong>{L.version} {v}</strong> <span className="slate">· {L.evalCount.replace('{n}', String(list.length))}{avg != null ? ` · ${L.evalAvg.replace('{n}', fmt(avg, 1))}` : ''}</span></p>
              {list.slice(0, 3).map((x, n) => <p key={n} className="eval-line" style={{ margin: 0 }}><span className="slate">{L.evalAt.replace('{h}', String(Math.round((x.timepoint_min / 60) * 10) / 10))}</span>{x.intensity != null ? <strong>{x.intensity}/5</strong> : null}{x.notes ? <span>{x.notes}</span> : null}</p>)}
            </div>;
          })}<p className="help">{L.evalHelp}</p></> : <p className="slate">{L.evalEmpty}</p>}
        </section>
        <section className="section"><h2>{L.costTitle}</h2>
          <p style={{ margin: 0 }}>{L.costTotal}: <strong>{money(a.cost.total)}</strong>{a.cost.perMl != null && <> , {L.costPerMl}: <strong>{money(a.cost.perMl, 3)}</strong></>}</p>
          {a.cost.missingPrice.length > 0 && <p className="help">{L.missingPrice.replace('{names}', a.cost.missingPrice.join(', '))}</p>}</section>
      </aside>
      {node}
    </div>
  );
}
