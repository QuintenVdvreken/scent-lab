'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
export function NavLink({ href, label, exact, icon }: { href: string; label: string; exact?: boolean; icon?: ReactNode }) {
  const p = usePathname(); const on = exact ? p === href : p.startsWith(href);
  return <Link href={href} aria-current={on ? 'page' : undefined}>{icon}{label}</Link>;
}
