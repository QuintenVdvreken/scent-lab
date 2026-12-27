import type { Metadata } from 'next';
import { getT } from '@/lib/i18n';
import type { Key } from '@/lib/i18n/dict';

/** Titel van het browsertabblad uit de woordenlijst, in de taal van de gebruiker. De layout zet er "· Scent Lab" achter. */
export const titled = (key: Key) => async (): Promise<Metadata> => {
  const { t } = await getT();
  return { title: t(key) };
};

/** Plaatje bij een gedeelde link. Een pagina met een eigen openGraph moet het zelf meegeven: Next voegt die niet samen. */
export const OG_IMAGE = { url: '/og.png', width: 1200, height: 630, alt: 'Scent Lab' };

/** Het publieke adres van de app, voor links in metadata. */
export function siteUrl(): URL {
  const raw = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  try {
    return new URL(raw);
  } catch {
    return new URL('http://localhost:3000');
  }
}
