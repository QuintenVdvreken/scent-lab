'use client';

import './globals.css';
import { ErrorState } from '@/components/ui/ErrorState';

/** Vangt fouten in de hoofdindeling zelf; heeft daarom een eigen <html>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" data-theme="system" data-look="classic">
      <body className="bg-app px-6">
        <ErrorState reset={reset} digest={error.digest} />
      </body>
    </html>
  );
}
