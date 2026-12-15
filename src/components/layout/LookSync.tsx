'use client';

import { useEffect } from 'react';
import type { Look } from '@/lib/prefs';

/**
 * De uitstraling hoort bij je account, niet bij het apparaat. Op een nieuw toestel staat er nog geen cookie:
 * dan zet dit de keuze uit je profiel op <html> en in de cookie, zodat de volgende pagina meteen klopt.
 */
export default function LookSync({ look }: { look: Look }) {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.look === look) return;
    root.dataset.look = look;
    document.cookie = `look=${look}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [look]);
  return null;
}
