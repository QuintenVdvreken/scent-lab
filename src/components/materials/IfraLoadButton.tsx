'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadIfraTable } from '@/app/actions/formulas';
import { Button } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

/** Kleine knop zodat je de officiële IFRA-tabel kunt laden waar je de check leest. */
export default function IfraLoadButton({ L }: { L: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    /* Alleen aanvullen: eigen, strengere limieten blijven staan. */
    const result = await loadIfraTable(false);
    setBusy(false);
    if ('error' in result) {
      pushToast({ message: L.ifraAutoFail, tone: 'bad' });
      return;
    }
    let text = L.ifraAutoDone.replace('{n}', String(result.standards)).replace('{m}', String(result.matched));
    if (result.none) text += ` ${L.ifraAutoNone.replace('{n}', String(result.none))}`;
    pushToast({ message: text, tone: 'ok' });
    router.refresh();
  };

  return (
    <Button variant="primary" size="sm" onClick={run} aria-busy={busy} disabled={busy}>
      {busy ? L.ifraAutoBusy : L.ifraAutoBtn}
    </Button>
  );
}
