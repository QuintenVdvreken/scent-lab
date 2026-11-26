'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { blendMix, type Perfume } from '@/lib/calc/blend';
import { Beaker, BottleSvg } from './Beaker';
import { useToast } from './useToast';
import { saveMix, deleteMix, patchPerfume, type PerfumePatch } from '@/app/actions/perfumes';
import type { JarvisAction } from '@/lib/jarvis';
import type { PerfumeRow } from '@/lib/types';
const MAX = 12;
type Mix = Record<string, number>;
interface Msg { r: 'u' | 'a'; t: string; err?: boolean; acts?: string[]; undo?: () => Promise<void> | void; rev?: boolean }
const asPerfume = (p: PerfumeRow): Perfume => ({ id: p.id, name: p.name, house: p.house, color: p.color, profile: p.profile, projection: p.projection, longevity: p.longevity, pyramid: p.pyramid });
export default function MixLab({ perfumes, initialMix, initialMsgs, aiEnabled, L, axes }: { perfumes: PerfumeRow[]; initialMix: Mix; initialMsgs: { r: 'u' | 'a'; t: string }[]; aiEnabled: boolean; L: Record<string, string>; axes: string[] }) {
  const router = useRouter(); const { flash, node } = useToast();
  const [mix, setMix] = useState<Mix>(initialMix);
  const [past, setPast] = useState<{ mix: Mix; label: string }[]>([]);
  const [future, setFuture] = useState<{ mix: Mix; label: string }[]>([]);
  const last = useRef({ label: '', t: 0 });
  const [tab, setTab] = useState<'main' | 'test'>('main'); const [q, setQ] = useState(''); const [focus, setFocus] = useState<string | null>(null);
  const [pulse, setPulse] = useState(0); const [mixName, setMixName] = useState(''); const [saving, startSave] = useTransition();
  const [msgs, setMsgs] = useState<Msg[]>(initialMsgs); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(false); const [input, setInput] = useState('');
  const beakerRef = useRef<HTMLDivElement>(null); const chatRef = useRef<HTMLDivElement>(null); const lastDrag = useRef(0);
  const total = Object.values(mix).reduce((a, b) => a + b, 0);

  function commit(label: string, next: Mix, coalesce = false) {
    const now = Date.now();
    if (!(coalesce && last.current.label === label && now - last.current.t < 1500)) setPast((p) => [...p.slice(-49), { mix, label }]);
    last.current = { label, t: now }; setFuture([]); setMix(next);
  }
  const undo = () => { const h = past[past.length - 1]; if (!h) return; setPast(past.slice(0, -1)); setFuture([...future, { mix, label: h.label }]); setMix(h.mix); };
  const redo = () => { const h = future[future.length - 1]; if (!h) return; setFuture(future.slice(0, -1)); setPast([...past, { mix, label: h.label }]); setMix(h.mix); };
  const add = (id: string) => { if (total >= MAX) return flash(L.beakerFull); commit('sprays', { ...mix, [id]: (mix[id] ?? 0) + 1 }, true); setPulse((p) => p + 1); };
  const sub = (id: string) => { const n = mix[id] ?? 0; if (!n) return; const m = { ...mix }; if (n > 1) m[id] = n - 1; else delete m[id]; commit('sprays', m, true); };
  const addRef = useRef(add); addRef.current = add;

  // Concept bewaren zodat een refresh je mix niet kwijtraakt
  useEffect(() => { if (Object.keys(initialMix).length) return; try { const d = JSON.parse(localStorage.getItem('geurlab.draft') ?? '{}') as Mix; const ok = Object.fromEntries(Object.entries(d).filter(([k, n]) => perfumes.some((p) => p.id === k) && n > 0)); if (Object.keys(ok).length) setMix(ok); } catch { /* geen concept */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem('geurlab.draft', JSON.stringify(mix)); } catch { /* vol of geblokkeerd */ } }, [mix]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); e.shiftKey ? redo() : undo(); } }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); });
  useEffect(() => { const c = chatRef.current; if (c) c.scrollTop = c.scrollHeight; }, [msgs, busy, open]);

  // Slepen: pak een flesje en laat het boven de beaker los
  useEffect(() => {
    let dr: { id: string; x: number; y: number; g?: HTMLElement; el: HTMLElement } | null = null;
    const over = (e: PointerEvent) => { const r = beakerRef.current?.getBoundingClientRect(); return !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    const down = (e: PointerEvent) => { const el = (e.target as HTMLElement).closest<HTMLElement>('.bt[data-pid]'); if (el && e.button <= 0) dr = { id: el.dataset.pid!, x: e.clientX, y: e.clientY, el }; };
    const move = (e: PointerEvent) => {
      if (!dr) return;
      if (!dr.g) { if (Math.hypot(e.clientX - dr.x, e.clientY - dr.y) < 10) return; const g = dr.el.cloneNode(true) as HTMLElement; g.className = 'ghost'; g.removeAttribute('data-pid'); document.body.appendChild(g); dr.g = g; dr.el.style.opacity = '.3'; }
      dr.g.style.transform = `translate(${e.clientX - 46}px,${e.clientY - 80}px) rotate(${over(e) ? -35 : 0}deg)`; beakerRef.current?.classList.toggle('hot', over(e));
    };
    const up = (e: PointerEvent) => { if (!dr) return; const d = dr; dr = null; if (!d.g) return; d.g.remove(); d.el.style.opacity = ''; beakerRef.current?.classList.remove('hot'); lastDrag.current = Date.now(); if (over(e)) addRef.current(d.id); };
    document.addEventListener('pointerdown', down); document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); };
  }, []);

  const blend = useMemo(() => blendMix(perfumes.map((p) => ({ perfume: asPerfume(p), sprays: mix[p.id] ?? 0 }))), [perfumes, mix]);
  const lead = blend && [...blend.lines].sort((a, b) => b.dominance - a.dominance)[0];
  const f = focus && blend?.lines.some((l) => l.perfume.id === focus) ? focus : null;
  const shown = perfumes.filter((p) => p.is_tester === (tab === 'test') && (!q || `${p.name} ${p.house}`.toLowerCase().includes(q.toLowerCase())));
  const items = (m: Mix) => Object.entries(m).filter(([, n]) => n > 0).map(([perfume_id, sprays]) => ({ perfume_id, sprays }));
  const nameFor = (m: Mix) => Object.keys(m).map((id) => perfumes.find((p) => p.id === id)?.name).filter(Boolean).join(' × ');

  const onSave = () => startSave(async () => {
    const name = mixName.trim() || nameFor(mix); const r = await saveMix(name, items(mix), blend ? axes[blend.topAxes[0]] : undefined);
    if ('error' in r) return flash(L.saveFailed);
    setMixName(''); flash(L.mixSaved.replace('{name}', name), { label: L.undoAction, run: () => { void deleteMix(r.id); } });
  });

  async function ask(text: string) {
    text = text.trim(); if (!text || busy) return;
    setOpen(true); setInput(''); setMsgs((m) => [...m, { r: 'u', t: text }]); setBusy(true);
    try {
      const res = await fetch('/api/jarvis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, mix, history: msgs.slice(-8).map((m) => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t })) }) });
      if (res.status === 429) throw new Error(L.jarvisLimit); if (res.status === 403) throw new Error(L.jarvisOff); if (!res.ok) throw new Error(L.jarvisError);
      const data = (await res.json()) as { say: string; actions: JarvisAction[] };
      const acts: string[] = [], undos: (() => Promise<unknown> | void)[] = []; let next = mix, mixed = false;
      for (const a of data.actions) {
        if (a.t === 'mix') { next = a.mix; mixed = true; acts.push(L.actMix); }
        else if (a.t === 'clear') { next = {}; mixed = true; acts.push(L.actClear); }
        else if (a.t === 'save') { const r = await saveMix(a.name || nameFor(next), items(next)); if (!('error' in r)) { acts.push(L.actSave); undos.push(() => deleteMix(r.id)); } }
        else if (a.t === 'edit') { const r = await patchPerfume(a.id, a.patch as PerfumePatch); if (r.ok && r.before) { acts.push(L.actEdit.replace('{name}', perfumes.find((p) => p.id === a.id)?.name ?? '')); undos.push(() => patchPerfume(a.id, r.before!)); } }
      }
      if (mixed) { const before = mix; commit('JARVIS', next); undos.push(() => setMix(before)); setPulse((p) => p + 1); }
      if (acts.length) router.refresh();
      setMsgs((m) => [...m, { r: 'a', t: data.say, acts, undo: acts.length ? async () => { for (const u of undos.reverse()) await u(); router.refresh(); } : undefined }]);
    } catch (e) { setMsgs((m) => [...m, { r: 'a', t: e instanceof Error ? e.message : L.jarvisError, err: true }]); }
    setBusy(false);
  }

  if (!perfumes.length) return <div className="empty"><p>{L.emptyShelf}</p><Link className="btn primary" href="/app/collection/edit/new">{L.addPerfume}</Link></div>;
  const chips = total ? [L.chip3, L.chip4, L.chip5] : [L.chip1, L.chip2];
  return (
    <>
      <div className="bench">
        <div className="head" style={{ marginBottom: 8 }}>
          <div className="seg" role="group"><button aria-pressed={tab === 'main'} onClick={() => setTab('main')}>{L.tabCollection}</button><button aria-pressed={tab === 'test'} onClick={() => setTab('test')}>{L.tabTesters}</button></div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><label className="sr" htmlFor="q">{L.searchPerfume}</label><input id="q" type="text" placeholder={L.searchPerfume} value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 220 }} /><Link className="btn sm" href="/app/collection/edit/new">{L.addPerfume}</Link></div>
        </div>
        <div className="rack" role="group" aria-label={L.tabCollection}>
          {shown.length ? shown.map((p) => (
            <button key={p.id} data-pid={p.id} className={`bt${mix[p.id] ? ' on' : ''}`} style={{ '--c': p.color } as React.CSSProperties} aria-label={`${p.name}, ${mix[p.id] ?? 0} ${L.sprays}. +1`} onClick={() => { if (Date.now() - lastDrag.current > 400) add(p.id); }}>
              {mix[p.id] ? <span className="bdg">{mix[p.id]}</span> : null}<BottleSvg color={p.color} seed={p.id} /><span className="bl">{p.name}<small>{p.house}</small></span>
            </button>
          )) : <p className="slate" style={{ padding: 16 }}>{L.noResults}</p>}
        </div>
      </div>
      <div className="stage">
        <section className="sheet" aria-labelledby="sh">
          <div className="head" style={{ marginBottom: 8 }}><h2 id="sh">{L.sheetTitle}</h2><div style={{ display: 'flex', gap: 4 }}><button className="btn quiet sm" onClick={undo} disabled={!past.length}>{L.undo}</button><button className="btn quiet sm" onClick={redo} disabled={!future.length}>{L.redo}</button></div></div>
          <table><thead><tr><th>{L.colIngredient}</th><th>{L.colSprays}</th><th>{L.colShare}</th></tr></thead>
            <tbody>{blend ? blend.lines.map((x) => <tr key={x.perfume.id}><td><span className="dot" style={{ background: x.perfume.color }} />{x.perfume.name}<small>{x.perfume.house}</small></td><td className="st"><button aria-label={`- ${x.perfume.name}`} onClick={() => sub(x.perfume.id)}>−</button><b>{x.sprays}</b><button aria-label={`+ ${x.perfume.name}`} onClick={() => add(x.perfume.id)} disabled={total >= MAX}>+</button></td><td>{Math.round(x.share * 100)}%</td></tr>) : <tr><td colSpan={3} className="slate" style={{ padding: '24px 0' }}>{L.emptySheet}</td></tr>}</tbody>
            <tfoot><tr><td>{L.total}</td><td>{total} / {MAX}</td><td /></tr></tfoot></table>
          {blend && lead && <p style={{ marginTop: 16 }}><strong>{L.conclusion}.</strong> {L.mainly} {axes[blend.topAxes[0]]}, {L.withA} {axes[blend.topAxes[1]]} {L.side}.{blend.lines.length > 1 && ` ${lead.perfume.name} ${L.dominant} ${Math.round(lead.dominance * 100)}%.`}</p>}
          <div className="field" style={{ marginTop: 16, marginBottom: 12 }}><label htmlFor="mn">{L.mixName}</label><input id="mn" type="text" value={mixName} placeholder={nameFor(mix)} onChange={(e) => setMixName(e.target.value)} /></div>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn primary sm" onClick={onSave} disabled={!total} aria-busy={saving}>{L.saveMix}</button><button className="btn sm" onClick={() => commit('clear', {})} disabled={!total}>{L.clearMix}</button></div>
        </section>
        <div ref={beakerRef} style={{ position: 'relative' }}>
          <Beaker layers={perfumes.map((p) => ({ id: p.id, color: p.color, n: mix[p.id] ?? 0 }))} label={`${total} / ${MAX} ${L.sprays}`} pulse={pulse} />
        </div>
        <section aria-labelledby="nt">
          <h2 id="nt" style={{ marginBottom: 12 }}>{L.notesTitle}</h2>
          {blend ? <>
            <div>{blend.lines.map((x) => <button key={x.perfume.id} className="pf" style={{ '--c': x.perfume.color } as React.CSSProperties} aria-pressed={f === x.perfume.id} onClick={() => setFocus(f === x.perfume.id ? null : x.perfume.id)}><i />{x.perfume.name}</button>)}</div>
            {(['top', 'heart', 'base'] as const).map((tier, i) => (
              <div key={tier} className={`tier${i < 2 ? ` t${i}` : ''}`}><small>{L[tier === 'top' ? 'noteTop' : tier === 'heart' ? 'noteHeart' : 'noteBase']}</small>
                {blend.notes[tier].length ? blend.notes[tier].map((n) => <button key={n.note} className={`note${f && !n.perfumeIds.includes(f) ? ' dim' : ''}`} style={{ borderColor: perfumes.find((p) => p.id === n.perfumeIds[0])?.color, fontSize: `${0.88 + Math.min(n.weight, 1) * 0.35}rem` }} onClick={() => setFocus(f === n.perfumeIds[0] ? null : n.perfumeIds[0])}>{n.note}</button>) : <span className="slate" style={{ fontSize: '.85rem' }}>{L.noNotes}</span>}
              </div>
            ))}
            <h3 style={{ margin: '24px 0 8px' }}>{L.strengthTitle}</h3>
            <div className="meter"><span>{L.projection}</span><i><b style={{ width: `${(blend.projection / 5) * 100}%` }} /></i></div>
            <div className="meter"><span>{L.longevity}</span><i><b style={{ width: `${(blend.longevity / 5) * 100}%` }} /></i></div>
            <p className="help">{L.focusHint} {L.estimateNote}</p>
          </> : <p className="slate">{L.emptySheet}</p>}
        </section>
      </div>
      {aiEnabled ? (
        <div className={`dock${open ? ' open' : ''}`}>
          <div className="dock-in">
            <div className="chat" ref={chatRef} role="log" aria-live="polite" aria-label={L.jarvis}>
              {!msgs.length && <p className="slate msg">{L.jarvisIntro}</p>}
              {msgs.map((m, i) => (
                <div key={i} className={`msg ${m.r}`} style={m.err ? { color: 'var(--bad)' } : undefined}>{m.t}
                  {!!m.acts?.length && <div className="did">{m.acts.map((a) => <span key={a}>{a}</span>)}{m.undo && !m.rev ? <button className="btn quiet sm" onClick={async () => { await m.undo!(); setMsgs((x) => x.map((y, j) => (j === i ? { ...y, rev: true } : y))); }}>{L.revert}</button> : null}{m.rev && <em className="slate">{L.reverted}</em>}</div>}
                </div>
              ))}
              {busy && <p className="slate msg" role="status">{L.jarvisBusy}...</p>}
            </div>
            {open && <div className="chips">{chips.map((c) => <button key={c} className="btn sm" onClick={() => ask(c)} disabled={busy}>{c}</button>)}</div>}
            <form className="say" onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
              <label className="sr" htmlFor="jin">{L.jarvis}</label>
              <input id="jin" type="text" value={input} placeholder={L.jarvisPlaceholder} onChange={(e) => setInput(e.target.value)} onFocus={() => setOpen(true)} autoComplete="off" />
              <button className="btn primary" aria-busy={busy}>{L.send}</button>
              {open && <button type="button" className="btn quiet" onClick={() => setOpen(false)} aria-label="−">−</button>}
            </form>
          </div>
        </div>
      ) : <p className="help" style={{ marginTop: 24 }}>{L.jarvisOff}</p>}
      {node}
    </>
  );
}
