import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { getUser } from '@/lib/supabase/server';
import { logout } from '@/app/actions/auth';
import { LangSwitch } from '@/components/LangSwitch';
import { NavLink } from '@/components/NavLink';
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect('/login');
  const { t } = await getT();
  const soon = ['atelier', 'materials', 'stock', 'batches', 'journal'] as const;
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/app" className="brand">{t('brand')}</Link>
        <NavLink href="/app/mixlab" label={t('mixlab')} /><NavLink href="/app/collection" label={t('collection')} /><NavLink href="/app/log" label={t('logTitle')} />
        {soon.map((k) => <span key={k} className="off" aria-disabled="true">{t(k)}<small>{t('soon')}</small></span>)}
        <NavLink href="/app/settings" label={t('settings')} />
        <div className="bottom"><LangSwitch /><span className="muted" style={{ fontSize: '.8rem', wordBreak: 'break-all' }}>{user.email}</span>
          <form action={logout}><button className="btn sm" style={{ width: '100%' }}>{t('logout')}</button></form></div>
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}
