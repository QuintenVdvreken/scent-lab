'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterMaterials } from '@/app/actions/formulas';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Notice } from '@/components/ui';
import { fill } from '@/lib/i18n/wp/k';
import { lText } from '@/lib/i18n/wp/l';

/**
 * De startbibliotheek toevoegen: veelgebruikte stoffen met CAS-nummer. IFRA komt per CAS uit de ingebouwde IFRA 51-lijst.
 * Na het laden ververst de pagina en verdwijnt deze knop, dus het resultaat komt in een melding.
 */
export default function StarterLoad({ L, nl, count, variant = 'primary' }: { L: Record<string, string>; nl: boolean; count: number; variant?: 'primary' | 'secondary' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        aria-busy={busy}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          const r = await loadStarterMaterials().catch(() => ({ ok: false, n: 0, s: 0 }));
          setBusy(false);
          if (!r.ok) return setFailed(true);
          pushToast({ message: fill(r.s ? L.starterDone : lText(nl).lLibDone, { n: r.n, s: r.s }), tone: 'ok' });
          router.refresh();
        }}
      >
        {fill(lText(nl).lLibAdd, { n: count })}
      </Button>
      {failed && (
        <div className="basis-full">
          <Notice tone="bad" role="alert">
            {L.starterFail}
          </Notice>
        </div>
      )}
    </>
  );
}
