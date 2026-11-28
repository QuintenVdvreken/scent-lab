'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { loadStarterMaterials, loadExampleFormula } from '@/app/actions/atelier';
export default function StarterPanel({ L, kind, total, prominent }: { L: Record<string, string>; kind: 'materials' | 'example'; total?: number; prominent?: boolean }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string; id?: string } | null>(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      if (kind === 'materials') { const r = await loadStarterMaterials(); setMsg({ ok: r.ok, t: r.ok ? L.starterDone.replace('{n}', String(r.n)).replace('{s}', String(r.s)) : L.starterFail }); router.refresh(); }
      else { const r = await loadExampleFormula(); if (r.ok && r.id) { router.push(`/app/atelier/${r.id}`); return; } setMsg({ ok: false, t: r.exists ? L.exampleExists : L.starterFail, id: r.id }); }
    } catch { setMsg({ ok: false, t: L.starterFail }); }
    setBusy(false);
  };
  const body = (<>
    <p className="help" style={{ marginTop: 0 }}>{kind === 'materials' ? L.starterHelp.replace('{n}', String(total ?? '')) : L.exampleHelp}</p>
    <div role="status">{msg && <div className={msg.ok ? 'note-ok' : 'note-bad'}>{msg.t}{msg.id && <> <Link href={`/app/atelier/${msg.id}`}>{L.exampleOpen}</Link></>}</div>}</div>
    <button className="btn primary" onClick={run} aria-busy={busy}>{busy ? L.loading : kind === 'materials' ? L.starterLoad : L.exampleLoad}</button></>);
  return prominent ? <div className="empty">{body}</div> : <details className="section" style={{ padding: 16 }}><summary>{kind === 'materials' ? L.starterTitle : L.exampleLoad}</summary><div style={{ marginTop: 12 }}>{body}</div></details>;
}
