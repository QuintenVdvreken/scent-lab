'use client';

import { useEffect, useRef } from 'react';
import { pushToast } from '@/components/ui/ToastProvider';

/** Toont éénmalig een melding wanneer een actie via ?saved= terugkeert en schoont de URL op. */
export default function SavedToast({ message, param = 'saved' }: { message?: string | null; param?: string }) {
  const shown = useRef<string | null>(null);

  useEffect(() => {
    if (!message || shown.current === message) return;
    shown.current = message;
    pushToast({ message, tone: 'ok' });

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has(param)) {
        url.searchParams.delete(param);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }, [message, param]);

  return null;
}
