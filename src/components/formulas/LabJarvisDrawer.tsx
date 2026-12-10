'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Info,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker, { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { Button, cx } from '@/components/ui';

export interface JarvisUndoToken {
  label?: string;
  restore: () => Promise<void> | void;
}

interface ActionEntry {
  kind: LabJarvisAction['t'];
  text: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  contextUsed?: string[];
  model?: string;
  actionsList?: ActionEntry[];
  warnings?: string[];
  undo?: JarvisUndoToken;
  undone?: boolean;
  error?: boolean;
}

let msgSeq = 0;

function actionSymbol(kind: LabJarvisAction['t']): string {
  switch (kind) {
    case 'remove_line':
    case 'clear':
      return '−';
    case 'upsert_line':
    case 'set_formula':
    case 'fill_solvent':
      return '+';
    case 'replace_line':
      return '⇄';
    case 'scale_target':
    case 'set_concentrate':
      return '⚖';
    case 'clamp_ifra':
      return '✓';
    default:
      return '·';
  }
}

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
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const liveTotalG = useMemo(
    () => currentItems.filter((i) => !i.muted).reduce((s, i) => s + Math.max(0, i.grams), 0),
    [currentItems],
  );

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
            ? 'Bouw een startformule (10g, 18% EDP) uit mijn idee en eigen collectie'
            : 'Build a starter formula (10g, 18% EDP) from my idea and own stock',
        );
      }
      list.push(
        nl
          ? 'Stel een frisse citrus-hout EDP (10g) samen uit mijn eigen collectie'
          : 'Compose a fresh citrus-woody EDP (10g) from my collection',
      );
      list.push(
        nl
          ? 'Maak een warm basisakkoord van 5g met wat ik in huis heb'
          : 'Create a warm 5g base accord from what I own',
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
      list.push(nl ? 'Analyseer de balans, doseringen en houdbaarheid' : 'Analyze balance, dosages, and longevity');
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
        reasoning?: string;
        contextUsed?: string[];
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
      const actionsList: ActionEntry[] = actions.map((a) => ({
        kind: a.t,
        text: describeLabAction(a, nameOf, fmt, decimals, nl),
      }));
      const undo = actions.length > 0 ? await onApplyActions(actions) : undefined;
      const msgId = `m${++msgSeq}`;

      setMessages((cur) => [
        ...cur,
        {
          id: msgId,
          role: 'assistant',
          content: payload.say || (nl ? 'Aangepast.' : 'Updated.'),
          reasoning: payload.reasoning?.trim() || undefined,
          contextUsed: Array.isArray(payload.contextUsed) && payload.contextUsed.length ? payload.contextUsed : undefined,
          model: payload.model,
          actionsList: actionsList.length ? actionsList : undefined,
          warnings: Array.isArray(payload.warnings) && payload.warnings.length ? payload.warnings : undefined,
          undo,
        },
      ]);
      // Open redenering standaard op het nieuwste bericht zodat keuzes direct transparant zijn
      if (payload.reasoning?.trim()) {
        setExpandedWhy((cur) => ({ ...cur, [msgId]: true }));
      }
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
        className="fixed inset-0 bg-black/30 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-dvh w-full max-w-[470px] flex-col border-l border-line bg-solid shadow-lift">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-tint text-accent-ink">
              <Bot className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="m-0 truncate text-[14.5px] leading-tight font-semibold text-ink">JARVIS</h2>
                <span className="text-[11px] font-medium text-muted">· {nl ? 'Alleen eigen collectie' : 'Collection only'}</span>
              </div>
              <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-muted tabular-nums">
                {currentItems.length} {nl ? 'stoffen' : 'materials'} · {fmt(liveTotalG, decimals)}g
                {targetGrams ? ` / ${fmt(targetGrams, 1)}g` : ''} · IFRA {category}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title={nl ? 'Gesprek wissen' : 'Clear chat'}
                aria-label={nl ? 'Gesprek wissen' : 'Clear chat'}
                className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={nl ? 'Sluiten' : 'Close'}
              className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Modelkiezer + actieve context strip */}
        {aiEnabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-fill/25 px-4 py-2">
            <AiModelPicker nl={nl} compact onChange={setSelectedModel} className="min-w-0 flex-1" />
            <span className="text-[11px] text-muted whitespace-nowrap">
              {hasBriefOrIdeas
                ? nl ? 'Brief + voorraad actief' : 'Brief + stock linked'
                : nl ? 'Voorraad + IFRA actief' : 'Stock + IFRA linked'}
            </span>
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
            <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {messages.length === 0 && (
                <div className="space-y-4">
                  <div className="rounded-card border border-line bg-fill/30 p-3.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                      <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
                      <span>{nl ? 'Wat ik voor je kan aanpassen' : 'How I can help in the lab'}</span>
                    </div>
                    <p className="m-0 text-[12.5px] leading-relaxed text-muted">
                      {nl
                        ? 'Ik werk uitsluitend met jouw eigen collectie, ken je voorraad, typische doseringen en IFRA 51-limieten, en leg bij elke aanpassing uit waarom ik die keuze maak.'
                        : 'I work strictly with your own collection, know your stock, typical usage ranges, and IFRA 51 limits, and explain why each choice is made.'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="m-0 text-[11px] font-medium text-muted">
                      {nl ? 'Probeer bijvoorbeeld:' : 'Try asking:'}
                    </p>
                    {suggestions.map((promptText) => (
                      <button
                        key={promptText}
                        type="button"
                        onClick={() => void send(promptText)}
                        className="flex w-full items-center justify-between gap-2 rounded-control border border-line bg-solid px-3 py-2 text-left text-[12.5px] text-ink transition-colors hover:border-accent/50 hover:bg-tint/35"
                      >
                        <span>{promptText}</span>
                        <CornerDownLeft className="size-3 shrink-0 text-muted" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => {
                const showWhy = Boolean(expandedWhy[msg.id]);
                return (
                  <div
                    key={msg.id}
                    className={cx(
                      'flex flex-col gap-1.5',
                      msg.role === 'user' ? 'items-end' : 'items-start',
                    )}
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[88%] rounded-card bg-accent px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap text-on-accent">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        className={cx(
                          'w-full rounded-card border p-3.5 text-[13px] leading-relaxed',
                          msg.error
                            ? 'border-danger/35 bg-danger/10 text-danger'
                            : 'border-line bg-fill/25 text-ink',
                        )}
                      >
                        <div className="whitespace-pre-wrap">{msg.content}</div>

                        {/* Toegepaste formule-wijzigingen als strakke ledger */}
                        {msg.actionsList && msg.actionsList.length > 0 && (
                          <ul className="m-0 mt-2.5 list-none divide-y divide-line/60 rounded-control border border-line bg-solid p-0">
                            {msg.actionsList.map((act, idx) => (
                              <li
                                key={idx}
                                className="flex items-baseline gap-2 px-2.5 py-1.5 font-mono text-[11.5px] tabular-nums"
                              >
                                <span
                                  className={cx(
                                    'w-3 shrink-0 text-center font-bold',
                                    act.kind === 'remove_line' || act.kind === 'clear'
                                      ? 'text-danger'
                                      : act.kind === 'clamp_ifra'
                                        ? 'text-success'
                                        : 'text-accent-ink',
                                  )}
                                  aria-hidden="true"
                                >
                                  {actionSymbol(act.kind)}
                                </span>
                                <span className={cx('min-w-0 flex-1 text-ink', msg.undone && 'line-through opacity-55')}>
                                  {act.text}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {/* Redenering en gebruikte context */}
                        {(msg.reasoning || (msg.contextUsed && msg.contextUsed.length > 0)) && !msg.error && (
                          <div className="mt-2.5 border-t border-line/60 pt-2">
                            <button
                              type="button"
                              onClick={() => setExpandedWhy((cur) => ({ ...cur, [msg.id]: !cur[msg.id] }))}
                              className="flex w-full items-center justify-between gap-2 text-left text-[11.5px] font-medium text-muted transition-colors hover:text-ink"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Info className="size-3.5 text-accent-ink" aria-hidden="true" />
                                {nl ? 'Waarom deze keuze?' : 'Why this choice?'}
                              </span>
                              {showWhy ? (
                                <ChevronUp className="size-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="size-3.5" aria-hidden="true" />
                              )}
                            </button>
                            {showWhy && (
                              <div className="mt-1.5 space-y-1.5 text-[12px] leading-relaxed text-muted">
                                {msg.reasoning && <p className="m-0 text-ink/85">{msg.reasoning}</p>}
                                {msg.contextUsed && msg.contextUsed.length > 0 && (
                                  <p className="m-0 text-[11px] text-muted">
                                    {nl ? 'Gebruikte context: ' : 'Context used: '}
                                    {msg.contextUsed.join(' · ')}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Waarschuwingen (IFRA / voorraad / geweigerde actie) */}
                        {msg.warnings && msg.warnings.length > 0 && (
                          <div className="mt-2.5 space-y-1 border-t border-danger/25 pt-2 text-[11.5px] text-danger">
                            {msg.warnings.map((w, idx) => (
                              <div key={idx} className="flex items-start gap-1.5">
                                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Voetregel: model + 1-klik undo */}
                        {(!msg.error || msg.undo) && (
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line/50 pt-1.5 text-[11px] text-muted">
                            <span>{msg.model ? formatAiModelBadge(msg.model) : ''}</span>
                            {msg.undo && (
                              <button
                                type="button"
                                disabled={msg.undone || undoBusyId === msg.id}
                                onClick={() => void handleUndo(msg)}
                                className={cx(
                                  'inline-flex items-center gap-1 font-medium transition-colors',
                                  msg.undone ? 'text-muted line-through' : 'text-accent-ink hover:underline',
                                )}
                              >
                                <RotateCcw className="size-3" aria-hidden="true" />
                                <span>
                                  {msg.undone
                                    ? nl ? 'Teruggedraaid' : 'Undone'
                                    : undoBusyId === msg.id
                                      ? nl ? 'Herstellen…' : 'Undoing…'
                                      : nl ? 'Terugdraaien' : 'Undo'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {busy && (
                <div className="inline-flex items-center gap-2 rounded-card border border-line bg-fill/35 px-3.5 py-2 text-[12px] text-muted" role="status">
                  <Loader2 className="size-3.5 animate-spin text-accent-ink" aria-hidden="true" />
                  <span>{nl ? 'JARVIS vergelijkt formules & IFRA…' : 'JARVIS is analyzing formulas & IFRA…'}</span>
                </div>
              )}
            </div>

            {/* Snelle context-acties boven composer */}
            {messages.length > 0 && !busy && (hasIfraIssues || hasFormulaRows) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 px-4 py-1.5 text-[11.5px]">
                {hasIfraIssues && (
                  <button
                    type="button"
                    onClick={() =>
                      void send(nl ? 'Breng alles onder de IFRA-limiet' : 'Clamp all to IFRA limits')
                    }
                    className="font-medium text-danger hover:underline"
                  >
                    {nl ? 'Begrens IFRA' : 'Clamp IFRA'}
                  </button>
                )}
                {hasFormulaRows && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void send(
                          nl
                            ? 'Optimaliseer de verhoudingen (top/hart/basis) zonder nieuwe stoffen toe te voegen'
                            : 'Optimize pyramid ratios without adding new materials',
                        )
                      }
                      className="font-medium text-muted transition-colors hover:text-ink"
                    >
                      {nl ? 'Balanceer verhoudingen' : 'Balance ratios'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void send(nl ? 'Welke stof kan beter weg of vervangen worden?' : 'Which ingredient could be removed or swapped?')
                      }
                      className="font-medium text-muted transition-colors hover:text-ink"
                    >
                      {nl ? 'Kritische check' : 'Critical check'}
                    </button>
                  </>
                )}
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
                      ? 'Vraag of pas aan… (bv. “verwijder vanilline” of “maak frisser”)'
                      : 'Ask or adjust… (e.g. “remove vanillin” or “make fresher”)'
                  }
                  aria-label={nl ? 'Bericht aan JARVIS' : 'Message JARVIS'}
                  className="max-h-28 min-h-[44px] flex-1 resize-none rounded-control border border-line bg-solid px-3 py-2 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:ring-3 focus:ring-accent/25 focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy || !draft.trim()}
                  aria-label={nl ? 'Versturen' : 'Send'}
                  className="!h-[44px] !w-[44px] !px-0 shrink-0"
                >
                  <Send className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <p className="mt-1.5 mb-0 text-[10.5px] text-muted">
                {nl
                  ? 'Alleen eigen grondstoffen · Richtlijn, controleer altijd IFRA-certificaten.'
                  : 'Your collection only · Guidance only, verify IFRA certificates.'}
              </p>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
