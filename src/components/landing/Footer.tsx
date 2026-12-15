import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { CONTACT_EMAIL } from '@/lib/site/legal';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

/** Voettekst van de publieke pagina's: homepage, privacy en voorwaarden. */
export async function SiteFooter() {
  const { t, l } = await getT();
  const E = l === 'nl' ? eNl : eEn;
  const link = 'inline-flex min-h-6 items-center text-muted no-underline transition-colors hover:text-ink hover:no-underline';
  return (
    <footer className="bg-solid py-8">
      <div className="mx-auto grid w-full max-w-[1120px] gap-4 border-t border-line px-5 pt-6 text-xs text-muted sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <span>
            <span className="font-semibold text-ink">{t('brand')}</span> · {E.eFootHobby}
          </span>
          <nav aria-label={E.eFootNav}>
            <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
              <li>
                <Link href="/privacy" className={link}>
                  {E.eFootPrivacy}
                </Link>
              </li>
              <li>
                <Link href="/terms" className={link}>
                  {E.eFootTerms}
                </Link>
              </li>
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} className={link}>
                  {E.eFootContact}
                </a>
              </li>
            </ul>
          </nav>
        </div>
        <p className="m-0">{t('disclaimer')}</p>
      </div>
    </footer>
  );
}
