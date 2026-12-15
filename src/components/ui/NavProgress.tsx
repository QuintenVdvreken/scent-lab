'use client';

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/*
 * Navigatievoortgang zoals Safari: een dunne accentbalk bovenaan zodra je een interne link volgt.
 * Hij loopt traag op tot ongeveer 80 %, springt naar 100 % zodra het nieuwe adres actief is en verdwijnt.
 * Tegelijk onthoudt hij welk adres er komt, zodat zijbalk, dock en tabs meteen het aangeklikte item
 * als actief tonen (usePendingPath), nog voor de pagina er is.
 */

let pending: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function setPending(path: string | null) {
  if (pending === path) return;
  pending = path;
  emit();
}

/** Start de balk voor een navigatie die niet via een <a> loopt (router.push). */
export function startNavigation(href: string) {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return;
  if (url.pathname + url.search === window.location.pathname + window.location.search) return;
  setPending(url.pathname);
}

/** Het adres waar de app naartoe gaat, of null als er niets laadt. */
export function usePendingPath() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
    () => null,
  );
}

function shouldTrack(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return null;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  if (url.pathname.startsWith('/api/')) return null;
  return url.pathname;
}

function Bar() {
  const pathname = usePathname();
  const search = useSearchParams();
  const path = usePendingPath();
  const [phase, setPhase] = useState<'idle' | 'run' | 'done'>('idle');
  const doneTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = shouldTrack(event);
      if (target) setPending(target);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  /* Een nieuw adres is actief: balk afmaken en het wachtende adres vergeten. */
  useEffect(() => {
    setPending(null);
  }, [pathname, search]);

  useEffect(() => {
    window.clearTimeout(doneTimer.current);
    if (path) {
      setPhase('run');
      /* Vangnet: een navigatie die nergens heen leidt (zelfde pagina, fout) laat de balk niet hangen. */
      doneTimer.current = window.setTimeout(() => setPending(null), 15000);
    } else {
      setPhase((current) => (current === 'run' ? 'done' : current));
      doneTimer.current = window.setTimeout(() => setPhase('idle'), 420);
    }
    return () => window.clearTimeout(doneTimer.current);
  }, [path]);

  return <div aria-hidden="true" className="nav-progress" data-phase={phase} />;
}

export default function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
