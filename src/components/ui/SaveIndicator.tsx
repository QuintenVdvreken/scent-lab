'use client';

import { createContext, useContext, useEffect, useId } from 'react';
import { Check } from 'lucide-react';
import { Spinner } from './Spinner';
import { cx } from './cx';

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

/**
 * Meldt een bewaarfout naar boven (id per indicator, true bij "Niet bewaard"). Het batchdossier zet hiermee een
 * waarschuwingsbolletje op het tabblad waarin het paneel staat. Zonder provider gebeurt er niets.
 */
export const SaveErrorContext = createContext<((id: string, error: boolean) => void) | null>(null);

/** Klein, rustig bewaarsignaal naast een titel. */
export function SaveIndicator({ state, nl, onRetry }: { state: SaveState; nl: boolean; onRetry?: () => void }) {
  const report = useContext(SaveErrorContext);
  const id = useId();
  const error = state === 'error';
  useEffect(() => {
    if (!report) return;
    report(id, error);
    return () => report(id, false);
  }, [report, id, error]);
  if (state === 'idle') return null;
  const busy = state === 'pending' || state === 'saving';
  return (
    <span role="status" className={cx('inline-flex animate-fade-in items-center gap-1 text-xs font-normal', error ? 'text-danger' : 'text-muted')}>
      {busy && <Spinner size={14} />}
      {state === 'saved' && <Check className="size-3 text-success-ink" aria-hidden="true" />}
      {busy ? (nl ? 'Bewaren…' : 'Saving…') : state === 'saved' ? (nl ? 'Bewaard' : 'Saved') : nl ? 'Niet bewaard' : 'Not saved'}
      {error && onRetry && (
        <button type="button" onClick={onRetry} className="font-medium underline">
          {nl ? 'Opnieuw' : 'Retry'}
        </button>
      )}
    </span>
  );
}
