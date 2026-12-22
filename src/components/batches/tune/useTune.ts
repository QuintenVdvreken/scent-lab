'use client';

import { useEffect, useRef, useState } from 'react';
import { requestAiNotice } from '@/components/ai/AiNotice';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import type { RestAnswer, TuneAnswer } from '@/lib/ai/tune';
import { kText } from '@/lib/i18n/wp/k';

type Ask = { kind: 'adjust'; wish: string; g?: number } | { kind: 'rest' };

/** Eén vraag tegelijk aan Lumen over een gemengde batch. Geeft het antwoord, of null als er geen is (zie `error`). */
export function useTune(batchId: string, nl: boolean) {
  const k = kText(nl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  async function ask(question: Extract<Ask, { kind: 'adjust' }>): Promise<TuneAnswer | null>;
  async function ask(question: { kind: 'rest' }): Promise<RestAnswer | null>;
  async function ask(question: Ask): Promise<TuneAnswer | RestAnswer | null> {
    if (!(await requestAiNotice())) return null;
    const abort = new AbortController();
    running.current = abort;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/lumen/tune', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({ batchId, locale: nl ? 'nl' : 'en', ask: question }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) return data as TuneAnswer | RestAnswer;
      setError(res.status === 404 ? k.kTuneGone : formatAiErrorMessage(res.status, data, nl));
    } catch {
      if (!abort.signal.aborted) setError(k.kLumenLost);
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
    return null;
  }
  return { ask, busy, error };
}
