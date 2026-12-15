'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVoice } from '@/components/formulas/lab/useVoice';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  PanelBottom,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker, { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { cx } from '@/components/ui';
import LabJarvisView from './LabJarvisView';
import { requestAiNotice } from '@/components/ai/AiNotice'; // WP-E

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
        size === 'sm' ? 'size-7 rounded-control' : 'size-8 rounded-card',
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
  productPct = null,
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
  initiative = 'normal',
  onVoice,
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
  /** Concentratie van het eindproduct: de formule is dan het concentraat en de app rekent de drager. */
  productPct?: number | null;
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
  /** Uit de instellingen: stil toont geen voorstellen, actief toont er meer. */
  initiative?: 'quiet' | 'normal' | 'active';
  /** Een ingesproken zin: wat de app zeker begrijpt, zet hij zelf op de weegschaal; de rest gaat naar Lumen. */
  onVoice?: (text: string) => Promise<{ applied: string[]; unknown: string[]; undo?: JarvisUndoToken }>;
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
    return initiative === 'quiet' ? [] : list.slice(0, initiative === 'active' ? 6 : 4);
  }, [hasBriefOrIdeas, hasFormulaRows, hasIfraIssues, hasMissingMeta, nl, initiative]);

  const quickChips = useMemo(() => {
    if (initiative === 'quiet') return [];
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
  }, [hasFormulaRows, hasIfraIssues, nl, initiative]);

  const send = useCallback(
    async (textOverride?: string, opts?: { echo?: boolean; history?: ChatMessage[] }) => {
      const text = (textOverride ?? draft).trim();
      if (!text || busy) return;
      if (!open) onOpenChange(true);
      if (!aiEnabled) return;
      if (!(await requestAiNotice())) return; // WP-E
      if (textOverride === undefined) setDraft('');

      const userMsg: ChatMessage = { id: `m${++msgSeq}`, role: 'user', content: text };
      const nextHistory = [...(opts?.history ?? messages), userMsg]
        .filter((m) => !m.error)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      if (opts?.echo !== false) updateMessages((cur) => [...cur, userMsg]);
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
            productPct,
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
      productPct,
      updateMessages,
      versionId,
    ],
  );

  /* Spraak: eerst wat de app zelf zeker begrijpt, dan pas Lumen voor de rest. */
  const handleSpoken = async (text: string) => {
    if (!open) onOpenChange(true);
    setDraft('');
    const result = onVoice ? await onVoice(text) : { applied: [], unknown: [text], undo: undefined };
    if (!result.applied.length) {
      if (aiEnabled) void send(text);
      return;
    }
    const heard: ChatMessage = { id: `m${++msgSeq}`, role: 'user', content: text };
    const done: ChatMessage = {
      id: `m${++msgSeq}`,
      role: 'assistant',
      content: nl ? 'Op de weegschaal gezet.' : 'Put on the scale.',
      actionsList: result.applied.map((line) => ({ kind: 'upsert_line' as const, text: line })),
      undo: result.undo,
    };
    const history = [...messages, heard, done];
    updateMessages(() => history);
    if (result.unknown.length && aiEnabled) {
      void send(result.unknown.join(', '), { echo: false, history });
    } else if (result.unknown.length) {
      updateMessages((cur) => [
        ...cur,
        {
          id: `m${++msgSeq}`,
          role: 'assistant',
          content: nl ? `Niet herkend: “${result.unknown.join(', ')}”.` : `Not recognised: “${result.unknown.join(', ')}”.`,
          error: true,
        },
      ]);
    }
  };
  const voice = useVoice(nl, (text) => void handleSpoken(text));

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

  return (
    <LabJarvisView
      open={open}
      onOpenChange={onOpenChange}
      docked={docked}
      onDockedChange={onDockedChange}
      dockContainer={dockContainer}
      aiEnabled={aiEnabled}
      busy={busy}
      messages={messages}
      draft={draft}
      setDraft={setDraft}
      selectedModel={selectedModel}
      setSelectedModel={setSelectedModel}
      undoBusyId={undoBusyId}
      expandedWhy={expandedWhy}
      setExpandedWhy={setExpandedWhy}
      listRef={listRef}
      inputRef={inputRef}
      currentItemsCount={currentItems.length}
      liveTotalG={liveTotalG}
      targetGrams={targetGrams}
      category={category}
      decimals={decimals}
      fmt={fmt}
      nl={nl}
      hasBriefOrIdeas={hasBriefOrIdeas}
      quickChips={quickChips}
      suggestions={suggestions}
      send={(t) => void send(t)}
      clearMessages={() => updateMessages(() => [])}
      handleUndo={(msg) => void handleUndo(msg)}
      voice={voice}
    />
  );
}
