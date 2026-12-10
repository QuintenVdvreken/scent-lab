'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { saveVersionNotes } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { Button, Textarea } from '@/components/ui';

export default function IdeaBrief({
  versionId,
  initial,
  L,
  formulaName = '',
  aiEnabled = true,
  locale = 'nl',
}: {
  versionId: string;
  initial: string;
  L: Record<string, string>;
  formulaName?: string;
  aiEnabled?: boolean;
  locale?: string;
}) {
  const ctx = useInspirationContext();
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiModel, setAiModel] = useState<string | null>(null);
  const [undoText, setUndoText] = useState<string | null>(null);
  const lastSaved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  useEffect(() => {
    ctx?.setBrief(text);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const runAiBrief = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'brief',
          formulaName: ctx?.formulaName ?? formulaName,
          brief: text,
          moodboardNotes: (ctx?.notes ?? []).map((n) => n.text.trim()).filter(Boolean),
          currentTree: (ctx?.tree ?? []).map((item) => ({
            name: item.name,
            position: item.position,
            family: item.family ?? null,
          })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        brief?: string;
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok || !body.brief) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      setUndoText(text);
      setText(body.brief);
      setAiModel(body.model ?? null);
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      void persist(body.brief);
    } catch {
      setAiError(nl ? 'Netwerkfout bij het opvragen van AI-hulp.' : 'Network error while requesting AI help.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleUndo = () => {
    if (undoText === null) return;
    const prev = undoText;
    setUndoText(null);
    setAiModel(null);
    setText(prev);
    void persist(prev);
  };

  return (
    <section
      className="flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl"
      aria-labelledby="ib"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="ib">{L.ideaTitle}</h2>
        <div className="flex items-center gap-1.5">
          {status === 'error' && (
            <span aria-live="polite" className="text-[12px] text-danger">
              {L.scentIdeasError}
            </span>
          )}
          {undoText !== null && (
            <Button size="sm" variant="quiet" onClick={handleUndo}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {nl ? 'Terugdraaien' : 'Undo'}
            </Button>
          )}
          {effectiveAi && (
            <Button size="sm" variant="outline" onClick={() => void runAiBrief()} disabled={aiBusy} aria-busy={aiBusy}>
              <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
              {aiBusy
                ? nl
                  ? 'Uitwerken…'
                  : 'Writing…'
                : text.trim()
                  ? nl
                    ? 'Verfijn met AI'
                    : 'Refine with AI'
                  : nl
                    ? 'Schrijf met AI'
                    : 'Draft with AI'}
            </Button>
          )}
        </div>
      </div>
      <p className="mt-0 mb-3 text-[12px] leading-snug text-muted">{L.ideaHelp}</p>

      {aiError && (
        <p role="alert" className="mt-0 mb-2.5 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-[12px] text-danger">
          {aiError}
        </p>
      )}
      {aiModel && !aiError && (
        <p className="mt-0 mb-2 text-[11px] text-muted">
          {nl ? 'Uitgewerkt met ' : 'Drafted with '}
          <strong className="font-medium text-ink">{formatAiModelBadge(aiModel)}</strong>
        </p>
      )}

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
