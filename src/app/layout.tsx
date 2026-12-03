import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getT } from '@/lib/i18n';
import { ToastProvider } from '@/components/ui/ToastProvider';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t('title') };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { l } = await getT();
  const theme = (await cookies()).get('theme')?.value;
  return (
    <html lang={l} data-theme={theme === 'light' || theme === 'dark' ? theme : 'system'}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
      </head>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
