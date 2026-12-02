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

export function NavLink({ href, label, exact, icon, onNavigate }: NavLinkProps) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname.startsWith(href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex h-9 items-center gap-2.5 rounded-control border-l-2 border-transparent px-2.5 text-[13px] whitespace-nowrap text-muted transition-colors hover:bg-fill hover:text-ink hover:no-underline',
        'aria-[current=page]:border-accent aria-[current=page]:bg-accent/10 aria-[current=page]:font-medium aria-[current=page]:text-accent-ink',
      )}
    >
      {icon}
      {label}
    </Link>
  );
}
