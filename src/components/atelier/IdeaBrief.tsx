'use client';

import { useEffect, useRef, useState } from 'react';
import { saveVersionNotes } from '@/app/actions/formulas';
import { Textarea, cx } from '@/components/ui';

export default function IdeaBrief({
  versionId,
  initial,
  L,
}: {
  versionId: string;
  initial: string;
  L: Record<string, string>;
}) {
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const lastSaved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persist = async (value: string) => {
    if (value === lastSaved.current) return;
    setStatus('saving');
    const result = await saveVersionNotes(versionId, value);
    if (result.ok) {
      lastSaved.current = value;
      setStatus('saved');
    } else {
      setStatus('error');
    }
  };

  useEffect(() => {
    if (text === lastSaved.current) return;
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void persist(text);
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [text, versionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const flushOnBlur = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    void persist(text);
  };

  return (
    <section
      className="flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl"
      aria-labelledby="ib"
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 id="ib">{L.ideaTitle}</h2>
        <span
          aria-live="polite"
          className={cx('text-[12px]', status === 'error' ? 'text-danger' : 'text-muted')}
        >
          {status === 'saving'
            ? L.scentIdeasSaving
            : status === 'saved'
              ? L.scentIdeasSaved
              : status === 'error'
                ? L.scentIdeasError
                : ''}
        </span>
      </div>
      <p className="mt-0 mb-3 text-[12px] leading-snug text-muted">{L.ideaHelp}</p>
      <label className="sr-only" htmlFor="ib-text">
        {L.ideaTitle}
      </label>
      <Textarea
        id="ib-text"
        value={text}
        rows={6}
        placeholder={L.ideaPlaceholder}
        onBlur={flushOnBlur}
        className="min-h-[180px] flex-1 resize-y rounded-control border border-line/60 bg-fill/60 p-3.5 font-sans text-sm leading-relaxed focus:bg-solid"
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
    </section>
  );
}
