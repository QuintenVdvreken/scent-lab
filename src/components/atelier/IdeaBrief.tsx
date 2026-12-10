'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Info, RotateCcw, Sparkles } from 'lucide-react';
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
  const [aiMeta, setAiMeta] = useState<{
    say?: string;
    reasoning?: string;
    contextUsed?: string[];
    model?: string | null;
  } | null>(null);
  const [whyOpen, setWhyOpen] = useState(true);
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
      setWhyOpen(true);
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
    <section
      className="flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl"
      aria-labelledby="ib"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[11px] font-semibold text-accent-ink tabular-nums">01</span>
          <h2 id="ib">{L.ideaTitle}</h2>
          {status === 'saving' && (
            <span className="text-[11px] text-muted">{nl ? 'Opslaan…' : 'Saving…'}</span>
          )}
          {status === 'saved' && (
            <span className="text-[11px] text-muted">{nl ? 'Opgeslagen' : 'Saved'}</span>
          )}
          {status === 'error' && (
            <span aria-live="polite" className="text-[11px] text-danger">
              {L.scentIdeasError}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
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

      {aiMeta && !aiError && (
        <div className="mb-3 rounded-control border border-line bg-fill/50 px-3 py-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-ink">
              {aiMeta.say || (nl ? 'Brief bijgewerkt op basis van je idee en collectie.' : 'Brief updated from your idea and collection.')}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {aiMeta.model && (
                <span className="font-mono text-[10.5px] text-muted">{formatAiModelBadge(aiMeta.model)}</span>
              )}
              {(aiMeta.reasoning || aiMeta.contextUsed?.length) && (
                <button
                  type="button"
                  onClick={() => setWhyOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink hover:underline"
                >
                  <Info className="size-3" aria-hidden="true" />
                  {nl ? 'Waarom?' : 'Why?'}
                  {whyOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                </button>
              )}
            </div>
          </div>
          {whyOpen && (aiMeta.reasoning || aiMeta.contextUsed?.length) && (
            <div className="mt-1.5 border-t border-line/70 pt-1.5 text-[11.5px] leading-relaxed text-muted">
              {aiMeta.reasoning && <p className="m-0 text-ink/90">{aiMeta.reasoning}</p>}
              {aiMeta.contextUsed && aiMeta.contextUsed.length > 0 && (
                <p className="m-0 mt-1 text-[10.5px] text-muted">
                  <span className="font-semibold text-ink/80">{nl ? 'Gebruikte context: ' : 'Context used: '}</span>
                  {aiMeta.contextUsed.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <label className="sr-only" htmlFor="ib-text">
        {L.ideaTitle}
      </label>
      <Textarea
        id="ib-text"
        value={text}
        rows={8}
        placeholder={L.ideaPlaceholder}
        onBlur={flushOnBlur}
        className="min-h-[220px] flex-1 resize-y rounded-control border border-line/60 bg-fill/60 p-3.5 font-sans text-sm leading-relaxed focus:bg-solid"
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
    </section>
  );
}
