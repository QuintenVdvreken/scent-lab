'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { logout } from '@/app/actions/auth';
import { setLocale } from '@/app/actions/prefs';
import { cx } from './ui';

interface UserMenuProps {
  name: string;
  email: string;
  locale: 'nl' | 'en';
  L: Record<string, string>;
}

const item = 'flex w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-[13px] no-underline transition-colors hover:bg-fill hover:no-underline';

const Icon = ({ children }: { children: React.ReactNode }) => (
  <span className="grid size-[18px] shrink-0 place-items-center text-muted" aria-hidden="true">
    {children}
  </span>
);

export default function UserMenu({ name, email, locale, L }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const label = name.trim() || email;
  const initial = (label.trim()[0] ?? '?').toUpperCase();

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="relative mt-2 w-full p-1 lg:mt-auto" ref={box}>
      <button
        type="button"
        className="group flex w-full items-center gap-3 rounded-card border border-line bg-fill/60 p-2.5 text-left backdrop-blur transition-all hover:border-accent/40 hover:bg-tint"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--blue),#8B5CF6)] text-[14px] font-semibold text-white shadow-soft ring-2 ring-white/40"
          aria-hidden="true"
        >
          {initial}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[13px] leading-tight text-ink">{label}</strong>
          {name.trim() ? <small className="block truncate text-[11px] leading-tight text-muted">{email}</small> : null}
        </span>
        <svg
          className={cx('size-4 shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')}
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
        >
          <path d="M5 7.5 10 12.5 15 7.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="animate-pop absolute right-0 left-0 z-50 mt-2 grid gap-0.5 rounded-shell border border-line bg-solid/90 p-2 shadow-lift backdrop-blur-xl lg:bottom-full lg:top-auto lg:mb-2 lg:mt-0"
        >
          <div className="mb-1 flex items-center gap-3 rounded-control bg-fill/50 px-3 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--blue),#8B5CF6)] text-[14px] font-semibold text-white">
              {initial}
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-[13px] text-ink">{label}</strong>
              <small className="block truncate text-[11px] text-muted">{email}</small>
            </span>
          </div>

          <Link role="menuitem" href="/app/settings" className={item} onClick={() => setOpen(false)}>
            <Icon>
              <svg viewBox="0 0 20 20" fill="none" className="size-[16px]">
                <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.5" />
                <path d="M16.4 11.4a1.4 1.4 0 0 0 .28 1.54l.05.05a1.7 1.7 0 1 1-2.4 2.4l-.05-.05a1.4 1.4 0 0 0-1.54-.28 1.4 1.4 0 0 0-.85 1.28V17a1.7 1.7 0 1 1-3.4 0v-.1a1.4 1.4 0 0 0-.92-1.28 1.4 1.4 0 0 0-1.54.28l-.05.05a1.7 1.7 0 1 1-2.4-2.4l.05-.05a1.4 1.4 0 0 0 .28-1.54 1.4 1.4 0 0 0-1.28-.85H3a1.7 1.7 0 0 1 0-3.4h.1a1.4 1.4 0 0 0 1.28-.92 1.4 1.4 0 0 0-.28-1.54l-.05-.05a1.7 1.7 0 1 1 2.4-2.4l.05.05a1.4 1.4 0 0 0 1.54.28 1.4 1.4 0 0 0 .92-1.28V3a1.7 1.7 0 0 1 3.4 0v.1a1.4 1.4 0 0 0 .85 1.28 1.4 1.4 0 0 0 1.54-.28l.05-.05a1.7 1.7 0 1 1 2.4 2.4l-.05.05a1.4 1.4 0 0 0-.28 1.54 1.4 1.4 0 0 0 1.28.85H17a1.7 1.7 0 0 1 0 3.4h-.1a1.4 1.4 0 0 0-1.28.92Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
            </Icon>
            {L.settings}
          </Link>
          <a role="menuitem" href="/api/export" className={item} onClick={() => setOpen(false)}>
            <Icon>
              <svg viewBox="0 0 20 20" fill="none" className="size-[16px]">
                <path d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 14v1.5A1.5 1.5 0 0 0 5.5 17h9A1.5 1.5 0 0 0 16 15.5V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </Icon>
            {L.exportBtn}
          </a>

          <div className="my-1 flex items-center justify-between gap-3 rounded-control bg-fill/40 px-3 py-2">
            <span className="flex items-center gap-2 text-[12px] text-muted">
              <svg viewBox="0 0 20 20" fill="none" className="size-[14px]">
                <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
                <path d="M2.5 10h15" stroke="currentColor" strokeWidth="1.3" />
              </svg>
              {L.sLang}
            </span>
            <form action={setLocale} className="flex gap-1">
              {(['nl', 'en'] as const).map((x) => (
                <button
                  key={x}
                  name="locale"
                  value={x}
                  aria-pressed={x === locale}
                  className="rounded-md px-2 py-1 text-[11px] font-medium text-muted transition-colors aria-pressed:bg-accent aria-pressed:text-white"
                >
                  {x.toUpperCase()}
                </button>
              ))}
            </form>
          </div>

          <div className="my-1 h-px bg-line" />
          <form action={logout}>
            <button type="submit" role="menuitem" className={cx(item, 'text-danger hover:bg-danger/10')}>
              <Icon>
                <svg viewBox="0 0 20 20" fill="none" className="size-[16px]">
                  <path d="M7.5 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M13 13.5 16.5 10 13 6.5M16.5 10H8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Icon>
              {L.logout}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
