'use client';

import { useEffect } from 'react';

/** Waarschuwt bij het sluiten van het tabblad zolang er onbewaarde wijzigingen zijn. */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}
