import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { getUser } from '@/lib/supabase/server';
import { LangSwitch } from './LangSwitch';
export async function SiteHeader() {
  const { t } = await getT(); const user = await getUser();
  return (
    <header className="site"><div className="wrap">
      <Link href="/" className="brand">{t('brand')}</Link><span className="sp" />
      <nav className="nav" aria-label={t('brand')}><LangSwitch />
        {user ? <Link className="btn primary sm" href="/app">{t('navApp')}</Link> : <><Link href="/login">{t('navLogin')}</Link><Link className="btn primary sm" href="/signup">{t('navSignup')}</Link></>}
      </nav>
    </div></header>
  );
}
