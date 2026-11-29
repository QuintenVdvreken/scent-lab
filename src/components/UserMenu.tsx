'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { logout } from '@/app/actions/auth';
import { setLocale } from '@/app/actions/prefs';

export default function UserMenu({ name, email, locale, L }: { name: string; email: string; locale: 'nl' | 'en'; L: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const label = name.trim() || email;
  const initial = (label.trim()[0] ?? '?').toUpperCase();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="user" ref={box}>
      <button type="button" className="user-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">{initial}</span>
        <span className="user-txt"><strong>{label}</strong>{name.trim() ? <small>{email}</small> : null}</span>
        <span className="chev" aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="user-menu" role="menu">
          <Link role="menuitem" href="/app/settings" onClick={() => setOpen(false)}>{L.settings}</Link>
          <a role="menuitem" href="/api/export">{L.exportBtn}</a>
          <div className="lang-row"><span>{L.sLang}</span>
            <form action={setLocale} className="chips">
              {(['nl', 'en'] as const).map((x) => <button key={x} name="locale" value={x} aria-pressed={x === locale} className="chip" role="menuitem">{x.toUpperCase()}</button>)}
            </form>
          </div>
          <div className="sep" />
          <form action={logout}><button type="submit" role="menuitem" className="danger">{L.logout}</button></form>
        </div>
      )}
    </div>
  );
}
