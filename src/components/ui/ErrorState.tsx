'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, buttonClass } from './index';

type Copy = { title: string; body: string; retry: string; home: string };

const COPY: Record<'en' | 'nl', Copy> = {
  en: {
    title: 'Something went wrong',
    body: 'This page could not load. Your work is saved; try again, or go back to the dashboard.',
    retry: 'Try again',
    home: 'Go to dashboard',
  },
  nl: {
    title: 'Er ging iets mis',
    body: 'Deze pagina kon niet laden. Je werk is bewaard; probeer het opnieuw of ga terug naar het dashboard.',
    retry: 'Opnieuw proberen',
    home: 'Naar het dashboard',
  },
};

function useLocale(): 'en' | 'nl' {
  const [l, setL] = useState<'en' | 'nl'>('en');
  useEffect(() => {
    setL(document.documentElement.lang === 'nl' ? 'nl' : 'en');
  }, []);
  return l;
}

/** Het vaste foutscherm: rustige melding, opnieuw proberen als hoofdactie, terug naar het dashboard. */
export function ErrorState({ reset, digest }: { reset: () => void; digest?: string }) {
  const L = COPY[useLocale()];
  return (
    <div role="alert" className="mx-auto grid min-h-[60vh] max-w-md place-content-center text-center animate-enter">
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-fill text-muted" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-7 fill-none stroke-current stroke-[1.75] [stroke-linecap:round]">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5v5.5M12 16.4v.1" />
        </svg>
      </div>
      <h1 className="text-xl">{L.title}</h1>
      <p className="mt-2 text-base text-muted">{L.body}</p>
      <div className="mt-6 flex justify-center gap-2">
        <Link href="/app" className={buttonClass('secondary')}>
          {L.home}
        </Link>
        <Button variant="primary" onClick={reset}>
          {L.retry}
        </Button>
      </div>
      {digest && <p className="mt-6 font-mono text-2xs text-muted">{digest}</p>}
    </div>
  );
}
