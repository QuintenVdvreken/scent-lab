'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterMaterials } from '@/app/actions/formulas';
import { Button, libraryCard } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

export default function StarterPanel({
  L,
  total,
  have,
  prominent,
}: {
  L: Record<string, string>;
  total: number;
  have?: number;
  prominent?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const result = await loadStarterMaterials();
      pushToast({
        tone: result.ok ? 'ok' : 'bad',
        message: result.ok
          ? L.starterDone.replace('{n}', String(result.n)).replace('{s}', String(result.s))
          : L.starterFail,
      });
      router.refresh();
    } catch {
      pushToast({ tone: 'bad', message: L.starterFail });
    }
    setBusy(false);
  };

  const body = (
    <>
      <p className="mt-0 text-[12px] text-muted">{L.starterHelp.replace('{n}', String(total))}</p>
      <Button variant="primary" onClick={run} aria-busy={busy}>
        {busy ? L.loading : L.starterLoad}
      </Button>
    </>
  );

  if (prominent) return <div className="rounded-shell border border-line bg-surface p-6 backdrop-blur-xl">{body}</div>;

  return (
    <section className={libraryCard} aria-labelledby="lib-starter">
      <h3 id="lib-starter" className="text-base">{L.starterTitle}</h3>
      <p className="text-[13px] text-muted">
        {have != null ? L.libStarterHave.replace('{n}', String(have)).replace('{total}', String(total)) : L.libNotLoaded}
      </p>
      {body}
    </section>
  );
}
