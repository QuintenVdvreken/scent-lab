'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { saveVersionNotes } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { AiNote } from '@/components/ai/AiNote';
import { AutoTextarea, Button, Panel, SaveIndicator } from '@/components/ui';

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
  const [aiMeta, setAiMeta] = useState<{
    say?: string;
    reasoning?: string;
    contextUsed?: string[];
    model?: string | null;
  } | null>(null);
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
          moodboardNotes: ctx?.boardContext ?? [],
          currentTree: (ctx?.tree ?? []).map((item) => ({
            name: item.name,
            position: item.position,
            family: item.family ?? null,
          })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        reasoning?: string;
        contextUsed?: string[];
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
      setAiMeta({
        say: body.say,
        reasoning: body.reasoning,
        contextUsed: body.contextUsed,
        model: body.model ?? null,
      });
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
    setAiMeta(null);
    setText(prev);
    void persist(prev);
  };

  return (
    <Panel
      title={L.ideaTitle}
      meta={<SaveIndicator state={status === 'saving' ? 'saving' : status} nl={nl} onRetry={() => void persist(text)} />}
      description={L.ideaHelp}
      actions={
        <>
          {undoText !== null && (
            <Button size="sm" variant="quiet" onClick={handleUndo}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {nl ? 'Terug' : 'Undo'}
            </Button>
          )}
          {effectiveAi && (
            <Button size="sm" variant="tinted" onClick={() => void runAiBrief()} disabled={aiBusy} aria-busy={aiBusy}>
              <Sparkles className={aiBusy ? 'size-3.5 animate-pulse' : 'size-3.5'} aria-hidden="true" />
              {aiBusy ? (nl ? 'Schrijven…' : 'Writing…') : text.trim() ? (nl ? 'Verfijn' : 'Refine') : nl ? 'Schrijf met Lumen' : 'Draft with Lumen'}
            </Button>
          )}
        </>
      }
    >
      {aiError && (
        <p role="alert" className="mt-0 mb-3 animate-pop-in rounded-control bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
          {aiError}
        </p>
      )}
      {aiMeta && !aiError && (
        <AiNote
          note={{ say: aiMeta.say || (nl ? 'Brief bijgewerkt.' : 'Brief updated.'), reasoning: aiMeta.reasoning, contextUsed: aiMeta.contextUsed, model: aiMeta.model }}
          nl={nl}
          onDismiss={() => setAiMeta(null)}
          className="mb-3"
        />
      )}
      <label className="sr-only" htmlFor="ib-text">
        {L.ideaTitle}
      </label>
      <AutoTextarea
        id="ib-text"
        value={text}
        minRows={6}
        placeholder={L.ideaPlaceholder}
        onBlur={flushOnBlur}
        onChange={(event) => setText(event.target.value)}
        className="min-h-[148px] rounded-control border border-transparent bg-fill/40 p-3.5 text-[14px] leading-relaxed text-ink transition-[background,border-color,box-shadow] placeholder:text-muted/70 focus:border-accent focus:bg-solid focus:ring-3 focus:ring-accent/20 focus:outline-none"
      />
    </Panel>
  );
}
