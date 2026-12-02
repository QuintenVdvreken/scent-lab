'use client';

import Link from 'next/link';
import { logout } from '@/app/actions/auth';
import { cx } from '@/components/ui';

interface UserMenuProps {
  name: string;
  email: string;
  locale: 'nl' | 'en';
  L: Record<string, string>;
}

export default function UserMenu({ name, email, L }: UserMenuProps) {
  const label = name.trim() || email;
  const initial = (label.trim()[0] ?? '?').toUpperCase();

  return (
    <div className="rounded-card border border-line bg-fill/40 p-2.5 backdrop-blur">
      <div className="flex items-center gap-2.5">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,var(--blue),#8B5CF6)] text-[13px] font-semibold text-white shadow-soft"
          aria-hidden="true"
        >
          {initial}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate text-[13px] leading-tight text-ink">{label}</strong>
          {name.trim() ? <small title={email} className="block truncate text-[11px] leading-tight text-muted">{email}</small> : null}
        </span>
      </div>
      <div className="mt-2 flex gap-1.5">
        <Link
          href="/app/settings"
          className="flex flex-1 items-center justify-center gap-1.5 rounded-control bg-surface px-2 py-1.5 text-[12px] font-medium text-ink shadow-soft transition-colors hover:bg-tint hover:text-accent-ink hover:no-underline"
        >
          <svg viewBox="0 0 16 16" fill="none" className="size-[13px]" aria-hidden="true">
            <path d="M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" stroke="currentColor" strokeWidth="1.4" />
            <path d="M13.2 9.2a1.1 1.1 0 0 0 .22 1.2l.04.04a1.3 1.3 0 1 1-1.84 1.84l-.04-.04a1.1 1.1 0 0 0-1.2-.22 1.1 1.1 0 0 0-.7 1v.1a1.3 1.3 0 0 1-2.6 0v-.1a1.1 1.1 0 0 0-.73-1 1.1 1.1 0 0 0-1.2.22l-.04.04a1.3 1.3 0 1 1-1.84-1.84l.04-.04a1.1 1.1 0 0 0 .22-1.2 1.1 1.1 0 0 0-1-.7h-.1a1.3 1.3 0 0 1 0-2.6h.1a1.1 1.1 0 0 0 1-.73 1.1 1.1 0 0 0-.22-1.2l-.04-.04a1.3 1.3 0 1 1 1.84-1.84l.04.04a1.1 1.1 0 0 0 1.2.22 1.1 1.1 0 0 0 .73-1V3a1.3 1.3 0 0 1 2.6 0v.1a1.1 1.1 0 0 0 .7 1 1.1 1.1 0 0 0 1.2-.22l.04-.04a1.3 1.3 0 1 1 1.84 1.84l-.04.04a1.1 1.1 0 0 0-.22 1.2 1.1 1.1 0 0 0 1 .7h.1a1.3 1.3 0 0 1 0 2.6h-.1a1.1 1.1 0 0 0-1 .73Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
          {L.settings}
        </Link>
        <form action={logout} className="flex-1">
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1.5 rounded-control bg-surface px-2 py-1.5 text-[12px] font-medium text-danger shadow-soft transition-colors hover:bg-danger/10"
          >
            <svg viewBox="0 0 16 16" fill="none" className="size-[13px]" aria-hidden="true">
              <path d="M6 2.5H4A1.5 1.5 0 0 0 2.5 4v8A1.5 1.5 0 0 0 4 13.5h2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M10.5 11.5 14 8l-3.5-3.5M14 8H6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {L.logout}
          </button>
        </form>
      </div>
    </div>
  );
}
