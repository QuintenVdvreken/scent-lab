'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LogoMark } from '@/components/ui/Logo';
import { ICONS } from '@/components/ui/Tile';
import { NavLink } from '@/components/ui/NavLink';
import UserMenu from '@/components/layout/UserMenu';
import NotificationBell from '@/components/layout/NotificationBell';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';
import type { NotifyItem } from '@/lib/notifications';
import { cx } from '@/components/ui';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
  disabled?: boolean;
  hint?: string;
  /** Kleur van het icoontje, zodat elk deel van de app zijn eigen kleur heeft. */
  tone?: string;
}

interface AppSidebarProps {
  brand: string;
  groups: { label: string; items: NavItem[] }[];
  account: { name: string; email: string; locale: 'nl' | 'en'; L: Record<string, string> };
  newLabel: string;
  searchLabel: string;
  notifications?: NotifyItem[];
}

function Icon({ name, tone }: { name: string; tone?: string }) {
  const svg = (
    <svg
      viewBox="0 0 24 24"
      className={cx('shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round]', tone ? 'size-[15px] stroke-[2]' : 'size-[18px] stroke-[1.7]')}
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
  if (!tone) return svg;
  return (
    <span
      className="grid size-[24px] shrink-0 place-items-center rounded-[7px] text-white shadow-[inset_0_-1px_0_rgba(0,0,0,.15),0_1px_2px_rgba(0,0,0,.12)]"
      style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${tone} 82%, white), ${tone})` }}
      aria-hidden="true"
    >
      {svg}
    </span>
  );
}

function Navigation({ groups, onNavigate }: {
  groups: AppSidebarProps['groups'];
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-col gap-6" aria-label="Hoofdnavigatie">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-2.5 text-[12px] font-medium text-muted">{group.label}</p>
          <div className="flex flex-col gap-0.5">
            {group.items.map((entry) =>
              entry.disabled ? (
                <span
                  key={entry.href}
                  className="flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[13px] whitespace-nowrap text-muted/55"
                  aria-disabled="true"
                >
                  <Icon name={entry.icon} tone={entry.tone} />
                  {entry.label}
                  {entry.hint ? (
                    <span className="ml-auto rounded-full bg-fill px-1.5 py-0.5 text-[10px] font-medium text-muted">{entry.hint}</span>
                  ) : null}
                </span>
              ) : (
                <NavLink
                  key={entry.href}
                  href={entry.href}
                  label={entry.label}
                  exact={entry.exact}
                  icon={<Icon name={entry.icon} tone={entry.tone} />}
                  onNavigate={onNavigate}
                />
              ),
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}

export default function AppSidebar({ brand, groups, account, newLabel, searchLabel, notifications = [] }: AppSidebarProps) {
  const [open, setOpen] = useState(false);
  const openSearch = () => window.dispatchEvent(new Event('scentlab:search'));

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  return (
    <>
      {/* Mobiele topbar */}
      <header className="sticky top-0 z-40 flex h-12 items-center gap-3 border-b border-line bg-surface/85 px-3 backdrop-blur-xl lg:hidden">
        <Link href="/app" className="flex items-center gap-2 text-[14px] font-semibold tracking-[-.02em] text-ink hover:no-underline">
          <LogoMark size={20} />
          {brand}
        </Link>
        <span className="flex-1" />
        <NotificationBell items={notifications} nl={account.locale === 'nl'} align="right" />
        <button
          type="button"
          onClick={openSearch}
          aria-label={searchLabel}
          title={searchLabel}
          className="grid size-9 place-items-center rounded-control text-ink transition-colors hover:bg-fill"
        >
          <svg viewBox="0 0 24 24" className="size-[18px] fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Menu"
          aria-expanded={open}
          className="grid size-9 place-items-center rounded-control text-ink transition-colors hover:bg-fill"
        >
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </header>

      {/* Mobiele drawer */}
      {open && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button type="button" className="absolute inset-0 bg-black/30 backdrop-blur-sm" aria-label="Sluiten" onClick={() => setOpen(false)} />
                      <div className="animate-rise absolute inset-y-0 left-0 flex w-[280px] max-w-[86vw] flex-col border-r border-line bg-solid/95 p-3 pb-5 shadow-lift backdrop-blur-xl">
            <div className="mb-4 flex items-center justify-between px-1 py-1">
              <Link href="/app" className="flex items-center gap-2 text-[15px] font-semibold tracking-[-.02em] text-ink hover:no-underline" onClick={() => setOpen(false)}>
                <LogoMark size={22} />
                {brand}
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Sluiten"
                className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <NewIdeaLink
              onOpen={() => setOpen(false)}
              className="mb-4 flex h-9 items-center justify-center gap-1.5 rounded-control bg-accent text-[13px] font-medium text-white shadow-soft transition-all hover:brightness-110 active:scale-[.98] hover:no-underline"
            >
              <svg viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
                <path d="M10 4v12M4 10h12" />
              </svg>
              {newLabel}
            </NewIdeaLink>
            <div className="flex-1 overflow-y-auto">
              <Navigation groups={groups} onNavigate={() => setOpen(false)} />
            </div>
            <div className="mt-4">
              <UserMenu name={account.name} email={account.email} locale={account.locale} L={account.L} />
            </div>
          </div>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="sticky top-0 z-30 hidden h-dvh flex-col border-r border-line bg-solid lg:flex">
        <div className="px-3 pt-4 pb-3">
          <div className="flex items-center gap-1">
            <Link href="/app" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-2 py-1.5 text-[15px] font-semibold tracking-[-.02em] text-ink transition-colors hover:bg-fill hover:no-underline">
              <LogoMark size={24} />
              {brand}
            </Link>
            <NotificationBell items={notifications} nl={account.locale === 'nl'} />
          </div>
          <NewIdeaLink
            className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-control bg-accent text-[13px] font-medium text-white shadow-soft transition-all hover:brightness-110 active:scale-[.98] hover:no-underline"
          >
            <svg viewBox="0 0 20 20" className="size-4 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            {newLabel}
          </NewIdeaLink>
          <button
            type="button"
            onClick={openSearch}
            className="mt-2 flex h-8 w-full items-center gap-2 rounded-control border border-line bg-fill/50 px-2.5 text-[12px] text-muted transition-colors hover:bg-fill hover:text-ink"
          >
            <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            <span className="flex-1 text-left">{searchLabel}</span>
            <kbd className="rounded border border-line bg-solid px-1 py-px font-sans text-[10px] text-muted">⌘K</kbd>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <Navigation groups={groups} />
        </div>
        <div className="border-t border-line/70 p-3">
          <UserMenu name={account.name} email={account.email} locale={account.locale} L={account.L} />
        </div>
      </aside>
    </>
  );
}
