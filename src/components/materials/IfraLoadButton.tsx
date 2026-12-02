'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadIfraTable } from '@/app/actions/formulas';
import { Button, Notice } from '@/components/ui';

/** Kleine knop zodat je de officiële IFRA-tabel kunt laden waar je de check leest. */
export default function IfraLoadButton({ L }: { L: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    /* Alleen aanvullen: eigen, strengere limieten blijven staan. */
    const result = await loadIfraTable(false);
    setBusy(false);
    if ('error' in result) {
      setMessage({ ok: false, text: L.ifraAutoFail });
      return;
    }
    let text = L.ifraAutoDone.replace('{n}', String(result.standards)).replace('{m}', String(result.matched));
    if (result.none) text += ` ${L.ifraAutoNone.replace('{n}', String(result.none))}`;
    setMessage({ ok: true, text });
    router.refresh();
  };

  return (
    <div>
      <Button variant="primary" size="sm" onClick={run} aria-busy={busy} disabled={busy}>
        {busy ? L.ifraAutoBusy : L.ifraAutoBtn}
      </Button>
      {message && (
        <Notice tone={message.ok ? 'ok' : 'bad'} role="status">
          {message.text}
        </Notice>
      )}
    </div>
  );
}
