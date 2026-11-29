'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { applyIfraStandards, loadIfraTable } from '@/app/actions/atelier';

export default function IfraPanel({ L, n, total }: { L: Record<string, string>; n: number; total: number }) {
  const router = useRouter();
  const [text, setText] = useState(''); const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false); const [auto, setAuto] = useState<'idle' | 'busy'>('idle');
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = async () => {
    setAuto('busy'); setMsg(null);
    const r = await loadIfraTable(overwrite);
    setAuto('idle');
    if ('error' in r) return setMsg({ ok: false, t: L.ifraAutoFail });
    let done = L.ifraAutoDone.replace('{n}', String(r.standards)).replace('{m}', String(r.matched));
    if (r.unsure) done += ` ${L.ifraAutoUnknown.replace('{n}', String(r.unsure))}`;
    if (r.groups) done += ` ${L.ifraAutoGroups.replace('{n}', String(r.groups))}`;
    setMsg({ ok: true, t: done });
    router.refresh();
  };
  const run = async () => {
    if (!text.trim()) return;
    setBusy(true); setMsg(null);
    const r = await applyIfraStandards(text, overwrite);
    setBusy(false);
    if ('error' in r) return setMsg({ ok: false, t: L.ifraRefBad });
    setMsg({ ok: true, t: L.ifraRefDone.replace('{n}', String(r.n)).replace('{m}', String(r.matched)) });
    setText(''); router.refresh();
  };

  return (
    <section className="lib-card" aria-labelledby="lib-ifra">
      <h3 id="lib-ifra">{L.ifraRefTitle}</h3>
      <p className="lib-status">{total ? L.libIfraCount.replace('{n}', String(n)).replace('{total}', String(total)) : L.libNotLoaded}</p>
      <p className="help" style={{ marginTop: 0 }}>{L.ifraAutoHelp}</p>
      <div role="status">{msg && <div className={msg.ok ? 'note-ok' : 'note-bad'}>{msg.t}</div>}</div>
      <div className="check"><input id="ifra-over" type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /><label htmlFor="ifra-over">{L.ifraRefOverwrite}</label></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary" onClick={load} aria-busy={auto === 'busy'} disabled={auto === 'busy'}>{auto === 'busy' ? L.ifraAutoBusy : L.ifraAutoBtn}</button>
      </div>
      <p className="help" style={{ marginTop: 8 }}>{L.ifraAutoSource}</p>

      <details style={{ marginTop: 12 }}>
        <summary>{L.ifraOwnTitle}</summary>
        <p className="help">{L.ifraRefHelp}</p>
        <div className="field"><label htmlFor="ifra-csv" className="sr">{L.ifraRefPaste}</label>
          <textarea id="ifra-csv" value={text} placeholder={L.ifraRefPaste} spellCheck={false} onChange={(e) => setText(e.target.value)} /></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <input ref={file} type="file" accept=".csv,text/csv,text/plain" className="sr" aria-label={L.ifraRefFile} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
          <button type="button" className="btn" onClick={() => file.current?.click()}>{L.ifraRefFile}</button>
          <button type="button" className="btn" onClick={run} aria-busy={busy} disabled={!text.trim() || busy}>{L.ifraRefApply}</button>
        </div>
      </details>
    </section>
  );
}
