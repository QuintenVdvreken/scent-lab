'use client';

import { useCallback } from 'react';
import { pushToast, type ToastAction, type ToastTone } from '@/components/ui/ToastProvider';

/** Stuurt meldingen naar de globale ToastProvider; `node` blijft null voor compatibiliteit. */
export function useToast() {
  const flash = useCallback((msg: string, actionOrTone?: ToastAction | ToastTone, maybeTone?: ToastTone) => {
    if (typeof actionOrTone === 'string') {
      pushToast({ message: msg, tone: actionOrTone });
      return;
    }
    pushToast({ message: msg, action: actionOrTone, tone: maybeTone ?? 'ok' });
  }, []);

  return { flash, node: null };
}
