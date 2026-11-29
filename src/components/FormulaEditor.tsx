'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line, type MaterialRow } from '@/lib/calc/atelier';
import { scaleFormula, diffItems, type FormulaLine } from '@/lib/calc/formula';
import { ifraMatrix, type IfraLine } from '@/lib/calc/ifra';
import { cumulativeIfra } from '@/lib/calc/constituents';
import type { AllergenRef } from '@/lib/calc/allergens';
import { IFRA_CATS, num } from '@/lib/materials';
import { COLORS } from '@/lib/types';
import { saveVersion, newVersion, setFormulaStatus } from '@/app/actions/atelier';
import { createBatch } from '@/app/actions/batches';
import { useToast } from './useToast';
import MaterialPicker from './MaterialPicker';
import IfraLoadButton from './IfraLoadButton';
interface Row { key: string; material_id: string; grams: string; flag: 'strong' | 'weak' | null }
/** Klein lijntje met de intensiteit per tijdstip, zodat je versies in één oogopslag vergelijkt. */
function Spark({ pts }: { pts: { t: number; i: number }[] }) {
  const maxT = Math.max(24, ...pts.map((p) => p.t));
  const x = (t: number) => 4 + (t / maxT) * 72;
  const y = (i: number) => 20 - (i / 5) * 16;
  return <svg viewBox="0 0 80 24" width="80" height="24" aria-hidden="true" style={{ display: 'block', marginTop: 4 }}>
    <polyline points={pts.map((p) => `${x(p.t)},${y(p.i)}`).join(' ')} fill="none" stroke="var(--blue)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    {pts.map((p, k) => <circle key={k} cx={x(p.t)} cy={y(p.i)} r="1.7" fill="var(--blue)" />)}
  </svg>;
}
export interface EditorProps {
  formula: { id: string; code: string; name: string; status: string }; versions: { id: string; version: number }[]; version: { id: string; version: number; notes: string | null; ifra_category: string };
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[]; materials: MaterialRow[]; refs: AllergenRef[]; stock: Record<string, number>; evals: { version: number; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];
  history: { version: number; items: { material_id: string; grams: number }[] }[]; dropsPerMl: number; weighMode: string; ifraLoaded: boolean;
  constituents: Record<string, { label: string; limits: Record<string, number> }>;
  decimals: number; currency: string; locale: string; L: Record<string, string>;
}
let seq = 0; const nk = () => `n${++seq}`;
export default function FormulaEditor({ formula, versions, version, items, materials, refs, stock, evals, history, dropsPerMl, weighMode, ifraLoaded, constituents, decimals, currency, locale, L }: EditorProps) {
  const router = useRouter(); const { flash, node } = useToast();
  const mats = useMemo(() => resolveMaterials(materials), [materials]); const by = useMemo(() => new Map(mats.map((m) => [m.id, m])), [mats]);
  const [rows, setRows] = useState<Row[]>(() => items.map((i, n) => ({ key: `i${n}`, material_id: i.material_id, grams: String(i.grams), flag: i.flag })));
  const [notes, setNotes] = useState(version.notes ?? ''); const [cat, setCat] = useState(version.ifra_category); const [status, setStatus] = useState(formula.status);
  const [dirty, setDirty] = useState(false); const [saving, setSaving] = useState(false); const [errs, setErrs] = useState<Record<string, string>>({}); const summary = useRef<HTMLDivElement>(null);
  const [sMode, setSMode] = useState<'factor' | 'total' | 'conc'>('factor'); const [sVal, setSVal] = useState(''); const [sErr, setSErr] = useState('');
  const [cmpV, setCmpV] = useState<number | null>(null);
  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB'; const fmt = (n: number, d = 2) => n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = (n: number, d = 2) => { try { return new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(n); } catch { return fmt(n, d); } };
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  const touch = () => setDirty(true);
  const [bTarget, setBTarget] = useState(''); const [bErr, setBErr] = useState(''); const [bBusy, setBBusy] = useState(false);
  /* Denk je in flessen, dan vragen we dat hier meteen: de batchpagina vraagt het niet opnieuw. */
  const [bMode, setBMode] = useState<'g' | 'flessen'>('flessen'); const [bBottles, setBBottles] = useState(''); const [bMl, setBMl] = useState('');
  /* Je denkt in flessen, de weegschaal in grammen: beide mogen, de rest schaalt mee. */
  function targetGrams(): number | null {
    if (bMode === 'g') { const g = num(bTarget); return g != null && g > 0 ? g : null; }
    const n = num(bBottles), ml = num(bMl);
    return n != null && n > 0 && ml != null && ml > 0 ? n * ml * FINISHED_DENSITY : null;
  }
  async function makeBatch() {
    const g = targetGrams(); if (g == null) return setBErr(L.errBatchTarget);
    setBErr(''); setBBusy(true);
    if (dirty && !(await save())) return setBBusy(false);
    /* Koos je flessen, dan gaan aantal en inhoud mee naar de batch. */
    const n = num(bBottles), v = num(bMl);
    const pack = bMode === 'flessen' && n != null && Number.isInteger(n) && n >= 1 && v != null && v > 0 ? { bottles: n, bottle_ml: v } : undefined;
    const r = await createBatch(version.id, g, pack); setBBusy(false);
    if (!r.ok) return setBErr(r.reason === 'empty' ? L.batchCreateFail : r.reason === 'schema' ? L.batchCreateSchema : L.batchCreateDb.replace('{detail}', r.detail ?? ''));
    router.push(`/app/batches/${r.id}`);
  }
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
  async function more() { if (dirty && !(await save())) return; const r = await newVersion(version.id); if (!r.ok) return flash(L.formulaSaveFailed); flash(L.versionCreated.replace('{n}', String(r.version ?? ''))); router.push(`/app/atelier/${formula.id}/edit?v=${r.version}`); }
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
  const targetG = targetGrams();
  const gRatio = targetG != null && t.totalGrams > 0 ? targetG / t.totalGrams : null;
  const scaled = gRatio == null ? [] : lines.filter((l) => l.grams > 0).map((l) => ({ key: l.key, name: l.material.name, grams: l.grams * gRatio, stock: stock[l.material.id] ?? null }));
  const shortCount = scaled.filter((l) => l.stock != null && l.grams > l.stock).length;
  const previewCost = gRatio == null ? null : a.cost.total * gRatio;
  const volumeMl = targetG == null ? null : targetG / FINISHED_DENSITY;
  const evalBy = new Map<number, typeof evals>();
  for (const e of evals) evalBy.set(e.version, [...(evalBy.get(e.version) ?? []), e]);
  /* Alle categorieën in een keer, zodat je ziet welk producttype kan. */
  const matrix = useMemo(() => ifraMatrix(lines.map((l): IfraLine => ({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: l.material.isSolvent, name: l.material.name, limits: l.material.ifra, noStandard: l.material.noStandard })), IFRA_CATS), [rows, by]); // eslint-disable-line react-hooks/exhaustive-deps
  /* Ook de geur gaat mee, zodat je een grondstof op haar geur kan zoeken. */
  const pickOptions = useMemo(() => materials.map((m) => ({ id: m.id, name: m.name, dilutionPct: m.dilution_pct, odor: m.odor_desc, family: m.family })), [materials]);
  const prevVersions = versions.filter((v) => v.version < version.version).sort((x, y) => y.version - x.version);
  const cmpVersion = cmpV ?? prevVersions[0]?.version ?? null;
  const diff = cmpVersion != null
    ? diffItems((history.find((h) => h.version === cmpVersion)?.items ?? []).map((i) => ({ id: i.material_id, grams: i.grams })), rows.map((r) => ({ id: r.material_id, grams: num(r.grams) ?? 0 })))
    : null;
  const changed = diff?.rows.filter((r) => Math.abs(r.delta) > 0.0005 || Math.abs(r.pctB - r.pctA) > 0.01) ?? [];
  const badge: Record<string, [string, string]> = { ok: ['✓', L.ifraOk], warn: ['!', L.ifraWarn], over: ['✕', L.ifraOver], unknown: ['?', L.ifraUnknown], none: ['–', L.ifraNoStandard] };
  const overN = a.ifra.results.filter((r) => r.status === 'over').length;
  const warnN = a.ifra.results.filter((r) => r.status === 'warn').length;
  const unkN = a.ifra.results.filter((r) => r.status === 'unknown').length;
  const bad = overN + warnN;
  const rank: Record<string, number> = { over: 0, warn: 1, unknown: 2, ok: 3, none: 4 };
  const shown = a.ifra.results.slice().sort((x, y) => (rank[x.status] ?? 9) - (rank[y.status] ?? 9));
  const ifraSummary = bad
    ? L.ifraSummaryBad.replace('{n}', String(overN + warnN + unkN)).replace('{cat}', cat)
    : unkN
      ? L.ifraUnknownSummary.replace('{n}', String(unkN)).replace('{cat}', cat)
      : L.ifraSummaryOk.replace('{cat}', cat);
  const cum = useMemo(() => cumulativeIfra(
    rows.filter((r) => r.material_id).map((r) => {
      const m = by.get(r.material_id);
      return { id: r.key, grams: num(r.grams) ?? 0, dilutionPct: m?.dilutionPct ?? 100, isSolvent: m?.isSolvent ?? false, name: m?.name ?? '', composition: m?.allergens ?? null };
    }), constituents, cat,
  ), [rows, by, cat, constituents]);
  const errList = Object.entries(errs);
  return (
    <div className="fe">
      <div className="fe-main">
        <div className="head"><div><p className="slate" style={{ margin: 0 }}><Link href="/app/atelier">{L.atTitle}</Link> / <Link href={`/app/atelier/${formula.id}`}>{L.factsTitle}</Link></p><h1>{formula.name} <span className="tag">{formula.code}</span></h1></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="sr" htmlFor="st">{L.stDraft}</label><select id="st" value={status} style={{ width: 'auto' }} onChange={async (e) => { setStatus(e.target.value); const r = await setFormulaStatus(formula.id, e.target.value); if (!r.ok) flash(L.errSave); }}><option value="draft">{L.stDraft}</option><option value="testing">{L.stTesting}</option><option value="approved">{L.stApproved}</option><option value="archived">{L.stArchived}</option></select>
            <label className="sr" htmlFor="ver">{L.version}</label><select id="ver" value={version.version} disabled={dirty} title={dirty ? L.unsavedFormula : undefined} style={{ width: 'auto' }} onChange={(e) => router.push(`/app/atelier/${formula.id}/edit?v=${e.target.value}`)}>{versions.map((v) => <option key={v.id} value={v.version}>{L.version} {v.version}</option>)}</select>
            <button className="btn" onClick={more}>{L.newVersion}</button>
            <a className="btn primary" href="#make-batch">{L.batchNew}</a></div></div>
        {errList.length > 0 && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{L.summaryTitle}</strong><ul>{errList.map(([k, m]) => <li key={k}><a href={`#g-${k}`}>{m}</a></li>)}</ul></div>}
        <div className="stats" role="group" aria-label={L.totalGrams}>
          <div><b>{fmt(t.totalGrams, decimals)} g</b><span className="slate">{L.totalGrams}</span></div><div><b>{fmt(t.concentratePct, 1)}%</b><span className="slate">{L.concentrate}</span></div><div><b>{money(a.cost.total)}</b><span className="slate">{L.costTitle}</span></div></div>
        {tracked.length > 0 && <p className={shorts.length ? 'err' : 'help'} role="status">{shorts.length ? L.stockMissing.replace('{n}', String(shorts.length)) : L.stockOk}</p>}
        {rows.length ? (
          <div className="list tbl"><table>
            <thead><tr><th scope="col">{L.colMaterial}</th><th scope="col">{L.colGrams}</th><th scope="col" className="hide-sm">{L.colPure}</th><th scope="col" className="hide-sm">{L.colStock}</th><th scope="col"><span className="sr">{L.removeLine}</span></th></tr></thead>
            <tbody>{rows.map((r) => { const m = by.get(r.material_id); const pure = t.perLine.find((p) => p.id === r.key)?.purePct; return (
              <tr key={r.key}>
                <td><label className="sr" htmlFor={`m-${r.key}`}>{L.colMaterial}</label><MaterialPicker id={`m-${r.key}`} value={r.material_id} options={pickOptions} onChange={(id) => setRow(r.key, { material_id: id })} placeholder={L.pickMaterial} empty={L.matNoResults.replace('{q}', '…')} nameLabel={L.pickByName} scentLabel={L.pickByScent} />{m && m.dilutionPct < 100 && <small>{m.dilutionPct}%</small>}</td>
                <td><label className="sr" htmlFor={`g-${r.key}`}>{L.colGrams}</label><input id={`g-${r.key}`} type="text" inputMode="decimal" value={r.grams} style={{ width: 110 }} aria-invalid={!!errs[r.key] && !!r.material_id} onChange={(e) => { setRow(r.key, { grams: e.target.value }); if (errs[r.key]) setErrs((x) => { const n = { ...x }; delete n[r.key]; return n; }); }} onBlur={() => { const mm = rowErr(r); setErrs((x) => { const n = { ...x }; if (mm && r.material_id) n[r.key] = mm; else delete n[r.key]; return n; }); }} />{weighMode === 'drops' && m && (num(r.grams) ?? 0) > 0 && <small className="slate" style={{ display: 'block', marginTop: 2 }}>≈ {Math.round(((num(r.grams) ?? 0) / (m.density ?? 1)) * dropsPerMl)} {L.dropsUnit}</small>}{errs[r.key] && r.material_id && <p className="err">{errs[r.key]}</p>}</td>
                <td className="hide-sm">{pure != null && m && !m.isSolvent ? `${fmt(pure, 3)}%` : <span className="slate">-</span>}</td>
                <td className="hide-sm">{!m ? null : stock[m.id] == null ? <span className="slate">{L.stockNotTracked}</span> : (num(r.grams) ?? 0) > stock[m.id] ? <span className="stock-short">{fmt(stock[m.id], decimals)} g<small style={{ display: 'block' }}>{L.stockShort.replace('{n}', fmt((num(r.grams) ?? 0) - stock[m.id], decimals))}</small></span> : `${fmt(stock[m.id], decimals)} g`}</td>
                <td className="acts"><button className="btn sm bad" onClick={() => { setRows((rs) => rs.filter((x) => x.key !== r.key)); touch(); }} aria-label={`${L.removeLine}: ${m?.name ?? ''}`}>{L.del}</button></td></tr>); })}</tbody></table></div>
        ) : <div className="empty"><p>{L.emptyFormula}</p></div>}
        <div style={{ display: 'flex', gap: 8, margin: '12px 0 24px' }}><button className="btn" onClick={() => addRow()}>{L.addLine}</button><button className="btn" onClick={() => addRow(true)}>{L.addSolvent}</button></div>
        {prevVersions.length > 0 && (
          <details className="section" style={{ padding: 16 }}>
            <summary>{L.diffTitle}</summary>
            <div className="toolbar" style={{ marginTop: 12 }}>
              <label className="sr" htmlFor="cmp">{L.diffPick}</label>
              <select id="cmp" value={cmpVersion ?? ''} onChange={(e) => setCmpV(Number(e.target.value))} style={{ width: 'auto' }}>
                {prevVersions.map((v) => <option key={v.id} value={v.version}>{L.version} {v.version}</option>)}
              </select>
            </div>
            {diff && changed.length ? (
              <table className="mini">
                <thead><tr><th>{L.colMaterial}</th><th>{L.version} {cmpVersion}</th><th>{L.version} {version.version}</th><th>{L.diffDelta}</th></tr></thead>
                <tbody>{changed.map((d) => <tr key={d.id}>
                  <td>{by.get(d.id)?.name ?? '—'}</td>
                  <td>{fmt(d.gramsA, decimals)} g <span className="slate">({fmt(d.pctA, 1)}%)</span></td>
                  <td>{fmt(d.gramsB, decimals)} g <span className="slate">({fmt(d.pctB, 1)}%)</span></td>
                  <td className={d.delta > 0 ? 'st-warn' : 'st-ok'}>{d.delta > 0 ? '+' : ''}{fmt(d.delta, decimals)} g</td>
                </tr>)}</tbody>
                <tfoot><tr><td>{L.diffTotal}</td><td>{fmt(diff.totalA, decimals)} g</td><td>{fmt(diff.totalB, decimals)} g</td><td className={diff.totalB - diff.totalA > 0 ? 'st-warn' : 'st-ok'}>{diff.totalB - diff.totalA > 0 ? '+' : ''}{fmt(diff.totalB - diff.totalA, decimals)} g</td></tr></tfoot>
              </table>
            ) : <p className="slate" style={{ margin: '8px 0 0' }}>{L.diffNone}</p>}
            <p className="help">{L.diffHelp}</p>
          </details>
        )}
        <div className="field"><label htmlFor="vn">{L.vNotes}</label><textarea id="vn" value={notes} rows={3} onChange={(e) => { setNotes(e.target.value); touch(); }} style={{ fontFamily: 'inherit', fontSize: 'inherit' }} /></div>
        <details className="section" style={{ padding: 16 }}><summary>{L.scaleTitle}</summary>
          <div className="seg" role="group" style={{ margin: '12px 0' }}>{(['factor', 'total', 'conc'] as const).map((m) => <button key={m} type="button" aria-pressed={sMode === m} onClick={() => setSMode(m)}>{m === 'factor' ? L.scaleFactor : m === 'total' ? L.scaleTotal : L.scaleConc}</button>)}</div>
          <div style={{ display: 'flex', gap: 8 }}><label className="sr" htmlFor="sv">{L.scaleTitle}</label><input id="sv" type="text" inputMode="decimal" value={sVal} onChange={(e) => setSVal(e.target.value)} aria-invalid={!!sErr} style={{ width: 140 }} /><button className="btn" onClick={applyScale}>{L.scaleApply}</button></div>{sErr && <p className="err" role="alert">{sErr}</p>}</details>
        <section className="section composer" id="make-batch" aria-labelledby="mb">
          <div className="composer-head"><div><h2 id="mb">{L.batchNew}</h2><p className="help">{L.composerHelp}</p></div><span className="pill">{targetG != null ? `${fmt(targetG, 0)} g` : '—'}</span></div>
          <div className="seg" role="group" aria-label={L.batchNew} style={{ margin: '12px 0', display: 'inline-flex' }}>
            <button type="button" aria-pressed={bMode === 'g'} onClick={() => setBMode('g')}>{L.modeG}</button>
            <button type="button" aria-pressed={bMode === 'flessen'} onClick={() => setBMode('flessen')}>{L.modeBottles}</button>
          </div>
          {bMode === 'g' ? (
            <div className="target-row">
              <div className="field" style={{ margin: 0 }}><label htmlFor="bt">{L.batchTarget}</label><input id="bt" type="text" inputMode="decimal" placeholder={fmt(t.totalGrams, decimals)} value={bTarget} aria-invalid={!!bErr} onChange={(e) => { setBTarget(e.target.value); setBErr(''); }} /></div>
              <div className="chips">{[10, 30, 50, 100].map((g) => <button key={g} type="button" className="chip" aria-pressed={num(bTarget) === g} onClick={() => { setBTarget(String(g)); setBErr(''); }}>{g} g</button>)}</div>
            </div>
          ) : (
            <div className="target-row">
              <div className="field" style={{ margin: 0 }}><label htmlFor="rb">{L.bottles}</label><input id="rb" type="text" inputMode="numeric" placeholder="30" value={bBottles} onChange={(e) => { setBBottles(e.target.value); setBErr(''); }} /></div>
              <div className="field" style={{ margin: 0 }}><label htmlFor="rm">{L.bottleMl}</label><input id="rm" type="text" inputMode="decimal" placeholder="50" value={bMl} onChange={(e) => { setBMl(e.target.value); setBErr(''); }} /></div>
              <div className="chips" style={{ alignSelf: 'center' }}>{([['6', '50'], ['12', '30'], ['4', '100'], ['24', '30']] as const).map(([n, m]) => <button key={`${n}x${m}`} type="button" className="chip" aria-pressed={bBottles === n && bMl === m} onClick={() => { setBBottles(n); setBMl(m); setBErr(''); }}>{n} × {m} ml</button>)}</div>
              {volumeMl != null && <p className="help" style={{ margin: '0 0 10px' }}>{L.volume.replace('{n}', fmt(volumeMl, 0))}</p>}
              <p className="help" style={{ flexBasis: '100%', margin: '0 0 10px' }}>{L.composerPack}</p>
            </div>
          )}
          {bErr && <p className="err" role="alert">{bErr}</p>}
          {scaled.length > 0 && (
            <div className="preview">
              <p className="slate" style={{ margin: '12px 0 6px' }}>{L.previewTitle}</p>
              <table><thead><tr><th>{L.colMaterial}</th><th>{L.previewG}</th><th>{L.previewStock}</th></tr></thead>
                <tbody>{scaled.slice(0, 6).map((p) => (
                  <tr key={p.key}><td>{p.name}</td><td>{fmt(p.grams, decimals)}</td><td>{p.stock == null ? <span className="slate">—</span> : p.grams > p.stock ? <span className="stock-short">{fmt(p.stock, decimals)}</span> : `${fmt(p.stock, 0)} g`}</td></tr>
                ))}{scaled.length > 6 && <tr><td className="slate" colSpan={3}>+{scaled.length - 6}</td></tr>}</tbody></table>
            </div>
          )}
          <div className="composer-foot">
            <div className="sum">
              {shortCount > 0 && <span className="err">{L.previewShort.replace('{n}', String(shortCount))}</span>}
              {previewCost != null && <span>{L.previewCost.replace('{amount}', money(previewCost))}</span>}
            </div>
            <button className="btn primary" onClick={makeBatch} aria-busy={bBusy} disabled={!rows.length || targetG == null || bBusy}>{dirty ? L.saveAndMake : L.batchCreate}</button>
          </div>
        </section>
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
        <section className="section ifra-card">
          <div className="ifra-head"><h2>{L.ifraTitle}</h2>
            {a.ifra.results.length > 0 && <span className={`pill ${overN ? 'bad' : unkN ? 'warn' : 'ok'}`}>{overN ? `${overN} ${L.ifraOver.toLowerCase()}` : unkN ? `${unkN} ?` : '✓'}</span>}</div>
          <div className="field" style={{ margin: '2px 0 10px' }}><label htmlFor="cat">{L.ifraCategory}</label><select id="cat" value={cat} onChange={(e) => { setCat(e.target.value); touch(); }}>{IFRA_CATS.map((c) => <option key={c}>{c}</option>)}</select><small className="slate">{L.ifraCatHint}</small></div>
          {!ifraLoaded && <div className="ifra-banner"><p>{L.ifraNotLoaded}</p><IfraLoadButton L={L} /></div>}
          {a.ifra.results.length ? <>
            <p role="status" className={`ifra-sum${bad ? ' bad' : ''}`}>{ifraSummary}</p>
            <ul className="ifra-list">{shown.slice(0, 3).map((r) => (
              <li key={r.id} className={`st-${r.status}`}>
                <span className="nm">{r.name}</span>
                <span className="pc">{fmt(r.actualPct, 3)}%{r.limitPct != null && <small> / {r.limitPct}%</small>}</span>
                <span className="tag">{badge[r.status][1]}</span>
              </li>))}</ul>
            {shown.length > 3 && <details className="sub"><summary>{L.ifraAll.replace('{n}', String(shown.length))}</summary>
              <ul className="ifra-list">{shown.map((r) => (
                <li key={r.id} className={`st-${r.status}`}>
                  <span className="nm">{r.name}</span>
                  <span className="pc">{fmt(r.actualPct, 3)}%{r.limitPct != null && <small> / {r.limitPct}%</small>}</span>
                  <span className="tag">{badge[r.status][1]}</span>
                </li>))}</ul>
            </details>}
          </> : <p className="slate">{L.ifraNone}</p>}
          <details className="sub"><summary>{L.matrixTitle}</summary>
            <p className="help" style={{ marginTop: 8 }}>{L.matrixHelp}</p>
            <div className="cat-grid">{matrix.map((mx) => (
              <button key={mx.category} type="button" className={`cat ${mx.worst}`} aria-pressed={cat === mx.category} title={`${L.ifraTitle} ${mx.category}`} onClick={() => { setCat(mx.category); touch(); }}>
                <b>{mx.category}</b>
                <small>{mx.over ? `${mx.over} ✕` : mx.warn ? `${mx.warn} !` : mx.unknown ? `${mx.unknown} ?` : '✓'}</small>
              </button>))}</div>
          </details>
          {cum.rows.length > 0 && <details className="sub" open={cum.worst === 'over'}>
            <summary>{L.cumTitle}</summary>
            <p className="help" style={{ marginTop: 8 }}>{L.cumHelp}</p>
            <ul className="ifra-list">{cum.rows.map((r) => (
              <li key={r.cas} className={`st-${r.status}`}>
                <span className="nm">{r.label}<small>{r.from.map((f, i) => `${i ? ' + ' : ' '}${f.name} ${fmt(f.pct, 3)}%`).join('')}</small></span>
                <span className="pc">{fmt(r.pct, 3)}%<small> / {r.limitPct}%</small></span>
                <span className="tag">{badge[r.status][1]}</span>
              </li>))}</ul>
            {cum.groups.length > 0 && <ul className="ifra-list">{cum.groups.map((g) => (
              <li key={g.label} className={`st-${g.status} group`}>
                <span className="nm">{g.label}<small> {L.cumGroup}</small></span>
                <span className="pc">{fmt(g.pct, 3)}%<small> / {g.limitPct}%</small></span>
                <span className="tag">{badge[g.status][1]}</span>
              </li>))}</ul>}
            {cum.unchecked > 0 && <p className="help">{L.cumUnchecked.replace('{n}', String(cum.unchecked))}</p>}
          </details>}
          <p className="help">{L.ifraNote}</p>
        </section>
        <section className="section"><h2>{L.allergenTitle}</h2>
          {!refs.length ? <p className="slate">{L.allergenNoRefs} <Link href="/app/materials#bibliotheken">{L.allergenStarter}</Link></p> : a.allergens.declared.length ? <p style={{ margin: 0 }}>{a.allergens.declared.map((d, i) => <span key={d.cas}>{i ? ', ' : ''}<strong>{d.inci}</strong> <span className="slate">({fmt(d.pct, 4)}%)</span></span>)}</p> : <p className="slate">{L.allergenNone}</p>}
          {a.allergens.missing.length > 0 && <p className="help">{L.allergenMissing.replace('{names}', a.allergens.missing.join(', '))}</p>}</section>
        <section className="section"><h2>{L.evalTitle}</h2>
          {evalBy.size ? <>{[...evalBy.entries()].sort((x, y) => y[0] - x[0]).map(([v, list]) => {
            const rated = list.filter((x) => x.intensity != null);
            const avg = rated.length ? rated.reduce((sum, x) => sum + (x.intensity ?? 0), 0) / rated.length : null;
            return <div key={v} style={{ marginBottom: 12 }}>
              <p style={{ margin: 0 }}><strong>{L.version} {v}</strong> <span className="slate">· {L.evalCount.replace('{n}', String(list.length))}{avg != null ? ` · ${L.evalAvg.replace('{n}', fmt(avg, 1))}` : ''}</span></p>
              {rated.length >= 2 && <Spark pts={rated.slice().sort((x, y) => x.timepoint_min - y.timepoint_min).map((x) => ({ t: x.timepoint_min / 60, i: x.intensity ?? 0 }))} />}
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
