'use client';
import { Spinner } from '@/components/ui/Spinner';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  Mic,
  RotateCcw,
} from 'lucide-react';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker from '@/components/ai/AiModelPicker';
import LumenFrame from '@/components/ai/LumenFrame';
import { AutoTextarea, cx } from '@/components/ui';
import type { LabJarvisAction } from '@/lib/ai/labJarvis';
import type { Voice } from '@/components/formulas/lab/useVoice';

type ActionEntry = { kind: LabJarvisAction['t']; text: string };

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  contextUsed?: string[];
  model?: string;
  actionsList?: ActionEntry[];
  warnings?: string[];
  undo?: { label?: string; restore: () => Promise<void> | void };
  undone?: boolean;
  error?: boolean;
};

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

export default function LabJarvisView({
  open,
  onOpenChange,
  launcher,
  aiEnabled,
  busy,
  messages,
  draft,
  setDraft,
  selectedModel,
  setSelectedModel,
  undoBusyId,
  expandedWhy,
  setExpandedWhy,
  listRef,
  inputRef,
  currentItemsCount,
  liveTotalG,
  targetGrams,
  category,
  decimals,
  fmt,
  nl,
  hasBriefOrIdeas,
  quickChips,
  suggestions,
  send,
  clearMessages,
  handleUndo,
  voice,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** De ronde knop; uit als The Lab zelf Vraag Lumen toont. */
  launcher?: boolean;
  aiEnabled: boolean;
  busy: boolean;
  messages: ChatMessage[];
  draft: string;
  setDraft: (v: string) => void;
  selectedModel: string;
  setSelectedModel: (v: string) => void;
  undoBusyId: string | null;
  expandedWhy: Record<string, boolean>;
  setExpandedWhy: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  listRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  currentItemsCount: number;
  liveTotalG: number;
  targetGrams: number | null;
  category: string;
  decimals: number;
  fmt: (v: number, d?: number) => string;
  nl: boolean;
  hasBriefOrIdeas: boolean;
  quickChips: string[];
  suggestions: string[];
  send: (text?: string) => void;
  clearMessages: () => void;
  handleUndo: (msg: ChatMessage) => void;
  voice?: Voice;
}) {
  const canSpeak = Boolean(voice?.supported && aiEnabled);
  const listening = Boolean(voice?.listening);
  /* De microfoonknop bestaat alleen als er spraak is (canSpeak). */
  const toggleVoice = () => {
    if (voice!.listening) voice!.stop();
    else {
      onOpenChange(true);
      voice!.start();
    }
  };
  const micButton = (size: 'sm' | 'md') =>
    canSpeak ? (
      <button
        type="button"
        onClick={toggleVoice}
        aria-pressed={listening}
        title={
          listening
            ? nl
              ? 'Klaar met praten'
              : 'Done speaking'
            : nl
              ? 'Inspreken, bv. “voeg 2 gram Hedione toe”'
              : 'Speak, e.g. “add 2 grams Hedione”'
        }
        aria-label={listening ? (nl ? 'Klaar met praten' : 'Done speaking') : nl ? 'Inspreken' : 'Speak'}
        className={cx(
          'relative grid shrink-0 place-items-center rounded-full transition-colors',
          size === 'md' ? 'size-10' : 'size-8 pointer-coarse:size-11',
          listening ? 'bg-danger text-white' : 'text-muted hover:bg-fill hover:text-ink',
        )}
      >
        {listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40 motion-reduce:animate-none" aria-hidden="true" />}
        <Mic className="relative size-3.5" aria-hidden="true" />
      </button>
    ) : null;
  return (
    <LumenFrame
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      sub={
        <>
          {currentItemsCount} {nl ? 'stoffen' : 'materials'} · {fmt(liveTotalG, decimals)}g{targetGrams ? ` / ${fmt(targetGrams, 1)}g` : ''} · IFRA {category}
        </>
      }
      tools={
        aiEnabled && (
          <div className="hidden min-w-0 max-w-36 sm:block">
            <AiModelPicker nl={nl} compact onChange={setSelectedModel} />
          </div>
        )
      }
      onClear={messages.length > 0 ? clearMessages : undefined}
      besideLauncher={micButton('md')}
      launcher={launcher}
      nl={nl}
    >
      <div className="flex min-h-0 flex-1 flex-col">
          {!aiEnabled ? (
            <div className="flex flex-col items-start gap-2.5 px-5 py-6 text-sm text-muted">
              <p className="m-0 text-ink">
                {nl
                  ? 'Lumen staat momenteel uit in je accountinstellingen.'
                  : 'Lumen is currently turned off in your account settings.'}
              </p>
              <Link href="/app/settings" className="font-medium text-accent-ink hover:underline">
                {nl ? 'Inschakelen bij Instellingen' : 'Enable in Settings'}
              </Link>
            </div>
          ) : (
            <>
              <div ref={listRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
                {messages.length === 0 && !busy && (
                  <div className="flex flex-col gap-1 py-2">
                    <p className="m-0 text-sm text-muted">
                      {nl
                        ? 'Vraag om toe te voegen, te verwijderen, te herbalanceren of IFRA te checken. Alleen je eigen voorraad.'
                        : 'Ask to add, remove, rebalance, or check IFRA. Every suggestion strictly uses your own stock.'}
                    </p>
                    <div className="mt-1 flex flex-col">
                      {suggestions.map((promptText) => (
                        <button
                          key={promptText}
                          type="button"
                          onClick={() => send(promptText)}
                          className="group flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm text-ink transition-colors hover:text-accent-ink"
                        >
                          <span className="min-w-0 flex-1">{promptText}</span>
                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-ink"
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cx(
                      'flex flex-col gap-1 animate-[message-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both]',
                      msg.role === 'user' ? 'items-end' : 'items-start',
                    )}
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[82%] rounded-shell rounded-br-sm bg-accent px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-on-accent shadow-[0_1px_3px_rgba(0,113,227,0.22)] transition-transform duration-200">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        className={cx(
                          'max-w-[94%] rounded-shell rounded-bl-sm border px-3.5 py-2.5 text-sm leading-relaxed shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:max-w-[88%]',
                          msg.error
                            ? 'border-danger/35 bg-danger/10 text-danger'
                            : 'border-line/70 bg-[color-mix(in_srgb,var(--solid)_90%,transparent)] text-ink',
                        )}
                      >
                        <div className="whitespace-pre-wrap">{msg.content}</div>

                        {msg.actionsList && msg.actionsList.length > 0 && (
                          <ul className="m-0 mt-2.5 list-none divide-y divide-line/55 border-y border-line/70 p-0">
                            {msg.actionsList.map((act, idx) => (
                              <li
                                key={idx}
                                className="flex items-baseline gap-2 py-1.5 font-mono text-xs tabular-nums"
                              >
                                <span
                                  className={cx(
                                    'w-3 shrink-0 text-center font-bold',
                                    act.kind === 'remove_line' || act.kind === 'clear'
                                      ? 'text-danger'
                                      : act.kind === 'clamp_ifra'
                                        ? 'text-success-ink'
                                        : 'text-accent-ink',
                                  )}
                                  aria-hidden="true"
                                >
                                  {actionSymbol(act.kind)}
                                </span>
                                <span className="min-w-0 flex-1 text-ink/90">{act.text}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {msg.warnings && msg.warnings.length > 0 && (
                          <div className="mt-2 flex flex-col gap-1">
                            {msg.warnings.map((w, i) => (
                              <p key={i} className="m-0 flex items-start gap-1.5 text-xs text-warn-ink">
                                <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                                <span>{w}</span>
                              </p>
                            ))}
                          </div>
                        )}

                        {(msg.model || msg.undo) && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs">
                            {msg.model && (
                              <span className="font-mono text-muted tabular-nums">{formatAiModelBadge(msg.model)}</span>
                            )}
                            {msg.undo && !msg.undone && (
                              <button
                                type="button"
                                disabled={undoBusyId === msg.id}
                                onClick={() => handleUndo(msg)}
                                className="inline-flex items-center gap-1 font-medium text-muted transition-colors hover:text-ink disabled:opacity-50"
                              >
                                <RotateCcw className="size-3" aria-hidden="true" />
                                {msg.undo.label || (nl ? 'Ongedaan maken' : 'Undo')}
                              </button>
                            )}
                            {msg.undone && (
                              <span className="text-muted">{nl ? 'Ongedaan gemaakt' : 'Undone'}</span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {busy && (
                  <div className="flex items-center gap-2 text-xs text-muted" role="status">
                    <Spinner size={14} />
                    <span>{nl ? 'Lumen denkt…' : 'Lumen is thinking…'}</span>
                  </div>
                )}
              </div>
            </>
          )}
      </div>

      {aiEnabled && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="shrink-0 border-t border-line/60 px-3 pt-2.5 pb-3"
        >
          <div className="flex items-end gap-2 rounded-shell border border-line/85 bg-[color-mix(in_srgb,var(--solid)_92%,transparent)] px-3 py-1.5 shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] transition-shadow focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
            <AutoTextarea
              ref={inputRef}
              maxRows={6}
              value={listening ? voice!.interim : draft}
              readOnly={listening}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={
                listening
                  ? nl
                    ? 'Ik luister… bv. “voeg 2 gram Hedione en 3 druppels linalool toe”'
                    : 'Listening… e.g. “add 2 grams Hedione and 3 drops linalool”'
                  : canSpeak
                    ? nl
                      ? 'Vraag of zeg het Lumen…'
                      : 'Ask or tell Lumen…'
                    : nl
                      ? 'Vraag Lumen…'
                      : 'Ask Lumen…'
              }
              disabled={busy}
              aria-label={nl ? 'Bericht aan Lumen' : 'Message Lumen'}
              className="min-h-8 flex-1 border-0 bg-transparent py-1.5 text-sm leading-5 text-ink placeholder:text-muted/80 focus:outline-none"
            />
            {micButton('sm')}
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label={nl ? 'Versturen' : 'Send'}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:bg-fill disabled:text-muted pointer-coarse:size-11"
            >
              {busy ? <Spinner size={14} /> : <ArrowUp className="size-4" aria-hidden="true" />}
            </button>
          </div>

          {voice?.error && (
            <p className="mt-1.5 mb-0 px-1 text-xs text-danger" role="alert">
              {voice.error}
            </p>
          )}
          <p className="mt-1.5 mb-0 px-1 text-2xs text-muted">
            {nl
              ? 'Alleen eigen collectie · Richtlijn, controleer altijd IFRA-certificaten.'
              : 'Collection only · Guidance only, verify IFRA certificates.'}
          </p>
        </form>
      )}
    </LumenFrame>
  );
}
