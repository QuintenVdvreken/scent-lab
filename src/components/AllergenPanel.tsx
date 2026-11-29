'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterAllergens } from '@/app/actions/atelier';
import CsvImport from './CsvImport';
export default function AllergenPanel({ L, count }: { L: Record<string, string>; count: number }) {
  const router = useRouter(); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const starter = async () => { setBusy(true); const r = await loadStarterAllergens(); setBusy(false); setMsg(L.allergenDone.replace('{n}', String(r.n))); router.refresh(); };
  return (
    <section className="lib-card" aria-labelledby="lib-allergens"><h3 id="lib-allergens">{L.allergenLibTitle}</h3>
      <p className="lib-status">{count ? L.allergenCount.replace('{n}', String(count)) : L.libNotLoaded}</p><p className="help" style={{ marginTop: 0 }}>{L.allergenStarterHelp}</p>
      <div role="status">{msg && <div className="note-ok">{msg}</div>}</div>
      <div style={{ margin: '12px 0' }}><button className="btn" onClick={starter} aria-busy={busy}>{L.allergenStarter}</button></div>
      <CsvImport L={L} kind="allergens" help={L.allergenStarterHelp} /></section>
  );
}
