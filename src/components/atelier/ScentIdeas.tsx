'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  Library,
  Loader2,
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
import { scentLabel } from '@/lib/materials/families';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, cx } from '@/components/ui';
import ScentIdeasDialog from './ScentIdeasDialog';
import {
  MAX_IDEAS,
  TIERS,
  TIER_BG,
  TIER_TEXT,
  buildLibrary,
  formatStock,
  newMaterialHref,
  norm,
  tierCopy,
  uid,
  type LibraryEntry,
  type ScentIdea,
  type ScentIdeaData,
  type ScentMaterial,
  type ScentTier,
} from './scentIdeasModel';

export type { ScentTier, ScentIdea, ScentIdeaData, ScentMaterial } from './scentIdeasModel';

interface AiTreeSuggestion {
  material_id?: string;
  name: string;
  position: ScentTier;
  family: string | null;
  reason: string;
}

type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';
const CHIP_DRAG = 'application/x-scent-chip';

/**
 * Geurpiramide van een idee: welke geuren je wil gebruiken en in welke laag.
 * Snel toevoegen bovenaan, de volledige bibliotheek in een dialoog, Lumen als hulp.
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
  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  const [items, setItems] = useState<ScentIdea[]>(() => (Array.isArray(initial?.items) ? initial.items : []));
  const [custom, setCustom] = useState<LibraryEntry[]>([]);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [undo, setUndo] = useState<{ items: ScentIdea[]; label: string } | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; query: string }>({ open: false, query: '' });

  /* ---------- Bewaren: direct lokaal, na een korte pauze naar de server ---------- */
  const latest = useRef(items);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const mine = ++seq.current;
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: latest.current }).catch(() => ({ ok: false }));
    if (mine !== seq.current) return;
    setStatus(result.ok ? 'saved' : 'error');
    if (result.ok) router.refresh();
  }, [formulaId, router]);

  const commit = useCallback(
    (next: ScentIdea[], undoLabel?: string) => {
      if (undoLabel) setUndo({ items: latest.current, label: undoLabel });
      latest.current = next;
      setItems(next);
      setStatus('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 450);
    },
    [flush],
  );

  useEffect(() => {
    ctx?.setTree(items);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Niets verliezen als de kaart verdwijnt terwijl er nog een bewaring wacht. */
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void saveScentIdeas(formulaId, { items: latest.current });
      }
    },
    [formulaId],
  );

  /* ---------- Afgeleide gegevens ---------- */
  const owned = useMemo(() => materials.filter((material) => !material.isSolvent), [materials]);
  const ownedByName = useMemo(() => {
    const map = new Map<string, ScentMaterial>();
    for (const material of owned) map.set(norm(material.name), material);
    return map;
  }, [owned]);
  const ownedNames = useMemo(() => new Set(ownedByName.keys()), [ownedByName]);
  const library = useMemo(() => buildLibrary(owned, custom, items), [owned, custom, items]);
  const readyCount = items.filter((item) => ownedByName.has(norm(item.name))).length;
  const full = items.length >= MAX_IDEAS;
  const returnTo = `/app/atelier/${formulaId}`;

  /* ---------- Acties ---------- */
  const place = useCallback(
    (entry: { name: string; family: string | null }, tier: ScentTier) => {
      const name = entry.name.trim().slice(0, 80);
      const current = latest.current;
      if (!name || current.length >= MAX_IDEAS || current.some((item) => norm(item.name) === norm(name))) return;
      commit([...current, { id: uid(), name, position: tier, family: entry.family || null }]);
    },
    [commit],
  );

  const move = useCallback(
    (id: string, tier: ScentTier) => {
      const current = latest.current;
      if (current.some((item) => item.id === id && item.position === tier)) return;
      commit(current.map((item) => (item.id === id ? { ...item, position: tier } : item)));
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      const current = latest.current;
      const gone = current.find((item) => item.id === id);
      commit(
        current.filter((item) => item.id !== id),
        gone ? (nl ? `${gone.name} verwijderd` : `${gone.name} removed`) : undefined,
      );
    },
    [commit, nl],
  );

  const create = useCallback(
    (name: string, tier: ScentTier) => {
      const clean = name.trim().slice(0, 80);
      if (!clean) return;
      setCustom((list) =>
        list.some((entry) => norm(entry.name) === norm(clean))
          ? list
          : [...list, { key: `x-${uid()}`, name: clean, position: tier, family: '', source: 'custom', stock: null, odorDesc: null }],
      );
      place({ name: clean, family: null }, tier);
    },
    [place],
  );

  const restore = () => {
    if (!undo) return;
    const previous = undo.items;
    setUndo(null);
    commit(previous);
  };

  /* ---------- Snel toevoegen ---------- */
  const [quick, setQuick] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickActive, setQuickActive] = useState(0);
  const quickWrap = useRef<HTMLDivElement>(null);

  const quickResults = useMemo(() => {
    const q = norm(quick);
    const taken = new Set(items.map((item) => norm(item.name)));
    return library
      .filter((entry) => entry.source === 'owned' && !taken.has(norm(entry.name)))
      .filter(
        (entry) =>
          !q ||
          norm(entry.name).includes(q) ||
          (entry.odorDesc ? norm(entry.odorDesc).includes(q) : false) ||
          (entry.family ? norm(scentLabel(entry.family, locale)).includes(q) : false),
      )
      .sort((a, b) => {
        const starts = Number(q && norm(b.name).startsWith(q)) - Number(q && norm(a.name).startsWith(q));
        return starts || Number((b.stock ?? 0) > 0) - Number((a.stock ?? 0) > 0) || a.name.localeCompare(b.name, locale);
      })
      .slice(0, 8);
  }, [quick, items, library, locale]);

  useEffect(() => setQuickActive(0), [quick]);

  useEffect(() => {
    if (!quickOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!quickWrap.current?.contains(event.target as Node)) setQuickOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [quickOpen]);

  const quickAdd = (entry: LibraryEntry, tier: ScentTier) => {
    place({ name: entry.name, family: entry.family || null }, tier);
    setQuick('');
  };

  const openDialog = (query = '') => {
    setQuickOpen(false);
    setDialog({ open: true, query });
  };

  /* ---------- Noot-menu (laag wisselen, aanmaken, verwijderen) ---------- */
  const [menuId, setMenuId] = useState<string | null>(null);
  useEffect(() => {
    if (!menuId) return;
    const onDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest(`[data-note-id="${menuId}"]`)) setMenuId(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuId(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuId]);

  /* ---------- Slepen tussen lagen ---------- */
  const [over, setOver] = useState<ScentTier | null>(null);
  const onDrop = (tier: ScentTier) => (event: DragEvent) => {
    event.preventDefault();
    setOver(null);
    const id = event.dataTransfer.getData(CHIP_DRAG);
    if (id) move(id, tier);
  };

  /* ---------- Lumen ---------- */
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState<'build' | 'suggest' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<{ say: string; reasoning?: string; contextUsed?: string[]; model: string | null } | null>(null);
  const [whyOpen, setWhyOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<AiTreeSuggestion[]>([]);

  const runAi = async (mode: 'build' | 'suggest') => {
    if (aiBusy) return;
    setAiBusy(mode);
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
          moodboardNotes: (ctx?.notes ?? []).map((note) => note.text.trim()).filter(Boolean),
          currentTree: latest.current.map((item) => ({ name: item.name, position: item.position, family: item.family ?? null })),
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
            ? 'Lumen vond geen passende geuren in je collectie. Geef wat meer richting of breid je collectie uit.'
            : 'Lumen found no matching scents in your collection. Add some direction or grow your collection.',
        );
        return;
      }
      setAiNote({ say: body.say ?? '', reasoning: body.reasoning, contextUsed: body.contextUsed, model: body.model ?? null });
      setWhyOpen(false);
      if (mode === 'build') {
        setSuggestions([]);
        commit(
          returned.slice(0, MAX_IDEAS).map((note) => ({ id: uid(), name: note.name, position: note.position, family: note.family })),
          nl ? 'Piramide door Lumen opgebouwd' : 'Pyramid built by Lumen',
        );
      } else {
        const existing = new Set(latest.current.map((item) => norm(item.name)));
        setSuggestions(returned.filter((note) => !existing.has(norm(note.name))));
      }
    } catch {
      setAiError(nl ? 'Lumen is niet bereikbaar. Controleer je verbinding.' : 'Lumen is unreachable. Check your connection.');
    } finally {
      setAiBusy(null);
    }
  };

  const addAllSuggestions = () => {
    const seen = new Set(latest.current.map((item) => norm(item.name)));
    const additions: ScentIdea[] = [];
    for (const suggestion of suggestions) {
      if (seen.has(norm(suggestion.name))) continue;
      seen.add(norm(suggestion.name));
      additions.push({ id: uid(), name: suggestion.name, position: suggestion.position, family: suggestion.family });
    }
    setSuggestions([]);
    if (additions.length) {
      commit([...latest.current, ...additions].slice(0, MAX_IDEAS), nl ? 'Voorstellen toegevoegd' : 'Suggestions added');
    }
  };

  /* ---------- Weergave ---------- */
  const statusText =
    status === 'saving' || status === 'pending'
      ? nl
        ? 'Bewaren…'
        : 'Saving…'
      : status === 'saved'
        ? nl
          ? 'Bewaard'
          : 'Saved'
        : status === 'error'
          ? L.scentIdeasError
          : '';

  return (
    <section className="flex h-full flex-col rounded-card border border-line bg-solid shadow-soft" aria-labelledby="scent-ideas">
      {/* Kop */}
      <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
        <div className="min-w-0">
          <h2 id="scent-ideas" className="m-0 text-[16px] font-semibold tracking-tight text-ink">
            {L.scentIdeasTitle}
          </h2>
          <p className="mt-1 mb-0 flex flex-wrap items-center gap-x-2 text-[12.5px] text-muted">
            <span className="tabular-nums">
              {items.length} {items.length === 1 ? (nl ? 'noot' : 'note') : nl ? 'noten' : 'notes'}
              {items.length > 0 && ` · ${readyCount} ${nl ? 'in collectie' : 'in collection'}`}
            </span>
            {statusText && (
              <span
                role="status"
                className={cx(
                  'inline-flex items-center gap-1 text-[11.5px]',
                  status === 'error' ? 'text-danger' : status === 'saved' ? 'text-success' : 'text-muted',
                )}
              >
                {status === 'saved' && <Check className="size-3" aria-hidden="true" />}
                {(status === 'saving' || status === 'pending') && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
                {statusText}
                {status === 'error' && (
                  <button type="button" onClick={() => void flush()} className="font-medium underline">
                    {nl ? 'Opnieuw' : 'Retry'}
                  </button>
                )}
              </span>
            )}
          </p>
        </div>
        <Button size="sm" variant="tinted" onClick={() => openDialog()}>
          <Library className="size-3.5" aria-hidden="true" />
          {nl ? 'Geuren kiezen' : 'Choose scents'}
        </Button>
      </header>

      {/* Snel toevoegen uit de eigen collectie */}
      <div className="px-5">
        <div ref={quickWrap} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={quick}
            disabled={full}
            onFocus={() => setQuickOpen(true)}
            onChange={(event) => {
              setQuick(event.target.value);
              setQuickOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setQuickOpen(false);
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setQuickOpen(true);
                setQuickActive((index) => Math.min(quickResults.length, index + 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setQuickActive((index) => Math.max(0, index - 1));
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                const hit = quickResults[quickActive];
                if (hit) quickAdd(hit, hit.position ?? 'heart');
                else openDialog(quick);
              }
            }}
            placeholder={
              full
                ? nl
                  ? `Maximaal ${MAX_IDEAS} geuren bereikt`
                  : `Maximum of ${MAX_IDEAS} scents reached`
                : owned.length === 0
                  ? nl
                    ? 'Zoek een geur om toe te voegen…'
                    : 'Search a scent to add…'
                  : nl
                    ? 'Voeg een geur uit je collectie toe…'
                    : 'Add a scent from your collection…'
            }
            aria-label={L.scentIdeasSearch}
            aria-expanded={quickOpen}
            autoComplete="off"
            className="h-10 w-full rounded-control border border-transparent bg-fill pr-3 pl-9 text-[13.5px] transition-[background,border-color,box-shadow] focus:border-accent focus:bg-solid focus:ring-3 focus:ring-accent/25 focus:outline-none disabled:opacity-60"
          />

          {quickOpen && !full && (
            <div className="absolute inset-x-0 top-[calc(100%+6px)] z-40 animate-[panel-in_0.18s_cubic-bezier(0.32,0.72,0,1)_both] overflow-hidden rounded-card border border-line bg-solid shadow-lift">
              {quickResults.length > 0 ? (
                <ul className="m-0 max-h-[300px] list-none overflow-y-auto p-1.5">
                  {quickResults.map((entry, index) => {
                    const stock = formatStock(entry.stock, locale);
                    const empty = entry.stock != null && entry.stock <= 0;
                    return (
                      <li
                        key={entry.key}
                        onMouseEnter={() => setQuickActive(index)}
                        className={cx(
                          'flex items-center gap-3 rounded-[10px] px-2.5 py-1.5',
                          index === quickActive && 'bg-fill/70',
                        )}
                      >
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => quickAdd(entry, entry.position ?? 'heart')}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-[13px] font-medium text-ink">{entry.name}</span>
                          <span className="block truncate text-[11.5px] text-muted">
                            {stock && (
                              <span className={cx('tabular-nums', empty ? 'text-danger' : 'text-success')}>
                                {empty ? (nl ? 'op' : 'out') : stock}
                              </span>
                            )}
                            {stock && (entry.family || entry.odorDesc) && ' · '}
                            {[entry.family ? scentLabel(entry.family, locale) : '', entry.odorDesc ?? ''].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 rounded-[9px] bg-fill p-0.5">
                          {TIERS.map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => quickAdd(entry, tier)}
                              title={`${nl ? 'Zet in' : 'Add to'} ${tierCopy(tier, L, nl).label}`}
                              className={cx(
                                'h-6 rounded-[7px] px-2 text-[11px] font-semibold transition-colors hover:bg-solid',
                                entry.position === tier ? cx('bg-solid', TIER_TEXT[tier]) : 'text-muted hover:text-ink',
                              )}
                            >
                              {tierCopy(tier, L, nl).label}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 px-4 py-3 text-[12.5px] text-muted">
                  {owned.length === 0
                    ? nl
                      ? 'Je collectie heeft nog geen geurstoffen.'
                      : 'Your collection has no aroma materials yet.'
                    : nl
                      ? 'Niets gevonden in je collectie.'
                      : 'Nothing found in your collection.'}
                </p>
              )}
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openDialog(quick)}
                className={cx(
                  'flex w-full items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-left text-[12.5px] font-medium text-accent-ink transition-colors hover:bg-fill/50',
                  quickActive === quickResults.length && 'bg-fill/50',
                )}
              >
                <span className="truncate">
                  {quick.trim()
                    ? nl
                      ? `Zoek “${quick.trim()}” in alle geuren`
                      : `Search “${quick.trim()}” in all scents`
                    : nl
                      ? 'Bladeren door alle geuren'
                      : 'Browse all scents'}
                </span>
                <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* De piramide */}
      <div className="mt-4 flex-1 px-5">
        <div className="overflow-visible rounded-card border border-line">
          {TIERS.map((tier) => {
            const group = items.filter((item) => item.position === tier);
            const { label, short } = tierCopy(tier, L, nl);
            return (
              <div
                key={tier}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes(CHIP_DRAG)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (over !== tier) setOver(tier);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null);
                }}
                onDrop={onDrop(tier)}
                className={cx(
                  'grid gap-x-4 gap-y-2 border-b border-line px-4 py-3.5 transition-colors last:border-b-0 sm:grid-cols-[104px_minmax(0,1fr)]',
                  over === tier && 'bg-tint/40',
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span className={cx('mt-1 h-8 w-1 shrink-0 rounded-full opacity-80', TIER_BG[tier])} aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className={cx('text-[13px] font-semibold', TIER_TEXT[tier])}>{label}</span>
                      <span className="font-mono text-[11px] text-muted tabular-nums">{group.length}</span>
                    </div>
                    <span className="block text-[11px] leading-snug text-muted">{short}</span>
                  </div>
                </div>

                {group.length ? (
                  <ul className="m-0 flex min-w-0 list-none flex-wrap content-start gap-1.5 p-0">
                    {group.map((item) => {
                      const material = ownedByName.get(norm(item.name));
                      const isOwned = Boolean(material);
                      const empty = material?.stock != null && material.stock <= 0;
                      const menuOpen = menuId === item.id;
                      return (
                        <li
                          key={item.id}
                          data-note-id={item.id}
                          className={cx('relative max-w-full animate-[chip-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both]', menuOpen && 'z-30')}
                        >
                          <div
                            draggable
                            onDragStart={(event) => {
                              setMenuId(null);
                              event.dataTransfer.setData(CHIP_DRAG, item.id);
                              event.dataTransfer.setData('text/plain', item.name);
                              event.dataTransfer.effectAllowed = 'move';
                            }}
                            className={cx(
                              'group inline-flex h-8 max-w-full cursor-grab items-center rounded-full border text-[12.5px] transition-colors active:cursor-grabbing',
                              menuOpen
                                ? 'border-accent bg-tint/40'
                                : isOwned
                                  ? 'border-line bg-solid hover:border-ink/25'
                                  : 'border-dashed border-ink/25 bg-fill/30 hover:border-ink/40',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setMenuId(menuOpen ? null : item.id)}
                              aria-expanded={menuOpen}
                              aria-haspopup="menu"
                              title={
                                isOwned
                                  ? nl
                                    ? 'Klik voor opties, of sleep naar een andere laag'
                                    : 'Click for options, or drag to another layer'
                                  : nl
                                    ? 'Nog niet in je collectie'
                                    : 'Not in your collection yet'
                              }
                              className="inline-flex h-full min-w-0 items-center gap-1.5 rounded-l-full pr-0.5 pl-3 text-left"
                            >
                              <span className={cx('truncate font-medium', isOwned ? 'text-ink' : 'text-muted')}>{item.name}</span>
                              {empty && (
                                <span className="shrink-0 text-[10.5px] font-medium text-danger" title={nl ? 'Niet meer op voorraad' : 'Out of stock'}>
                                  {nl ? 'op' : 'out'}
                                </span>
                              )}
                              {!isOwned && (
                                <span className="shrink-0 text-[10.5px] text-muted">{nl ? '· nieuw' : '· new'}</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => remove(item.id)}
                              aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                              className="mr-1 grid size-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                            >
                              <X className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute top-[calc(100%+6px)] left-0 z-40 w-56 animate-[panel-in_0.16s_cubic-bezier(0.32,0.72,0,1)_both] rounded-card border border-line bg-solid p-1.5 shadow-lift"
                            >
                              <p className="m-0 px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted">{nl ? 'Verplaats naar' : 'Move to'}</p>
                              <div className="grid grid-cols-3 gap-1 px-1 pb-1.5">
                                {TIERS.map((target) => (
                                  <button
                                    key={target}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={item.position === target}
                                    onClick={() => {
                                      setMenuId(null);
                                      move(item.id, target);
                                    }}
                                    className={cx(
                                      'h-7 rounded-[7px] text-[12px] font-semibold transition-colors',
                                      item.position === target ? cx('text-solid', TIER_BG[target]) : cx('bg-fill hover:brightness-95', TIER_TEXT[target]),
                                    )}
                                  >
                                    {tierCopy(target, L, nl).label}
                                  </button>
                                ))}
                              </div>
                              <div className="border-t border-line pt-1">
                                {!isOwned && (
                                  <Link
                                    role="menuitem"
                                    href={newMaterialHref(item, returnTo)}
                                    className="flex items-center gap-2 rounded-[7px] px-2 py-1.5 text-[12.5px] font-medium text-accent-ink hover:bg-fill hover:no-underline"
                                  >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                    {nl ? 'Als grondstof toevoegen' : 'Add as material'}
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuId(null);
                                    remove(item.id);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-[7px] px-2 py-1.5 text-left text-[12.5px] font-medium text-danger hover:bg-danger/10"
                                >
                                  <X className="size-3.5" aria-hidden="true" />
                                  {L.scentIdeasRemove}
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <button
                    type="button"
                    onClick={() => openDialog()}
                    className="flex min-h-8 items-center gap-1.5 self-center text-left text-[12.5px] text-muted transition-colors hover:text-accent-ink"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    {nl ? `Nog geen ${label.toLowerCase()}noten — kies er een` : `No ${label.toLowerCase()} notes yet — pick one`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {undo && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-control bg-fill/50 px-3 py-1.5 text-[12px] text-muted" role="status">
            <span className="truncate">{undo.label}</span>
            <button type="button" onClick={restore} className="inline-flex shrink-0 items-center gap-1 font-medium text-accent-ink hover:underline">
              <RotateCcw className="size-3" aria-hidden="true" />
              {nl ? 'Ongedaan maken' : 'Undo'}
            </button>
          </div>
        )}
      </div>

      {/* Lumen */}
      {effectiveAi && (
        <div className="mt-4 px-5">
          <div className="rounded-card border border-line bg-fill/30 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Sparkles className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-accent-ink" aria-hidden="true" />
                <input
                  value={aiInstruction}
                  onChange={(event) => setAiInstruction(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void runAi(items.length ? 'suggest' : 'build');
                    }
                  }}
                  maxLength={350}
                  placeholder={nl ? 'Richting voor Lumen (optioneel)…' : 'Direction for Lumen (optional)…'}
                  aria-label={nl ? 'Richting voor Lumen' : 'Direction for Lumen'}
                  className="h-8 w-full rounded-control border border-transparent bg-solid pr-2 pl-8 text-[12.5px] focus:border-accent focus:ring-3 focus:ring-accent/25 focus:outline-none"
                />
              </div>
              <Button size="sm" variant="quiet" disabled={aiBusy !== null || owned.length === 0} aria-busy={aiBusy === 'suggest'} onClick={() => void runAi('suggest')}>
                {aiBusy === 'suggest' ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                {nl ? 'Stel voor' : 'Suggest'}
              </Button>
              <Button
                size="sm"
                variant="tinted"
                disabled={aiBusy !== null || owned.length === 0}
                aria-busy={aiBusy === 'build'}
                onClick={() => void runAi('build')}
                title={items.length ? (nl ? 'Vervangt je piramide (ongedaan te maken)' : 'Replaces your pyramid (undoable)') : undefined}
              >
                {aiBusy === 'build' ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Wand2 className="size-3.5" aria-hidden="true" />}
                {items.length ? (nl ? 'Opnieuw opbouwen' : 'Rebuild') : nl ? 'Lumen bouwt' : 'Lumen builds'}
              </Button>
            </div>

            {aiError && (
              <p role="alert" className="mt-2 mb-0 rounded-control bg-danger/10 px-3 py-2 text-[12px] text-danger">
                {aiError}
              </p>
            )}

            {aiNote && !aiError && (
              <div className="mt-2 px-1 text-[12.5px]">
                <p className="m-0 text-ink">{aiNote.say}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
                  {aiNote.model && <span className="font-mono">{formatAiModelBadge(aiNote.model)}</span>}
                  {(aiNote.reasoning || aiNote.contextUsed?.length) && (
                    <button type="button" onClick={() => setWhyOpen((value) => !value)} aria-expanded={whyOpen} className="font-medium text-accent-ink hover:underline">
                      {whyOpen ? (nl ? 'Verberg uitleg' : 'Hide reasoning') : nl ? 'Waarom?' : 'Why?'}
                    </button>
                  )}
                </div>
                {whyOpen && (
                  <div className="mt-1.5 space-y-1 text-[12px] leading-relaxed text-muted">
                    {aiNote.reasoning && <p className="m-0 text-ink/85">{aiNote.reasoning}</p>}
                    {aiNote.contextUsed && aiNote.contextUsed.length > 0 && (
                      <p className="m-0 text-[11px]">
                        {nl ? 'Gebruikt: ' : 'Used: '}
                        {aiNote.contextUsed.join(' · ')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {suggestions.length > 0 && (
              <div className="mt-2.5 border-t border-line pt-2">
                <div className="mb-1 flex items-center justify-between gap-2 px-1 text-[12px]">
                  <span className="font-semibold text-ink">{nl ? 'Voorstellen van Lumen' : 'Suggestions from Lumen'}</span>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={addAllSuggestions} className="font-medium text-accent-ink hover:underline">
                      {nl ? 'Alles toevoegen' : 'Add all'}
                    </button>
                    <button type="button" onClick={() => setSuggestions([])} className="text-muted hover:text-ink">
                      {nl ? 'Sluiten' : 'Dismiss'}
                    </button>
                  </div>
                </div>
                <ul className="m-0 list-none p-0">
                  {suggestions.map((suggestion) => (
                    <li key={`${suggestion.position}-${suggestion.name}`} className="flex items-start justify-between gap-3 rounded-control px-1 py-1.5">
                      <div className="min-w-0 flex-1 text-[12.5px]">
                        <span className="font-medium text-ink">{suggestion.name}</span>
                        <span className={cx('ml-2 text-[11px] font-semibold', TIER_TEXT[suggestion.position])}>
                          {tierCopy(suggestion.position, L, nl).label}
                        </span>
                        {suggestion.reason && <p className="m-0 text-[11.5px] text-muted">{suggestion.reason}</p>}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={full}
                        onClick={() => {
                          place({ name: suggestion.name, family: suggestion.family }, suggestion.position);
                          setSuggestions((list) => list.filter((entry) => norm(entry.name) !== norm(suggestion.name)));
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
        </div>
      )}

      {/* Naar The Lab */}
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3.5">
        {items.length > 0 ? (
          <>
            <span className="text-[12px] text-muted">
              {L.scentReadyCount.replace('{n}', String(readyCount)).replace('{total}', String(items.length))}
              {readyCount < items.length && (
                <span>
                  {' · '}
                  {nl ? 'gestippeld = nog aan te maken' : 'dashed = still to add'}
                </span>
              )}
            </span>
            {openLabHref && (
              <Link
                href={openLabHref}
                onClick={(event) => {
                  if (openLabHref.includes('tab=lab')) {
                    event.preventDefault();
                    window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
                  }
                }}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-accent-ink hover:underline"
              >
                {L.scentOpenInLab}
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            )}
          </>
        ) : (
          <span className="text-[12px] text-muted">
            {owned.length === 0 ? (
              <>
                {nl ? 'Je collectie is nog leeg. ' : 'Your collection is empty. '}
                <Link href="/app/materials/edit/new" className="font-medium text-accent-ink">
                  {nl ? 'Eerste grondstof toevoegen' : 'Add your first material'}
                </Link>
              </>
            ) : nl ? (
              'Begin met een paar geuren per laag. Je weegt ze later in The Lab.'
            ) : (
              'Start with a few scents per layer. You weigh them later in The Lab.'
            )}
          </span>
        )}
      </footer>

      <ScentIdeasDialog
        open={dialog.open}
        initialQuery={dialog.query}
        onClose={() => setDialog({ open: false, query: '' })}
        items={items}
        library={library}
        ownedNames={ownedNames}
        onPlace={place}
        onMove={move}
        onRemove={remove}
        onCreate={create}
        L={L}
        locale={locale}
        families={families}
      />
    </section>
  );
}
