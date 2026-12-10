'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Info,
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
/** Wat we uit de grondstoffen kennen: naam, laag in de piramide, familie, voorraad en geurprofiel. */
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
const TIER_BAR_WIDTH: Record<ScentTier, number> = { top: 44, heart: 72, base: 100 };
const TIER_SHORT: Record<ScentTier, string> = { top: 'T', heart: 'H', base: 'B' };
const norm = (value: string) => value.trim().toLowerCase();
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const tierOf = (value: string | null): ScentTier | null => (value === 'top' || value === 'heart' || value === 'base' ? value : null);

/** Optionele referentiecatalogus (alleen getoond als "Alleen uit mijn collectie" wordt uitgeschakeld). */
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

function formatStock(stock: number | null | undefined, nl: boolean): string | null {
  if (stock == null || !Number.isFinite(stock)) return null;
  const rounded = Math.round(stock * 10) / 10;
  if (rounded <= 0) return nl ? '0g' : '0g';
  return `${rounded}g`;
}

/**
 * De geurpiramide van je idee: Top, Hart en Basis.
 * Werkt rechtstreeks vanuit je eigen collectie met inline snel-toevoegen, 1-klik laag wisselen (T/H/B),
 * drag-and-drop en collectiegebonden AI-hulp met uitleg.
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

  /* Inline snel toevoegen per laag in de kaart */
  const [inlineTier, setInlineTier] = useState<ScentTier | null>(null);
  const [inlineQuery, setInlineQuery] = useState('');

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
  const [whyOpen, setWhyOpen] = useState(true);
  const [aiSuggestions, setAiSuggestions] = useState<AiTreeSuggestion[]>([]);
  const [undoItems, setUndoItems] = useState<ScentIdea[] | null>(null);

  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  useEffect(() => {
    ctx?.setTree(items);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
    if (result.ok) router.refresh();
  };

  const nonSolventOwned = useMemo(
    () => materials.filter((m) => !m.isSolvent),
    [materials],
  );

  const ownedByNormName = useMemo(() => {
    const map = new Map<string, ScentMaterial>();
    for (const m of nonSolventOwned) map.set(norm(m.name), m);
    return map;
  }, [nonSolventOwned]);

  /* Eigen non-solvent grondstoffen eerst, daarna evt. referentiecatalogus (alleen als filter uit staat). */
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
      push(
        material.name,
        tierOf(material.position),
        material.family ?? '',
        true,
        material.stock ?? null,
        material.odorDesc ?? null,
      );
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
  const tierHint = (tier: ScentTier) => {
    if (nl) return tier === 'top' ? '0–15 min · eerste indruk' : tier === 'heart' ? '15 min–4 u · kern' : '4 u+ · basis & fixatie';
    return tier === 'top' ? '0–15m · opening' : tier === 'heart' ? '15m–4h · core' : '4h+ · dry-down';
  };

  /** Sleep of klik: een gekozen laag wint, anders de laag die de geur normaal heeft. */
  const target = (entry: LibraryEntry): ScentTier => (level === 'all' ? (entry.position ?? 'heart') : level);

  const place = (name: string, entryFamily: string | null | undefined, position: ScentTier) => {
    if (!name.trim() || items.some((item) => norm(item.name) === norm(name))) return;
    void commit([...items, { id: uid(), name: name.trim().slice(0, 80), position, family: entryFamily || null }]);
  };

  const move = (id: string, position: ScentTier) => {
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

  /** Inline suggesties per laag: strikt uit de eigen collectie, prioriteit op bijpassende laag + voorraad. */
  const inlineCandidates = useMemo(() => {
    if (!inlineTier) return [];
    const q = norm(inlineQuery);
    return available
      .filter((entry) => entry.owned)
      .filter(
        (entry) =>
          !q ||
          norm(entry.name).includes(q) ||
          (entry.odorDesc ? norm(entry.odorDesc).includes(q) : false) ||
          (entry.family ? norm(scentLabel(entry.family, locale)).includes(q) : false),
      )
      .sort((a, b) => {
        const aMatch = a.position === inlineTier ? 0 : 1;
        const bMatch = b.position === inlineTier ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        const aStock = (a.stock ?? 0) > 0 ? 0 : 1;
        const bStock = (b.stock ?? 0) > 0 ? 0 : 1;
        if (aStock !== bStock) return aStock - bStock;
        return a.name.localeCompare(b.name, locale);
      })
      .slice(0, 14);
  }, [available, inlineTier, inlineQuery, locale]);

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
            ? 'AI vond geen passende stoffen in jouw huidige collectie. Probeer wat breder of voeg extra grondstoffen toe.'
            : 'AI found no matching notes in your current collection. Try a broader prompt or add more materials.',
        );
        return;
      }
      setAiNote({
        say: body.say ?? '',
        reasoning: body.reasoning,
        contextUsed: body.contextUsed,
        model: body.model ?? null,
      });
      setWhyOpen(true);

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

  /* De kaart heeft een backdrop-filter; die maakt fixed kinderen aan zichzelf vast. Daarom een portal. */
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const aiControls = effectiveAi && (
    <div className="mb-3 rounded-control border border-line bg-fill/45 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          value={aiInstruction}
          onChange={(e) => setAiInstruction(e.target.value)}
          placeholder={nl ? 'Richting (optioneel), bv. iets rokeriger of frisser…' : 'Direction (optional), e.g. smokier or fresher…'}
          aria-label={nl ? 'Extra richting voor de AI-geurpiramide' : 'Direction for AI scent tree'}
          maxLength={350}
          className="!h-8 min-w-[160px] flex-1 bg-solid px-2.5 text-[12px]"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void runAiTree('build');
            }
          }}
        />
        <Button
          size="sm"
          variant="primary"
          disabled={aiBusyMode !== null || nonSolventOwned.length === 0}
          aria-busy={aiBusyMode === 'build'}
          onClick={() => void runAiTree('build')}
          title={nl ? 'Stelt uitsluitend uit jouw eigen collectie een gebalanceerde piramide samen' : 'Builds a balanced pyramid using only your collection'}
        >
          <Wand2 className="size-3.5" aria-hidden="true" />
          {aiBusyMode === 'build'
            ? nl ? 'Bouwen…' : 'Building…'
            : nl ? 'AI bouwt boom' : 'AI builds tree'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={aiBusyMode !== null || nonSolventOwned.length === 0}
          aria-busy={aiBusyMode === 'suggest'}
          onClick={() => void runAiTree('suggest')}
          title={nl ? 'Laat AI losse geuren uit je eigen collectie voorstellen' : 'Propose individual notes from your collection'}
        >
          <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
          {aiBusyMode === 'suggest'
            ? nl ? 'Zoeken…' : 'Thinking…'
            : nl ? 'AI stelt voor' : 'AI suggests'}
        </Button>
        {undoItems !== null && (
          <Button size="sm" variant="quiet" onClick={handleUndo}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {nl ? 'Terugdraaien' : 'Undo'}
          </Button>
        )}
      </div>

      {aiError && (
        <p role="alert" className="mt-2 mb-0 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-[12px] text-danger">
          {aiError}
        </p>
      )}

      {aiNote && !aiError && (
        <div className="mt-2 rounded-control border border-line/70 bg-solid/80 px-2.5 py-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-ink">{aiNote.say}</span>
            <div className="flex shrink-0 items-center gap-2">
              {aiNote.model && (
                <span className="font-mono text-[10.5px] text-muted">{formatAiModelBadge(aiNote.model)}</span>
              )}
              {(aiNote.reasoning || aiNote.contextUsed?.length) && (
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
          {whyOpen && (aiNote.reasoning || aiNote.contextUsed?.length) && (
            <div className="mt-1.5 border-t border-line/70 pt-1.5 text-[11.5px] leading-relaxed text-muted">
              {aiNote.reasoning && <p className="m-0 text-ink/90">{aiNote.reasoning}</p>}
              {aiNote.contextUsed && aiNote.contextUsed.length > 0 && (
                <p className="m-0 mt-1 text-[10.5px] text-muted">
                  <span className="font-semibold text-ink/80">{nl ? 'Gebruikte context: ' : 'Context used: '}</span>
                  {aiNote.contextUsed.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {aiSuggestions.length > 0 && (
        <div className="mt-2.5 border-t border-line/70 pt-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[.1em] text-muted">
              {nl ? 'Voorstellen uit jouw collectie' : 'Proposals from your collection'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addAllSuggestions}
                className="text-[11.5px] font-semibold text-accent-ink hover:underline"
              >
                {nl ? 'Alles toevoegen' : 'Add all'}
              </button>
              <button
                type="button"
                onClick={() => setAiSuggestions([])}
                className="text-[11.5px] text-muted hover:text-ink"
              >
                {nl ? 'Sluit' : 'Dismiss'}
              </button>
            </div>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {aiSuggestions.map((s) => {
              const ownedMat = ownedByNormName.get(norm(s.name));
              const stockText = formatStock(ownedMat?.stock, nl);
              return (
                <li
                  key={`${s.position}-${s.name}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-[12px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cx('size-1.5 shrink-0 rounded-full', ownedMat ? 'bg-success' : 'bg-muted/40')}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-ink">{s.name}</span>
                      <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">{tierLabel(s.position)}</span>
                      {stockText && (
                        <span className="font-mono text-[10.5px] text-muted tabular-nums">· {stockText}</span>
                      )}
                    </div>
                    {s.reason && <p className="m-0 mt-0.5 text-[11px] leading-snug text-muted">{s.reason}</p>}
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
                    {nl ? 'Toevoegen' : 'Add'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <section
      className="flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl"
      aria-labelledby="scent-ideas"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[11px] font-semibold text-accent-ink tabular-nums">02</span>
          <h2 id="scent-ideas">{L.scentIdeasTitle}</h2>
          <span className="font-mono text-[11px] text-muted tabular-nums">
            {items.length} · {nonSolventOwned.length} {nl ? 'in kast' : 'in cabinet'}
          </span>
          {status === 'saving' && (
            <span className="text-[11px] text-muted">{nl ? 'Opslaan…' : 'Saving…'}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {status === 'error' && (
            <span aria-live="polite" className="text-[12px] text-danger">
              {L.scentIdeasError}
            </span>
          )}
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            <Search className="size-3.5" aria-hidden="true" />
            {nl ? 'Collectie-overzicht' : 'Browse collection'}
          </Button>
        </div>
      </div>
      <p className="mt-0 mb-3 text-[12px] leading-snug text-muted">
        {nl
          ? 'Voeg rechtstreeks geuren uit jouw collectie per laag toe, sleep noten tussen lagen of gebruik T / H / B om ze direct te verplaatsen.'
          : 'Add notes from your collection straight into each layer, drag between layers, or tap T / H / B to move them.'}
      </p>

      {nonSolventOwned.length === 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-dashed border-line bg-fill/40 px-3 py-2.5 text-[12px]">
          <span className="text-muted">
            {nl
              ? 'Je hebt nog geen geurstoffen in je collectie. Voeg eerst grondstoffen toe zodat AI en de piramide daarmee kunnen werken.'
              : 'Your collection has no aroma materials yet. Add materials first so AI and the pyramid can work with them.'}
          </span>
          <Link href="/app/materials/edit/new" className="font-semibold text-accent-ink hover:underline">
            {nl ? '+ Eerste grondstof' : '+ Add material'}
          </Link>
        </div>
      )}

      {aiControls}

      {/* Altijd alle 3 lagen overzichtelijk onder elkaar, met inline "+ Toevoegen", drag-and-drop en 1-klik T/H/B. */}
      <div className="flex flex-1 flex-col gap-2.5">
        {POSITIONS.map((tier) => {
          const group = items.filter((item) => item.position === tier);
          const inlineOpen = inlineTier === tier;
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
                'rounded-control border p-3 transition-colors',
                cardOver === tier
                  ? 'border-accent bg-tint/45'
                  : 'border-line bg-fill/25',
              )}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-ink">
                    {tierLabel(tier)}
                  </span>
                  <span className="hidden text-[11px] text-muted sm:inline">{tierHint(tier)}</span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">({group.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (inlineOpen) {
                      setInlineTier(null);
                      setInlineQuery('');
                    } else {
                      setInlineTier(tier);
                      setInlineQuery('');
                    }
                  }}
                  className={cx(
                    'inline-flex shrink-0 items-center gap-1 rounded-control px-2 py-0.5 text-[11.5px] font-medium transition-colors',
                    inlineOpen
                      ? 'bg-accent text-on-accent'
                      : 'border border-line bg-solid text-ink hover:bg-tint hover:text-accent-ink',
                  )}
                >
                  {inlineOpen ? <X className="size-3" aria-hidden="true" /> : <Plus className="size-3" aria-hidden="true" />}
                  {inlineOpen ? (nl ? 'Sluit' : 'Close') : (nl ? 'Toevoegen' : 'Add')}
                </button>
              </div>

              <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-fill">
                <div
                  className="h-full rounded-full bg-accent/65 transition-all duration-300"
                  style={{ width: `${group.length ? TIER_BAR_WIDTH[tier] : 0}%` }}
                />
              </div>

              {inlineOpen && (
                <div className="mb-2.5 rounded-control border border-line bg-solid p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <Input
                      value={inlineQuery}
                      onChange={(e) => setInlineQuery(e.target.value)}
                      placeholder={
                        nl
                          ? `Zoek in je collectie voor ${tierLabel(tier).toLowerCase()}…`
                          : `Search your collection for ${tierLabel(tier).toLowerCase()}…`
                      }
                      aria-label={nl ? `Zoek in collectie voor ${tierLabel(tier)}` : `Search collection for ${tierLabel(tier)}`}
                      autoFocus
                      className="!h-8 pr-2 pl-8 text-[12px]"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setInlineTier(null);
                          setInlineQuery('');
                        }
                      }}
                    />
                  </div>
                  <div className="mt-1.5 max-h-[160px] overflow-y-auto">
                    {inlineCandidates.length ? (
                      <ul className="m-0 flex list-none flex-col gap-1 p-0">
                        {inlineCandidates.map((entry) => {
                          const stockText = formatStock(entry.stock, nl);
                          return (
                            <li key={entry.key}>
                              <button
                                type="button"
                                onClick={() => {
                                  place(entry.name, entry.family, tier);
                                  setInlineQuery('');
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-tint hover:text-accent-ink"
                              >
                                <span className="min-w-0 flex-1 truncate">
                                  <span className="font-medium text-ink">{entry.name}</span>
                                  {entry.odorDesc && (
                                    <span className="ml-1.5 text-[11px] text-muted">· {entry.odorDesc}</span>
                                  )}
                                </span>
                                <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] text-muted tabular-nums">
                                  {entry.family && (
                                    <span className="font-sans">{scentLabel(entry.family, locale)}</span>
                                  )}
                                  {stockText && <span>{stockText}</span>}
                                  <Plus className="size-3.5 text-accent-ink" aria-hidden="true" />
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="m-0 px-2 py-1.5 text-[11.5px] text-muted">
                        {nonSolventOwned.length === 0
                          ? nl
                            ? 'Geen eigen grondstoffen gevonden.'
                            : 'No owned materials found.'
                          : nl
                            ? 'Geen bijpassende ongebruikte grondstof in je collectie.'
                            : 'No matching unused material in your collection.'}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {group.length ? (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {group.map((item) => {
                    const ownedMat = ownedByNormName.get(norm(item.name));
                    const owned = Boolean(ownedMat);
                    const stockText = formatStock(ownedMat?.stock, nl);
                    return (
                      <li
                        key={item.id}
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
                        className="group flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-[12px] transition-colors hover:border-ink/20"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <GripVertical
                            className="size-3.5 shrink-0 cursor-grab text-muted/60 active:cursor-grabbing"
                            aria-hidden="true"
                          />
                          <span
                            className={cx('size-1.5 shrink-0 rounded-full', owned ? 'bg-success' : 'bg-amber-500')}
                            title={owned ? L.scentIdeasOwned : L.scentIdeasNotOwned}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-ink">{item.name}</span>
                          {item.family && (
                            <span className="hidden text-[11px] text-muted sm:inline">
                              {scentLabel(item.family, locale)}
                            </span>
                          )}
                          {stockText && (
                            <span className="font-mono text-[10.5px] text-muted tabular-nums">{stockText}</span>
                          )}
                          {!owned && (
                            <Link
                              href={`/app/materials/edit/new?name=${encodeURIComponent(item.name)}&pos=${item.position}${item.family ? `&family=${encodeURIComponent(item.family)}` : ''}&lookup=1&returnTo=${encodeURIComponent(`/app/atelier/${formulaId}`)}`}
                              title={`${L.matNew}: ${item.name}`}
                              className="text-[10.5px] font-medium text-accent-ink hover:underline"
                            >
                              {nl ? '+ Collectie' : '+ Collection'}
                            </Link>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <div
                            className="inline-flex rounded-control border border-line bg-fill/45 p-0.5"
                            role="group"
                            aria-label={nl ? `Verplaats ${item.name}` : `Move ${item.name}`}
                          >
                            {POSITIONS.map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => move(item.id, t)}
                                aria-pressed={item.position === t}
                                title={`${nl ? 'Zet in' : 'Move to'} ${tierLabel(t)}`}
                                className={cx(
                                  'grid h-5 min-w-[20px] place-items-center rounded-[5px] px-1 text-[10px] font-semibold transition-colors',
                                  item.position === t
                                    ? 'bg-accent text-on-accent'
                                    : 'text-muted hover:text-ink',
                                )}
                              >
                                {TIER_SHORT[t]}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                            aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                            className="grid size-6 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 text-[11.5px] text-muted/80">
                  {nl ? 'Sleep een noot hierheen of klik op + Toevoegen.' : 'Drop a note here or click + Add.'}
                </p>
              )}
            </div>
          );
        })}
      </div>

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
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent-ink transition-colors hover:underline"
          >
            {L.scentOpenInLab}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-2 sm:items-center sm:p-4">
          <button type="button" aria-label={L.scentIdeasDone} className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scent-dialog"
            className="animate-rise relative flex h-[92vh] w-[min(1080px,96vw)] flex-col overflow-hidden rounded-shell border border-line bg-solid shadow-lift md:h-[min(88vh,780px)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="min-w-0">
                <h2 id="scent-dialog" className="m-0 text-[17px]">
                  {L.scentIdeasDialogTitle}
                </h2>
                <p className="mt-0.5 mb-0 text-[12px] leading-snug text-muted">
                  {nl
                    ? 'Klik op T, H of B bij een grondstof uit je collectie (of sleep) om hem direct in de piramide te zetten.'
                    : 'Tap T, H or B next to a material from your collection (or drag) to place it in the pyramid.'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {status === 'error' && (
                  <span aria-live="polite" className="hidden text-[12px] text-danger sm:inline">
                    {L.scentIdeasError}
                  </span>
                )}
                {effectiveAi && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={aiBusyMode !== null || nonSolventOwned.length === 0}
                    onClick={() => void runAiTree('build')}
                  >
                    <Wand2 className="size-3.5 text-accent-ink" aria-hidden="true" />
                    {aiBusyMode === 'build' ? (nl ? 'Bouwen…' : 'Building…') : nl ? 'AI bouwt boom' : 'AI builds tree'}
                  </Button>
                )}
                <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                  {L.scentIdeasDone}
                </Button>
              </div>
            </div>

            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)] md:overflow-hidden">
              {/* Links: zoeken & filteren in je eigen collectie, 1-klik T / H / B of slepen. */}
              <div className="flex min-h-0 flex-col gap-2">
                <div className="flex flex-col gap-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={L.scentIdeasSearch}
                      aria-label={L.scentIdeasSearch}
                      autoComplete="off"
                      className="h-8 pr-2 pl-8 text-[12px]"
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
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex flex-wrap items-center gap-3">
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
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {L.scentIdeasOwnedCount.replace('{n}', String(ownedTotal))}
                  </span>
                </div>

                <div className="max-h-[38vh] min-h-[140px] overflow-y-auto rounded-control border border-line bg-fill/40 p-1.5 md:max-h-none md:min-h-0 md:flex-1">
                  {filtered.length ? (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {filtered.map((entry) => {
                        const stockText = formatStock(entry.stock, nl);
                        return (
                          <li key={entry.key}>
                            <div
                              draggable
                              title={entry.odorDesc || (entry.family ? scentLabel(entry.family, locale) : undefined)}
                              onDragStart={(event) => {
                                drag.current = { kind: 'library', name: entry.name, family: entry.family };
                                event.dataTransfer.setData('text/plain', entry.name);
                                event.dataTransfer.effectAllowed = 'copyMove';
                              }}
                              onDragEnd={() => {
                                drag.current = null;
                                setOver(null);
                              }}
                              className="flex w-full cursor-grab items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-left text-[12px] transition-colors hover:border-ink/20 active:cursor-grabbing"
                            >
                              <button
                                type="button"
                                onClick={() => place(entry.name, entry.family, target(entry))}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex items-center gap-1.5">
                                  {entry.owned ? (
                                    <Check className="size-3 shrink-0 text-success" aria-hidden="true" />
                                  ) : (
                                    <span className="size-1.5 shrink-0 rounded-full bg-muted/40" aria-hidden="true" />
                                  )}
                                  <span className="truncate font-medium text-ink">{entry.name}</span>
                                </div>
                                {(entry.family || stockText || entry.odorDesc) && (
                                  <div className="mt-0.5 truncate pl-4.5 text-[10.5px] text-muted">
                                    {[
                                      entry.family ? scentLabel(entry.family, locale) : '',
                                      stockText ?? '',
                                      entry.odorDesc ?? '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </button>
                              <div className="flex shrink-0 items-center gap-0.5 rounded-control border border-line bg-fill/45 p-0.5">
                                {POSITIONS.map((tier) => (
                                  <button
                                    key={tier}
                                    type="button"
                                    onClick={() => place(entry.name, entry.family, tier)}
                                    title={`${nl ? 'Zet in' : 'Add to'} ${tierLabel(tier)}`}
                                    className={cx(
                                      'grid h-5 min-w-[22px] place-items-center rounded-[5px] px-1 text-[10px] font-semibold transition-colors hover:bg-accent hover:text-on-accent',
                                      entry.position === tier ? 'text-accent-ink' : 'text-muted',
                                    )}
                                  >
                                    {TIER_SHORT[tier]}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="m-0 p-2 text-[12px] text-muted">{L.scentIdeasNoMatch}</p>
                  )}
                </div>

                {creating ? (
                  <div className="rounded-control border border-line bg-fill/40 p-2.5">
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
                    <div className="mt-1.5 flex gap-1.5">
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

              {/* Rechts: de piramide, laag op laag, met de top bovenaan. */}
              <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto md:h-full">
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
                        'mx-auto flex min-h-[110px] w-full flex-col rounded-card border border-dashed p-3 transition-colors md:min-h-0',
                        over === tier ? 'border-accent bg-tint/60' : 'border-line bg-fill/35',
                        tier === 'top' && 'md:w-[70%] md:flex-[0.85]',
                        tier === 'heart' && 'md:w-[86%] md:flex-[1]',
                        tier === 'base' && 'md:flex-[1.2]',
                      )}
                    >
                      <div className="mb-2 flex items-baseline justify-between gap-2 px-0.5">
                        <div className="flex items-baseline gap-2">
                          <p className="m-0 text-[10px] font-semibold uppercase tracking-[.14em] text-ink">{tierLabel(tier)}</p>
                          <span className="text-[10.5px] text-muted">{tierHint(tier)}</span>
                        </div>
                        <span className="font-mono text-[11px] text-muted tabular-nums">{group.length}</span>
                      </div>
                      {group.length ? (
                        <ul className="m-0 flex min-h-0 list-none flex-wrap content-start gap-1.5 overflow-y-auto p-0">
                          {group.map((item) => {
                            const ownedMat = ownedByNormName.get(norm(item.name));
                            const owned = Boolean(ownedMat);
                            return (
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
                                className="flex max-w-full cursor-grab items-center gap-1.5 rounded-control border border-line bg-solid py-1 pr-1 pl-2.5 text-[12px] active:cursor-grabbing"
                              >
                                <span
                                  className={cx('size-1.5 shrink-0 rounded-full', owned ? 'bg-success' : 'bg-amber-500')}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 truncate font-medium">{item.name}</span>
                                <div className="inline-flex shrink-0 rounded-[5px] border border-line bg-fill/45 p-0.5">
                                  {POSITIONS.map((t) => (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() => move(item.id, t)}
                                      className={cx(
                                        'grid size-4 place-items-center rounded-[3px] text-[9.5px] font-semibold',
                                        item.position === t ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink',
                                      )}
                                    >
                                      {TIER_SHORT[t]}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                                  aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                                  className="grid size-4 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
                                >
                                  <X className="size-3" aria-hidden="true" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="m-0 px-0.5 text-[12px] leading-snug text-muted">{L.scentIdeasDropHere}</p>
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
