'use client';

import { useEffect } from 'react';
import type { Look } from '@/lib/prefs';

/**
 * De uitstraling hoort bij je account, niet bij het apparaat. Op een nieuw toestel staat er nog geen cookie:
 * dan zet dit de keuze uit je profiel op <html> en in de cookie, zodat de volgende pagina meteen klopt.
 */
export default function LookSync({ look, glass }: { look: Look; glass: number }) {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.look === look) return;
    root.dataset.look = look;
    document.cookie = `look=${look}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [look]);
  /* Glassterkte: idem, als --glass-k (0–1) op <html>. */
  useEffect(() => {
    const root = document.documentElement;
    const k = String(glass / 100);
    if (root.style.getPropertyValue('--glass-k') === k) return;
    root.style.setProperty('--glass-k', k);
    document.cookie = `glass=${glass}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [glass]);
  return null;
}
