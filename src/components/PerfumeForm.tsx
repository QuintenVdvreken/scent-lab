'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { savePerfume, type PerfumeState } from '@/app/actions/perfumes';
import { profileFromDb, type DbPerfume } from '@/lib/calc/profile';
import { COLORS, type PerfumeRow } from '@/lib/types';
const API = 'https://mcp.10ml.com/api/v1/perfumes';
export default function PerfumeForm({ L, axes, initial, defaultColor }: { L: Record<string, string>; axes: string[]; initial: PerfumeRow | null; defaultColor: string }) {
  const [state, action, pending] = useActionState<PerfumeState, FormData>(savePerfume, {});
  const [name, setName] = useState(initial?.name ?? ''); const [house, setHouse] = useState(initial?.house ?? '');
  const [tester, setTester] = useState(initial?.is_tester ?? false); const [color, setColor] = useState(initial?.color ?? defaultColor);
  const [prof, setProf] = useState<number[]>(initial?.profile ?? [2, 2, 2, 2, 2, 2]); const [proj, setProj] = useState(initial?.projection ?? 3); const [lon, setLon] = useState(initial?.longevity ?? 3);
  const [pyr, setPyr] = useState({ top: initial?.pyramid?.top.join(', ') ?? '', heart: initial?.pyramid?.heart.join(', ') ?? '', base: initial?.pyramid?.base.join(', ') ?? '' });
  const [src, setSrc] = useState(initial?.pyramid_src ?? '');
  const [errs, setErrs] = useState<{ name?: string; house?: string }>({}); const [dirty, setDirty] = useState(false); const [leave, setLeave] = useState(false);
  const [dbq, setDbq] = useState(''); const [dbRes, setDbRes] = useState<{ id: string; name: string; house: string }[]>([]); const [dbMsg, setDbMsg] = useState('');
  const summary = useRef<HTMLDivElement>(null);
  const e = { ...errs, ...state.errors };
  useEffect(() => { if (!dirty) return; const h = (ev: BeforeUnloadEvent) => { ev.preventDefault(); }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);
  useEffect(() => { if (state.errors || state.error) summary.current?.focus(); }, [state]);
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };
  const check = (k: 'name' | 'house', v: string) => setErrs((x) => ({ ...x, [k]: v.trim() ? undefined : k === 'name' ? L.errName : L.errHouse }));
  const submit = (ev: React.FormEvent<HTMLFormElement>) => {
    const n = { name: name.trim() ? undefined : L.errName, house: house.trim() ? undefined : L.errHouse }; setErrs(n);
    if (n.name || n.house) { ev.preventDefault(); setTimeout(() => summary.current?.focus(), 0); } else setDirty(false);
  };
  async function search() {
    const q = dbq.trim(); if (!q) return; setDbMsg('...'); setDbRes([]);
    try { const d = await (await fetch(`${API}?q=${encodeURIComponent(q)}&limit=6`)).json() as { results?: { id: string; name: string; house: string }[] }; setDbRes(d.results ?? []); setDbMsg(d.results?.length ? '' : L.dbNone); } catch { setDbMsg(L.dbError); }
  }
  async function pick(id: string) {
    try {
      const p = (await (await fetch(`${API}/${encodeURIComponent(id)}?format=detailed`)).json() as { perfume?: DbPerfume & { name: string; house: string } }).perfume; if (!p) throw new Error('x');
      setName(p.name); setHouse(p.house); setErrs({}); const v = profileFromDb(p); if (v.some((x) => x > 0)) setProf(v);
      if (p.projection && p.projection >= 1 && p.projection <= 5) setProj(Math.round(p.projection)); if (p.longevity && p.longevity >= 1 && p.longevity <= 5) setLon(Math.round(p.longevity));
      if (p.pyramid) { setPyr({ top: (p.pyramid.top ?? []).join(', '), heart: (p.pyramid.heart ?? []).join(', '), base: (p.pyramid.base ?? []).join(', ') }); setSrc('db'); }
      setDbRes([]); setDbMsg(L.dbFilled); setDirty(true);
    } catch { setDbMsg(L.dbError); }
  }
  const list = (['name', 'house'] as const).filter((k) => e[k]);
  return (
    <form action={action} onSubmit={submit} noValidate className="form">
      {(list.length > 0 || state.error) && <div ref={summary} tabIndex={-1} className="summary" role="alert"><strong>{state.error ?? L.summaryTitle}</strong>{list.length > 0 && <ul>{list.map((k) => <li key={k}><a href={`#f-${k}`}>{e[k]}</a></li>)}</ul>}</div>}
      <input type="hidden" name="id" value={initial?.id ?? ''} /><input type="hidden" name="pyramid_src" value={src} />
      <div className="field"><label htmlFor="dbq">{L.dbSearch}</label><div style={{ display: 'flex', gap: 8 }}><input id="dbq" type="text" value={dbq} onChange={(x) => setDbq(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); void search(); } }} autoComplete="off" /><button type="button" className="btn" onClick={search}>{L.dbBtn}</button></div>
        <div role="status">{dbMsg && <p className="help">{dbMsg}</p>}{dbRes.map((r) => <button type="button" key={r.id} className="pf" style={{ '--c': 'var(--amber)' } as React.CSSProperties} onClick={() => pick(r.id)}>{r.name} ({r.house})</button>)}</div></div>
      <div className="two">
        <div className="field"><label htmlFor="f-name">{L.fName}</label><input id="f-name" name="name" type="text" value={name} autoComplete="off" aria-invalid={!!e.name} aria-describedby="f-name-e" onChange={(x) => { touch(setName)(x.target.value); if (errs.name && x.target.value.trim()) setErrs((v) => ({ ...v, name: undefined })); }} onBlur={(x) => check('name', x.target.value)} /><p className="err" id="f-name-e">{e.name}</p></div>
        <div className="field"><label htmlFor="f-house">{L.fHouse}</label><input id="f-house" name="house" type="text" value={house} autoComplete="off" aria-invalid={!!e.house} aria-describedby="f-house-h f-house-e" onChange={(x) => { touch(setHouse)(x.target.value); if (errs.house && x.target.value.trim()) setErrs((v) => ({ ...v, house: undefined })); }} onBlur={(x) => check('house', x.target.value)} /><p className="help" id="f-house-h">{L.fHouseHelp}</p><p className="err" id="f-house-e">{e.house}</p></div>
      </div>
      <div className="check"><input id="tester" name="is_tester" type="checkbox" checked={tester} onChange={(x) => touch(setTester)(x.target.checked)} /><label htmlFor="tester">{L.fTester}</label></div>
      <fieldset className="swatches-set" style={{ border: 0, padding: 0 }}><legend className="lbl" style={{ padding: 0 }}>{L.fColor}</legend><div className="swatches">{COLORS.map((c) => <label key={c}><input type="radio" name="color" value={c} checked={color === c} onChange={() => touch(setColor)(c)} /><span style={{ '--c': c } as React.CSSProperties} /><span className="sr">{c}</span></label>)}</div></fieldset>
      <fieldset><legend>{L.fProfile}</legend><p className="help" style={{ marginTop: 0 }}>{L.fProfileHelp}</p>
        {axes.map((a, i) => <div className="sl" key={a}><label htmlFor={`p${i}`}>{a[0].toUpperCase() + a.slice(1)}</label><input id={`p${i}`} name={`p${i}`} type="range" min={0} max={5} value={prof[i]} onChange={(x) => touch(setProf)(prof.map((v, j) => (j === i ? +x.target.value : v)))} /><output>{prof[i]}</output></div>)}
        <div className="sl"><label htmlFor="projection">{L.fProjection}</label><input id="projection" name="projection" type="range" min={1} max={5} value={proj} onChange={(x) => touch(setProj)(+x.target.value)} /><output>{proj}</output></div>
        <div className="sl"><label htmlFor="longevity">{L.fLongevity}</label><input id="longevity" name="longevity" type="range" min={1} max={5} value={lon} onChange={(x) => touch(setLon)(+x.target.value)} /><output>{lon}</output></div></fieldset>
      <fieldset><legend>{L.fNotes}</legend><p className="help" style={{ marginTop: 0 }}>{L.fNotesHelp}</p>
        {(['top', 'heart', 'base'] as const).map((k) => <div className="field" key={k} style={{ marginBottom: 12 }}><label htmlFor={`n-${k}`}>{L[k === 'top' ? 'fTop' : k === 'heart' ? 'fHeart' : 'fBase']}</label><input id={`n-${k}`} name={k} type="text" value={pyr[k]} autoComplete="off" onChange={(x) => { touch(setPyr)({ ...pyr, [k]: x.target.value }); if (!src) setSrc('user'); }} /></div>)}</fieldset>
      {dirty && !leave && <p className="help" role="status">{L.unsaved}</p>}
      {leave && <div className="summary" role="alertdialog" aria-label={L.unsaved}><strong>{L.unsaved}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Link className="btn bad sm" href="/app/collection">{L.discard}</Link><button type="button" className="btn sm" onClick={() => setLeave(false)}>{L.keepEditing}</button></div></div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" aria-busy={pending}>{pending ? L.loading : L.savePerfume}</button>{dirty ? <button type="button" className="btn" onClick={() => setLeave(true)}>{L.cancel}</button> : <Link className="btn" href="/app/collection">{L.cancel}</Link>}</div>
    </form>
  );
}
