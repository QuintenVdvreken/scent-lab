'use client';

import { useMemo, useState, type RefObject } from 'react';
import { Check, ChevronDown, ChevronUp, PanelLeftClose, Plus, Search, X } from 'lucide-react';
import { SCENT_FAMILIES } from '@/lib/materials/families';
import type { PairingSuggestion } from '@/lib/formulas/knowledge';
import type { Tier } from '@/lib/types/materials';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import ScentTile from '@/components/materials/ScentTile';
import { SCENT_GROUPS } from '@/lib/materials/gallery';
import type { MotifKey } from '@/lib/materials/photos';
import { kText } from '@/lib/i18n/wp/k';
import { Input, Segmented, Select, cx } from '@/components/ui';

export type OrganTierFilter = 'all' | Tier | 'other';

export interface OrganItem {
  id: string;
  name: string;
  dilutionPct: number;
  isSolvent: boolean;
  position: Tier | null;
  familyKey: string;
  familyLabel: string;
  odorDesc: string | null;
  strength: number | null;
  cas: string | null;
  stock: number | null;
  inFormula: boolean;
  formulaGrams: number;
  isIdeaMatch: boolean;
  roleHint?: string | null;
  /** Waar het naar ruikt, als foto (`scentPhoto`). */
  photo?: MotifKey | null;
}

export const TIER_TEXT_CLS: Record<Tier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};

export const TIER_BG_CLS: Record<Tier, string> = {
  top: 'bg-tier-top',
  heart: 'bg-tier-heart',
  base: 'bg-tier-base',
};

/** Compacte 4-balkjes indicator voor geursterkte (consistent met de grondstoffentabel). */
export function StrengthBars({ level, title }: { level: number; title?: string }) {
  return (
    <span className="inline-flex items-end gap-[2px] align-middle" title={title} aria-label={title}>
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={cx('w-[2.5px] rounded-[1px]', n <= level ? 'bg-ink/70' : 'bg-line')}
          style={{ height: 3 + n * 2 }}
        />
      ))}
    </span>
  );
}

const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const GROUP_ORDER = ['top', 'heart', 'base', 'unplaced', 'solvent'] as const;
type GroupKey = (typeof GROUP_ORDER)[number];

function groupOf(item: OrganItem): GroupKey {
  if (item.isSolvent) return 'solvent';
  if (item.position === 'top' || item.position === 'heart' || item.position === 'base') return item.position;
  return 'unplaced';
}

export default function MaterialOrgan({
  items,
  pairings,
  tierFilter,
  onTierFilterChange,
  startView = 'list',
  searchInputRef,
  onAdd,
  onFocusExisting,
  onCollapse,
  locale,
  L,
  decimals,
  fmt,
  className,
}: {
  items: OrganItem[];
  pairings?: PairingSuggestion[];
  tierFilter: OrganTierFilter;
  onTierFilterChange: (next: OrganTierFilter) => void;
  /** Vanuit de fotopiramide zoek je op foto, anders in de lijst. */
  startView?: 'list' | 'photos';
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onAdd: (id: string) => void;
  onFocusExisting: (id: string) => void;
  onCollapse?: () => void;
  locale: string;
  L: Record<string, string>;
  decimals: number;
  fmt: (v: number, digits?: number) => string;
  className?: string;
}) {
  const nl = locale === 'nl';
  const [query, setQuery] = useState('');
  const [view, setView] = useState(startView);
  const [familyFilter, setFamilyFilter] = useState('');
  const [onlyStock, setOnlyStock] = useState(false);
  const [pairingsOpen, setPairingsOpen] = useState(true);

  const hasAnyStock = useMemo(() => items.some((i) => i.stock != null && i.stock > 0), [items]);
  const counts = useMemo(() => {
    let top = 0;
    let heart = 0;
    let base = 0;
    let other = 0;
    for (const item of items) {
      if (item.isSolvent || !item.position) other += 1;
      else if (item.position === 'top') top += 1;
      else if (item.position === 'heart') heart += 1;
      else base += 1;
    }
    return { all: items.length, top, heart, base, other };
  }, [items]);

  const familyOptions = useMemo(() => {
    const present = new Map<string, string>();
    for (const item of items) {
      if (item.familyKey && item.familyLabel) present.set(item.familyKey, item.familyLabel);
    }
    const ordered: { key: string; label: string }[] = [];
    for (const fam of SCENT_FAMILIES) {
      const label = present.get(fam.key);
      if (label) {
        ordered.push({ key: fam.key, label });
        present.delete(fam.key);
      }
    }
    for (const [key, label] of [...present.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
      ordered.push({ key, label });
    }
    return ordered;
  }, [items]);

  const filtered = useMemo(() => {
    const term = norm(query.trim());
    const matches = items.filter((item) => {
      if (tierFilter === 'top' && (item.isSolvent || item.position !== 'top')) return false;
      if (tierFilter === 'heart' && (item.isSolvent || item.position !== 'heart')) return false;
      if (tierFilter === 'base' && (item.isSolvent || item.position !== 'base')) return false;
      if (tierFilter === 'other' && !item.isSolvent && item.position != null) return false;
      if (familyFilter && item.familyKey !== familyFilter) return false;
      if (onlyStock && !(item.stock != null && item.stock > 0)) return false;
      if (!term) return true;
      return norm(`${item.name} ${item.familyLabel} ${item.odorDesc ?? ''} ${item.cas ?? ''}`).includes(term);
    });

    if (term) {
      return [...matches].sort((a, b) => {
        const na = norm(a.name);
        const nb = norm(b.name);
        const ra = na.startsWith(term) ? 0 : na.includes(term) ? 1 : 2;
        const rb = nb.startsWith(term) ? 0 : nb.includes(term) ? 1 : 2;
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });
    }

    return [...matches].sort((a, b) => {
      const ga = GROUP_ORDER.indexOf(groupOf(a));
      const gb = GROUP_ORDER.indexOf(groupOf(b));
      if (ga !== gb) return ga - gb;
      if (a.isIdeaMatch !== b.isIdeaMatch) return a.isIdeaMatch ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [items, tierFilter, familyFilter, onlyStock, query]);

  /* Op foto: dezelfde groepen als bij Grondstoffen. Wat geen foto heeft blijft eronder in de lijst staan. */
  const photoGroups = useMemo(
    () =>
      view === 'photos'
        ? SCENT_GROUPS.map((group) => ({
            key: group.key,
            label: nl ? group.nl : group.en,
            list: group.motifs.flatMap((motif) => filtered.filter((item) => item.photo === motif).map((item) => ({ item, motif }))),
          })).filter((group) => group.list.length)
        : [],
    [filtered, view, nl],
  );

  const grouped = useMemo(() => {
    if (view === 'photos') {
      const bare = filtered.filter((item) => !item.photo);
      return bare.length ? [{ key: 'bare' as const, label: kText(nl).kOrganNoPhoto, tone: 'text-muted', list: bare }] : [];
    }
    const showHeaders = tierFilter === 'all' && !query.trim() && !familyFilter;
    if (!showHeaders) return [{ key: 'flat' as const, label: '', tone: '', list: filtered }];
    const map = new Map<GroupKey, OrganItem[]>();
    for (const item of filtered) {
      const g = groupOf(item);
      const list = map.get(g);
      if (list) list.push(item);
      else map.set(g, [item]);
    }
    const meta: Record<GroupKey, { label: string; tone: string }> = {
      top: { label: nl ? 'Topnoten' : 'Top notes', tone: 'text-tier-top' },
      heart: { label: nl ? 'Hartnoten' : 'Heart notes', tone: 'text-tier-heart' },
      base: { label: nl ? 'Basisnoten' : 'Base notes', tone: 'text-tier-base' },
      unplaced: { label: nl ? 'Zonder positie' : 'No position', tone: 'text-muted' },
      solvent: { label: nl ? 'Oplosmiddel' : 'Solvent', tone: 'text-muted' },
    };
    return GROUP_ORDER.filter((g) => (map.get(g)?.length ?? 0) > 0).map((g) => ({
      key: g,
      label: meta[g].label,
      tone: meta[g].tone,
      list: map.get(g)!,
    }));
  }, [filtered, tierFilter, query, familyFilter, nl, view]);

  const strengthLabel = (level: number) => {
    const text = L[`strength${level}`] ?? `${level}/4`;
    return `${L.strength}: ${text}`;
  };

  const tierTabs: { key: OrganTierFilter; label: string; count: number }[] = [
    { key: 'all', label: nl ? 'Alle' : 'All', count: counts.all },
    { key: 'top', label: L.noteTop, count: counts.top },
    { key: 'heart', label: L.noteHeart, count: counts.heart },
    { key: 'base', label: L.noteBase, count: counts.base },
    ...(counts.other > 0 ? [{ key: 'other' as const, label: nl ? 'Rest' : 'Other', count: counts.other }] : []),
  ];

  const hasActiveFilter = Boolean(query.trim() || familyFilter || onlyStock || tierFilter !== 'all');

  const clearFilters = () => {
    setQuery('');
    setFamilyFilter('');
    setOnlyStock(false);
    onTierFilterChange('all');
  };

  const tierShortLabel = (item: OrganItem) => {
    if (item.isSolvent) return nl ? 'Oplosmiddel' : 'Solvent';
    if (item.position === 'top') return L.noteTop;
    if (item.position === 'heart') return L.noteHeart;
    if (item.position === 'base') return L.noteBase;
    return nl ? 'Geen positie' : 'No position';
  };

  return (
    <section
      aria-labelledby="lab-organ-title"
      className={cx(
        'card flex flex-col overflow-hidden rounded-card xl:sticky xl:top-5 xl:max-h-[calc(100dvh-2.5rem)]',
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 id="lab-organ-title" className="truncate text-base font-semibold text-ink">
            {nl ? 'Geurenorgel' : 'Scent organ'}
          </h2>
          <span className="font-mono text-2xs text-muted tabular-nums">
            {hasActiveFilter ? `${filtered.length}/${items.length}` : items.length}
          </span>
        </div>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title={nl ? 'Geurenorgel verbergen' : 'Hide scent organ'}
            aria-label={nl ? 'Geurenorgel verbergen' : 'Hide scent organ'}
            className="grid size-7 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
          >
            <PanelLeftClose className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="space-y-2 border-b border-line bg-fill/20 p-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={nl ? 'Zoek naam, geur of familie…' : 'Search name, scent or family…'}
            aria-label={nl ? 'Zoek grondstoffen op naam of geur' : 'Search materials by name or scent'}
            className="!h-8 !pr-7 !pl-8 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={nl ? 'Zoekterm wissen' : 'Clear search'}
              className="absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 place-items-center rounded text-muted hover:text-ink"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <Segmented
          label={kText(nl).kGalView}
          value={view}
          options={[
            { value: 'list', label: kText(nl).kOrganShowList },
            { value: 'photos', label: kText(nl).kOrganShowPhotos },
          ]}
          onChange={setView}
          touch
        />

        {/* Segmented pyramid filter */}
        <div
          className={cx(
            'grid gap-0.5 rounded-control bg-fill p-0.5',
            tierTabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4',
          )}
          role="group"
          aria-label={L.colPos}
        >
          {tierTabs.map((tab) => {
            const active = tierFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                title={`${tab.label} (${tab.count})`}
                onClick={() => onTierFilterChange(tab.key)}
                className={cx(
                  'rounded-sm px-1.5 py-1 text-2xs font-medium whitespace-nowrap transition-colors',
                  active ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Family select + optional stock filter */}
        {(familyOptions.length > 0 || hasAnyStock) && (
          <div className="flex items-center gap-1.5">
            {familyOptions.length > 0 && (
              <Select
                aria-label={L.mFamily}
                value={familyFilter}
                onChange={(e) => setFamilyFilter(e.target.value)}
                className="!h-7 min-w-0 flex-1 !px-2 text-xs"
              >
                <option value="">{nl ? 'Alle families' : 'All families'}</option>
                {familyOptions.map((fam) => (
                  <option key={fam.key} value={fam.key}>
                    {fam.label}
                  </option>
                ))}
              </Select>
            )}
            {hasAnyStock && (
              <button
                type="button"
                aria-pressed={onlyStock}
                onClick={() => setOnlyStock((v) => !v)}
                className={cx(
                  'h-7 shrink-0 rounded-control border px-2 text-2xs font-medium whitespace-nowrap transition-colors',
                  onlyStock
                    ? 'border-accent bg-tint text-accent-ink'
                    : 'border-line bg-solid text-muted hover:text-ink',
                )}
              >
                {nl ? 'Op voorraad' : 'In stock'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable catalog */}
      <div className="max-h-[340px] overflow-y-auto xl:max-h-none xl:min-h-0 xl:flex-1">
        {pairings && pairings.length > 0 && !hasActiveFilter && (
          <div className="border-b border-line bg-tint/20">
            <button
              type="button"
              onClick={() => setPairingsOpen((v) => !v)}
              aria-expanded={pairingsOpen}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-1.5 text-left text-2xs font-semibold text-accent-ink transition-colors hover:bg-tint/35"
            >
              <span>{nl ? 'Past bij je formule' : 'Pairs well with blend'}</span>
              <span className="inline-flex items-center gap-1 font-mono text-2xs font-normal tabular-nums">
                {pairings.length}
                {pairingsOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
              </span>
            </button>
            {pairingsOpen && (
              <ul className="m-0 list-none divide-y divide-line/60 border-t border-line/60 p-0">
                {pairings.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onAdd(p.id)}
                      className="group block w-full px-3.5 py-2 text-left transition-colors hover:bg-tint/35"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs font-medium text-ink">
                          {p.name}
                          {p.dilutionPct < 100 && (
                            <span className="ml-1 font-mono text-2xs font-normal text-muted tabular-nums">
                              {p.dilutionPct}%
                            </span>
                          )}
                        </span>
                        <span
                          className="grid size-5 shrink-0 place-items-center rounded-sm text-accent-ink transition-colors group-hover:bg-accent group-hover:text-on-accent"
                          aria-hidden="true"
                        >
                          <Plus className="size-3" />
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-2xs text-muted">
                        {p.position && (
                          <span className={cx('mr-1.5 font-medium', TIER_TEXT_CLS[p.position])}>
                            {p.position === 'top' ? L.noteTop : p.position === 'heart' ? L.noteHeart : L.noteBase}
                          </span>
                        )}
                        <span>{p.reason}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {photoGroups.map((group) => (
          <section key={group.key} aria-label={group.label} className="px-3.5 pt-3 pb-4">
            <h3 className="m-0 mb-2 text-sm font-semibold text-ink">{group.label}</h3>
            <div className="grid grid-cols-2 gap-3">
              {group.list.map(({ item, motif }) => (
                <ScentTile key={item.id} motif={motif} nl={nl} pressed={item.inFormula || undefined} onClick={() => (item.inFormula ? onFocusExisting(item.id) : onAdd(item.id))}>
                  <span className="line-clamp-2 text-xs text-muted">
                    {item.name}
                    {item.dilutionPct < 100 && ` ${item.dilutionPct}%`}
                  </span>
                </ScentTile>
              ))}
            </div>
          </section>
        ))}
        {filtered.length > 0 ? (
          grouped.map((group) => (
            <div key={group.key}>
              {group.label && (
                <div className="sticky top-0 z-10 flex items-center justify-between border-y border-line bg-solid/95 px-3.5 py-1 text-2xs font-semibold backdrop-blur-sm first:border-t-0">
                  <span className={group.tone}>{group.label}</span>
                  <span className="font-mono text-2xs font-normal text-muted tabular-nums">
                    {group.list.length}
                  </span>
                </div>
              )}
              <ul className="m-0 list-none divide-y divide-line/70 p-0">
                {group.list.map((item) => {
                  const showTierInline = !group.label;
                  const meta: string[] = [];
                  if (item.familyLabel) meta.push(item.familyLabel);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        title={item.roleHint ?? undefined}
                        onClick={() => (item.inFormula ? onFocusExisting(item.id) : onAdd(item.id))}
                        className={cx(
                          'group flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors',
                          item.inFormula ? 'bg-tint/35 hover:bg-tint/55' : 'hover:bg-fill/45',
                        )}
                      >
                        <ScentThumb photo={item.photo} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="min-w-0 truncate text-sm leading-snug font-medium text-ink">
                              {item.name}
                              {item.dilutionPct < 100 && (
                                <span className="ml-1 font-mono text-2xs font-normal text-muted tabular-nums">
                                  {item.dilutionPct}%
                                </span>
                              )}
                            </span>
                            {item.inFormula ? (
                              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-2xs font-medium text-accent-ink whitespace-nowrap tabular-nums">
                                <Check className="size-3" aria-hidden="true" />
                                {item.formulaGrams > 0 ? `${fmt(item.formulaGrams, decimals)}g` : ''}
                              </span>
                            ) : (
                              <span
                                className="grid size-5 shrink-0 place-items-center rounded-sm text-muted transition-colors group-hover:bg-accent group-hover:text-on-accent"
                                aria-hidden="true"
                              >
                                <Plus className="size-3.5" />
                              </span>
                            )}
                          </div>

                          {/* Metadata zonder scheidingstekens: ruimte scheidt positie, familie, sterkte, voorraad en idee. */}
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-2xs text-muted">
                            {showTierInline && (
                              <span
                                className={cx(
                                  'font-medium',
                                  !item.isSolvent && item.position ? TIER_TEXT_CLS[item.position] : 'text-muted',
                                )}
                              >
                                {tierShortLabel(item)}
                              </span>
                            )}
                            {meta.map((entry, idx) => (
                              <span key={entry} className="inline-flex items-center gap-1.5">
                                <span className="text-ink/75">{entry}</span>
                              </span>
                            ))}
                            {item.strength != null && item.strength >= 1 && item.strength <= 4 && (
                              <span className="inline-flex items-center gap-1.5">
                                <StrengthBars level={item.strength} title={strengthLabel(item.strength)} />
                              </span>
                            )}
                            {item.stock != null && (
                              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                                <span>{fmt(item.stock, item.stock >= 10 ? 1 : 2)}g</span>
                              </span>
                            )}
                            {item.isIdeaMatch && (
                              <span className="inline-flex items-center gap-1.5 font-medium text-accent-ink">
                                <span>{nl ? 'Uit idee' : 'From idea'}</span>
                              </span>
                            )}
                          </div>

                          {/* Odor description directly visible */}
                          {item.odorDesc && (
                            <p className="mt-1 mb-0 line-clamp-2 text-xs leading-snug text-muted">
                              {item.odorDesc}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        ) : (
          <div className="px-4 py-8 text-center">
            <p className="m-0 text-sm text-muted">
              {items.length === 0
                ? nl
                  ? 'Nog geen grondstoffen in je bibliotheek.'
                  : 'No materials in your library yet.'
                : nl
                  ? 'Geen grondstoffen gevonden met deze filter.'
                  : 'No materials match your filter.'}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2 text-xs font-medium text-accent-ink hover:underline"
              >
                {nl ? 'Filters wissen' : 'Clear filters'}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
