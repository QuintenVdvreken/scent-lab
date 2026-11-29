'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadIfraTable } from '@/app/actions/atelier';

/** Kleine knop zodat je de officiële IFRA-tabel kunt laden waar je de check leest. */
export default function IfraLoadButton({ L }: { L: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    /* Alleen aanvullen: eigen, strengere limieten blijven staan. */
    const r = await loadIfraTable(false);
    setBusy(false);
    if ('error' in r) return setMsg({ ok: false, t: L.ifraAutoFail });
    let t = L.ifraAutoDone.replace('{n}', String(r.standards)).replace('{m}', String(r.matched));
    if (r.none) t += ` ${L.ifraAutoNone.replace('{n}', String(r.none))}`;
    setMsg({ ok: true, t });
    router.refresh();
  };
  return (
    <div>
      <button type="button" className="btn primary sm" onClick={run} aria-busy={busy} disabled={busy}>{busy ? L.ifraAutoBusy : L.ifraAutoBtn}</button>
      {msg && <p className={msg.ok ? 'note-ok' : 'note-bad'} role="status" style={{ marginTop: 8 }}>{msg.t}</p>}
    </div>
  );
}
