'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVoice } from '@/components/formulas/lab/useVoice';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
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

/** Hoe een vraag afliep die het lab zelf stelde. */
export type PromptOutcome =
  | { kind: 'applied'; count: number }
  /** Lumen antwoordde zonder iets op de weegschaal te zetten. */
  | { kind: 'answered' }
  | { kind: 'stopped' }
  | { kind: 'failed'; message: string };

/** Een vraag vanuit het lab. Met `run` blijft het paneel dicht en hoort het lab zelf hoe het afliep. */
export interface QueuedPrompt {
  id: number;
  text: string;
  run?: { targetGrams: number; signal: AbortSignal; onDone: (outcome: PromptOutcome) => void };
}

/** Hoeveel grondstoffen deze acties op de weegschaal zetten. */
function placedCount(actions: LabJarvisAction[]): number {
  const ids = new Set<string>();
  for (const action of actions) {
    if (action.t === 'set_formula') action.items.forEach((item) => ids.add(item.material_id));
    if (action.t === 'upsert_line') ids.add(action.material_id);
  }
  return ids.size;
}

let msgSeq = 0;

// Bewaart gesprekshistorie per formuleversie zodat het paneel sluiten niets wist.
const sessionHistoryStore = new Map<string, ChatMessage[]>();

export default function LabJarvisDrawer({
  open,
  onOpenChange,
  hidden = false,
  queuedPrompt,
  onConsumeQueuedPrompt,
  launcher,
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
  hidden?: boolean;
  queuedPrompt?: QueuedPrompt | null;
  onConsumeQueuedPrompt?: () => void;
  /** De ronde knop; uit als The Lab zelf Vraag Lumen toont. */
  launcher?: boolean;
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
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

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
    async (textOverride?: string, opts?: { echo?: boolean; history?: ChatMessage[]; run?: QueuedPrompt['run'] }) => {
      const text = (textOverride ?? draft).trim();
      const run = opts?.run;
      if (!text || busy) {
        run?.onDone({ kind: 'stopped' });
        return;
      }
      if (!open && !run) onOpenChange(true);
      if (!aiEnabled) return;
      if (!(await requestAiNotice()) || run?.signal.aborted) {
        run?.onDone({ kind: 'stopped' });
        return; // WP-E
      }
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
          signal: run?.signal,
          body: JSON.stringify({
            formulaId,
            versionId,
            message: text,
            category,
            model: selectedModel,
            targetGrams: run?.targetGrams ?? targetGrams,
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
        run?.signal.throwIfAborted();

        if (!res.ok) {
          const msg = formatAiErrorMessage(res.status, payload, nl);
          updateMessages((cur) => [
            ...cur,
            { id: `m${++msgSeq}`, role: 'assistant', content: msg, error: true },
          ]);
          setBusy(false);
          run?.onDone({ kind: 'failed', message: msg });
          return;
        }

        const proposed = Array.isArray(payload.actions) ? payload.actions : [];
        const placed = placedCount(proposed);
        /* Je koos zelf hoeveel olie: de verhoudingen zijn van Lumen, het totaal rekent de app. */
        const actions: LabJarvisAction[] = run && placed ? [...proposed, { t: 'scale_target', target_g: run.targetGrams }] : proposed;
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
        run?.onDone(placed ? { kind: 'applied', count: placed } : { kind: 'answered' });
      } catch {
        if (run?.signal.aborted) {
          /* Gestopt: de vraag verdwijnt ook uit het gesprek. */
          updateMessages((cur) => cur.filter((m) => m.id !== userMsg.id));
          run.onDone({ kind: 'stopped' });
          return;
        }
        const msg = nl
          ? 'Verbinding mislukt. Controleer je internet en probeer opnieuw.'
          : 'Connection failed. Check your connection and try again.';
        updateMessages((cur) => [...cur, { id: `m${++msgSeq}`, role: 'assistant', content: msg, error: true }]);
        run?.onDone({ kind: 'failed', message: msg });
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
    const { text, run } = queuedPrompt;
    onConsumeQueuedPrompt?.();
    if (!open && !run) onOpenChange(true);
    void send(text, { run });
  }, [open, onOpenChange, queuedPrompt, onConsumeQueuedPrompt, send]);

  const handleUndo = async (msg: ChatMessage) => {
    /* De knop staat er alleen bij een bericht met een nog niet gebruikte undo. */
    if (undoBusyId) return;
    setUndoBusyId(msg.id);
    try {
      await msg.undo!.restore();
      updateMessages((cur) => cur.map((m) => (m.id === msg.id ? { ...m, undone: true } : m)));
    } finally {
      setUndoBusyId(null);
    }
  };

  /* Staat Lumen uit, dan is er geen knop; wie hem via het lab opent, leest hoe je hem aanzet. */
  if (hidden || (!aiEnabled && !open)) return null;

  return (
    <LabJarvisView
      open={open}
      onOpenChange={onOpenChange}
      launcher={launcher}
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
