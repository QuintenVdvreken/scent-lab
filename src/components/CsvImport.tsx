'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { importMaterials, importAllergens } from '@/app/actions/atelier';
export default function CsvImport({ L, kind, help }: { L: Record<string, string>; kind: 'materials' | 'allergens'; help: string }) {
  const router = useRouter(); const [text, setText] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false); const file = useRef<HTMLInputElement>(null);
  const run = async () => {
    setBusy(true); setMsg(null);
    const r = kind === 'materials' ? await importMaterials(text) : await importAllergens(text);
    setBusy(false);
    if ('error' in r) return setMsg({ ok: false, t: L.csvBad });
    const skipped = 's' in r ? r.s : 0;
    setMsg({ ok: true, t: kind === 'materials' ? L.csvDone.replace('{n}', String(r.n)).replace('{s}', String(skipped)) : L.allergenDone.replace('{n}', String(r.n)) });
    setText(''); router.refresh();
  };
  const pick = async (f?: File) => { if (f) setText(await f.text()); };
  return (
    <details className="section" style={{ padding: 16 }}><summary>{L.csvImport}</summary>
      <p className="help">{help}</p>
      <div role="status">{msg && <div className={msg.ok ? 'note-ok' : 'note-bad'}>{msg.t}</div>}</div>
      <div className="field"><label htmlFor={`csv-${kind}`} className="sr">{L.csvPaste}</label><textarea id={`csv-${kind}`} value={text} onChange={(e) => setText(e.target.value)} placeholder={L.csvPaste} spellCheck={false} /></div>
      <div style={{ display: 'flex', gap: 8 }}><input ref={file} type="file" accept=".csv,text/csv,text/plain" className="sr" aria-label={L.csvFile} onChange={(e) => pick(e.target.files?.[0])} /><button type="button" className="btn" onClick={() => file.current?.click()}>{L.csvFile}</button><button type="button" className="btn primary" onClick={run} aria-busy={busy} disabled={!text.trim()}>{L.csvRun}</button></div>
    </details>
  );
}
