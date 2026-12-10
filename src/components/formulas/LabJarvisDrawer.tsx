'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  PanelBottom,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker, { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { cx } from '@/components/ui';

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

// Bewaart gesprekshistorie per formuleversie zodat schakelen tussen Zwevend ↔ Vastzetten niets wist.
const sessionHistoryStore = new Map<string, ChatMessage[]>();

export function LumenEmblem({ active = false, size = 'md' }: { active?: boolean; size?: 'sm' | 'md' }) {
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
  onOpenChange,
  docked,
  onDockedChange,
  dockContainer,
  hidden = false,
  queuedPrompt,
  onConsumeQueuedPrompt,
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
  onOpenChange: (open: boolean) => void;
  docked: boolean;
  onDockedChange: (docked: boolean) => void;
  dockContainer?: HTMLElement | null;
  hidden?: boolean;
  queuedPrompt?: { id: number; text: string } | null;
  onConsumeQueuedPrompt?: () => void;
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
  const storeKey = `${formulaId}:${versionId}`;
  const [messages, setMessages] = useState<ChatMessage[]>(() => sessionHistoryStore.get(storeKey) ?? []);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [undoBusyId, setUndoBusyId] = useState<string | null>(null);
  const [expandedWhy, setExpandedWhy] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const handledPromptId = useRef<number | null>(null);

  useEffect(() => {
    setMessages(sessionHistoryStore.get(storeKey) ?? []);
  }, [storeKey]);

  const updateMessages = useCallback(
    (updater: (cur: ChatMessage[]) => ChatMessage[]) => {
      setMessages((cur) => {
        const next = updater(cur);
        sessionHistoryStore.set(storeKey, next);
        return next;
      });
    },
    [storeKey],
  );

  const liveTotalG = useMemo(
    () => currentItems.filter((i) => !i.muted).reduce((s, i) => s + Math.max(0, i.grams), 0),
    [currentItems],
  );

  // Escape sluit alleen de uitgebreide chat terug naar de compacte balk
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  // Auto-size textarea subtiel binnen 1–3 regels
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft, open]);

  const suggestions = useMemo(() => {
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
          nl ? 'Breng alle grondstoffen onder de IFRA-limiet' : 'Bring all materials within IFRA limits',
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
  }, [hasBriefOrIdeas, hasFormulaRows, hasIfraIssues, hasMissingMeta, nl]);

  const quickChips = useMemo(() => {
    if (!hasFormulaRows) {
      return [
        nl ? 'Bouw 10g EDP uit mijn idee' : 'Build 10g EDP from my idea',
        nl ? 'Zet een frisse basis op' : 'Set up a fresh base',
      ];
    }
    return [
      ...(hasIfraIssues
        ? [nl ? 'Begrens op IFRA' : 'Clamp IFRA']
        : [nl ? 'Maak frisser' : 'Make fresher', nl ? 'Balanceer' : 'Balance']),
      nl ? 'Kritische check' : 'Critical check',
    ];
  }, [hasFormulaRows, hasIfraIssues, nl]);

  const send = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride ?? draft).trim();
      if (!text || busy) return;
      if (!open) onOpenChange(true);
      if (!aiEnabled) return;
      if (textOverride === undefined) setDraft('');

      const userMsg: ChatMessage = { id: `m${++msgSeq}`, role: 'user', content: text };
      const nextHistory = [...messages, userMsg]
        .filter((m) => !m.error)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      updateMessages((cur) => [...cur, userMsg]);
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
          updateMessages((cur) => [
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

        updateMessages((cur) => [
          ...cur,
          {
            id: msgId,
            role: 'assistant',
            content: payload.say || (nl ? 'Aangepast.' : 'Updated.'),
            reasoning: payload.reasoning?.trim() || undefined,
            contextUsed:
              Array.isArray(payload.contextUsed) && payload.contextUsed.length ? payload.contextUsed : undefined,
            model: payload.model,
            actionsList: actionsList.length ? actionsList : undefined,
            warnings: Array.isArray(payload.warnings) && payload.warnings.length ? payload.warnings : undefined,
            undo,
          },
        ]);
        if (payload.reasoning?.trim()) {
          setExpandedWhy((cur) => ({ ...cur, [msgId]: true }));
        }
      } catch {
        updateMessages((cur) => [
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
    },
    [
      aiEnabled,
      busy,
      category,
      currentItems,
      decimals,
      draft,
      fmt,
      formulaId,
      messages,
      nameOf,
      nl,
      onApplyActions,
      onOpenChange,
      open,
      selectedModel,
      targetGrams,
      updateMessages,
      versionId,
    ],
  );

  // Start direct als gebruiker vanuit de toolbar/suggestie iets stuurt
  useEffect(() => {
    if (!queuedPrompt || !queuedPrompt.text.trim()) return;
    if (handledPromptId.current === queuedPrompt.id) return;
    handledPromptId.current = queuedPrompt.id;
    const text = queuedPrompt.text;
    onConsumeQueuedPrompt?.();
    if (!open) onOpenChange(true);
    void send(text);
  }, [open, onOpenChange, queuedPrompt, onConsumeQueuedPrompt, send]);

  const handleUndo = async (msg: ChatMessage) => {
    if (!msg.undo || msg.undone || undoBusyId) return;
    setUndoBusyId(msg.id);
    try {
      await msg.undo.restore();
      updateMessages((cur) => cur.map((m) => (m.id === msg.id ? { ...m, undone: true } : m)));
    } finally {
      setUndoBusyId(null);
    }
  };

  if (hidden) return null;

  const glassSurface = (
    <section
      aria-label="Lumen"
      className={cx(
        'pointer-events-auto flex flex-col overflow-hidden rounded-[22px] border border-[color-mix(in_srgb,var(--line)_95%,transparent)] bg-[color-mix(in_srgb,var(--solid)_78%,transparent)] text-ink backdrop-blur-2xl backdrop-saturate-[185%] transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]',
        'shadow-[0_22px_54px_-16px_rgba(0,0,0,0.20),0_4px_14px_rgba(0,0,0,0.06),inset_0_1px_0_color-mix(in_srgb,var(--solid)_75%,rgba(255,255,255,0.14))]',
        !docked && open && 'max-h-[min(64dvh,560px)]',
        docked && open && 'max-h-[540px]',
      )}
    >
      {/* Uitgeklapte Apple-glass header (alleen zichtbaar wanneer chat open is) */}
      {open ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <LumenEmblem active={busy} size="md" />
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <h2 className="m-0 text-[14px] font-semibold tracking-tight text-ink">Lumen</h2>
                <span className="hidden text-[11px] text-muted sm:inline">
                  {hasBriefOrIdeas
                    ? nl ? 'Idee & collectie actief' : 'Idea & stock linked'
                    : nl ? 'Eigen collectie · IFRA 51' : 'Own collection · IFRA 51'}
                </span>
              </div>
              <p className="m-0 truncate font-mono text-[11px] text-muted tabular-nums">
                {currentItems.length} {nl ? 'stoffen' : 'materials'} · {fmt(liveTotalG, decimals)}g
                {targetGrams ? ` / ${fmt(targetGrams, 1)}g` : ''} · IFRA {category}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {aiEnabled && (
              <div className="hidden sm:block [&_select]:!h-7 [&_select]:!border-line/75 [&_select]:!bg-fill/45 [&_select]:!text-[11.5px]">
                <AiModelPicker nl={nl} compact onChange={setSelectedModel} />
              </div>
            )}

            <button
              type="button"
              onClick={() => onDockedChange(!docked)}
              title={
                docked
                  ? nl ? 'Zwevend onderaan het scherm' : 'Float at bottom of screen'
                  : nl ? 'Vastzetten onder de formule' : 'Dock below formula'
              }
              className="inline-flex h-7 items-center gap-1 rounded-[9px] border border-line/75 bg-fill/40 px-2.5 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-fill/75"
            >
              {docked ? (
                <>
                  <ArrowUpRight className="size-3 text-muted" aria-hidden="true" />
                  <span>{nl ? 'Zwevend' : 'Float'}</span>
                </>
              ) : (
                <>
                  <PanelBottom className="size-3 text-muted" aria-hidden="true" />
                  <span>{nl ? 'Vastzetten' : 'Dock'}</span>
                </>
              )}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => updateMessages(() => [])}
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
        /* Compacte bovenbalk op desktop wanneer ingeklapt */
        <div className="hidden items-center justify-between gap-2 px-3.5 pt-2.5 pb-1 sm:flex">
          <div className="flex min-w-0 items-center gap-2">
            <LumenEmblem active={busy} size="sm" />
            <span className="text-[12.5px] font-semibold tracking-tight text-ink whitespace-nowrap">Lumen</span>
            <span className="text-muted/50" aria-hidden="true">·</span>

            {messages.length > 0 ? (
              <button
                type="button"
                onClick={() => onOpenChange(true)}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-accent-ink whitespace-nowrap hover:underline"
              >
                <span>
                  {nl
                    ? `Hervat gesprek (${messages.length})`
                    : `Resume chat (${messages.length})`}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-3 overflow-hidden">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void send(chip)}
                    className="truncate text-[11.5px] font-medium text-muted whitespace-nowrap transition-colors hover:text-ink"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenChange(true)}
              className="inline-flex h-6 items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium text-accent-ink whitespace-nowrap transition-colors hover:bg-tint"
            >
              <ChevronUp className="size-3" aria-hidden="true" />
              <span>{nl ? 'Chat openen' : 'Open chat'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDockedChange(!docked)}
              title={
                docked
                  ? nl ? 'Zwevend onderaan het scherm' : 'Float at bottom of screen'
                  : nl ? 'Vastzetten onder de formule' : 'Dock below formula'
              }
              className="inline-flex h-6 items-center gap-1 rounded-[7px] px-2 text-[11px] font-medium text-muted whitespace-nowrap transition-colors hover:bg-fill/75 hover:text-ink"
            >
              {docked ? (
                <>
                  <ArrowUpRight className="size-3" aria-hidden="true" />
                  <span>{nl ? 'Zwevend' : 'Float'}</span>
                </>
              ) : (
                <>
                  <PanelBottom className="size-3" aria-hidden="true" />
                  <span>{nl ? 'Vastzetten' : 'Dock'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Uitgeklapte conversatie-inhoud */}
      {open && (
        <>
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
                {messages.length === 0 && (
                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <p className="m-0 text-[15px] font-semibold tracking-tight text-ink">
                        {nl ? 'Waarmee kan Lumen je helpen?' : 'How can Lumen shape this formula?'}
                      </p>
                      <p className="m-0 text-[12.5px] leading-relaxed text-muted">
                        {nl
                          ? 'Vraag om stoffen toe te voegen, te verwijderen of IFRA-veilig te maken. Alles blijft binnen jouw eigen collectie.'
                          : 'Ask to add, remove, rebalance, or check IFRA. Every suggestion strictly uses your own stock.'}
                      </p>
                    </div>

                    <div className="divide-y divide-line/65 border-y border-line/65">
                      {suggestions.map((promptText) => (
                        <button
                          key={promptText}
                          type="button"
                          onClick={() => void send(promptText)}
                          className="group flex w-full items-center justify-between gap-3 py-2.5 text-left text-[13px] text-ink transition-colors hover:text-accent-ink"
                        >
                          <span>{promptText}</span>
                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-ink"
                            aria-hidden="true"
                          />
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
                        'flex flex-col gap-1',
                        msg.role === 'user' ? 'items-end' : 'items-start',
                      )}
                    >
                      {msg.role === 'user' ? (
                        <div className="max-w-[82%] rounded-[18px] rounded-br-[6px] bg-accent px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap text-on-accent shadow-[0_1px_3px_rgba(0,113,227,0.22)]">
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
                                  <span className={cx('min-w-0 flex-1 text-ink', msg.undone && 'line-through opacity-55')}>
                                    {act.text}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {(msg.reasoning || (msg.contextUsed && msg.contextUsed.length > 0)) && !msg.error && (
                            <div className="mt-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setExpandedWhy((cur) => ({ ...cur, [msg.id]: !cur[msg.id] }))}
                                className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-accent-ink hover:underline"
                              >
                                <span>{nl ? 'Waarom deze keuze?' : 'Why this choice?'}</span>
                                {showWhy ? (
                                  <ChevronUp className="size-3" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="size-3" aria-hidden="true" />
                                )}
                              </button>
                              {showWhy && (
                                <div className="mt-1.5 space-y-1 text-[12px] leading-relaxed text-muted">
                                  {msg.reasoning && <p className="m-0 text-ink/85">{msg.reasoning}</p>}
                                  {msg.contextUsed && msg.contextUsed.length > 0 && (
                                    <p className="m-0 text-[11px] text-muted">
                                      {nl ? 'Context: ' : 'Context: '}
                                      {msg.contextUsed.join(' · ')}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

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

                          {(!msg.error || msg.undo) && (
                            <div className="mt-2 flex items-center justify-between gap-3 pt-0.5 text-[11px] text-muted">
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
                  <div
                    className="inline-flex items-center gap-2 rounded-[18px] rounded-bl-[6px] border border-line/70 bg-[color-mix(in_srgb,var(--solid)_90%,transparent)] px-3.5 py-2 text-[12px] text-muted"
                    role="status"
                  >
                    <Loader2 className="size-3.5 animate-spin text-accent-ink" aria-hidden="true" />
                    <span>{nl ? 'Lumen analyseert collectie & IFRA…' : 'Lumen is analyzing collection & IFRA…'}</span>
                  </div>
                )}
              </div>

              {/* Snelle vervolgacties */}
              {messages.length > 0 && !busy && (hasIfraIssues || hasFormulaRows) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/65 px-4 py-1.5 text-[11.5px]">
                  {hasIfraIssues && (
                    <button
                      type="button"
                      onClick={() =>
                        void send(nl ? 'Breng alle grondstoffen onder de IFRA-limiet' : 'Clamp all to IFRA limits')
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
                          void send(
                            nl
                              ? 'Welke stof kan beter weg of vervangen worden?'
                              : 'Which ingredient could be removed or swapped?',
                          )
                        }
                        className="font-medium text-muted transition-colors hover:text-ink"
                      >
                        {nl ? 'Kritische check' : 'Critical check'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Apple Spotlight-achtige invoerbalk (altijd onderaan het glasoppervlak) */}
      {(aiEnabled || !open) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) void send();
            else onOpenChange(!open);
          }}
          className={cx('px-2.5 pb-2.5 sm:px-3 sm:pb-3', open ? 'border-t border-line/65 pt-2.5' : 'pt-2 sm:pt-1')}
        >
          <div className="flex items-end gap-2 rounded-[16px] border border-line/85 bg-[color-mix(in_srgb,var(--solid)_92%,transparent)] px-3 py-1.5 shadow-[inset_0_1px_1px_rgba(0,0,0,0.03)] transition-shadow focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
            {!open && (
              <span className="mb-0.5 sm:hidden">
                <LumenEmblem active={busy} size="sm" />
              </span>
            )}
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (draft.trim()) void send();
                  else onOpenChange(true);
                }
              }}
              placeholder={
                nl
                  ? 'Vraag Lumen alles (bv. “verwijder vanilline”, “maak frisser”)…'
                  : 'Ask Lumen anything (e.g. “remove vanillin”, “make fresher”)…'
              }
              aria-label={nl ? 'Bericht aan Lumen' : 'Message Lumen'}
              className="max-h-28 min-h-[30px] flex-1 resize-none bg-transparent py-1 text-[13px] leading-snug text-ink placeholder:text-muted/80 focus:outline-none"
            />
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
                'mb-0.5 grid size-7 shrink-0 place-items-center rounded-full transition-all duration-150 active:scale-95',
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
                <ChevronUp className={cx('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
              )}
            </button>
          </div>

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
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 mx-auto w-[calc(100%-1.5rem)] max-w-[700px]">
      {glassSurface}
    </div>
  );
}
