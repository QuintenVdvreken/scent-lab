'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Bot, Loader2, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker, { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { Button, cx } from '@/components/ui';

export interface JarvisUndoToken {
  label?: string;
  restore: () => Promise<void> | void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  actionSummaries?: string[];
  warnings?: string[];
  undo?: JarvisUndoToken;
  undone?: boolean;
  error?: boolean;
}

let msgSeq = 0;

export default function LabJarvisDrawer({
  open,
  onClose,
  aiEnabled,
  formulaId,
  versionId,
  category,
  targetGrams,
  currentItems,
  hasFormulaRows,
  hasIfraIssues,
  hasMissingMeta,
  hasBriefOrIdeas,
  nameOf,
  onApplyActions,
  fmt,
  decimals,
  nl,
}: {
  open: boolean;
  onClose: () => void;
  aiEnabled: boolean;
  formulaId: string;
  versionId: string;
  category: string;
  targetGrams: number | null;
  currentItems: { material_id: string; grams: number; flag: 'strong' | 'weak' | null; muted?: boolean }[];
  hasFormulaRows: boolean;
  hasIfraIssues: boolean;
  hasMissingMeta: boolean;
  hasBriefOrIdeas: boolean;
  nameOf: (id: string) => string;
  onApplyActions: (actions: LabJarvisAction[]) => Promise<JarvisUndoToken | undefined>;
  fmt: (v: number, d?: number) => string;
  decimals: number;
  nl: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [undoBusyId, setUndoBusyId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open, onClose]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  const suggestions = (() => {
    const list: string[] = [];
    if (!hasFormulaRows) {
      if (hasBriefOrIdeas) {
        list.push(
          nl
            ? 'Bouw een startformule (10g, 18% EDP) uit mijn idee en eigen kast'
            : 'Build a starter formula (10g, 18% EDP) from my idea and cabinet',
        );
      }
      list.push(
        nl
          ? 'Stel een frisse citrus-hout EDP (10g) samen uit mijn voorraad'
          : 'Compose a fresh citrus-woody EDP (10g) from my stock',
      );
      list.push(
        nl
          ? 'Maak een warm amber-vanille basisakkoord van 5g'
          : 'Create a warm amber-vanilla base accord of 5g',
      );
    } else {
      if (hasIfraIssues) {
        list.push(
          nl
            ? 'Breng alle grondstoffen onder de IFRA-limiet'
            : 'Bring all materials within IFRA limits',
        );
      }
      list.push(nl ? 'Maak de opening frisser en luchtiger' : 'Make the opening fresher and airier');
      list.push(nl ? 'Minder zoet, meer droog hout in de basis' : 'Less sweet, drier woods in the base');
      list.push(nl ? 'Analyseer de balans en typische doseringen' : 'Analyze balance and typical dosages');
      list.push(nl ? 'Zet om naar 18% EDP op 30g' : 'Convert to 18% EDP in 30g');
    }
    if (hasMissingMeta) {
      list.push(
        nl
          ? 'Vul ontbrekende geuromschrijvingen en posities aan'
          : 'Fill in missing odor descriptions and positions',
      );
    }
    return list.slice(0, 4);
  })();

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim();
    if (!text || busy || !aiEnabled) return;
    setDraft('');
    const userMsg: ChatMessage = { id: `m${++msgSeq}`, role: 'user', content: text };
    const nextHistory = [...messages, userMsg]
      .filter((m) => !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));
    setMessages((cur) => [...cur, userMsg]);
    setBusy(true);

    try {
      const res = await fetch('/api/jarvis/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formulaId,
          versionId,
          message: text,
          category,
          model: selectedModel,
          targetGrams,
          items: currentItems,
          history: nextHistory.slice(0, -1),
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        say?: string;
        actions?: LabJarvisAction[];
        warnings?: string[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };

      if (!res.ok) {
        const msg = formatAiErrorMessage(res.status, payload, nl);
        setMessages((cur) => [
          ...cur,
          { id: `m${++msgSeq}`, role: 'assistant', content: msg, error: true },
        ]);
        setBusy(false);
        return;
      }

      const actions = Array.isArray(payload.actions) ? payload.actions : [];
      const summaries = actions.map((a) => describeLabAction(a, nameOf, fmt, decimals, nl));
      const undo = actions.length > 0 ? await onApplyActions(actions) : undefined;

      setMessages((cur) => [
        ...cur,
        {
          id: `m${++msgSeq}`,
          role: 'assistant',
          content: payload.say || (nl ? 'Aangepast.' : 'Updated.'),
          model: payload.model,
          actionSummaries: summaries.length ? summaries : undefined,
          warnings: Array.isArray(payload.warnings) && payload.warnings.length ? payload.warnings : undefined,
          undo,
        },
      ]);
    } catch {
      setMessages((cur) => [
        ...cur,
        {
          id: `m${++msgSeq}`,
          role: 'assistant',
          content: nl
            ? 'Verbinding mislukt. Controleer je internet en probeer opnieuw.'
            : 'Connection failed. Check your connection and try again.',
          error: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async (msg: ChatMessage) => {
    if (!msg.undo || msg.undone || undoBusyId) return;
    setUndoBusyId(msg.id);
    try {
      await msg.undo.restore();
      setMessages((cur) => cur.map((m) => (m.id === msg.id ? { ...m, undone: true } : m)));
    } finally {
      setUndoBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="JARVIS">
      <div
        className="fixed inset-0 bg-black/25 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-dvh w-full max-w-[410px] flex-col border-l border-line bg-solid shadow-lift">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-control bg-tint text-accent-ink">
              <Bot className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-[14px] leading-tight font-semibold text-ink">JARVIS</h2>
              <p className="m-0 truncate text-[11px] text-muted">
                {nl ? 'Lab-assistent · alles terugdraaibaar' : 'Lab assistant · fully undoable'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title={nl ? 'Gesprek wissen' : 'Clear chat'}
                aria-label={nl ? 'Gesprek wissen' : 'Clear chat'}
                className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={nl ? 'Sluiten' : 'Close'}
              className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Modelkiezer */}
        {aiEnabled && (
          <div className="border-b border-line bg-fill/25 px-4 py-2">
            <AiModelPicker nl={nl} compact onChange={setSelectedModel} />
          </div>
        )}

        {/* Body */}
        {!aiEnabled ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-3 p-6 text-[13px] text-muted">
            <p className="m-0 text-ink">
              {nl
                ? 'JARVIS staat momenteel uit in je accountinstellingen.'
                : 'JARVIS is currently turned off in your account settings.'}
            </p>
            <Link href="/app/settings" className="font-medium text-accent-ink hover:underline">
              {nl ? 'Inschakelen bij Instellingen →' : 'Enable in Settings →'}
            </Link>
          </div>
        ) : (
          <>
            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <p className="m-0 text-[13px] leading-relaxed text-muted">
                    {nl
                      ? 'Zeg wat je wilt aanpassen of opbouwen. Ik ken je eigen grondstoffen, voorraad, typische doseringen, IFRA 51-limieten en eerdere evaluaties — en elke wijziging kun je direct terugdraaien.'
                      : 'Tell me what to compose or adjust. I see your materials, stock, typical usage ranges, IFRA 51 limits, and past evaluations — and every change can be undone in one click.'}
                  </p>
                  <div className="space-y-1.5">
                    {suggestions.map((promptText) => (
                      <button
                        key={promptText}
                        type="button"
                        onClick={() => void send(promptText)}
                        className="block w-full rounded-control border border-line bg-fill/35 px-3 py-2 text-left text-[12px] text-ink transition-colors hover:border-accent/40 hover:bg-tint/40"
                      >
                        {promptText}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cx(
                    'flex flex-col gap-1.5',
                    msg.role === 'user' ? 'items-end' : 'items-start',
                  )}
                >
                  <div
                    className={cx(
                      'max-w-[92%] rounded-card px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap',
                      msg.role === 'user'
                        ? 'bg-accent text-on-accent'
                        : msg.error
                          ? 'border border-danger/30 bg-danger/10 text-danger'
                          : 'border border-line bg-fill/40 text-ink',
                    )}
                  >
                    {msg.content}

                    {msg.actionSummaries && msg.actionSummaries.length > 0 && (
                      <div className="mt-2 border-t border-line/80 pt-1.5 text-[11px] text-muted">
                        <span className="font-mono tabular-nums">
                          {msg.actionSummaries.join(' · ')}
                        </span>
                      </div>
                    )}

                    {msg.warnings && msg.warnings.length > 0 && (
                      <div className="mt-2 space-y-0.5 border-t border-danger/25 pt-1.5 text-[11px] text-danger">
                        {msg.warnings.map((w, idx) => (
                          <div key={idx} className="flex items-start gap-1">
                            <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.model && !msg.error && (
                      <div className="mt-1.5 text-[10px] text-muted">
                        {formatAiModelBadge(msg.model)}
                      </div>
                    )}
                  </div>

                  {msg.role === 'assistant' && msg.undo && (
                    <button
                      type="button"
                      disabled={msg.undone || undoBusyId === msg.id}
                      onClick={() => void handleUndo(msg)}
                      className={cx(
                        'inline-flex items-center gap-1 px-1 text-[11px] font-medium transition-colors',
                        msg.undone
                          ? 'text-muted line-through'
                          : 'text-accent-ink hover:underline',
                      )}
                    >
                      <RotateCcw className="size-3" aria-hidden="true" />
                      <span>
                        {msg.undone
                          ? nl
                            ? 'Teruggedraaid'
                            : 'Undone'
                          : undoBusyId === msg.id
                            ? nl
                              ? 'Terugdraaien…'
                              : 'Undoing…'
                            : nl
                              ? 'Terugdraaien'
                              : 'Undo this'}
                      </span>
                    </button>
                  )}
                </div>
              ))}

              {busy && (
                <div className="inline-flex items-center gap-2 rounded-card border border-line bg-fill/40 px-3 py-2 text-[12px] text-muted" role="status">
                  <Loader2 className="size-3.5 animate-spin text-accent-ink" aria-hidden="true" />
                  <span>{nl ? 'JARVIS rekent en denkt na…' : 'JARVIS is formulating…'}</span>
                </div>
              )}
            </div>

            {/* Quick follow-up chips when conversation has started */}
            {messages.length > 0 && hasIfraIssues && !busy && (
              <div className="border-t border-line/70 px-4 py-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void send(
                      nl
                        ? 'Breng alles onder de IFRA-limiet'
                        : 'Clamp everything within IFRA limits',
                    )
                  }
                  className="text-[11.5px] font-medium text-danger hover:underline"
                >
                  {nl ? '→ Begrens alles op IFRA-limiet' : '→ Clamp all to IFRA limits'}
                </button>
              </div>
            )}

            {/* Input bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="border-t border-line bg-fill/20 p-3"
            >
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={2}
                  value={draft}
                  maxLength={1000}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={
                    nl
                      ? 'Vraag of pas aan… (bv. “maak warmer met benzoë”)'
                      : 'Ask or adjust… (e.g. “make warmer with benzoin”)'
                  }
                  aria-label={nl ? 'Bericht aan JARVIS' : 'Message JARVIS'}
                  className="max-h-28 min-h-[42px] flex-1 resize-none rounded-control border border-transparent bg-fill px-3 py-2 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:bg-solid focus:ring-3 focus:ring-accent/25 focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy || !draft.trim()}
                  aria-label={nl ? 'Versturen' : 'Send'}
                  className="!h-[42px] !w-[42px] !px-0"
                >
                  <Send className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <p className="mt-1.5 mb-0 text-[10.5px] text-muted">
                {nl
                  ? 'Richtlijn, geen wettelijke keuring — controleer altijd de IFRA-limieten en certificaten.'
                  : 'Guidance only — always verify IFRA limits and supplier certificates.'}
              </p>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
