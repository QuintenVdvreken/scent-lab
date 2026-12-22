'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PanelLeft } from 'lucide-react';
import { LogoMark } from '@/components/ui/Logo';
import { ICONS } from '@/components/ui/Tile';
import { NavLink, isActive } from '@/components/ui/NavLink';
import { usePendingPath } from '@/components/ui/NavProgress';
import UserMenu from '@/components/layout/UserMenu';
import NotificationBell from '@/components/layout/NotificationBell';
import { NewIdeaLink } from '@/components/formulas/NewIdeaDialog';
import type { NotifyItem } from '@/lib/notifications';
import { Drawer, buttonClass, cx } from '@/components/ui';
import * as D from '@/lib/i18n/wp/d';

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
  disabled?: boolean;
  hint?: string;
  /** Module staat uit: het item blijft zichtbaar maar stil, de pagina zegt hoe je hem aanzet. */
  quiet?: boolean;
}

interface AppSidebarProps {
  brand: string;
  groups: { label: string; items: NavItem[] }[];
  account: { name: string; email: string; locale: 'nl' | 'en'; L: Record<string, string> };
  newLabel: string;
  searchLabel: string;
  notifications?: NotifyItem[];
}

/** Een lijnicoon in de kleur van de tekst; het actieve onderdeel krijgt de accentkleur. */
function Icon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[18px] shrink-0 fill-none stroke-current stroke-[1.75] [stroke-linecap:round] [stroke-linejoin:round]"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function Navigation({ groups, onNavigate, label }: {
  groups: AppSidebarProps['groups'];
  onNavigate?: () => void;
  label: string;
}) {
  return (
    <nav className="flex flex-col gap-5 rail:gap-3" aria-label={label}>
      {groups.map((group, index) => (
        <div key={group.label}>
          <p className="mb-1 px-2.5 text-xs font-medium text-muted rail:sr-only">{group.label}</p>
          {index > 0 && <hr className="mx-auto mb-3 hidden w-8 border-line rail:block" aria-hidden="true" />}
          <div className="flex flex-col gap-0.5">
            {group.items.map((entry) =>
              entry.disabled ? (
                <span
                  key={entry.href}
                  className="flex h-8 items-center gap-2.5 rounded-control px-2.5 text-sm whitespace-nowrap text-muted/55"
                  aria-disabled="true"
                >
                  <Icon name={entry.icon} />
                  {entry.label}
                </span>
              ) : (
                <NavLink
                  key={entry.href}
                  href={entry.href}
                  label={entry.label}
                  exact={entry.exact}
                  icon={<Icon name={entry.icon} />}
                  onNavigate={onNavigate}
                  quiet={entry.quiet}
                />
              ),
            )}
          </div>
        </div>
      ))}
    </nav>
  );
}

const PLUS = (
  <svg viewBox="0 0 20 20" className="size-4 shrink-0 fill-none stroke-current stroke-[1.9] [stroke-linecap:round]" aria-hidden="true">
    <path d="M10 4v12M4 10h12" />
  </svg>
);
const LOUPE = (
  <svg viewBox="0 0 24 24" className="size-[17px] shrink-0 fill-none stroke-current stroke-[1.8] [stroke-linecap:round]" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </svg>
);

/** Zijbalk in- of uitklappen op een groot scherm; onthouden in een cookie zoals thema en accent. */
function setRail(on: boolean) {
  document.documentElement.dataset.rail = on ? '1' : '0';
  document.cookie = `rail=${on ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
}

/** Vijf vaste plekken onderaan op een telefoon; de rest zit achter Meer. */
const DOCK = ['/app', '/app/atelier', '/app/materials', '/app/batches'];

function PhoneDock({ groups, moreLabel, label, onMore, menuOpen }: { groups: AppSidebarProps['groups']; moreLabel: string; label: string; onMore: () => void; menuOpen: boolean }) {
  const current = usePathname();
  const pathname = usePendingPath() ?? current;
  const items = groups.flatMap((group) => group.items).filter((item) => DOCK.includes(item.href));
  const inDock = items.some((item) => isActive(pathname, item.href, item.exact));
  return (
    <nav
      aria-label={label}
      className="glass fixed inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom))] z-40 grid h-[62px] grid-cols-5 rounded-[28px] p-1.5 md:hidden"
    >
      {items.map((item) => {
        const active = isActive(pathname, item.href, item.exact);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className="press flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[22px] text-2xs font-medium text-ink/70 hover:no-underline aria-[current=page]:bg-accent/12 aria-[current=page]:text-accent-ink"
          >
            <Icon name={item.icon} />
            <span className="max-w-full truncate">{item.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onMore}
        aria-expanded={menuOpen}
        className={cx(
          'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-shell text-2xs font-medium tracking-[-.01em] text-ink/70 transition-colors',
          !inDock && 'bg-accent/12 text-accent-ink',
        )}
      >
        <svg viewBox="0 0 24 24" className="size-[18px] fill-current" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="18.5" cy="12" r="1.7" />
        </svg>
        {moreLabel}
      </button>
    </nav>
  );
}

export default function AppSidebar({ brand, groups, account, newLabel, searchLabel, notifications = [] }: AppSidebarProps) {
  const [open, setOpen] = useState(false);
  const openSearch = () => window.dispatchEvent(new Event('scentlab:search'));
  const nl = account.locale === 'nl';

  return (
    <>
      {/* Telefoon: dunne glazen balk bovenaan, tabbalk onderaan */}
      <header className="sticky top-0 z-40 flex h-12 items-center gap-1 border-b border-line/60 bg-[var(--glass)] px-3 backdrop-blur-2xl backdrop-saturate-[1.8] md:hidden">
        <Link href="/app" className="flex items-center gap-2 text-md font-semibold tracking-[-.02em] text-ink hover:no-underline">
          <LogoMark size={20} />
          {brand}
        </Link>
        <span className="flex-1" />
        <NotificationBell items={notifications} nl={nl} align="right" />
        <button
          type="button"
          onClick={openSearch}
          aria-label={searchLabel}
          title={searchLabel}
          className="grid size-9 place-items-center rounded-full text-ink transition-colors hover:bg-fill"
        >
          {LOUPE}
        </button>
        <NewIdeaLink className="grid size-9 place-items-center rounded-full text-ink transition-colors hover:bg-fill hover:no-underline">
          {PLUS}
          <span className="sr-only">{newLabel}</span>
        </NewIdeaLink>
      </header>
      <PhoneDock groups={groups} moreLabel={nl ? 'Meer' : 'More'} label={(nl ? D.nl : D.en).dTabBar} onMore={() => setOpen(true)} menuOpen={open} />

      {/* Telefoon: alles wat niet in de tabbalk past */}
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Menu"
        phone="sheet"
        size="xs"
        ask={false}
        bodyClassName="flex flex-col gap-4 p-3 pb-5"
        className="md:hidden"
      >
        <Navigation groups={groups} onNavigate={() => setOpen(false)} label={nl ? 'Hoofdnavigatie' : 'Main navigation'} />
        <div className="border-t border-line pt-3">
          <UserMenu name={account.name} email={account.email} locale={account.locale} L={account.L} />
        </div>
      </Drawer>

      {/* Tablet en groter: zwevende glazen zijbalk, smal op een tablet of als je hem inklapt */}
      <aside className="sidebar sticky top-0 z-30 hidden h-dvh border-r border-line md:block">
        <div className="flex h-full flex-col">
          <div className="px-3 pt-3.5 pb-3 rail:px-2">
            <div className="flex items-center gap-1 rail:flex-col rail:gap-2">
              <Link
                href="/app"
                title={brand}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-2 py-1.5 text-md font-semibold tracking-[-.02em] text-ink transition-colors hover:bg-fill hover:no-underline rail:flex-none rail:px-1.5"
              >
                <LogoMark size={24} />
                <span className="rail:sr-only">{brand}</span>
              </Link>
              <NotificationBell items={notifications} nl={nl} />
            </div>
            <NewIdeaLink className={buttonClass('secondary', 'md', 'mt-3 w-full rail:mx-auto rail:size-10 rail:px-0')}>
              {PLUS}
              <span className="rail:sr-only">{newLabel}</span>
            </NewIdeaLink>
            <button
              type="button"
              onClick={openSearch}
              title={searchLabel}
              className="mt-2 flex h-9 w-full items-center gap-2 rounded-control bg-fill px-3 text-sm text-muted transition-colors hover:text-ink rail:mx-auto rail:size-10 rail:justify-center rail:px-0"
            >
              {LOUPE}
              <span className="flex-1 text-left rail:sr-only">{searchLabel}</span>
              <kbd className="rounded-sm border border-line bg-solid px-1.5 py-px font-sans text-2xs text-muted rail:hidden">⌘K</kbd>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3 pb-4 rail:px-2">
            <Navigation groups={groups} label={nl ? 'Hoofdnavigatie' : 'Main navigation'} />
          </div>
          <div className="flex flex-col gap-1 border-t border-line p-2.5">
            <UserMenu name={account.name} email={account.email} locale={account.locale} L={account.L} />
            <button
              type="button"
              onClick={() => setRail(document.documentElement.dataset.rail !== '1')}
              className="hidden h-8 items-center gap-2 rounded-control px-2 text-xs text-muted transition-colors hover:bg-fill hover:text-ink lg:flex rail:justify-center"
              title={nl ? 'Zijbalk in- of uitklappen' : 'Collapse or expand the sidebar'}
            >
              <PanelLeft className="size-4 shrink-0" aria-hidden="true" />
              <span className="rail:sr-only">{nl ? 'Zijbalk inklappen' : 'Collapse sidebar'}</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
