'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveVersionNotes } from '@/app/actions/atelier';

export default function IdeaBrief({ versionId, initial, L }: { versionId: string; initial: string; L: Record<string, string> }) {
  const [text, setText] = useState(initial); const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition(); const router = useRouter();
  const dirty = text !== initial;
  const save = () => start(async () => {
    const r = await saveVersionNotes(versionId, text);
    if (!r.ok) return;
    setSaved(true); router.refresh();
  });
  return (
    <section className="section idea-brief" aria-labelledby="ib">
      <div className="rail-head"><h2 id="ib">{L.ideaTitle}</h2><button className="btn sm primary" onClick={save} disabled={!dirty || pending}>{pending ? L.loading : L.ideaSave}</button></div>
      <p className="help">{L.ideaHelp}</p>
      <label className="sr" htmlFor="ib-text">{L.ideaTitle}</label>
      <textarea id="ib-text" className="idea-text" value={text} rows={6} placeholder={L.ideaPlaceholder} onChange={(e) => { setText(e.target.value); setSaved(false); }} />
      {!text.trim() && <p className="slate">{L.ideaEmpty}</p>}
      {saved && !dirty && <p className="note-ok" role="status">{L.ideaSaved}</p>}
    </section>
  );
}
