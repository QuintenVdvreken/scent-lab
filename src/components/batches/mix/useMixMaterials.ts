'use client';

import { useEffect, useRef, useState } from 'react';
import { loadMixMaterials } from '@/app/actions/mix';

type Loaded = Awaited<ReturnType<typeof loadMixMaterials>>;

/** Je grondstoffen, pas opgehaald als het paneel de eerste keer opengaat. */
export function useMixMaterials(open: boolean) {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef(-1);
  useEffect(() => {
    /* Eén keer per poging; opnieuw laden houdt het paneel in beeld. */
    if (!open || loaded.current === attempt) return;
    let live = true;
    setFailed(false);
    loadMixMaterials().then(
      (next) => {
        if (!live) return;
        loaded.current = attempt;
        setData(next);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [open, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, failed, retry: () => setAttempt((n) => n + 1) };
}
