'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

interface NavLinkProps {
  href: string;
  label: string;
  exact?: boolean;
  icon?: ReactNode;
  onNavigate?: () => void;
}

/** Pagina's die onder hetzelfde menu-item vallen (Voorraad is een tabblad van Grondstoffen). */
const ALSO: Record<string, string[]> = { '/app/materials': ['/app/stock'] };

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : [href, ...(ALSO[href] ?? [])].some((path) => pathname.startsWith(path));
}

export function NavLink({ href, label, exact, icon, onNavigate }: NavLinkProps) {
  const pathname = usePathname();
  const active = isActive(pathname, href, exact);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex h-9 items-center gap-2.5 rounded-[12px] px-2.5 text-[13px] whitespace-nowrap text-ink/75 transition-colors hover:bg-fill hover:text-ink hover:no-underline',
        'aria-[current=page]:bg-accent/12 aria-[current=page]:font-medium aria-[current=page]:text-accent-ink',
        'rail:h-11 rail:justify-center rail:px-0',
      )}
    >
      {icon}
      <span className="rail:sr-only">{label}</span>
    </Link>
  );
}
