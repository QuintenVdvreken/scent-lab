'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from './ui';

interface NavLinkProps {
  href: string;
  label: string;
  exact?: boolean;
  icon?: ReactNode;
}

export function NavLink({ href, label, exact, icon }: NavLinkProps) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex h-8 items-center gap-3 rounded-control px-2 whitespace-nowrap text-ink transition-colors hover:bg-fill hover:no-underline',
        'aria-[current=page]:bg-tint aria-[current=page]:font-medium aria-[current=page]:text-accent-ink',
      )}
    >
      {icon}
      {label}
    </Link>
  );
}
