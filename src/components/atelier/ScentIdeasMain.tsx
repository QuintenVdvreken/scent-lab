'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { saveScentIdeas } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { STARTER } from '@/lib/materials/starter';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, Input, Select, cx } from '@/components/ui';
import ScentIdeasView from './ScentIdeasView';

export type ScentTier = 'top' | 'heart' | 'base';
export interface ScentIdea {
  id: string;
  name: string;
  position: ScentTier;
  family?: string | null;
}
export interface ScentIdeaData {
  items: ScentIdea[];
}
export interface ScentMaterial {
  id?: string;
  name: string;
  position: string | null;
  family: string | null;
  isSolvent?: boolean;
  stock?: number | null;
  odorDesc?: string | null;
}

const POSITIONS: ScentTier[] = ['top', 'heart', 'base'];
const TIER_SHORT: Record<ScentTier, string> = { top: 'T', heart: 'H', base: 'B' };
const TIER_TONE: Record<ScentTier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};
const TIER_BAR: Record<ScentTier, string> = {
  top: 'bg-tier-top',
  heart: 'bg-tier-heart',
  base: 'bg-tier-base',
};
const TIER_BAR_WIDTH: Record<ScentTier, number> = { top: 42, heart: 68, base: 100 };
const norm = (value: string) => value.trim().toLowerCase();
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const tierOf = (value: string | null): ScentTier | null => (value === 'top' || value === 'heart' || value === 'base' ? value : null);

const CATALOGUE: { name: string; position: ScentTier | null; family: string }[] = STARTER.filter((entry) => !entry.solvent).map((entry) => ({
  name: entry.name,
  position: entry.pos ?? null,
  family: entry.family,
}));

interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
  owned: boolean;
  stock: number | null;
  odorDesc: string | null;
}

interface AiTreeSuggestion {
  material_id?: string;
  name: string;
  position: ScentTier;
  family: string | null;
  reason: string;
}

type Drag = { kind: 'library'; name: string; family: string } | { kind: 'item'; id: string };
type Level = 'all' | ScentTier;

function formatStock(stock: number | null | undefined): string | null {
  if (stock == null || !Number.isFinite(stock)) return null;
  const rounded = Math.round(stock * 10) / 10;
  return `${rounded}g`;
}

export default function ScentIdeas({
  formulaId,
  formulaName = '',
  initial,
  materials,
  L,
  locale,
  families,
  openLabHref,
  aiEnabled = true,
}: {
  formulaId: string;
  formulaName?: string;
  initial: ScentIdeaData;
  materials: ScentMaterial[];
  L: Record<string, string>;
  locale: Locale;
  families: { key: string; label: string }[];
  openLabHref?: string;
  aiEnabled?: boolean;
}) {
  const router = useRouter();
  const ctx = useInspirationContext();
  const [items, setItems] = useState<ScentIdea[]>(() => (Array.isArray(initial?.items) ? initial.items : []));
  const [custom, setCustom] = useState<LibraryEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [level, setLevel] = useState<Level>('all');
  const [family, setFamily] = useState('all');
  const [ownedOnly, setOwnedOnly] = useState(true);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftFamily, setDraftFamily] = useState('');
  const [over, setOver] = useState<ScentTier | null>(null);
  const [cardOver, setCardOver] = useState<ScentTier | null>(null);
  const [mounted, setMounted] = useState(false);
  const drag = useRef<Drag | null>(null);

  const [quickQuery, setQuickQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickBox, setQuickBox] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteBox, setNoteBox] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const quickMenuRef = useRef<HTMLDivElement>(null);
  const noteBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const noteMenuRef = useRef<HTMLDivElement>(null);

  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusyMode, setAiBusyMode] = useState<'build' | 'suggest' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<{
    say: string;
    reasoning?: string;
    contextUsed?: string[];
    model: string | null;
  } | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AiTreeSuggestion[]>([]);
  const [undoItems, setUndoItems] = useState<ScentIdea[] | null>(null);

  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  useEffect(() => {
    ctx?.setTree(items);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeNote = useMemo(
    () => (activeNoteId ? items.find((item) => item.id === activeNoteId) ?? null : null),
    [activeNoteId, items],
  );

  const measureLumenDock = () => {
    const el = document.querySelector<HTMLElement>('[data-lumen-dock="float"]');
    if (!el) return 96;
    const r = el.getBoundingClientRect();
    return Math.max(72, Math.ceil(window.innerHeight - r.top + 12));
  };

  const placeQuick = useCallback(() => {
    const rect = quickRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    if (rect.bottom < 0 || rect.top > vh) {
      setQuickOpen(false);
      return;
    }
    const width = Math.min(Math.max(rect.width, 280), Math.min(420, vw - 16));
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const gap = 6;
    const aiDock = measureLumenDock();
    const spaceBelow = vh - rect.bottom - gap - aiDock;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 200 || (spaceBelow < spaceAbove && spaceBelow < 280);
    const available = openUp ? spaceAbove : Math.max(0, spaceBelow);
    const maxHeight = Math.max(150, Math.min(280, available));
    setQuickBox({
      left,
      width,
      maxHeight,
      ...(openUp ? { bottom: vh - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, []);

  const placeNoteMenu = useCallback(() => {
    if (!activeNoteId) return;
    const rect = noteBtnRefs.current[activeNoteId]?.getBoundingClientRect();
    if (!rect) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    if (rect.bottom < 0 || rect.top > vh) {
      setActiveNoteId(null);
      return;
    }
    const left = Math.max(8, Math.min(rect.left - 8, vw - 210));
    const gap = 6;
    const aiDock = measureLumenDock();
    const spaceBelow = vh - rect.bottom - gap - aiDock;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 56 || spaceBelow < spaceAbove;
    setNoteBox({
      left,
      ...(openUp ? { bottom: vh - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, [activeNoteId]);

  useEffect(() => {
    if (!quickOpen) {
      setQuickBox(null);
      return;
    }
    placeQuick();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!quickRef.current?.contains(target) && !quickMenuRef.current?.contains(target)) {
        setQuickOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', placeQuick, true);
    window.addEventListener('resize', placeQuick);
    const dock = document.querySelector('[data-lumen-dock="float"]');
    const ro = dock ? new ResizeObserver(() => placeQuick()) : null;
    if (dock && ro) ro.observe(dock);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', placeQuick, true);
      window.removeEventListener('resize', placeQuick);
      ro?.disconnect();
    };
  }, [quickOpen, placeQuick]);

  useEffect(() => {
    if (!activeNoteId) {
      setNoteBox(null);
      return;
    }
    placeNoteMenu();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const btn = noteBtnRefs.current[activeNoteId];
      if (!noteMenuRef.current?.contains(target) && !btn?.contains(target)) {
        setActiveNoteId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveNoteId(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', placeNoteMenu, true);
    window.addEventListener('resize', placeNoteMenu);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', placeNoteMenu, true);
      window.removeEventListener('resize', placeNoteMenu);
    };
  }, [activeNoteId, placeNoteMenu]);

  const commit = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
    if (result.ok) router.refresh();
  };

  const nonSolventOwned = useMemo(() => materials.filter((m) => !m.isSolvent), [materials]);

  const ownedByNormName = useMemo(() => {
    const map = new Map<string, ScentMaterial>();
    for (const m of nonSolventOwned) map.set(norm(m.name), m);
    return map;
  }, [nonSolventOwned]);

  const library = useMemo<LibraryEntry[]>(() => {
    const seen = new Set<string>();
    const out: LibraryEntry[] = [];
    const push = (
      name: string,
      position: ScentTier | null,
      entryFamily: string,
      owned: boolean,
      stock: number | null,
      odorDesc: string | null,
    ) => {
      const trimmed = name.trim();
      if (!trimmed || seen.has(norm(trimmed))) return;
      seen.add(norm(trimmed));
      out.push({
        key: `${owned ? 'm' : 'c'}-${norm(trimmed).slice(0, 60)}`,
        name: trimmed,
        position,
        family: entryFamily,
        owned,
        stock,
        odorDesc,
      });
    };
    for (const material of nonSolventOwned) {
      push(material.name, tierOf(material.position), material.family ?? '', true, material.stock ?? null, material.odorDesc ?? null);
    }
    for (const entry of CATALOGUE) push(entry.name, entry.position, entry.family, false, null, null);
    for (const entry of custom) push(entry.name, entry.position, entry.family, false, null, null);
    return out;
  }, [nonSolventOwned, custom]);

  const available = useMemo(() => {
    const taken = new Set(items.map((item) => norm(item.name)));
    return library
      .filter((entry) => !taken.has(norm(entry.name)))
      .sort((a, b) => {
        if (a.owned !== b.owned) return a.owned ? -1 : 1;
        const aInStock = (a.stock ?? 0) > 0;
        const bInStock = (b.stock ?? 0) > 0;
        if (aInStock !== bInStock) return aInStock ? -1 : 1;
        return a.name.localeCompare(b.name, locale);
      });
  }, [library, items, locale]);

  const quickResults = useMemo(() => {
    const q = norm(quickQuery);
    return available
      .filter((e) => e.owned)
      .filter(
        (e) =>
          !q ||
          norm(e.name).includes(q) ||
          (e.odorDesc ? norm(e.odorDesc).includes(q) : false) ||
          (e.family ? norm(scentLabel(e.family, locale)).includes(q) : false),
      )
      .slice(0, 12);
  }, [available, quickQuery, locale]);

  const familiesInUse = useMemo(() => {
    const keys = new Set(available.map((entry) => scentKey(entry.family)).filter(Boolean));
    return families.filter((option) => keys.has(option.key));
  }, [available, families]);

  const search = norm(query);
  const filtered = available.filter(
    (entry) =>
      (level === 'all' || entry.position === level) &&
      (family === 'all' || scentKey(entry.family) === family) &&
      (!ownedOnly || entry.owned) &&
      (!inStockOnly || (entry.stock ?? 0) > 0) &&
      (!search || norm(entry.name).includes(search) || (entry.odorDesc ? norm(entry.odorDesc).includes(search) : false)),
  );
  const ownedTotal = available.filter((entry) => entry.owned).length;
  const readyInCollection = items.filter((item) => ownedByNormName.has(norm(item.name))).length;

  const tierLabel = (tier: ScentTier) => (tier === 'top' ? L.noteTop : tier === 'heart' ? L.noteHeart : L.noteBase);
  const tierHint = (tier: ScentTier) =>
    nl
      ? tier === 'top'
        ? 'Opening'
        : tier === 'heart'
          ? 'Kern'
          : 'Dry-down'
      : tier === 'top'
        ? 'Opening'
        : tier === 'heart'
          ? 'Core'
          : 'Dry-down';

  const target = (entry: LibraryEntry): ScentTier => (level === 'all' ? (entry.position ?? 'heart') : level);

  const place = (name: string, entryFamily: string | null | undefined, position: ScentTier) => {
    if (!name.trim() || items.some((item) => norm(item.name) === norm(name))) return;
    void commit([...items, { id: uid(), name: name.trim().slice(0, 80), position, family: entryFamily || null }]);
  };

  const move = (id: string, position: ScentTier) => {
    setActiveNoteId(null);
    if (items.some((item) => item.id === id && item.position === position)) return;
    void commit(items.map((item) => (item.id === id ? { ...item, position } : item)));
  };

  const dropTo = (position: ScentTier, clearOver: () => void) => (event: React.DragEvent) => {
    event.preventDefault();
    const payload = drag.current;
    drag.current = null;
    clearOver();
    if (!payload) return;
    if (payload.kind === 'library') place(payload.name, payload.family, position);
    else move(payload.id, position);
  };

  const create = () => {
    const name = draftName.trim().slice(0, 80);
    if (!name || library.some((entry) => norm(entry.name) === norm(name))) return;
    setCustom((current) => [...current, { key: `c-${uid()}`, name, position: null, family: draftFamily, owned: false, stock: null, odorDesc: null }]);
    setDraftName('');
    setDraftFamily('');
    setCreating(false);
    setOwnedOnly(false);
  };

  const runAiTree = async (mode: 'build' | 'suggest') => {
    if (aiBusyMode) return;
    setAiBusyMode(mode);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'scent_tree',
          mode,
          formulaId,
          formulaName: ctx?.formulaName ?? formulaName,
          brief: ctx?.brief ?? '',
          moodboardNotes: (ctx?.notes ?? []).map((n) => n.text.trim()).filter(Boolean),
          currentTree: items.map((i) => ({ name: i.name, position: i.position, family: i.family ?? null })),
          instruction: aiInstruction.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        reasoning?: string;
        contextUsed?: string[];
        notes?: AiTreeSuggestion[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      const returned = Array.isArray(body.notes) ? body.notes : [];
      if (!returned.length) {
        setAiError(
          nl
            ? 'Geen passende geuren gevonden in je collectie. Voeg wat detail toe of breid je collectie uit.'
            : 'No matching notes found in your collection.',
        );
        return;
      }
      setAiNote({
        say: body.say ?? '',
        reasoning: body.reasoning,
        contextUsed: body.contextUsed,
        model: body.model ?? null,
      });
      setWhyOpen(false);

      if (mode === 'build') {
        setUndoItems(items);
        setAiSuggestions([]);
        const next: ScentIdea[] = returned.map((n) => ({
          id: uid(),
          name: n.name,
          position: n.position,
          family: n.family,
        }));
        await commit(next);
      } else {
        const existing = new Set(items.map((i) => norm(i.name)));
        setAiSuggestions(returned.filter((n) => !existing.has(norm(n.name))));
      }
    } catch {
      setAiError(nl ? 'Netwerkfout bij het opvragen van AI-suggesties.' : 'Network error requesting AI suggestions.');
    } finally {
      setAiBusyMode(null);
    }
  };

  const addAllSuggestions = () => {
    if (!aiSuggestions.length) return;
    setUndoItems(items);
    const seen = new Set(items.map((i) => norm(i.name)));
    const additions: ScentIdea[] = [];
    for (const s of aiSuggestions) {
      if (seen.has(norm(s.name))) continue;
      seen.add(norm(s.name));
      additions.push({ id: uid(), name: s.name, position: s.position, family: s.family });
    }
    setAiSuggestions([]);
    if (additions.length) void commit([...items, ...additions]);
  };

  const handleUndo = () => {
    if (!undoItems) return;
    const prev = undoItems;
    setUndoItems(null);
    void commit(prev);
  };

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <ScentIdeasView
      v={{
        formulaId,
        formulaName,
        initial,
        materials,
        L,
        locale,
        families,
        openLabHref,
        aiEnabled,
        nl,
        effectiveAi,
        router,
        ctx,
        items,
        setItems,
        custom,
        setCustom,
        open,
        setOpen,
        status,
        setStatus,
        level,
        setLevel,
        family,
        setFamily,
        ownedOnly,
        setOwnedOnly,
        inStockOnly,
        setInStockOnly,
        query,
        setQuery,
        creating,
        setCreating,
        draftName,
        setDraftName,
        draftFamily,
        setDraftFamily,
        over,
        setOver,
        cardOver,
        setCardOver,
        mounted,
        setMounted,
        drag,
        quickQuery,
        setQuickQuery,
        quickOpen,
        setQuickOpen,
        quickBox,
        setQuickBox,
        activeNoteId,
        setActiveNoteId,
        noteBox,
        setNoteBox,
        quickRef,
        quickMenuRef,
        noteBtnRefs,
        noteMenuRef,
        aiInstruction,
        setAiInstruction,
        aiBusyMode,
        setAiBusyMode,
        aiError,
        setAiError,
        aiNote,
        setAiNote,
        whyOpen,
        setWhyOpen,
        aiSuggestions,
        setAiSuggestions,
        undoItems,
        setUndoItems,
        activeNote,
        placeQuick,
        placeNoteMenu,
        measureLumenDock,
        commit,
        nonSolventOwned,
        ownedByNormName,
        library,
        available,
        quickResults,
        familiesInUse,
        search,
        filtered,
        ownedTotal,
        readyInCollection,
        tierLabel,
        tierHint,
        target,
        place,
        move,
        dropTo,
        create,
        runAiTree,
        addAllSuggestions,
        handleUndo,
        POSITIONS,
        TIER_SHORT,
        TIER_TONE,
        TIER_BAR,
        TIER_BAR_WIDTH,
        norm,
        uid,
        tierOf,
        CATALOGUE,
        formatStock,
      }}
    />
  );
}
