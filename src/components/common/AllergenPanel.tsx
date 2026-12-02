'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { loadStarterAllergens } from '@/app/actions/formulas';
import CsvImport from '@/components/materials/CsvImport';
import { Button, Notice, libraryCard } from '@/components/ui';

export default function AllergenPanel({ L, count }: { L: Record<string, string>; count: number }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const starter = async () => {
    setBusy(true);
    const result = await loadStarterAllergens();
    setBusy(false);
    setMessage(L.allergenDone.replace('{n}', String(result.n)));
    router.refresh();
  };

  return (
    <section className={libraryCard} aria-labelledby="lib-allergens">
      <h3 id="lib-allergens" className="text-base">{L.allergenLibTitle}</h3>
      <p className="text-[13px] text-muted">{count ? L.allergenCount.replace('{n}', String(count)) : L.libNotLoaded}</p>
      <p className="mt-0 text-[12px] text-muted">{L.allergenStarterHelp}</p>
      {message && (
        <Notice tone="ok" role="status">
          {message}
        </Notice>
      )}
      <div className="my-3">
        <Button onClick={starter} aria-busy={busy}>
          {L.allergenStarter}
        </Button>
      </div>
      <CsvImport L={L} kind="allergens" help={L.allergenStarterHelp} />
    </section>
  );
}
