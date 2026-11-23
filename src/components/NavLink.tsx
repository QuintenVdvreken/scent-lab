'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function NavLink({ href, label, exact }: { href: string; label: string; exact?: boolean }) {
  const p = usePathname(); const on = exact ? p === href : p.startsWith(href);
  return <Link href={href} aria-current={on ? 'page' : undefined}>{label}</Link>;
}
