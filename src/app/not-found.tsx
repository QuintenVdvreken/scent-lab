import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { getUser } from '@/lib/db/server';
import { lText } from '@/lib/i18n/wp/l';
import { buttonClass } from '@/components/ui';

/** Eigen 404 in dezelfde stijl als het foutscherm. */
export default async function NotFound() {
  const { l } = await getT();
  const nl = l === 'nl';
  const user = await getUser();
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center px-6 text-center animate-enter">
      <p className="mb-3 font-mono text-sm text-muted">404</p>
      <h1 className="text-xl">{nl ? 'Deze pagina bestaat niet' : 'This page doesn’t exist'}</h1>
      <p className="mt-2 text-base text-muted">
        {nl ? 'De link klopt niet meer of de pagina is verplaatst.' : 'The link may be out of date, or the page has moved.'}
      </p>
      <div className="mt-6 flex justify-center">
        <Link href={user ? '/app' : '/'} className={buttonClass('primary')}>
          {user ? (nl ? 'Naar het dashboard' : 'Go to dashboard') : lText(nl).lHome}
        </Link>
      </div>
    </main>
  );
}
