'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { importMaterials, importAllergens } from '@/app/actions/formulas';
import { Button, Field, Textarea } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

export default function CsvImport({ L, kind, help }: { L: Record<string, string>; kind: 'materials' | 'allergens'; help: string }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const run = async () => {
    setBusy(true);
    const result = kind === 'materials' ? await importMaterials(text) : await importAllergens(text);
    setBusy(false);
    if ('error' in result) {
      pushToast({ message: L.csvBad, tone: 'bad' });
      return;
    }
    const skipped = 's' in result ? result.s : 0;
    pushToast({
      tone: 'ok',
      message:
        kind === 'materials'
          ? L.csvDone.replace('{n}', String(result.n)).replace('{s}', String(skipped))
          : L.allergenDone.replace('{n}', String(result.n)),
    });
    setText('');
    router.refresh();
  };

  const pick = async (selected?: File) => {
    if (selected) setText(await selected.text());
  };

  return (
    <details className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
      <summary className="font-semibold">{L.csvImport}</summary>
      <p className="mt-1.5 text-[12px] text-muted">{help}</p>
      <Field label={<span className="sr-only">{L.csvPaste}</span>} htmlFor={`csv-${kind}`}>
        <Textarea
          id={`csv-${kind}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={L.csvPaste}
          spellCheck={false}
          mono
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <input
          ref={file}
          type="file"
          accept=".csv,text/csv,text/plain"
          className="sr-only"
          aria-label={L.csvFile}
          onChange={(event) => pick(event.target.files?.[0])}
        />
        <Button onClick={() => file.current?.click()}>{L.csvFile}</Button>
        <Button variant="primary" onClick={run} aria-busy={busy} disabled={!text.trim()}>
          {L.csvRun}
        </Button>
      </div>
    </details>
  );
}
