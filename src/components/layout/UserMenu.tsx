'use client';

import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions/auth';

interface UserMenuProps {
  name: string;
  email: string;
  locale: 'nl' | 'en';
  L: Record<string, string>;
}

/** Wie er ingelogd is: naar je instellingen, of uitloggen. In de smalle zijbalk alleen de initiaal. */
export default function UserMenu({ name, email, L }: UserMenuProps) {
  const label = name.trim() || email;
  const initial = (label.trim()[0] ?? '?').toUpperCase();

  return (
    <div className="flex items-center gap-1 rail:flex-col">
      <Link
        href="/app/settings"
        title={L.settings}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] p-1.5 text-ink transition-colors hover:bg-fill hover:no-underline rail:flex-none"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/14 text-[13px] font-semibold text-accent-ink" aria-hidden="true">
          {initial}
        </span>
        <span className="min-w-0 flex-1 rail:sr-only">
          <strong className="block truncate text-[13px] leading-tight font-medium">{label}</strong>
          <small className="block truncate text-[11.5px] leading-tight text-muted">{L.settings}</small>
        </span>
      </Link>
      <form action={logout}>
        <button
          type="submit"
          title={L.logout}
          aria-label={L.logout}
          className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
        >
          <LogOut className="size-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
