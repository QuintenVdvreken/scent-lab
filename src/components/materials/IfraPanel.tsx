'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { applyIfraStandards, loadIfraTable } from '@/app/actions/formulas';
import { Button, Field, Notice, Textarea, libraryCard } from '@/components/ui';

export default function IfraPanel({ L, n, total }: { L: Record<string, string>; n: number; total: number }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState<'idle' | 'busy'>('idle');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = async () => {
    setAuto('busy');
    setMessage(null);
    const result = await loadIfraTable(overwrite);
    setAuto('idle');
    if ('error' in result) {
      setMessage({ ok: false, text: L.ifraAutoFail });
      return;
    }
    let done = L.ifraAutoDone.replace('{n}', String(result.standards)).replace('{m}', String(result.matched));
    if (result.unsure) done += ` ${L.ifraAutoUnknown.replace('{n}', String(result.unsure))}`;
    if (result.groups) done += ` ${L.ifraAutoGroups.replace('{n}', String(result.groups))}`;
    setMessage({ ok: true, text: done });
    router.refresh();
  };

  const run = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setMessage(null);
    const result = await applyIfraStandards(text, overwrite);
    setBusy(false);
    if ('error' in result) {
      setMessage({ ok: false, text: L.ifraRefBad });
      return;
    }
    setMessage({ ok: true, text: L.ifraRefDone.replace('{n}', String(result.n)).replace('{m}', String(result.matched)) });
    setText('');
    router.refresh();
  };

  return (
    <section className={libraryCard} aria-labelledby="lib-ifra">
      <h3 id="lib-ifra" className="text-base">{L.ifraRefTitle}</h3>
      <p className="text-[13px] text-muted">
        {total ? L.libIfraCount.replace('{n}', String(n)).replace('{total}', String(total)) : L.libNotLoaded}
      </p>
      <p className="mt-0 text-[12px] text-muted">{L.ifraAutoHelp}</p>

      <div role="status">
        {message && (
          <Notice tone={message.ok ? 'ok' : 'bad'} role="status">
            {message.text}
          </Notice>
        )}
      </div>

      <label className="mb-2 flex items-center gap-3">
        <input id="ifra-over" type="checkbox" checked={overwrite} onChange={(event) => setOverwrite(event.target.checked)} className="size-[18px] accent-[var(--blue)]" />
        <span>{L.ifraRefOverwrite}</span>
      </label>

      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="primary" onClick={load} aria-busy={auto === 'busy'} disabled={auto === 'busy'}>
          {auto === 'busy' ? L.ifraAutoBusy : L.ifraAutoBtn}
        </Button>
      </div>
      <p className="mt-2 text-[12px] text-muted">{L.ifraAutoSource}</p>

      <details className="mt-3">
        <summary className="font-semibold">{L.ifraOwnTitle}</summary>
        <p className="text-[12px] text-muted">{L.ifraRefHelp}</p>
        <Field label={<span className="sr-only">{L.ifraRefPaste}</span>} htmlFor="ifra-csv">
          <Textarea
            id="ifra-csv"
            value={text}
            placeholder={L.ifraRefPaste}
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
            mono
          />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            ref={file}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            aria-label={L.ifraRefFile}
            onChange={async (event) => {
              const selected = event.target.files?.[0];
              if (selected) setText(await selected.text());
            }}
          />
          <Button onClick={() => file.current?.click()}>{L.ifraRefFile}</Button>
          <Button onClick={run} aria-busy={busy} disabled={!text.trim() || busy}>
            {L.ifraRefApply}
          </Button>
        </div>
      </details>
    </section>
  );
}
