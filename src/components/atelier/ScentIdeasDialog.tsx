'use client';

import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, GripVertical, Plus, Search, X } from 'lucide-react';
import { scentKey, scentLabel } from '@/lib/materials/families';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, cx } from '@/components/ui';
import {
  MAX_IDEAS,
  TIERS,
  TIER_BG,
  TIER_TEXT,
  formatStock,
  norm,
  tierCopy,
  type LibraryEntry,
  type ScentIdea,
  type ScentTier,
} from './scentIdeasModel';

type Source = 'owned' | 'all';
type Level = 'all' | ScentTier;
type DragPayload = { kind: 'library'; key: string } | { kind: 'item'; id: string };

const DRAG_TYPE = 'application/x-scent-idea';

function readDrag(event: DragEvent): DragPayload | null {
  try {
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    return raw ? (JSON.parse(raw) as DragPayload) : null;
  } catch {
    return null;
  }
}

export interface ScentIdeasDialogProps {
  open: boolean;
  onClose: () => void;
  items: ScentIdea[];
  library: LibraryEntry[];
  ownedNames: Set<string>;
  initialQuery?: string;
  onPlace: (entry: { name: string; family: string | null }, tier: ScentTier) => void;
  onMove: (id: string, tier: ScentTier) => void;
  onRemove: (id: string) => void;
  onCreate: (name: string, tier: ScentTier) => void;
  L: Record<string, string>;
  locale: Locale;
  families: { key: string; label: string }[];
}

/**
 * Geuren kiezen: links de bibliotheek (eigen collectie of alles), rechts de piramide.
 * Klik een laag naast een geur, druk Enter op de bovenste treffer, of sleep naar een laag.
 */
export default function ScentIdeasDialog({
  open,
  onClose,
  items,
  library,
  ownedNames,
  initialQuery = '',
  onPlace,
  onMove,
  onRemove,
  onCreate,
  L,
  locale,
  families,
}: ScentIdeasDialogProps) {
  const nl = locale === 'nl';
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState<Source>('owned');
  const [level, setLevel] = useState<Level>('all');
  const [family, setFamily] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [active, setActive] = useState(0);
  const [over, setOver] = useState<ScentTier | null>(null);
  const [pane, setPane] = useState<'library' | 'pyramid'>('library');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => setMounted(true), []);

  /* Bij openen: zoekterm overnemen, focus op zoeken, pagina niet laten scrollen, focus terug bij sluiten. */
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    setQuery(initialQuery);
    setActive(0);
    setPane('library');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, initialQuery]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const placedByName = useMemo(() => {
    const map = new Map<string, ScentIdea>();
    for (const item of items) map.set(norm(item.name), item);
    return map;
  }, [items]);

  const ownedCount = useMemo(() => library.filter((entry) => entry.source === 'owned').length, [library]);
  const full = items.length >= MAX_IDEAS;

  const scoped = useMemo(
    () => library.filter((entry) => (source === 'owned' ? entry.source === 'owned' : true)),
    [library, source],
  );

  const familyOptions = useMemo(() => {
    const keys = new Set(scoped.map((entry) => scentKey(entry.family)).filter(Boolean));
    return families.filter((option) => keys.has(option.key));
  }, [scoped, families]);

  const results = useMemo(() => {
    const q = norm(query);
    const list = scoped.filter(
      (entry) =>
        (level === 'all' || entry.position === level) &&
        (family === 'all' || scentKey(entry.family) === family) &&
        (!inStockOnly || (entry.stock ?? 0) > 0) &&
        (!q ||
          norm(entry.name).includes(q) ||
          (entry.odorDesc ? norm(entry.odorDesc).includes(q) : false) ||
          (entry.family ? norm(scentLabel(entry.family, locale)).includes(q) : false)),
    );
    const rank = (entry: LibraryEntry) =>
      (entry.source === 'owned' ? 0 : 2) + ((entry.stock ?? 0) > 0 ? 0 : 1) + (q && norm(entry.name).startsWith(q) ? -4 : 0);
    return list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, locale));
  }, [scoped, level, family, inStockOnly, query, locale]);

  /* Een eigen geur aanbieden zodra de zoekterm nergens exact in voorkomt. */
  const trimmedQuery = query.trim().slice(0, 80);
  const canCreate =
    trimmedQuery.length > 1 &&
    !library.some((entry) => norm(entry.name) === norm(trimmedQuery)) &&
    !placedByName.has(norm(trimmedQuery));

  useEffect(() => setActive(0), [query, source, level, family, inStockOnly]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const suggestedTier = (entry: LibraryEntry): ScentTier => (level !== 'all' ? level : entry.position ?? 'heart');

  const choose = (entry: LibraryEntry, tier: ScentTier) => {
    const placed = placedByName.get(norm(entry.name));
    if (placed) {
      if (placed.position === tier) onRemove(placed.id);
      else onMove(placed.id, tier);
      return;
    }
    if (full) return;
    onPlace({ name: entry.name, family: entry.family || null }, tier);
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(results.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = results[active];
      if (entry && !placedByName.has(norm(entry.name))) {
        choose(entry, suggestedTier(entry));
        setQuery('');
      } else if (!entry && canCreate) {
        onCreate(trimmedQuery, level === 'all' ? 'heart' : level);
        setQuery('');
      }
    }
  };

  const dropOn = (tier: ScentTier) => (event: DragEvent) => {
    event.preventDefault();
    setOver(null);
    const payload = readDrag(event);
    if (!payload) return;
    if (payload.kind === 'item') {
      onMove(payload.id, tier);
      return;
    }
    const entry = library.find((candidate) => candidate.key === payload.key);
    if (entry) choose(entry, tier);
  };

  if (!mounted || !open) return null;

  const tierButtons = (entry: LibraryEntry, placed: ScentIdea | undefined) => (
    <div className="flex shrink-0 items-center gap-0.5 rounded-[9px] bg-fill p-0.5" role="group" aria-label={`${nl ? 'Laag voor' : 'Layer for'} ${entry.name}`}>
      {TIERS.map((tier) => {
        const isOn = placed?.position === tier;
        const suggested = !placed && entry.position === tier;
        const { label } = tierCopy(tier, L, nl);
        return (
          <button
            key={tier}
            type="button"
            tabIndex={-1}
            disabled={!placed && full}
            aria-pressed={isOn}
            onClick={(event) => {
              event.stopPropagation();
              choose(entry, tier);
            }}
            title={
              isOn
                ? nl
                  ? `Uit ${label} halen`
                  : `Remove from ${label}`
                : `${nl ? 'Zet in' : 'Add to'} ${label}`
            }
            className={cx(
              'h-6 min-w-[42px] rounded-[7px] px-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40',
              isOn
                ? cx('text-solid shadow-[0_1px_2px_rgba(0,0,0,.18)]', TIER_BG[tier])
                : suggested
                  ? cx('bg-solid', TIER_TEXT[tier])
                  : 'text-muted hover:bg-solid hover:text-ink',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );

  const libraryPane = (
    <div className={cx('flex min-h-0 flex-col', pane !== 'library' && 'hidden md:flex')}>
      {/* Zoeken en filters */}
      <div className="space-y-2.5 border-b border-line p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder={nl ? 'Zoek op naam, geur of familie…' : 'Search by name, scent or family…'}
            aria-label={L.scentIdeasSearch}
            aria-controls={`${titleId}-list`}
            aria-activedescendant={results[active] ? `${titleId}-opt-${active}` : undefined}
            autoComplete="off"
            className="h-10 w-full rounded-control border border-transparent bg-fill pr-3 pl-9 text-[14px] transition-[background,border-color,box-shadow] focus:border-accent focus:bg-solid focus:ring-3 focus:ring-accent/25 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[9px] bg-fill p-0.5" role="group" aria-label={nl ? 'Bron' : 'Source'}>
            {(
              [
                ['owned', nl ? 'Mijn collectie' : 'My collection', ownedCount],
                ['all', nl ? 'Alle geuren' : 'All scents', library.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                aria-pressed={source === key}
                onClick={() => setSource(key)}
                className="inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12.5px] font-medium whitespace-nowrap text-muted transition-colors aria-pressed:bg-solid aria-pressed:text-ink aria-pressed:shadow-[0_1px_3px_rgba(0,0,0,.14)]"
              >
                {label}
                <span className="font-mono text-[10.5px] text-muted tabular-nums">{count}</span>
              </button>
            ))}
          </div>

          <select
            value={family}
            onChange={(event) => setFamily(event.target.value)}
            aria-label={L.scentIdeasFilter}
            className="h-8 max-w-[170px] rounded-control border border-line bg-solid px-2 text-[12.5px] text-ink focus:border-accent focus:ring-3 focus:ring-accent/25 focus:outline-none"
          >
            <option value="all">{L.scentIdeasFamilyAll}</option>
            {familyOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={inStockOnly}
            onClick={() => setInStockOnly((value) => !value)}
            className={cx(
              'inline-flex h-8 items-center gap-1.5 rounded-control border px-2.5 text-[12.5px] font-medium transition-colors',
              inStockOnly ? 'border-accent/40 bg-tint text-accent-ink' : 'border-line bg-solid text-muted hover:text-ink',
            )}
          >
            {inStockOnly && <Check className="size-3.5" aria-hidden="true" />}
            {nl ? 'Op voorraad' : 'In stock'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={L.scentIdeasLevel}>
          {(['all', ...TIERS] as Level[]).map((key) => {
            const label = key === 'all' ? L.scentIdeasLevelAll : tierCopy(key, L, nl).label;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={level === key}
                onClick={() => setLevel(key)}
                className={cx(
                  'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors',
                  level === key ? 'bg-ink text-solid' : 'text-muted hover:bg-fill hover:text-ink',
                )}
              >
                {key !== 'all' && <span className={cx('size-1.5 rounded-full', TIER_BG[key])} aria-hidden="true" />}
                {label}
              </button>
            );
          })}
          <span className="ml-auto font-mono text-[11px] text-muted tabular-nums">
            {results.length} {nl ? 'resultaten' : 'results'}
          </span>
        </div>
      </div>

      {/* Resultaten */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {canCreate && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-tint/30 px-4 py-2.5">
            <span className="min-w-0 text-[12.5px] text-ink">
              <Plus className="mr-1 inline size-3.5 align-[-2px] text-accent-ink" aria-hidden="true" />
              {nl ? 'Eigen geur' : 'Own scent'} <strong className="font-semibold">“{trimmedQuery}”</strong>
            </span>
            <div className="flex items-center gap-0.5 rounded-[9px] bg-solid p-0.5">
              {TIERS.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  disabled={full}
                  onClick={() => {
                    onCreate(trimmedQuery, tier);
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                  className={cx('h-6 rounded-[7px] px-2 text-[11px] font-semibold hover:bg-fill disabled:opacity-40', TIER_TEXT[tier])}
                >
                  + {tierCopy(tier, L, nl).label}
                </button>
              ))}
            </div>
          </div>
        )}

        {results.length ? (
          <ul ref={listRef} id={`${titleId}-list`} role="listbox" aria-label={L.scentIdeasDialogTitle} className="m-0 list-none p-1.5">
            {results.map((entry, index) => {
              const placed = placedByName.get(norm(entry.name));
              const stock = formatStock(entry.stock, locale);
              const empty = entry.source === 'owned' && (entry.stock ?? 0) <= 0 && entry.stock != null;
              const meta = [entry.family ? scentLabel(entry.family, locale) : '', entry.odorDesc ?? ''].filter(Boolean).join(' · ');
              return (
                <li
                  key={entry.key}
                  id={`${titleId}-opt-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={index === active}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: 'library', key: entry.key } satisfies DragPayload));
                    event.dataTransfer.setData('text/plain', entry.name);
                    event.dataTransfer.effectAllowed = 'copyMove';
                  }}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => {
                    if (!placed) choose(entry, suggestedTier(entry));
                  }}
                  className={cx(
                    'group flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2 transition-colors',
                    index === active ? 'bg-fill/70' : '',
                    placed && 'cursor-default',
                  )}
                >
                  <GripVertical className="hidden size-3.5 shrink-0 text-muted/50 group-hover:text-muted md:block" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className={cx('truncate text-[13.5px] font-medium', placed ? 'text-muted' : 'text-ink')}>{entry.name}</span>
                      {placed && <Check className={cx('size-3.5 shrink-0', TIER_TEXT[placed.position])} aria-label={nl ? 'In je piramide' : 'In your pyramid'} />}
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
                      {entry.source === 'owned' ? (
                        stock && (
                          <span className={cx('shrink-0 tabular-nums', empty ? 'text-danger' : 'text-success')}>
                            {empty ? (nl ? 'op' : 'out') : stock}
                          </span>
                        )
                      ) : (
                        <span className="shrink-0 rounded-[4px] border border-dashed border-line px-1 text-[10.5px]">
                          {entry.source === 'custom' ? (nl ? 'eigen geur' : 'own scent') : nl ? 'niet in collectie' : 'not owned'}
                        </span>
                      )}
                      {meta && <span className="truncate">{meta}</span>}
                    </div>
                  </div>
                  {tierButtons(entry, placed)}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-6 py-10 text-center">
            <p className="m-0 text-[13px] text-muted">{L.scentIdeasNoMatch}</p>
            {source === 'owned' && library.length > ownedCount && (
              <button type="button" onClick={() => setSource('all')} className="mt-2 text-[12.5px] font-medium text-accent-ink hover:underline">
                {nl ? 'Zoek in alle geuren' : 'Search all scents'}
              </button>
            )}
          </div>
        )}
      </div>

      <p className="m-0 hidden border-t border-line px-4 py-2 text-[11px] text-muted md:block">
        {nl
          ? '↑ ↓ om te kiezen · Enter zet de geur in zijn eigen laag · of sleep naar rechts'
          : '↑ ↓ to choose · Enter adds to its own layer · or drag to the right'}
      </p>
    </div>
  );

  const pyramidPane = (
    <div className={cx('flex min-h-0 flex-col bg-fill/25 md:border-l md:border-line', pane !== 'pyramid' && 'hidden md:flex')}>
      <div className="flex items-baseline justify-between gap-2 px-4 pt-4 pb-2">
        <h3 className="m-0 text-[13px] font-semibold text-ink">{nl ? 'Jouw piramide' : 'Your pyramid'}</h3>
        <span className={cx('font-mono text-[11px] tabular-nums', full ? 'text-danger' : 'text-muted')}>
          {items.length}/{MAX_IDEAS}
        </span>
      </div>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-4 pb-4">
        {TIERS.map((tier, index) => {
          const group = items.filter((item) => item.position === tier);
          const { label, hint } = tierCopy(tier, L, nl);
          return (
            <section
              key={tier}
              aria-label={label}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (over !== tier) setOver(tier);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null);
              }}
              onDrop={dropOn(tier)}
              style={{ marginInline: `${(2 - index) * 6}%` }}
              className={cx(
                'rounded-card border bg-solid p-3 transition-[border-color,background,box-shadow] duration-150',
                over === tier ? 'border-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--blue)_18%,transparent)]' : 'border-line',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className={cx('text-[12.5px] font-semibold', TIER_TEXT[tier])}>{label}</span>
                  <span className="truncate text-[11px] text-muted">{hint}</span>
                </div>
                <span className="font-mono text-[11px] text-muted tabular-nums">{group.length}</span>
              </div>
              {group.length ? (
                <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                  {group.map((item) => {
                    const owned = ownedNames.has(norm(item.name));
                    return (
                      <li
                        key={item.id}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind: 'item', id: item.id } satisfies DragPayload));
                          event.dataTransfer.setData('text/plain', item.name);
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                        className={cx(
                          'inline-flex h-7 max-w-full animate-[chip-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both] cursor-grab items-center gap-1.5 rounded-full border pr-1 pl-2.5 text-[12.5px] active:cursor-grabbing',
                          owned ? 'border-line bg-solid' : 'border-dashed border-line bg-transparent',
                        )}
                        title={owned ? item.name : `${item.name} · ${nl ? 'niet in collectie' : 'not owned'}`}
                      >
                        <span className={cx('size-1.5 shrink-0 rounded-full', TIER_BG[tier])} aria-hidden="true" />
                        <span className={cx('truncate font-medium', owned ? 'text-ink' : 'text-muted')}>{item.name}</span>
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                          className="grid size-5 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 rounded-control border border-dashed border-line px-3 py-2.5 text-center text-[11.5px] text-muted">
                  {nl ? `Sleep een geur naar ${label}` : `Drop a scent into ${label}`}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 animate-[fade-in_0.2s_ease-out_both] bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-rise relative flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-shell border border-line bg-solid shadow-lift sm:h-[min(88dvh,780px)] sm:max-w-[1080px] sm:rounded-shell"
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="m-0 text-[17px] font-semibold tracking-tight text-ink">
              {L.scentIdeasDialogTitle}
            </h2>
            <p className="mt-0.5 mb-0 text-[12.5px] text-muted">
              {nl
                ? 'Kies per geur de laag waar hij thuishoort. Alles wordt meteen bewaard.'
                : 'Pick the layer each scent belongs to. Everything saves instantly.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="primary" size="sm" onClick={onClose}>
              {L.scentIdeasDone}
            </Button>
          </div>
        </header>

        {/* Op smalle schermen wisselen bibliotheek en piramide via tabs. */}
        <div className="flex shrink-0 gap-1 border-b border-line px-3 py-2 md:hidden" role="tablist">
          {(
            [
              ['library', nl ? 'Bibliotheek' : 'Library'],
              ['pyramid', `${nl ? 'Piramide' : 'Pyramid'} · ${items.length}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={pane === key}
              onClick={() => setPane(key)}
              className="h-8 flex-1 rounded-control text-[13px] font-medium text-muted aria-selected:bg-fill aria-selected:text-ink"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {libraryPane}
          {pyramidPane}
        </div>
      </div>
    </div>,
    document.body,
  );
}
