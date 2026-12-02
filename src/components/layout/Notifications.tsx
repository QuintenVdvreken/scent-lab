'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { cx } from '@/components/ui';

export interface AppNotification {
  id: string;
  title: string;
  body?: string;
  href: string;
  tone: 'bad' | 'warn' | 'info';
}

/** Wat je wegklikt, blijft weg tot de melding echt verdwenen is (dan komt hij later opnieuw). */
const STORE = 'scent-notifications-hidden';

const TONE: Record<AppNotification['tone'], string> = {
  bad: 'bg-danger',
  warn: 'bg-[#FF9F0A]',
  info: 'bg-accent',
};

/**
 * Meldingen rechtsonder: één melding zie je meteen, meerdere klappen open in een lijst.
 * Elke melding is weg te vegen; de keuze bewaren we in deze browser.
 */
export default function Notifications({
  items,
  L,
  footHref,
  footLabel,
}: {
  items: AppNotification[];
  L: Record<string, string>;
  footHref?: string;
  footLabel?: string;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      const stored: unknown = raw ? JSON.parse(raw) : [];
      setHidden(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
    } catch {
      /* geen opslag: dan tonen we alles */
    }
    setReady(true);
  }, []);

  /* Alleen bewaren wat nog bestaat, zodat een melding die terugkomt opnieuw verschijnt. */
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(hidden.filter((id) => items.some((item) => item.id === id))));
    } catch {
      /* geen opslag */
    }
  }, [hidden, items, ready]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const visible = items.filter((item) => !hidden.includes(item.id));
  if (!ready || !visible.length) return null;

  const hide = (id: string) => setHidden((current) => (current.includes(id) ? current : [...current, id]));
  const hideAll = () => setHidden((current) => [...current, ...visible.map((item) => item.id)]);

  const row = (item: AppNotification, compact: boolean) => (
    <li key={item.id} className={cx('flex items-start gap-2 rounded-control px-1.5 py-1.5', compact && 'hover:bg-fill')}>
      <span className={cx('mt-1.5 size-1.5 shrink-0 rounded-full', TONE[item.tone])} aria-hidden="true" />
      <Link href={item.href} className="min-w-0 flex-1 no-underline hover:no-underline">
        <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
        {item.body && <span className="block text-[11px] leading-snug text-muted">{item.body}</span>}
      </Link>
      <button
        type="button"
        onClick={() => hide(item.id)}
        aria-label={`${L.notifDismiss}: ${item.title}`}
        className="grid size-5 shrink-0 place-items-center rounded-full text-[15px] leading-none text-muted transition-colors hover:bg-fill hover:text-ink"
      >
        ×
      </button>
    </li>
  );

  return (
    <div className="fixed right-3 bottom-3 z-40 flex w-[min(380px,calc(100vw-1.5rem))] flex-col items-stretch gap-2 sm:right-4 sm:bottom-4">
      {visible.length > 1 && open && (
        <div className="animate-rise overflow-hidden rounded-card border border-line bg-solid shadow-lift" role="region" aria-label={L.notifTitle}>
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <p className="m-0 text-[13px] font-semibold">{L.notifTitle}</p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={hideAll} className="rounded-control px-2 py-0.5 text-[12px] text-muted transition-colors hover:bg-fill hover:text-ink">
                {L.notifDismissAll}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={L.notifClose}
                className="grid size-6 place-items-center rounded-full text-[16px] leading-none text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                ×
              </button>
            </div>
          </div>
          <ul className="m-0 max-h-[min(55vh,380px)] list-none overflow-y-auto p-1.5">{visible.map((item) => row(item, true))}</ul>
          {footHref && footLabel && (
            <div className="border-t border-line px-3 py-2">
              <Link href={footHref} className="text-[12px] font-medium">
                {footLabel}
              </Link>
            </div>
          )}
        </div>
      )}

      {visible.length === 1 ? (
        <div className="animate-rise rounded-card border border-line bg-solid p-1.5 shadow-lift" role="status">
          <ul className="m-0 list-none p-0">{row(visible[0], true)}</ul>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          className="animate-rise flex w-full items-center gap-2.5 rounded-full border border-line bg-solid py-2 pr-2.5 pl-2.5 text-left shadow-lift transition-colors hover:bg-fill"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-tint text-accent-ink" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-[1.9] [stroke-linecap:round] [stroke-linejoin:round]">
              <path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" />
              <path d="M10.3 20a2 2 0 0 0 3.4 0" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{L.notifMore.replace('{n}', String(visible.length))}</span>
            <span className="block truncate text-[11px] text-muted">{open ? L.notifClose : L.notifOpenHint}</span>
          </span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold text-on-accent" aria-hidden="true">
            {visible.length}
          </span>
        </button>
      )}
    </div>
  );
}
