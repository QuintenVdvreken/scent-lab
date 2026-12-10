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

/**
 * Rustige, overzichtelijke geurpiramide:
 * 1 zoekbalk voor directe toevoeging uit je eigen collectie, 1 subtiele AI-balk,
 * en 3 heldere piramidelagen zonder geneste kaders of micro-knopjes.
 */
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

  /* Eén centraal snelzoekveld op de kaart + klik-op-noot popover om laag te wisselen (beide geportaled naar body) */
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

  /* AI-boom assistent */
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

  const placeQuick = useCallback(() => {
    const rect = quickRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    if (rect.bottom < 0 || rect.top > vh) {
      setQuickOpen(false);
      return;
    }
    const width = Math.min(rect.width, vw - 16);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(150, Math.min(260, openUp ? spaceAbove : spaceBelow));
    setQuickBox({
      left,
      width,
      maxHeight,
      ...(openUp ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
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
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 52 && spaceAbove > spaceBelow;
    setNoteBox({
      left,
      ...(openUp ? { bottom: vh - rect.top + 6 } : { top: rect.bottom + 6 }),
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
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', placeQuick, true);
      window.removeEventListener('resize', placeQuick);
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
    <section
      className="flex h-full flex-col rounded-card border border-line bg-solid p-6 shadow-soft"
      aria-labelledby="scent-ideas"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h2 id="scent-ideas" className="text-[16px] font-semibold text-ink">{L.scentIdeasTitle}</h2>
            <span className="font-mono text-[12px] text-muted tabular-nums">
              {items.length} {items.length === 1 ? (nl ? 'noot' : 'note') : (nl ? 'noten' : 'notes')}
            </span>
            {status === 'saving' && <span className="text-[11.5px] text-muted">{nl ? 'Opslaan…' : 'Saving…'}</span>}
            {status === 'error' && <span className="text-[11.5px] text-danger">{L.scentIdeasError}</span>}
          </div>
          <p className="mt-0.5 mb-0 text-[12.5px] text-muted">
            {nl ? 'Klik of sleep geuren uit je eigen collectie per laag.' : 'Pick or drag notes from your collection into each layer.'}
          </p>
        </div>

        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          {nl ? 'Volledige collectie' : 'Browse collection'}
          <span className="font-mono text-[11px] text-muted tabular-nums">{nonSolventOwned.length}</span>
        </Button>
      </div>

      {/* Snel zoeken & toevoegen uit eigen collectie */}
      <div className="mt-4 flex flex-col gap-2.5">
        <div ref={quickRef} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            value={quickQuery}
            onFocus={() => setQuickOpen(true)}
            onChange={(e) => {
              setQuickQuery(e.target.value);
              setQuickOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuickOpen(false);
              if (e.key === 'Enter' && quickResults[0]) {
                e.preventDefault();
                const hit = quickResults[0];
                place(hit.name, hit.family, hit.position ?? 'heart');
                setQuickQuery('');
              }
            }}
            placeholder={
              nonSolventOwned.length === 0
                ? nl
                  ? 'Voeg eerst grondstoffen toe aan je collectie…'
                  : 'Add materials to your collection first…'
                : nl
                  ? 'Zoek in je collectie en voeg direct toe aan Top, Hart of Basis…'
                  : 'Search your collection to add to Top, Heart or Base…'
            }
            aria-label={L.scentIdeasSearch}
            className="h-9 pl-9 pr-3 text-[13px]"
          />

          {mounted &&
            quickOpen &&
            quickBox &&
            nonSolventOwned.length > 0 &&
            createPortal(
              <div
                ref={quickMenuRef}
                className="z-[75] overflow-y-auto rounded-card border border-line bg-solid p-1.5 shadow-lift"
                style={{
                  position: 'fixed',
                  left: quickBox.left,
                  width: quickBox.width,
                  maxHeight: quickBox.maxHeight,
                  ...(quickBox.top !== undefined ? { top: quickBox.top } : {}),
                  ...(quickBox.bottom !== undefined ? { bottom: quickBox.bottom } : {}),
                }}
              >
                {quickResults.length ? (
                  <ul className="m-0 list-none divide-y divide-line/60 p-0">
                    {quickResults.map((entry) => {
                      const stockText = formatStock(entry.stock);
                      const defaultTier = entry.position ?? 'heart';
                      return (
                        <li
                          key={entry.key}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 text-[12.5px] transition-colors hover:bg-fill/40"
                        >
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              place(entry.name, entry.family, defaultTier);
                              setQuickQuery('');
                              setQuickOpen(false);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="font-medium text-ink">{entry.name}</span>
                            <span className="ml-2 text-[11.5px] text-muted">
                              {[
                                entry.family ? scentLabel(entry.family, locale) : '',
                                stockText ?? '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            {POSITIONS.map((t) => (
                              <button
                                key={t}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  place(entry.name, entry.family, t);
                                  setQuickQuery('');
                                  setQuickOpen(false);
                                }}
                                className={cx(
                                  'rounded-control px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-accent hover:text-on-accent',
                                  entry.position === t ? `${TIER_TONE[t]} bg-fill/60` : 'text-muted',
                                )}
                              >
                                + {tierLabel(t)}
                              </button>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="m-0 px-3 py-2 text-[12px] text-muted">
                    {nl ? 'Geen ongebruikte grondstof gevonden in je collectie.' : 'No unused material matched in your collection.'}
                  </p>
                )}
              </div>,
              document.body,
            )}
        </div>

        {/* AI helper regel — rustig en zonder geneste kaart */}
        {effectiveAi && nonSolventOwned.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder={nl ? 'Richting voor Lumen (optioneel), bv. iets frisser of houtiger…' : 'Direction for Lumen (optional)…'}
              aria-label={nl ? 'Extra richting voor Lumen' : 'Direction for Lumen'}
              maxLength={350}
              className="!h-8 min-w-[160px] flex-1 text-[12.5px]"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runAiTree('build');
                }
              }}
            />
            <Button
              size="sm"
              variant="tinted"
              disabled={aiBusyMode !== null}
              aria-busy={aiBusyMode === 'build'}
              onClick={() => void runAiTree('build')}
            >
              <Wand2 className="size-3.5" aria-hidden="true" />
              {aiBusyMode === 'build' ? (nl ? 'Bouwen…' : 'Building…') : nl ? 'Lumen bouwt' : 'Lumen builds'}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              disabled={aiBusyMode !== null}
              aria-busy={aiBusyMode === 'suggest'}
              onClick={() => void runAiTree('suggest')}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {aiBusyMode === 'suggest' ? (nl ? 'Zoeken…' : 'Thinking…') : nl ? 'Voorstellen' : 'Suggest'}
            </Button>
            {undoItems !== null && (
              <Button size="sm" variant="quiet" onClick={handleUndo}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {nl ? 'Terug' : 'Undo'}
              </Button>
            )}
          </div>
        )}

        {nonSolventOwned.length === 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-2.5 text-[12.5px]">
            <span className="text-muted">
              {nl
                ? 'Je collectie heeft nog geen geurstoffen.'
                : 'Your collection has no aroma materials yet.'}
            </span>
            <Link href="/app/materials/edit/new" className="font-semibold text-accent-ink hover:underline">
              {nl ? '+ Eerste grondstof toevoegen' : '+ Add first material'}
            </Link>
          </div>
        )}

        {aiError && (
          <p role="alert" className="m-0 rounded-control bg-danger/10 px-3 py-2 text-[12px] text-danger">
            {aiError}
          </p>
        )}

        {aiNote && !aiError && (
          <div className="border-y border-line py-2 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-ink">{aiNote.say}</span>
              <div className="flex shrink-0 items-center gap-2">
                {aiNote.model && (
                  <span className="text-[11px] text-muted">{formatAiModelBadge(aiNote.model)}</span>
                )}
                {(aiNote.reasoning || aiNote.contextUsed?.length) && (
                  <button
                    type="button"
                    onClick={() => setWhyOpen((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-accent-ink hover:underline"
                  >
                    {nl ? 'Waarom?' : 'Why?'}
                    {whyOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  </button>
                )}
              </div>
            </div>
            {whyOpen && (aiNote.reasoning || aiNote.contextUsed?.length) && (
              <div className="mt-1.5 text-[12px] leading-relaxed text-muted">
                {aiNote.reasoning && <p className="m-0 text-ink/85">{aiNote.reasoning}</p>}
                {aiNote.contextUsed && aiNote.contextUsed.length > 0 && (
                  <p className="m-0 mt-1 text-[11px] text-muted">
                    {nl ? 'Context: ' : 'Context: '}
                    {aiNote.contextUsed.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {aiSuggestions.length > 0 && (
          <div className="border-y border-line py-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
              <span className="font-semibold text-ink">
                {nl ? 'Voorstellen uit je collectie' : 'Suggestions from your collection'}
              </span>
              <div className="flex items-center gap-3">
                <button type="button" onClick={addAllSuggestions} className="font-semibold text-accent-ink hover:underline">
                  {nl ? 'Alles toevoegen' : 'Add all'}
                </button>
                <button type="button" onClick={() => setAiSuggestions([])} className="text-muted hover:text-ink">
                  {nl ? 'Sluit' : 'Dismiss'}
                </button>
              </div>
            </div>
            <ul className="m-0 list-none divide-y divide-line/60 p-0">
              {aiSuggestions.map((s) => (
                <li key={`${s.position}-${s.name}`} className="flex items-center justify-between gap-3 py-1.5 text-[12.5px]">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-ink">{s.name}</span>
                    <span className={cx('ml-2 text-[11px] font-medium', TIER_TONE[s.position])}>{tierLabel(s.position)}</span>
                    {s.reason && <p className="m-0 text-[11.5px] text-muted">{s.reason}</p>}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      place(s.name, s.family, s.position);
                      setAiSuggestions((cur) => cur.filter((x) => norm(x.name) !== norm(s.name)));
                    }}
                  >
                    <Plus className="size-3" aria-hidden="true" />
                    {nl ? 'Voeg toe' : 'Add'}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* De 3 piramidelagen met haarlijnen — geen geneste dozen */}
      <div className="mt-4 flex-1 divide-y divide-line">
        {POSITIONS.map((tier) => {
          const group = items.filter((item) => item.position === tier);
          return (
            <div
              key={tier}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (cardOver !== tier) setCardOver(tier);
              }}
              onDragLeave={() => {
                if (cardOver === tier) setCardOver(null);
              }}
              onDrop={dropTo(tier, () => setCardOver(null))}
              className={cx(
                'py-3.5 transition-colors first:pt-1 last:pb-1',
                cardOver === tier && 'rounded-control bg-tint/35 px-2',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className={cx('text-[12.5px] font-semibold', TIER_TONE[tier])}>{tierLabel(tier)}</span>
                  <span className="text-[11.5px] text-muted">{tierHint(tier)}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="hidden h-1 w-20 overflow-hidden rounded-full bg-fill sm:block">
                    <div
                      className={cx('h-full rounded-full transition-all duration-300', TIER_BAR[tier])}
                      style={{ width: `${group.length ? TIER_BAR_WIDTH[tier] : 0}%`, opacity: 0.75 }}
                    />
                  </div>
                  <span className="font-mono text-[11.5px] text-muted tabular-nums">{group.length}</span>
                </div>
              </div>

              {group.length ? (
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {group.map((item) => {
                    const ownedMat = ownedByNormName.get(norm(item.name));
                    const owned = Boolean(ownedMat);
                    const stockText = formatStock(ownedMat?.stock);
                    const menuOpen = activeNoteId === item.id;
                    return (
                      <li key={item.id} data-scent-note className="relative">
                        <div
                          draggable
                          onDragStart={(event) => {
                            drag.current = { kind: 'item', id: item.id };
                            event.dataTransfer.setData('text/plain', item.name);
                            event.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            drag.current = null;
                            setCardOver(null);
                          }}
                          className={cx(
                            'group inline-flex cursor-grab items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-[12.5px] transition-colors active:cursor-grabbing',
                            menuOpen ? 'border-accent bg-tint/35' : 'border-line bg-fill/25 hover:border-ink/25',
                          )}
                        >
                          <button
                            ref={(el) => {
                              if (el) noteBtnRefs.current[item.id] = el;
                              else delete noteBtnRefs.current[item.id];
                            }}
                            type="button"
                            onClick={() => setActiveNoteId(menuOpen ? null : item.id)}
                            aria-expanded={menuOpen}
                            title={nl ? 'Klik om laag te wisselen, of sleep' : 'Click to switch layer, or drag'}
                            className="inline-flex items-center gap-1.5 bg-transparent p-0 text-left font-medium text-ink"
                          >
                            <span>{item.name}</span>
                            {stockText && (
                              <span className="font-mono text-[11px] font-normal text-muted tabular-nums">
                                {stockText}
                              </span>
                            )}
                          </button>

                          {!owned && (
                            <Link
                              href={`/app/materials/edit/new?name=${encodeURIComponent(item.name)}&pos=${item.position}${item.family ? `&family=${encodeURIComponent(item.family)}` : ''}&lookup=1&returnTo=${encodeURIComponent(`/app/atelier/${formulaId}`)}`}
                              title={`${L.matNew}: ${item.name}`}
                              className="text-[11px] font-medium text-accent-ink hover:underline"
                            >
                              +
                            </Link>
                          )}

                          <button
                            type="button"
                            onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                            aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                            className="grid size-4 place-items-center rounded text-muted transition-colors hover:text-danger"
                          >
                            <X className="size-3" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 text-[12px] text-muted/75">
                  {nl ? 'Sleep hierheen of zoek bovenaan.' : 'Drag here or search above.'}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer naar The Lab */}
      {items.length > 0 && openLabHref && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <span className="text-[12px] text-muted">
            {L.scentReadyCount
              .replace('{n}', String(readyInCollection))
              .replace('{total}', String(items.length))}
          </span>
          <Link
            href={openLabHref}
            onClick={(event) => {
              if (openLabHref.includes('tab=lab')) {
                event.preventDefault();
                window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
              }
            }}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-accent-ink transition-colors hover:underline"
          >
            {L.scentOpenInLab}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Laag-wisselaar popover voor gekozen geurnoot */}
      {mounted &&
        activeNote &&
        noteBox &&
        createPortal(
          <div
            ref={noteMenuRef}
            className="z-[75] flex items-center gap-0.5 rounded-control border border-line bg-solid p-1 shadow-lift"
            style={{
              position: 'fixed',
              left: noteBox.left,
              ...(noteBox.top !== undefined ? { top: noteBox.top } : {}),
              ...(noteBox.bottom !== undefined ? { bottom: noteBox.bottom } : {}),
            }}
          >
            {POSITIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => move(activeNote.id, t)}
                className={cx(
                  'rounded-[6px] px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors',
                  activeNote.position === t
                    ? 'bg-accent text-on-accent'
                    : 'text-muted hover:bg-fill hover:text-ink',
                )}
              >
                {tierLabel(t)}
              </button>
            ))}
          </div>,
          document.body,
        )}

      {/* Collectie-modal */}
      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[60] flex items-end justify-center p-2 sm:items-center sm:p-4">
          <button type="button" aria-label={L.scentIdeasDone} className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scent-dialog"
            className="animate-rise relative flex h-[92vh] w-[min(1040px,96vw)] flex-col overflow-hidden rounded-shell border border-line bg-solid shadow-lift md:h-[min(86vh,760px)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="min-w-0">
                <h2 id="scent-dialog" className="m-0 text-[17px]">
                  {L.scentIdeasDialogTitle}
                </h2>
                <p className="mt-0.5 mb-0 text-[12px] text-muted">
                  {nl
                    ? 'Sleep een grondstof naar Top, Hart of Basis, of kies rechts de laag.'
                    : 'Drag a material to Top, Heart, or Base, or pick the layer.'}
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                {L.scentIdeasDone}
              </Button>
            </div>

            <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)] md:overflow-hidden">
              <div className="flex min-h-0 flex-col gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={L.scentIdeasSearch}
                    aria-label={L.scentIdeasSearch}
                    autoComplete="off"
                    className="h-8 pr-2 pl-8 text-[12.5px]"
                  />
                </div>
                <div className="flex gap-1.5">
                  <Select
                    value={level}
                    aria-label={L.scentIdeasLevel}
                    onChange={(event) => setLevel(event.target.value as Level)}
                    className="h-8 min-w-0 flex-1 px-2 text-[12px]"
                  >
                    <option value="all">{L.scentIdeasLevelAll}</option>
                    {POSITIONS.map((tier) => (
                      <option key={tier} value={tier}>
                        {tierLabel(tier)}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={family}
                    aria-label={L.scentIdeasFilter}
                    onChange={(event) => setFamily(event.target.value)}
                    className="h-8 min-w-0 flex-1 px-2 text-[12px]"
                  >
                    <option value="all">{L.scentIdeasFamilyAll}</option>
                    {familiesInUse.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-muted">
                      <input
                        type="checkbox"
                        className="size-3.5 shrink-0 accent-[var(--blue)]"
                        checked={ownedOnly}
                        onChange={(event) => setOwnedOnly(event.target.checked)}
                      />
                      {L.scentIdeasOwnedOnly}
                    </label>
                    <label className="flex items-center gap-1.5 text-muted">
                      <input
                        type="checkbox"
                        className="size-3.5 shrink-0 accent-[var(--blue)]"
                        checked={inStockOnly}
                        onChange={(event) => setInStockOnly(event.target.checked)}
                      />
                      {nl ? 'Op voorraad' : 'In stock'}
                    </label>
                  </div>
                  <span className="font-mono text-[11px] text-muted tabular-nums">{ownedTotal}</span>
                </div>

                <div className="max-h-[38vh] min-h-[140px] overflow-y-auto border-y border-line md:max-h-none md:min-h-0 md:flex-1">
                  {filtered.length ? (
                    <ul className="m-0 list-none divide-y divide-line/60 p-0">
                      {filtered.map((entry) => {
                        const stockText = formatStock(entry.stock);
                        return (
                          <li
                            key={entry.key}
                            draggable
                            onDragStart={(event) => {
                              drag.current = { kind: 'library', name: entry.name, family: entry.family };
                              event.dataTransfer.setData('text/plain', entry.name);
                              event.dataTransfer.effectAllowed = 'copyMove';
                            }}
                            onDragEnd={() => {
                              drag.current = null;
                              setOver(null);
                            }}
                            className="flex cursor-grab items-center justify-between gap-2 py-2 text-[12.5px] active:cursor-grabbing"
                          >
                            <button
                              type="button"
                              onClick={() => place(entry.name, entry.family, target(entry))}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                {entry.owned && <Check className="size-3 shrink-0 text-success" aria-hidden="true" />}
                                <span className="truncate font-medium text-ink">{entry.name}</span>
                              </div>
                              {(entry.family || stockText) && (
                                <div className="mt-0.5 truncate text-[11px] text-muted">
                                  {[entry.family ? scentLabel(entry.family, locale) : '', stockText ?? '']
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </button>
                            <div className="flex shrink-0 items-center gap-1">
                              {POSITIONS.map((tier) => (
                                <button
                                  key={tier}
                                  type="button"
                                  onClick={() => place(entry.name, entry.family, tier)}
                                  title={`${nl ? 'Zet in' : 'Add to'} ${tierLabel(tier)}`}
                                  className="rounded-control px-1.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:bg-tint hover:text-accent-ink"
                                >
                                  {TIER_SHORT[tier]}
                                </button>
                              ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="m-0 py-4 text-[12px] text-muted">{L.scentIdeasNoMatch}</p>
                  )}
                </div>

                {creating ? (
                  <div className="space-y-1.5 pt-1">
                    <Input
                      value={draftName}
                      placeholder={L.scentIdeasCreatePh}
                      aria-label={L.scentIdeasCreatePh}
                      autoComplete="off"
                      maxLength={80}
                      autoFocus
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          create();
                        }
                        if (event.key === 'Escape') setCreating(false);
                      }}
                      className="h-8 px-2 text-[12px]"
                    />
                    <div className="flex gap-1.5">
                      <Select
                        value={draftFamily}
                        aria-label={L.scentIdeasFamily}
                        onChange={(event) => setDraftFamily(event.target.value)}
                        className="h-8 min-w-0 flex-1 px-2 text-[12px]"
                      >
                        <option value="">{L.scentIdeasFamilyAny}</option>
                        {families.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" variant="outline" onClick={create} disabled={!draftName.trim()}>
                        {L.scentIdeasCreateAdd}
                      </Button>
                      <Button size="sm" variant="quiet" onClick={() => setCreating(false)}>
                        {L.scentIdeasCancel}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="quiet" size="sm" className="self-start" onClick={() => setCreating(true)}>
                    <Plus className="size-3.5" aria-hidden="true" />
                    {L.scentIdeasCreateCta}
                  </Button>
                )}
              </div>

              <div className="flex min-h-0 flex-col divide-y divide-line overflow-y-auto md:h-full">
                {POSITIONS.map((tier) => {
                  const group = items.filter((item) => item.position === tier);
                  return (
                    <div
                      key={tier}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (over !== tier) setOver(tier);
                      }}
                      onDragLeave={() => {
                        if (over === tier) setOver(null);
                      }}
                      onDrop={dropTo(tier, () => setOver(null))}
                      className={cx(
                        'flex flex-1 flex-col py-3.5 transition-colors first:pt-0 last:pb-0',
                        over === tier && 'rounded-control bg-tint/40 px-2',
                      )}
                    >
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <span className={cx('text-[12px] font-semibold', TIER_TONE[tier])}>{tierLabel(tier)}</span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">{group.length}</span>
                      </div>
                      {group.length ? (
                        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                          {group.map((item) => (
                            <li
                              key={item.id}
                              draggable
                              onDragStart={(event) => {
                                drag.current = { kind: 'item', id: item.id };
                                event.dataTransfer.setData('text/plain', item.name);
                                event.dataTransfer.effectAllowed = 'copyMove';
                              }}
                              onDragEnd={() => {
                                drag.current = null;
                                setOver(null);
                              }}
                              className="inline-flex cursor-grab items-center gap-1.5 rounded-control border border-line bg-fill/35 py-1 pr-1.5 pl-2.5 text-[12.5px] active:cursor-grabbing"
                            >
                              <span className="font-medium text-ink">{item.name}</span>
                              <button
                                type="button"
                                onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                                aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                                className="grid size-4 place-items-center rounded text-muted hover:text-danger"
                              >
                                <X className="size-3" aria-hidden="true" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="m-0 text-[12px] text-muted">{L.scentIdeasDropHere}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
