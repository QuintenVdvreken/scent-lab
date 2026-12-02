'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveVersionNotes } from '@/app/actions/formulas';
import { Button, Notice, Textarea } from '@/components/ui';

export default function IdeaBrief({ versionId, initial, L }: { versionId: string; initial: string; L: Record<string, string> }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const dirty = text !== initial;

  const save = () =>
    startTransition(async () => {
      const result = await saveVersionNotes(versionId, text);
      if (!result.ok) return;
      setSaved(true);
      router.refresh();
    });

  return (
    <section className="mb-4 rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="ib">
      <div className="flex items-center justify-between gap-2">
        <h2 id="ib">{L.ideaTitle}</h2>
        <Button variant="primary" size="sm" onClick={save} disabled={!dirty || pending}>
          {pending ? L.loading : L.ideaSave}
        </Button>
      </div>
      <p className="mt-1 mb-3 text-[12px] text-muted">{L.ideaHelp}</p>
      <label className="sr-only" htmlFor="ib-text">{L.ideaTitle}</label>
      <Textarea
        id="ib-text"
        value={text}
        rows={6}
        placeholder={L.ideaPlaceholder}
        className="min-h-[180px] resize-y rounded-card bg-fill p-4 font-sans text-sm leading-relaxed"
        onChange={(event) => {
          setText(event.target.value);
          setSaved(false);
        }}
      />
      {!text.trim() && <p className="text-muted">{L.ideaEmpty}</p>}
      {saved && !dirty && (
        <Notice tone="ok" role="status">
          {L.ideaSaved}
        </Notice>
      )}
    </section>
  );
}
