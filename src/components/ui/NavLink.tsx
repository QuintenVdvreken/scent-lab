'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';
import { usePendingPath } from '@/components/ui/NavProgress';

interface NavLinkProps {
  href: string;
  label: string;
  exact?: boolean;
  icon?: ReactNode;
  onNavigate?: () => void;
  /** Module staat uit: zichtbaar maar stil. */
  quiet?: boolean;
}

/** Pagina's die onder hetzelfde menu-item vallen (Voorraad is een tabblad van Grondstoffen, Mixlab van Collectie). */
const ALSO: Record<string, string[]> = {
  '/app/materials': ['/app/stock'],
  '/app/nose': ['/app/journal', '/app/training', '/app/blind'],
  '/app/collection': ['/app/mixlab'],
};

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : [href, ...(ALSO[href] ?? [])].some((path) => pathname.startsWith(path));
}

export function NavLink({ href, label, exact, icon, onNavigate, quiet }: NavLinkProps) {
  const pathname = usePathname();
  /* Meteen actief bij een klik, nog voor de nieuwe pagina er is. */
  const pending = usePendingPath();
  const active = isActive(pending ?? pathname, href, exact);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'press flex h-8 items-center gap-2.5 rounded-control px-2.5 text-sm whitespace-nowrap text-ink/85 hover:bg-fill hover:text-ink hover:no-underline [&_svg]:text-accent-ink',
        'aria-[current=page]:bg-tint aria-[current=page]:font-medium aria-[current=page]:text-ink',
        'rail:h-11 rail:justify-center rail:px-0',
        quiet && 'text-muted [&_svg]:text-muted',
      )}
    >
      {icon}
      <span className="rail:sr-only">{label}</span>
    </Link>
  );
}
