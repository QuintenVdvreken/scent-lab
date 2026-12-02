'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, RotateCcw, StickyNote } from 'lucide-react';
import { saveBatchNotes } from '@/app/actions/batches';
import { Textarea, cx } from '@/components/ui';

export default function BatchNotesCard({
  batchId,
  initialNotes,
  locked,
  L,
}: {
  batchId: string;
  initialNotes: string;
  locked: boolean;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const [note, setNote] = useState(initialNotes);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const latestRef = useRef(initialNotes);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (locked) return;
    if (savingRef.current) return;
    savingRef.current = true;
    dirtyRef.current = false;
    setState('saving');
    const res = await saveBatchNotes(batchId, latestRef.current);
    savingRef.current = false;
    if (!res.ok) {
      dirtyRef.current = true;
      setState('error');
      return;
    }
    if (dirtyRef.current) {
      void flush();
      return;
    }
    setState('saved');
    router.refresh();
  }, [batchId, locked, router]);

  const schedule = (value: string) => {
    latestRef.current = value;
    if (locked) return;
    dirtyRef.current = true;
    setState('saving');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void flush();
    }, 600);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleBlur = () => {
    if (locked || !dirtyRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void flush();
  };

  return (
    <section
      aria-labelledby="bn-card-title"
      className="rounded-card border border-line bg-solid p-4 shadow-soft"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="bn-standalone" id="bn-card-title" className="flex items-center gap-2 text-[14px] font-semibold">
          <StickyNote className="size-4 text-accent-ink" aria-hidden="true" />
          {L.bNotes}
        </label>
        {!locked && (
          <span
            role="status"
            className={cx(
              'inline-flex items-center gap-1 text-[11px] font-medium',
              state === 'error' ? 'text-danger' : state === 'saved' ? 'text-success' : 'text-muted',
            )}
          >
            {state === 'saving' && (
              <>
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                {L.labAutoSaving}
              </>
            )}
            {state === 'saved' && (
              <>
                <Check className="size-3" aria-hidden="true" />
                {L.labAutoSaved}
              </>
            )}
            {state === 'error' && (
              <button
                type="button"
                onClick={() => void flush()}
                className="inline-flex items-center gap-1 text-danger underline-offset-2 hover:underline"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                {L.errSave}
              </button>
            )}
            {state === 'idle' && <span>{L.bNotesSavedHint}</span>}
          </span>
        )}
      </div>

      <Textarea
        id="bn-standalone"
        value={note}
        disabled={locked}
        rows={3}
        className="min-h-[82px] border border-line/60 bg-fill/25 font-sans text-sm focus:bg-solid"
        onChange={(event) => {
          const v = event.target.value;
          setNote(v);
          schedule(v);
        }}
        onBlur={handleBlur}
      />
    </section>
  );
}
