import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getT } from '@/lib/i18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { isAccent, isDensity, isLook, parseGlass } from '@/lib/prefs';
import { siteUrl } from '@/lib/site/meta';
import { lText } from '@/lib/i18n/wp/l';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t, l } = await getT();
  const description = lText(l === 'nl').lMetaDescription;
  return {
    metadataBase: siteUrl(),
    title: { default: t('title'), template: '%s · Scent Lab' },
    description,
    applicationName: 'Scent Lab',
    openGraph: { type: 'website', siteName: 'Scent Lab', title: t('title'), description, images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Scent Lab' }] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { l } = await getT();
  const jar = await cookies();
  const theme = jar.get('theme')?.value;
  const accent = jar.get('accent')?.value;
  const density = jar.get('density')?.value;
  const look = jar.get('look')?.value;
  const glass = parseGlass(jar.get('glass')?.value);
  const rail = jar.get('rail')?.value === '1';
  return (
    <html
      lang={l}
      data-theme={theme === 'light' || theme === 'dark' ? theme : 'system'}
      data-accent={isAccent(accent) ? accent : 'blue'}
      data-density={isDensity(density) ? density : 'comfortable'}
      data-look={isLook(look) ? look : 'classic'}
      data-rail={rail ? '1' : '0'}
      style={{ ['--glass-k' as string]: glass / 100 }}
    >
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body>
        <MotionProvider>
          <ToastProvider>{children}</ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
