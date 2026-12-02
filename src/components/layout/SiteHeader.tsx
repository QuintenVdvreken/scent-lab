import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { getUser } from '@/lib/db/server';
import { LangSwitch } from '@/components/layout/LangSwitch';
import { ButtonLink } from '@/components/ui';
import { LogoMark } from '@/components/ui/Logo';

export async function SiteHeader() {
  const { t } = await getT();
  const user = await getUser();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface backdrop-blur-xl">
      <div className="mx-auto flex h-12 w-full max-w-[1040px] items-center gap-6 px-6">
        <Link href="/" className="flex items-center gap-2 text-[1.1rem] font-semibold tracking-[-.02em] text-ink hover:no-underline">
          <LogoMark size={22} />
          {t('brand')}
        </Link>
        <span className="flex-1" />
        <nav className="flex items-center gap-3" aria-label={t('brand')}>
          <LangSwitch />
          {user ? (
            <ButtonLink href="/app" variant="primary" size="sm">
              {t('navApp')}
            </ButtonLink>
          ) : (
            <>
              <Link href="/login" className="text-muted hover:text-ink hover:no-underline">
                {t('navLogin')}
              </Link>
              <ButtonLink href="/signup" variant="primary" size="sm">
                {t('navSignup')}
              </ButtonLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
