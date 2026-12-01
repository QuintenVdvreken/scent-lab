import Link from 'next/link';
import { dict, type Locale } from '@/lib/i18n/dict';
import { LangSwitch } from './LangSwitch';

export function AuthShell({ l, wide = false, children }: { l: Locale; wide?: boolean; children: React.ReactNode }) {
  const L = dict[l];
  return (
    <div className="auth-page">
      <div className="auth-aura" aria-hidden="true" />
      <header className="auth-top">
        <Link href="/" className="auth-brand"><span className="auth-mark" aria-hidden="true" />{L.brand}</Link>
        <span className="sp" />
        <LangSwitch />
        <Link href="/" className="auth-back">{L.authBack}</Link>
      </header>
      <main className={`auth-main${wide ? ' wide' : ''}`}>
        <aside className="auth-side">
          <h1>{L.authSideTitle}</h1>
          <p className="auth-side-sub">{L.authSideSub}</p>
          <ul className="auth-points">
            <li>{L.authP1}</li>
            <li>{L.authP2}</li>
            <li>{L.authP3}</li>
          </ul>
        </aside>
        <div className="auth-card">{children}</div>
      </main>
      <footer className="auth-foot">{L.disclaimer}</footer>
    </div>
  );
}
