'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, Check, FlaskConical, Hourglass, Settings2, X } from 'lucide-react';
import { cx } from '@/components/ui';
import type { NotifyItem } from '@/lib/notifications';
import * as D from '@/lib/i18n/wp/d';

/** Wat je wegklikt, blijft weg tot de situatie verandert (dan krijgt de melding een nieuwe sleutel). */
const STORE = 'scent-notifications-hidden';

const DOT: Record<NotifyItem['tone'], string> = {
  bad: 'bg-danger',
  warn: 'bg-warn',
  info: 'bg-accent',
};

/**
 * De bel: telt wat aandacht vraagt (rijping, voorraad) en toont het in een lijstje.
 * Wegklikken onthouden we in deze browser.
 */
export default function NotificationBell({ items, nl, align = 'left' }: { items: NotifyItem[]; nl: boolean; align?: 'left' | 'right' }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
      setHidden(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
    } catch {
      /* geen opslag: alles tonen */
    }
    setReady(true);
  }, []);

  /* Alleen bewaren wat nog bestaat, zodat een melding die later terugkomt opnieuw verschijnt. */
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
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    const onClick = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const visible = ready ? items.filter((item) => !hidden.includes(item.id)) : [];
  const count = visible.length;
  const d = nl ? D.nl : D.en;
  // Alleen zichtbare meldingen hebben een sluitknop, dus het id staat nog niet in de lijst.
  const hide = (id: string) => setHidden((current) => [...current, id]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={count ? d.dBellLabel.replace('{n}', String(count)) : d.dBell}
        className="relative grid size-9 place-items-center rounded-control text-ink transition-colors hover:bg-fill"
      >
        <Bell className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
        {count > 0 && (
          /* Het getal is hetzelfde als in het label; boven 99 toont het "99+". De knop draagt het label, de badge is decoratie. */
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 grid h-4 min-w-4 animate-pop-in place-items-center rounded-full bg-danger px-1 text-2xs leading-none font-semibold text-on-danger tabular-nums"
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={nl ? 'Meldingen' : 'Notifications'}
          className={cx(
            'card popover z-[70] w-auto animate-pop-in overflow-hidden rounded-card shadow-lift max-lg:fixed max-lg:inset-x-3 max-lg:top-14',
            'lg:absolute lg:top-full lg:mt-1.5 lg:w-[340px]',
            align === 'left' ? 'lg:left-0' : 'lg:right-0',
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <p className="m-0 text-base font-semibold text-ink">{nl ? 'Meldingen' : 'Notifications'}</p>
            {count > 1 && (
              <button
                type="button"
                onClick={() => setHidden((current) => [...current, ...visible.map((item) => item.id)])}
                className="-my-1 inline-flex min-h-7 items-center rounded-control px-1.5 text-sm font-medium text-accent-ink hover:underline"
              >
                {nl ? 'Alles gelezen' : 'Mark all read'}
              </button>
            )}
          </div>
          {count ? (
            <ul className="m-0 max-h-[min(420px,60dvh)] list-none overflow-y-auto p-1.5">
              {visible.map((item) => {
                const Icon = item.kind === 'mature' ? Hourglass : FlaskConical;
                return (
                  <li key={item.id} className="group flex items-start gap-2.5 rounded-control px-2.5 py-2 hover:bg-fill/60">
                    <span className="relative mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-fill text-muted">
                      <Icon className="size-3.5" aria-hidden="true" />
                      <span className={cx('absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-solid', DOT[item.tone])} aria-hidden="true" />
                    </span>
                    <Link href={item.href} onClick={() => setOpen(false)} className="min-w-0 flex-1 text-ink no-underline hover:no-underline">
                      <span className="block truncate text-sm font-semibold">{item.title}</span>
                      <span className="block text-sm leading-snug text-muted">{item.body}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => hide(item.id)}
                      aria-label={nl ? 'Melding wegklikken' : 'Dismiss notification'}
                      className="-my-0.5 grid size-7 shrink-0 place-items-center rounded-full text-muted transition hover:bg-fill hover:text-ink"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center gap-2.5 px-4 py-5 text-sm text-muted">
              <Check className="size-4 text-success-ink" aria-hidden="true" />
              {nl ? 'Niets dat aandacht vraagt.' : 'Nothing needs attention.'}
            </div>
          )}
          <Link
            href="/app/settings#meldingen"
            onClick={() => setOpen(false)}
            className="flex items-center gap-1.5 border-t border-line px-4 py-2.5 text-sm text-muted no-underline hover:bg-fill/50 hover:text-ink hover:no-underline"
          >
            <Settings2 className="size-3.5" aria-hidden="true" />
            {nl ? 'Meldingen instellen' : 'Notification settings'}
          </Link>
        </div>
      )}
    </div>
  );
}
