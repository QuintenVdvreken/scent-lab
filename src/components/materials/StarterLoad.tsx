'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterMaterials } from '@/app/actions/formulas';
import { Button, Notice } from '@/components/ui';

/**
 * De startbibliotheek in de lege grondstoffenlijst: veelgebruikte stoffen met CAS-nummer.
 * IFRA hoeft niemand in te vullen: die komt per CAS uit de ingebouwde IFRA 51-lijst.
 */
export default function StarterLoad({ L, count }: { L: Record<string, string>; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="mt-3 flex flex-col items-center gap-2">
      <p className="m-0 max-w-md text-sm text-muted">{L.starterHelp.replace('{n}', String(count))}</p>
      <Button
        variant="primary"
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const r = await loadStarterMaterials().catch(() => ({ ok: false, n: 0, s: 0 }));
          setBusy(false);
          setMsg(r.ok ? { ok: true, text: L.starterDone.replace('{n}', String(r.n)).replace('{s}', String(r.s)) } : { ok: false, text: L.starterFail });
          if (r.ok) router.refresh();
        }}
      >
        {L.starterLoad}
      </Button>
      {msg && (
        <Notice tone={msg.ok ? 'ok' : 'bad'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </Notice>
      )}
    </div>
  );
}
