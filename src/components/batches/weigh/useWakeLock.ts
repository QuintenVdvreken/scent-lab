import { useEffect } from 'react';

/** Houdt het scherm aan terwijl je weegt; vraagt opnieuw als je terugkomt naar de app. Zonder ondersteuning: niets. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    /* Effecten draaien alleen in de browser, dus navigator bestaat altijd. */
    if (!active || !('wakeLock' in navigator)) return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<Sentinel> } };
    let sentinel: Sentinel | null = null;
    let stopped = false;
    const request = async () => {
      try {
        const next = await nav.wakeLock.request('screen');
        if (stopped) void next.release().catch(() => undefined);
        else sentinel = next;
      } catch {
        /* Geen toestemming of niet ondersteund: gewoon doorgaan. */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
