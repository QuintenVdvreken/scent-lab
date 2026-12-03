import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { getUser } from '@/lib/db/server';
import { LangSwitch } from '@/components/layout/LangSwitch';
import { ButtonLink } from '@/components/ui';
import { LogoMark } from '@/components/ui/Logo';

export async function SiteHeader() {
  const { t, l } = await getT();
  const user = await getUser();
  const nl = l === 'nl';

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-[1160px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand */}
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 text-[1.05rem] font-semibold tracking-[-.02em] whitespace-nowrap text-ink hover:no-underline"
        >
          <LogoMark size={20} />
          <span>{t('brand')}</span>
        </Link>

        {/* Zone 2: Concise navigation links (desktop) */}
        <nav className="hidden items-center gap-6 text-[13px] font-medium text-muted md:flex" aria-label={t('brand')}>
          <a href="#demo" className="whitespace-nowrap transition-colors hover:text-ink">
            {t('navDemo')}
          </a>
          <a href="#capabilities" className="whitespace-nowrap transition-colors hover:text-ink">
            {t('navFeatures')}
          </a>
          <a href="#workflow" className="whitespace-nowrap transition-colors hover:text-ink">
            {nl ? 'Werkwijze' : 'Workflow'}
          </a>
        </nav>

        {/* Zone 3: Language + Primary action */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <LangSwitch />
          {user ? (
            <ButtonLink href="/app" variant="primary" size="sm" className="whitespace-nowrap">
              {t('navApp')}
            </ButtonLink>
          ) : (
            <>
              <Link
                href="/login"
                className="px-1.5 text-[13px] font-medium whitespace-nowrap text-muted transition-colors hover:text-ink"
              >
                {t('navLogin')}
              </Link>
              <ButtonLink href="/signup" variant="primary" size="sm" className="whitespace-nowrap">
                {t('navSignup')}
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
