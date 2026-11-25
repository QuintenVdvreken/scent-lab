import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getT } from '@/lib/i18n';
import './globals.css';
export async function generateMetadata(): Promise<Metadata> { const { t } = await getT(); return { title: t('title') }; }
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { l } = await getT();
  const theme = (await cookies()).get('theme')?.value;
  return (
    <html lang={l} data-theme={theme === 'light' || theme === 'dark' ? theme : 'system'}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700&family=Instrument+Sans:wght@400;500;600&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
