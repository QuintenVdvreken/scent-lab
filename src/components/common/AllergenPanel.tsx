'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterAllergens } from '@/app/actions/formulas';
import CsvImport from '@/components/materials/CsvImport';
import { Button, libraryCard } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

export default function AllergenPanel({ L, count }: { L: Record<string, string>; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const starter = async () => {
    setBusy(true);
    const result = await loadStarterAllergens();
    setBusy(false);
    pushToast({ message: L.allergenDone.replace('{n}', String(result.n)), tone: 'ok' });
    router.refresh();
  };

  return (
    <section className={libraryCard} aria-labelledby="lib-allergens">
      <h3 id="lib-allergens" className="text-base">{L.allergenLibTitle}</h3>
      <p className="text-[13px] text-muted">{count ? L.allergenCount.replace('{n}', String(count)) : L.libNotLoaded}</p>
      <div className="my-2">
        <Button onClick={starter} aria-busy={busy}>
          {L.allergenStarter}
        </Button>
      </div>
      <CsvImport L={L} kind="allergens" help={L.allergenStarterHelp} />
    </section>
  );
}
