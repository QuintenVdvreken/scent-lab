'use client';

import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquare,
  Mic,
  PanelBottom,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker from '@/components/ai/AiModelPicker';
import { cx } from '@/components/ui';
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

function LumenEmblem({ active = false, size = 'md' }: { active?: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cx(
        'relative grid shrink-0 place-items-center border border-[color-mix(in_srgb,var(--blue)_28%,var(--line))] bg-[radial-gradient(120%_120%_at_25%_20%,rgba(10,132,255,0.22),rgba(94,92,230,0.15)_55%,rgba(191,90,242,0.10)_100%)] text-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]',
        size === 'sm' ? 'size-7 rounded-[9px]' : 'size-8 rounded-[10px]',
        active && 'ring-2 ring-accent/35',
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className={size === 'sm' ? 'size-3.5' : 'size-4'} fill="none">
        <path
          d="M4 13h2.5l2-5.5L11.5 18l3-12 2.5 7H20"
          stroke="currentColor"
          strokeWidth="1.95"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={active ? 'animate-pulse' : undefined}
        />
      </svg>
    </span>
  );
}

export default function LabJarvisView({
  open,
  onOpenChange,
  docked,
  onDockedChange,
  dockContainer,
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
  docked: boolean;
  onDockedChange: (docked: boolean) => void;
  dockContainer?: HTMLElement | null;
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
  const toggleVoice = () => {
    if (!voice) return;
    if (voice.listening) voice.stop();
    else {
      if (!open) onOpenChange(true);
      voice.start();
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
          size === 'md' ? 'size-8' : 'mb-0.5 size-7',
          listening ? 'bg-danger text-white' : 'text-muted hover:bg-fill hover:text-ink',
        )}
      >
        {listening && <span className="absolute inset-0 animate-ping rounded-full bg-danger/40 motion-reduce:animate-none" aria-hidden="true" />}
        <Mic className="relative size-3.5" aria-hidden="true" />
      </button>
    ) : null;
  const glassSurface = (
    <section
      aria-label="Lumen"
      className={cx(
        'pointer-events-auto flex flex-col overflow-hidden border border-[color-mix(in_srgb,var(--line)_95%,transparent)] bg-[color-mix(in_srgb,var(--solid)_82%,transparent)] text-ink backdrop-blur-2xl backdrop-saturate-[185%]',
        'shadow-[0_22px_54px_-16px_rgba(0,0,0,0.20),0_4px_14px_rgba(0,0,0,0.06),inset_0_1px_0_color-mix(in_srgb,var(--solid)_75%,rgba(255,255,255,0.14))]',
        'transition-[width,max-height,border-radius,box-shadow,transform,opacity] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
        open ? 'rounded-[22px]' : 'rounded-[18px]',
        !docked && open && 'max-h-[min(64dvh,560px)] w-full',
        docked && open && 'max-h-[540px] w-full',
        !open && !docked && 'max-h-[52px]',
        !open && docked && 'max-h-[88px] w-full',
        open && 'animate-[soft-expand_0.34s_cubic-bezier(0.32,0.72,0,1)_both]',
      )}
    >
      {open ? (
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <LumenEmblem active={busy} size="md" />
            <div className="min-w-0">
              <h2 className="m-0 text-[14px] font-semibold tracking-tight text-ink">Lumen</h2>
              <p className="m-0 truncate text-[11.5px] text-muted tabular-nums">
                {currentItemsCount} {nl ? 'stoffen' : 'materials'} · {fmt(liveTotalG, decimals)}g
                {targetGrams ? ` / ${fmt(targetGrams, 1)}g` : ''} · IFRA {category}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {aiEnabled && (
              <div className="hidden min-w-0 sm:block [&_select]:!h-7 [&_select]:!border-line/75 [&_select]:!bg-fill/45 [&_select]:!text-[11.5px]">
                <AiModelPicker nl={nl} compact onChange={setSelectedModel} />
              </div>
            )}

            <button
              type="button"
              onClick={() => onDockedChange(!docked)}
              title={docked ? (nl ? 'Zwevend in de hoek' : 'Float in the corner') : nl ? 'Vastzetten onder de formule' : 'Dock below formula'}
              aria-label={docked ? (nl ? 'Zwevend in de hoek' : 'Float in the corner') : nl ? 'Vastzetten onder de formule' : 'Dock below formula'}
              className="grid size-7 place-items-center rounded-[9px] text-muted transition-colors hover:bg-fill/75 hover:text-ink"
            >
              {docked ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : <PanelBottom className="size-3.5" aria-hidden="true" />}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearMessages}
                title={nl ? 'Gesprek wissen' : 'Clear chat'}
                aria-label={nl ? 'Gesprek wissen' : 'Clear chat'}
                className="grid size-7 place-items-center rounded-[9px] text-muted transition-colors hover:bg-fill/75 hover:text-ink"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenChange(false)}
              title={nl ? 'Minimaliseer chat' : 'Minimize chat'}
              aria-label={nl ? 'Minimaliseer chat' : 'Minimize chat'}
              className="grid size-7 place-items-center rounded-[9px] text-muted transition-colors hover:bg-fill/75 hover:text-ink"
            >
              <ChevronDown className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-[14px] px-1.5 py-1 text-left transition-colors hover:bg-fill/40"
          >
            <LumenEmblem active={busy} size="sm" />
            <span className="truncate text-[13px] font-semibold tracking-tight text-ink">Lumen</span>
            {messages.length > 0 && (
              <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-accent-ink tabular-nums">
                {messages.length}
              </span>
            )}
          </button>
          {micButton('md')}
          <button
            type="button"
            onClick={() => onDockedChange(!docked)}
            title={
              docked
                ? nl ? 'Zwevend in de hoek' : 'Float in the corner'
                : nl ? 'Vastzetten onder de formule' : 'Dock below formula'
            }
            className="grid size-8 shrink-0 place-items-center rounded-[10px] text-muted transition-colors hover:bg-fill/70 hover:text-ink"
          >
            {docked ? (
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            ) : (
              <PanelBottom className="size-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            title={nl ? 'Chat openen' : 'Open chat'}
            aria-label={nl ? 'Chat openen' : 'Open chat'}
            className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent text-on-accent shadow-[0_2px_8px_rgba(0,113,227,0.28)] transition-transform active:scale-95"
          >
            <ChevronUp className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {open && (
        <div className="flex min-h-0 flex-1 flex-col animate-[panel-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both]">
          {!aiEnabled ? (
            <div className="flex flex-col items-start gap-2.5 px-5 py-6 text-[13px] text-muted">
              <p className="m-0 text-ink">
                {nl
                  ? 'Lumen staat momenteel uit in je accountinstellingen.'
                  : 'Lumen is currently turned off in your account settings.'}
              </p>
              <Link href="/app/settings" className="font-medium text-accent-ink hover:underline">
                {nl ? 'Inschakelen bij Instellingen →' : 'Enable in Settings →'}
              </Link>
            </div>
          ) : (
            <>
              <div ref={listRef} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
                {messages.length === 0 && !busy && (
                  <div className="flex flex-col gap-1 py-2">
                    <p className="m-0 text-[12.5px] text-muted">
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
                          className="group flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13px] text-ink transition-colors hover:text-accent-ink"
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
                      <div className="max-w-[82%] rounded-[18px] rounded-br-[6px] bg-accent px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap text-on-accent shadow-[0_1px_3px_rgba(0,113,227,0.22)] transition-transform duration-200">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        className={cx(
                          'max-w-[94%] rounded-[18px] rounded-bl-[6px] border px-3.5 py-2.5 text-[13px] leading-relaxed shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:max-w-[88%]',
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
                                className="flex items-baseline gap-2 py-1.5 font-mono text-[11.5px] tabular-nums"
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
                                <span className="min-w-0 flex-1 text-ink/90">{act.text}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {msg.warnings && msg.warnings.length > 0 && (
                          <div className="mt-2 flex flex-col gap-1">
                            {msg.warnings.map((w, i) => (
                              <p key={i} className="m-0 flex items-start gap-1.5 text-[11.5px] text-warn-ink">
                                <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                                <span>{w}</span>
                              </p>
                            ))}
                          </div>
                        )}

                        {(msg.model || msg.undo) && (
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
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
                  <div className="flex items-center gap-2 text-[12px] text-muted" role="status">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    <span>{nl ? 'Lumen denkt…' : 'Lumen is thinking…'}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {((aiEnabled && open) || (aiEnabled && docked) || (!open && docked)) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="shrink-0 border-t border-line/60 px-3 pt-2.5 pb-3"
        >
          <div className="flex items-end gap-2 rounded-[16px] border border-line/85 bg-[color-mix(in_srgb,var(--solid)_92%,transparent)] px-3 py-1.5 shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] transition-shadow focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
            <textarea
              ref={inputRef}
              rows={1}
              value={listening ? voice?.interim ?? '' : draft}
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
              disabled={!aiEnabled || busy}
              aria-label={nl ? 'Bericht aan Lumen' : 'Message Lumen'}
              className="max-h-28 min-h-[30px] flex-1 resize-none bg-transparent py-1 text-[13px] leading-snug text-ink placeholder:text-muted/80 focus:outline-none"
            />
            {micButton('sm')}
            {!open && (
              <button
                type="button"
                onClick={() => onOpenChange(true)}
                title={nl ? 'Open Lumen-chat' : 'Open Lumen chat'}
                aria-label={nl ? 'Open Lumen-chat' : 'Open Lumen chat'}
                className="mb-0.5 grid size-7 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink sm:hidden"
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              aria-label={draft.trim() ? (nl ? 'Versturen' : 'Send') : nl ? 'Chat openen' : 'Open chat'}
              className={cx(
                'mb-0.5 grid size-7 shrink-0 place-items-center rounded-full transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95',
                draft.trim()
                  ? 'bg-accent text-on-accent shadow-[0_2px_6px_rgba(0,113,227,0.3)] hover:brightness-105'
                  : 'bg-fill text-ink hover:bg-tint hover:text-accent-ink',
              )}
            >
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : draft.trim() ? (
                <ArrowUp className="size-4" aria-hidden="true" />
              ) : (
                <ChevronUp className={cx('size-4 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]', open && 'rotate-180')} aria-hidden="true" />
              )}
            </button>
          </div>

          {voice?.error && (
            <p className="mt-1.5 mb-0 px-1 text-[11.5px] text-danger" role="alert">
              {voice.error}
            </p>
          )}
          {open && (
            <p className="mt-1.5 mb-0 px-1 text-[10.5px] text-muted">
              {nl
                ? 'Alleen eigen collectie · Richtlijn, controleer altijd IFRA-certificaten.'
                : 'Collection only · Guidance only, verify IFRA certificates.'}
            </p>
          )}
        </form>
      )}
    </section>
  );

  if (docked && dockContainer) {
    return createPortal(<div className="mt-4">{glassSurface}</div>, dockContainer);
  }

  return (
    <div
      data-lumen-dock="float"
      className={cx(
        'pointer-events-none fixed z-50 right-3 bottom-[calc(var(--dock)+14px)] sm:right-4 transition-[width,max-width,transform,opacity] duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)]',
        open
          ? 'w-[min(420px,calc(100vw-1.5rem))]'
          : canSpeak ? 'w-[min(252px,calc(100vw-1.5rem))]' : 'w-[min(220px,calc(100vw-1.5rem))]',
      )}
    >
      {glassSurface}
    </div>
  );
}
