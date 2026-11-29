'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { applyIfraStandards } from '@/app/actions/atelier';

export default function IfraPanel({ L }: { L: Record<string, string> }) {
  const router = useRouter();
  const [text, setText] = useState(''); const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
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
    <details className="section" style={{ padding: 16 }}>
      <summary>{L.ifraRefTitle}</summary>
      <p className="help">{L.ifraRefHelp}</p>
      <div role="status">{msg && <div className={msg.ok ? 'note-ok' : 'note-bad'}>{msg.t}</div>}</div>
      <div className="field"><label htmlFor="ifra-csv" className="sr">{L.ifraRefPaste}</label>
        <textarea id="ifra-csv" value={text} placeholder={L.ifraRefPaste} spellCheck={false} onChange={(e) => setText(e.target.value)} /></div>
      <div className="check"><input id="ifra-over" type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} /><label htmlFor="ifra-over">{L.ifraRefOverwrite}</label></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input ref={file} type="file" accept=".csv,text/csv,text/plain" className="sr" aria-label={L.ifraRefFile} onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
        <button type="button" className="btn" onClick={() => file.current?.click()}>{L.ifraRefFile}</button>
        <button type="button" className="btn primary" onClick={run} aria-busy={busy} disabled={!text.trim()}>{L.ifraRefApply}</button>
      </div>
    </details>
  );
}
