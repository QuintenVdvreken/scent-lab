'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterMaterials } from '@/app/actions/atelier';
export default function StarterPanel({ L, total, prominent }: { L: Record<string, string>; total?: number; prominent?: boolean }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await loadStarterMaterials();
      setMsg({ ok: r.ok, t: r.ok ? L.starterDone.replace('{n}', String(r.n)).replace('{s}', String(r.s)) : L.starterFail });
      router.refresh();
    } catch { setMsg({ ok: false, t: L.starterFail }); }
    setBusy(false);
  };
  const body = (<>
    <p className="help" style={{ marginTop: 0 }}>{L.starterHelp.replace('{n}', String(total ?? ''))}</p>
    <div role="status">{msg && <div className={msg.ok ? 'note-ok' : 'note-bad'}>{msg.t}</div>}</div>
    <button className="btn primary" onClick={run} aria-busy={busy}>{busy ? L.loading : L.starterLoad}</button></>);
  return prominent ? <div className="empty">{body}</div> : <details className="section" style={{ padding: 16 }}><summary>{L.starterTitle}</summary><div style={{ marginTop: 12 }}>{body}</div></details>;
}
