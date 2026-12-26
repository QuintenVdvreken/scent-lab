'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Search, X } from 'lucide-react';
import { useToast } from '@/components/common/useToast';
import StarterLoad from '@/components/materials/StarterLoad';
import { deleteMaterial, mergeMaterials, restoreMaterial } from '@/app/actions/formulas';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { scentPhoto } from '@/lib/materials/photos';
import ScentGallery from '@/components/materials/ScentGallery';
import MakeDilution from '@/components/materials/MakeDilution';
import { kText } from '@/lib/i18n/wp/k';
import { rememberView } from '@/lib/utils/viewCookie';
import { dilutionFor } from '@/lib/stock/dilutionFor';
import { tagCounts, type OwnFamily } from '@/lib/materials/tags';
import { SCENT_FAMILIES, scentKey, scentLabel } from '@/lib/materials/families';
import { hasIfraLimits } from '@/lib/materials/duplicates';
import { STARTER } from '@/lib/materials/starter';
import { ifraNotes, ifraPct, ifraSourceChip, ifraStatusCopy, ifraStatusFor, ifraStrings, type EffectiveIfra, type IfraStatus } from '@/lib/ifra/effectiveTypes';
import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import type { MaterialRow } from '@/lib/types/materials';
import { Button, Dialog, Empty, Input, Segmented, Select, cx, listCard, table, td, th } from '@/components/ui';

type SortKey = 'name' | 'strength' | 'price' | 'stock' | 'ifra';
type View = 'list' | 'photos';
type StatusFilter = 'all' | 'missing_ifra' | 'low_stock';

interface Initial {
  q: string;
  pos: string;
  fam: string;
  tag?: string;
  sort: SortKey;
  dir: 'asc' | 'desc';
  filter?: StatusFilter;
  view?: View;
}

const HIDE_MD = 'max-md:hidden';
/* Op een tablet staand past niet alles: prijs en familie wijken, naam, voorraad en IFRA blijven. */
const HIDE_LG = 'max-lg:hidden';
const HIDE_SM = 'max-sm:hidden';
/* Oude Nederlandse startnamen blijven vindbaar nadat de startset Engels werd. */
const STARTER_NL = new Map(STARTER.map((s) => [s.cas, s.nl]));
const menuLink = 'flex w-full items-center rounded-control px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-fill';

/** Compacte 4-balkjes indicator voor geursterkte: direct scanbaar zonder ruis. */
function StrengthBars({ level }: { level: number }) {
  return (
    <span className="inline-flex items-end gap-[2.5px]" aria-hidden="true">
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={cx('w-[3px] rounded-[1px]', n <= level ? 'bg-ink/75' : 'bg-line')}
          style={{ height: 4 + n * 2.5 }}
        />
      ))}
    </span>
  );
}

export default function MaterialsTable({
  rows,
  L,
  category,
  stock,
  initial,
  loadError,
  locale,
  tags = {},
  ownFamilies = [],
  solvent = 'ethanol',
}: {
  /** Je gewone oplosmiddel uit de instellingen. */
  solvent?: string;
  /** Tags per grondstof-id (leeg als de database nog geen tags kent). */
  tags?: Record<string, string[]>;
  ownFamilies?: OwnFamily[];
  rows: MaterialRow[];
  L: Record<string, string>;
  category: string;
  stock: Record<string, number>;
  initial: Initial;
  loadError?: boolean;
  locale: Locale;
}) {
  const nl = locale === 'nl';
  const k = kText(nl);
  const router = useRouter();
  const { flash, node } = useToast();

  const [q, setQ] = useState(initial.q);
  const [pos, setPos] = useState(initial.pos);
  const [fam, setFam] = useState(initial.fam);
  const [tag, setTag] = useState(initial.tag ?? '');
  const tagsOf = (row: MaterialRow) => tags[row.id] ?? [];
  const allTags = useMemo(() => tagCounts(Object.values(tags).map((list) => ({ tags: list }))).map((entry) => entry.tag), [tags]);
  const familyColor = useMemo(() => new Map(ownFamilies.map((family) => [family.key, family.color])), [ownFamilies]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initial.filter ?? 'all');
  const [view, setView] = useState<View>(initial.view ?? 'list');
  const [sort, setSort] = useState<SortKey>(initial.sort);
  const [dir, setDir] = useState(initial.dir);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  /* Welke grondstof je verdunt; ze blijft staan terwijl het paneel dichtschuift. */
  const [dilute, setDilute] = useState<MaterialRow | null>(null);
  const [diluteOpen, setDiluteOpen] = useState(false);

  // Handmatig samenvoegen via overflow-menu (ook als spelling verschilt en CAS nog ontbreekt)
  const [mergeSource, setMergeSource] = useState<MaterialRow | null>(null);
  const [mergeQuery, setMergeQuery] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeBusy, setMergeBusy] = useState(false);

  // Portaled rij-actiemenu: voorkomt clipping door tabel-overflow en houdt hooguit één menu open
  const [menuRowId, setMenuRowId] = useState<string | null>(null);
  const [menuBox, setMenuBox] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const visible = useMemo(() => rows.filter((row) => !hidden.has(row.id)), [rows, hidden]);

  const ownPrice = (row: MaterialRow) => (row.price != null && row.pack_g ? row.price / row.pack_g : null);
  const pricePerGram = (row: MaterialRow): number | null => {
    const own = ownPrice(row);
    if (own != null) return own;
    const parent = row.parent_id ? byId.get(row.parent_id) : undefined;
    const parentPrice = parent ? ownPrice(parent) : null;
    return parentPrice != null ? (parentPrice * row.dilution_pct) / 100 : null;
  };

  const A = ifraStrings(locale);
  const fmtA = makeFormat(locale);
  /** IFRA in referentiemodus (geen formule, dus geen werkelijk %): status, tekst en bron uit de gedeelde helpers. */
  const ifraMeta = (row: MaterialRow) => {
    const parent = row.parent_id ? byId.get(row.parent_id) : undefined;
    /* Zonder `eff_ifra` (oude data): het oude gedrag als niet-gecontroleerd of eigen waarde. */
    const eff: EffectiveIfra = row.eff_ifra ?? {
      basis: hasIfraLimits(row.ifra ?? parent?.ifra ?? null) ? 'yours' : 'not_verified',
      limits: row.ifra ?? parent?.ifra ?? null,
      indicative: (row.ifra_amendment ?? parent?.ifra_amendment) === '51-annex',
      prohibited: false, specification: false, matchedName: null, matchedCas: row.cas, fcfHint: false, constituents: [], reason: null,
    };
    const { status, limitPct } = ifraStatusFor(eff, category, null);
    const copy = ifraStatusCopy({ status, limitPct, actualPct: null, indicative: eff.indicative, prohibited: eff.prohibited, reason: eff.reason }, category, fmtA, locale);
    const source = ifraSourceChip(eff, locale);
    const title = [copy.label, copy.detail, source, ...ifraNotes(eff, locale)].filter(Boolean).join(' · ');
    const isUnknown = eff.basis === 'not_verified' || status === 'unknown';
    return { eff, status: status as IfraStatus, limit: limitPct, isAnnex: eff.indicative, isUnknown, title, copy };
  };

  const isLowStock = (row: MaterialRow) => {
    const qty = stock[row.id];
    return qty != null && row.low_stock_g != null && qty <= Number(row.low_stock_g);
  };

  /* Een verdunning erft de geurfamilie van het moedermateriaal, net als positie en sterkte. */
  const familyOf = (row: MaterialRow) =>
    scentKey(row.family) || scentKey(row.parent_id ? byId.get(row.parent_id)?.family : '');

  const familyOptions = useMemo(() => {
    const extra = new Set<string>();
    for (const row of rows) {
      const key = familyOf(row);
      if (key && !SCENT_FAMILIES.some((family) => family.key === key)) extra.add(key);
    }
    for (const family of ownFamilies) extra.add(family.key);
    const ownLabel = new Map(ownFamilies.map((family) => [family.key, family.label]));
    return [
      ...SCENT_FAMILIES.map((family) => ({ key: family.key, label: nl ? family.nl : family.en })),
      ...[...extra].sort().map((key) => ({ key, label: ownLabel.get(key) ?? scentLabel(key, locale) })),
    ];
  }, [rows, locale, nl, byId]); // eslint-disable-line react-hooks/exhaustive-deps

  const familyLabel = (key: string) => familyOptions.find((family) => family.key === key)?.label ?? key;

  const counts = useMemo(() => {
    let missingIfra = 0;
    let lowStock = 0;
    for (const row of visible) {
      if (ifraMeta(row).isUnknown) missingIfra += 1;
      if (isLowStock(row)) lowStock += 1;
    }
    return { total: visible.length, missingIfra, lowStock };
  }, [visible, byId, stock, category]); // eslint-disable-line react-hooks/exhaustive-deps

  /* `unsearched`: dezelfde filters zonder het zoekwoord, zodat "flowers" in het foto-overzicht de hele groep vindt. */
  const { shown, unsearched } = useMemo(() => {
    const term = q.trim().toLowerCase();
    const matches = (row: MaterialRow) =>
      `${row.name} ${STARTER_NL.get(row.cas ?? '') ?? ''} ${row.cas ?? ''} ${row.inci ?? ''} ${row.odor_desc ?? ''} ${row.supplier_name ?? ''} ${scentLabel(
        row.family ?? (row.parent_id ? byId.get(row.parent_id)?.family : ''),
        locale,
      )} ${tagsOf(row).join(' ')}`
        .toLowerCase()
        .includes(term);

    const loose = visible.filter((row) => {
      const rowPos = row.note_position ?? (row.parent_id ? byId.get(row.parent_id)?.note_position : null) ?? '';
      if (pos && rowPos !== pos) return false;
      if (fam && familyOf(row) !== fam) return false;
      if (tag && !tagsOf(row).some((t) => t.toLowerCase() === tag.toLowerCase())) return false;
      if (statusFilter === 'missing_ifra' && !ifraMeta(row).isUnknown) return false;
      if (statusFilter === 'low_stock' && !isLowStock(row)) return false;
      return true;
    });

    const value = (row: MaterialRow): string | number => {
      if (sort === 'name') return row.name.toLowerCase();
      if (sort === 'strength') {
        const s = row.strength ?? (row.parent_id ? byId.get(row.parent_id)?.strength : null);
        return s ?? -1;
      }
      if (sort === 'price') return pricePerGram(row) ?? -1;
      if (sort === 'stock') return stock[row.id] ?? -1;
      const meta = ifraMeta(row);
      if (meta.limit != null) return meta.limit;
      if (meta.status === 'spec') return 100.5;
      if (meta.status === 'none') return 101;
      return -1;
    };

    const sorted = [...loose].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va === vb) return a.name.localeCompare(b.name);
      return (va < vb ? -1 : 1) * (dir === 'asc' ? 1 : -1);
    });
    return { shown: term ? sorted.filter(matches) : sorted, unsearched: sorted };
  }, [visible, q, pos, fam, tag, tags, statusFilter, sort, dir, locale, byId, stock, category]); // eslint-disable-line react-hooks/exhaustive-deps

  const syncUrl = (next: {
    q?: string;
    pos?: string;
    fam?: string;
    tag?: string;
    filter?: StatusFilter;
    sort?: SortKey;
    dir?: 'asc' | 'desc';
    view?: View;
  }) => {
    const params = new URLSearchParams();
    const value = { q, pos, fam, tag, filter: statusFilter, sort, dir, view, ...next };
    if (value.q) params.set('q', value.q);
    if (value.pos) params.set('pos', value.pos);
    if (value.fam) params.set('fam', value.fam);
    if (value.tag) params.set('tag', value.tag);
    if (value.filter !== 'all') params.set('filter', value.filter);
    if (value.sort !== 'name') params.set('sort', value.sort);
    if (value.dir !== 'asc') params.set('dir', value.dir);
    if (value.view !== 'list') params.set('view', value.view);
    window.history.replaceState(null, '', params.size ? `?${params}` : window.location.pathname);
  };

  const switchView = (next: View) => {
    setView(next);
    rememberView('materials-view', next);
    syncUrl({ view: next });
  };

  const toggleSort = (key: SortKey) => {
    const nextDir = sort === key && dir === 'asc' ? 'desc' : 'asc';
    setSort(key);
    setDir(nextDir);
    syncUrl({ sort: key, dir: nextDir });
  };
  const ariaSort = (key: SortKey) =>
    (sort === key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none') as 'ascending' | 'descending' | 'none';
  const arrow = (key: SortKey) => (sort === key ? (dir === 'asc' ? ' ▲' : ' ▼') : '');
  const sortLabel = (key: SortKey) =>
    key === 'name'
      ? L.colName
      : key === 'strength'
        ? L.colStrength
        : key === 'price'
          ? L.colPriceG
          : key === 'stock'
            ? L.colStock
            : `${L.colIfra} ${category}`;

  const wipeFilters = () => {
    setQ('');
    setPos('');
    setFam('');
    setTag('');
    setStatusFilter('all');
    syncUrl({ q: '', pos: '', fam: '', tag: '', filter: 'all' });
  };

  const menuRow = useMemo(
    () => (menuRowId ? shown.find((r) => r.id === menuRowId) ?? null : null),
    [menuRowId, shown],
  );

  /* Only called from the effect below while a menu is open, so menuRowId is set. */
  const placeMenu = useCallback(() => {
    const btn = menuBtnRefs.current[menuRowId!];
    const rect = btn?.getBoundingClientRect();
    if (!rect) return;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    if (rect.bottom < 0 || rect.top > vh) {
      setMenuRowId(null);
      return;
    }
    const right = Math.max(8, Math.min(vw - rect.right, vw - 244));
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
    setMenuBox({
      right,
      ...(openUp ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  }, [menuRowId]);

  useEffect(() => {
    if (!menuRowId) {
      setMenuBox(null);
      return;
    }
    placeMenu();
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const btn = menuBtnRefs.current[menuRowId];
      if (!menuRef.current?.contains(target) && !btn?.contains(target)) {
        setMenuRowId(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuRowId(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', placeMenu, true);
    window.addEventListener('resize', placeMenu);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', placeMenu, true);
      window.removeEventListener('resize', placeMenu);
    };
  }, [menuRowId, placeMenu]);

  const unhide = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  const remove = async (row: MaterialRow) => {
    setMenuRowId(null);
    setHidden((current) => new Set(current).add(row.id));
    const result = await deleteMaterial(row.id);
    if (!result.ok) {
      unhide(row.id);
      return flash(result.inUse ? L.inUse.replace('{name}', row.name) : L.errSave);
    }
    flash(L.deleted.replace('{name}', row.name), {
      label: L.undoAction,
      run: async () => {
        await restoreMaterial(row);
        unhide(row.id);
      },
    });
  };

  const mergeCandidates = useMemo(() => {
    if (!mergeSource) return [];
    const term = mergeQuery.trim().toLowerCase();
    return visible
      .filter((r) => r.id !== mergeSource.id && r.parent_id !== mergeSource.id && !r.parent_id)
      .filter((r) => !term || `${r.name} ${r.cas ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => {
        const sameCasA = mergeSource.cas && a.cas?.trim() === mergeSource.cas.trim() ? 0 : 1;
        const sameCasB = mergeSource.cas && b.cas?.trim() === mergeSource.cas.trim() ? 0 : 1;
        if (sameCasA !== sameCasB) return sameCasA - sameCasB;
        return a.name.localeCompare(b.name);
      });
  }, [mergeSource, mergeQuery, visible]);

  /* The merge button only shows inside the open dialog and is disabled until a target is picked.
     Candidates come from the visible rows, so the target is always in byId. */
  const confirmManualMerge = async () => {
    const source = mergeSource!;
    const target = byId.get(mergeTargetId)!;
    setMergeBusy(true);
    const res = await mergeMaterials(mergeTargetId, source.id);
    setMergeBusy(false);
    if (!res.ok) {
      flash(
        res.error === 'material_documents_rls'
          ? nl
            ? 'Voer eerst migratie 0009 uit in Supabase om gekoppelde PDF-documenten mee te verplaatsen.'
            : 'Apply migration 0009 in Supabase first to transfer linked PDF documents.'
          : nl
            ? 'Samenvoegen mislukt. Er is niets verwijderd.'
            : 'Merge failed. Nothing was deleted.',
      );
      return;
    }
    const droppedName = source.name;
    setHidden((cur) => new Set(cur).add(source.id));
    setMergeSource(null);
    setMergeTargetId('');
    setMergeQuery('');
    flash(
      nl
        ? `${droppedName} samengevoegd met ${target.name}.`
        : `Merged ${droppedName} into ${target.name}.`,
    );
    router.refresh();
  };

  const formatGrams = (g: number) => fmtA.g(g, { dp: 3 });

  const filtered = Boolean(q.trim() || pos || fam || tag || statusFilter !== 'all');

  if (loadError) {
    return (
      <Empty role="alert">
        <p>{L.matLoadError}</p>
        <Button className="mt-3" onClick={() => window.location.reload()}>
          {L.matReload}
        </Button>
      </Empty>
    );
  }

  if (!visible.length) {
    return (
      <Empty>
        <p>{L.matEmpty}</p>
        {!rows.length && <StarterLoad L={L} count={STARTER.length} />}
      </Empty>
    );
  }

  return (
    <>
      {/* Werkbalk: zoeken, snelfilter-tabs en compacte dropdowns */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 max-lg:basis-full">
          <div className="relative min-w-[220px] flex-1 max-w-[340px] max-sm:max-w-none">
            <label className="sr-only" htmlFor="mq">
              {L.matSearch}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <Input
              id="mq"
              type="text"
              placeholder={L.matSearch}
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                syncUrl({ q: event.target.value });
              }}
              className="pr-7 pl-8 text-sm"
            />
            {q && (
              <button
                type="button"
                aria-label={L.matReset}
                onClick={() => {
                  setQ('');
                  syncUrl({ q: '' });
                }}
                className="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-control text-muted hover:text-ink"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="min-w-[132px]">
            <label className="sr-only" htmlFor="mp">
              {L.mPos}
            </label>
            <Select
              id="mp"
              value={pos}
              onChange={(event) => {
                setPos(event.target.value);
                syncUrl({ pos: event.target.value });
              }}
              className="text-sm"
            >
              <option value="">{L.allPositions}</option>
              <option value="top">{L.noteTop}</option>
              <option value="heart">{L.noteHeart}</option>
              <option value="base">{L.noteBase}</option>
            </Select>
          </div>

          <div className="min-w-[146px]">
            <label className="sr-only" htmlFor="mf">
              {L.colFamily}
            </label>
            <Select
              id="mf"
              value={fam}
              onChange={(event) => {
                setFam(event.target.value);
                syncUrl({ fam: event.target.value });
              }}
              className="text-sm"
            >
              <option value="">{L.matAllFamilies}</option>
              {familyOptions.map((family) => (
                <option key={family.key} value={family.key}>
                  {family.label}
                </option>
              ))}
            </Select>
          </div>
          {allTags.length > 0 && (
            <div className="min-w-[130px]">
              <label className="sr-only" htmlFor="mt">
                Tags
              </label>
              <Select
                id="mt"
                value={tag}
                onChange={(event) => {
                  setTag(event.target.value);
                  syncUrl({ tag: event.target.value });
                }}
                className="text-sm"
              >
                <option value="">{nl ? 'Alle tags' : 'All tags'}</option>
                {allTags.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        <Segmented
          label={k.kGalView}
          value={view}
          options={[
            { value: 'list', label: k.kGalList },
            { value: 'photos', label: k.kGalPhotos },
          ]}
          onChange={switchView}
          touch
        />

        {(counts.missingIfra > 0 || counts.lowStock > 0) && (
          <div
            role="group"
            aria-label={nl ? 'Statusfilter' : 'Status filter'}
            className="inline-flex items-center gap-0.5 rounded-control bg-fill p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                syncUrl({ filter: 'all' });
              }}
              className={cx(
                'h-[28px] cursor-pointer rounded-sm px-2.5 font-medium whitespace-nowrap transition-colors duration-150',
                statusFilter === 'all' ? 'bg-solid text-ink shadow-xs' : 'text-muted hover:text-ink',
              )}
            >
              {nl ? 'Alle' : 'All'}{' '}
              <span className="font-mono text-2xs opacity-70 tabular-nums">{counts.total}</span>
            </button>
            {counts.missingIfra > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('missing_ifra');
                  syncUrl({ filter: 'missing_ifra' });
                }}
                className={cx(
                  'h-[28px] cursor-pointer rounded-sm px-2.5 font-medium whitespace-nowrap transition-colors duration-150',
                  statusFilter === 'missing_ifra' ? 'bg-solid text-ink shadow-xs' : 'text-muted hover:text-ink',
                )}
              >
                {A.aFilterNotVerified}{' '}
                <span className="font-mono text-2xs opacity-70 tabular-nums">{counts.missingIfra}</span>
              </button>
            )}
            {counts.lowStock > 0 && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('low_stock');
                  syncUrl({ filter: 'low_stock' });
                }}
                className={cx(
                  'h-[28px] cursor-pointer rounded-sm px-2.5 font-medium whitespace-nowrap transition-colors duration-150',
                  statusFilter === 'low_stock' ? 'bg-solid text-danger shadow-xs' : 'text-muted hover:text-ink',
                )}
              >
                {nl ? 'Laag' : 'Low stock'}{' '}
                <span className="font-mono text-2xs opacity-70 tabular-nums">{counts.lowStock}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Rustige telling + een-klik reset */}
      {filtered && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted" aria-live="polite">
          <span>
            {L.matCount.replace('{n}', String(shown.length)).replace('{total}', String(visible.length))}
          </span>
          <button
            type="button"
            onClick={wipeFilters}
            className="inline-flex min-h-6 cursor-pointer items-center font-medium text-accent-ink hover:underline"
          >
            {L.matReset}
          </button>
        </div>
      )}

      {view === 'photos' ? (
        <ScentGallery
          rows={visible}
          shown={shown}
          unsearched={unsearched}
          term={q.trim().toLowerCase()}
          pos={pos}
          fam={fam}
          ownOnly={Boolean(tag) || statusFilter !== 'all'}
          onList={() => switchView('list')}
          stock={stock}
          tierLabels={{ top: L.noteTop, heart: L.noteHeart, base: L.noteBase }}
          nl={nl}
        />
      ) : shown.length ? (
        <div className={cx(listCard, 'relative overflow-x-auto')}>
          <table className={table}>
            <caption className="sr-only">
              {L.matTitle}. {L.sortedBy.replace('{col}', sortLabel(sort))} {L[dir]}
            </caption>
            <thead className="bg-fill/40">
              <tr>
                <th scope="col" aria-sort={ariaSort('name')} className={cx(th, 'py-2.5')}>
                  <button type="button" className="inline-flex min-h-6 cursor-pointer items-center hover:text-ink" onClick={() => toggleSort('name')}>
                    {L.colName}{arrow('name')}
                  </button>
                </th>
                <th scope="col" className={cx(th, HIDE_MD, 'py-2.5')}>{L.colPos}</th>
                <th scope="col" className={cx(th, HIDE_LG, 'py-2.5')}>{L.colFamily}</th>
                <th scope="col" aria-sort={ariaSort('strength')} className={cx(th, HIDE_SM, 'py-2.5')}>
                  <button type="button" className="inline-flex min-h-6 cursor-pointer items-center hover:text-ink" onClick={() => toggleSort('strength')}>
                    {L.colStrength}{arrow('strength')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('price')} className={cx(th, HIDE_LG, 'py-2.5 text-right')}>
                  <button type="button" className="inline-flex min-h-6 cursor-pointer items-center hover:text-ink" onClick={() => toggleSort('price')}>
                    {L.colPriceG}{arrow('price')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('stock')} className={cx(th, HIDE_SM, 'py-2.5 text-right')}>
                  <button type="button" className="inline-flex min-h-6 cursor-pointer items-center hover:text-ink" onClick={() => toggleSort('stock')}>
                    {L.colStock}{arrow('stock')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('ifra')} className={cx(th, HIDE_MD, 'py-2.5 text-right')}>
                  <button type="button" className="inline-flex min-h-6 cursor-pointer items-center hover:text-ink" onClick={() => toggleSort('ifra')}>
                    {L.colIfra} {category}{arrow('ifra')}
                  </button>
                </th>
                <th scope="col" className={cx(th, 'w-[1%] py-2.5 text-right')}>
                  <span className="sr-only">{L.moreActions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row, rowIndex) => {
                const parent = row.parent_id ? byId.get(row.parent_id) : undefined;
                const ifra = ifraMeta(row);
                const perGram = pricePerGram(row);
                const family = familyOf(row);
                const position = row.note_position ?? parent?.note_position;
                const strength = row.strength ?? parent?.strength;
                const qty = stock[row.id];
                const low = isLowStock(row);
                const isLast = rowIndex === shown.length - 1;
                const cell = cx(td, 'py-2.5 text-sm', isLast && 'border-b-0');

                return (
                  <tr key={row.id} className="group transition-colors duration-150 hover:bg-fill/45">
                    <td className={cell}>
                      <div className="flex items-center gap-3">
                        <ScentThumb photo={scentPhoto(row, parent)} />
                        <div className="min-w-0">
                          <Link
                            href={`/app/materials/edit/${row.id}`}
                            className="font-semibold text-ink transition-colors hover:text-accent-ink hover:no-underline"
                          >
                            {row.name}
                          </Link>
                          {(row.cas || (row.parent_id && parent) || row.supplier_name) && (
                            <small className="mt-0.5 block truncate text-xs text-muted">
                              {[
                                row.cas ? <span key="cas" className="font-mono text-2xs tabular-nums">{row.cas}</span> : null,
                                row.parent_id && parent ? L.dilutionOf.replace('{name}', parent.name) : null,
                                !row.parent_id && row.supplier_name ? row.supplier_name : null,
                              ]
                                .filter(Boolean)
                                .reduce<React.ReactNode[]>((acc, part, idx) => (idx ? [...acc, ', ', part] : [part]), [])}
                            </small>
                          )}
                          {tagsOf(row).length > 0 && (
                            <span className="mt-1 flex flex-wrap gap-1">
                              {tagsOf(row).map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => {
                                    const next = tag.toLowerCase() === t.toLowerCase() ? '' : t;
                                    setTag(next);
                                    syncUrl({ tag: next });
                                  }}
                                  className={cx(
                                    'inline-flex min-h-6 items-center rounded-full px-2 text-2xs transition-colors',
                                    tag.toLowerCase() === t.toLowerCase() ? 'bg-accent text-on-accent' : 'bg-fill text-muted hover:text-ink',
                                  )}
                                >
                                  {t}
                                </button>
                              ))}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className={cx(cell, HIDE_MD, 'whitespace-nowrap text-ink/90')}>
                      {position ? (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cx('h-3 w-1 rounded-full', position === 'top' ? 'bg-tier-top' : position === 'heart' ? 'bg-tier-heart' : 'bg-tier-base')}
                          />
                          {L[position === 'top' ? 'noteTop' : position === 'heart' ? 'noteHeart' : 'noteBase']}
                        </span>
                      ) : (
                        <span className="text-muted/60">–</span>
                      )}
                    </td>

                    <td className={cx(cell, HIDE_LG, 'whitespace-nowrap text-muted')}>
                      {family ? (
                        <span className="inline-flex items-center gap-1.5">
                          {familyColor.get(family) && <span className="size-2 rounded-full" style={{ background: familyColor.get(family) }} aria-hidden="true" />}
                          {familyLabel(family)}
                        </span>
                      ) : (
                        <span className="text-muted/60">–</span>
                      )}
                    </td>

                    <td className={cx(cell, HIDE_SM, 'whitespace-nowrap')}>
                      {strength ? (
                        <span className="inline-flex items-center gap-2" title={L[`strength${strength}`]}>
                          <StrengthBars level={strength} />
                          <span className="text-xs text-muted max-lg:hidden">{L[`strength${strength}`]}</span>
                        </span>
                      ) : (
                        <span className="text-muted/60">–</span>
                      )}
                    </td>

                    <td className={cx(cell, HIDE_LG, 'text-right font-mono text-xs whitespace-nowrap tabular-nums')}>
                      {perGram != null ? (
                        <span className="text-ink">{fmtA.num(perGram, 3)}</span>
                      ) : (
                        <span className="font-sans text-muted/60">–</span>
                      )}
                    </td>

                    <td className={cx(cell, HIDE_SM, 'text-right whitespace-nowrap')}>
                      <Link
                        href={`/app/materials/edit/${row.id}#stock`}
                        className={cx(
                          'inline-flex items-baseline justify-end gap-1.5 text-xs hover:underline',
                          qty == null ? 'text-muted/70' : low ? 'font-medium text-danger' : 'text-ink',
                        )}
                      >
                        {qty == null ? (
                          <span>–</span>
                        ) : (
                          <>
                            <span className="font-mono tabular-nums">{formatGrams(qty)}</span>
                            {low && <span className="text-2xs">{nl ? 'laag' : 'low'}</span>}
                          </>
                        )}
                      </Link>
                    </td>

                    <td className={cx(cell, HIDE_MD, 'text-right whitespace-nowrap')}>
                      {ifra.status === 'over' ? (
                        <span className="text-xs font-medium text-danger" title={ifra.title}>
                          {A.aColProhibited}
                        </span>
                      ) : ifra.limit != null ? (
                        <span
                          className={cx('font-mono text-xs tabular-nums', ifra.isAnnex ? 'text-muted' : 'font-medium text-ink')}
                          title={ifra.title}
                        >
                          {ifra.limit >= 100 ? <span className="font-sans">{A.aIfraNoLimit}</span> : `${ifra.isAnnex ? '~' : ''}${ifraPct(fmtA, ifra.limit)}`}
                        </span>
                      ) : ifra.status === 'spec' ? (
                        <span className="text-xs text-ink" title={ifra.title}>
                          {A.aColSpec}
                        </span>
                      ) : ifra.status === 'none' ? (
                        <span className="text-xs text-muted" title={ifra.title}>
                          {A.aColNone}
                        </span>
                      ) : (
                        <Link
                          href={`/app/materials/edit/${row.id}#m-ifra`}
                          className="inline-flex min-h-6 items-center text-xs font-medium text-warn-ink hover:underline"
                          title={ifra.title}
                        >
                          {A.aIfraUnknown}
                        </Link>
                      )}
                    </td>

                    <td className={cx(cell, 'text-right whitespace-nowrap')}>
                      <button
                        ref={(el) => {
                          if (el) menuBtnRefs.current[row.id] = el;
                          else delete menuBtnRefs.current[row.id];
                        }}
                        type="button"
                        aria-expanded={menuRowId === row.id}
                        aria-haspopup="menu"
                        aria-label={`${L.moreActions}: ${row.name}`}
                        onClick={() => setMenuRowId((cur) => (cur === row.id ? null : row.id))}
                        className={cx(
                          'ml-1 inline-flex size-7 cursor-pointer items-center justify-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink',
                          menuRowId === row.id && 'bg-fill text-ink',
                        )}
                      >
                        <MoreHorizontal className="size-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          <p>
            {L.matNoResults.replace(
              '{q}',
              q.trim() ||
                (fam
                  ? familyLabel(fam)
                  : pos
                    ? L[pos === 'top' ? 'noteTop' : pos === 'heart' ? 'noteHeart' : 'noteBase']
                    : tag
                      ? tag
                      : statusFilter === 'missing_ifra'
                      ? A.aFilterNotVerified.toLowerCase()
                      : nl
                        ? 'lage voorraad'
                        : 'low stock'),
            )}
          </p>
          <Button className="mt-3" onClick={wipeFilters}>
            {L.matReset}
          </Button>
        </Empty>
      )}

      {/* Dialoog om handmatig twee grondstoffen samen te voegen */}
      <Dialog
        open={Boolean(mergeSource)}
        onClose={() => {
          if (!mergeBusy) {
            setMergeSource(null);
            setMergeTargetId('');
          }
        }}
        title={nl ? 'Grondstof samenvoegen' : 'Merge material'}
      >
        {mergeSource && (
          <div className="space-y-3.5 text-sm">
            <p className="m-0 text-muted">
              {nl
                ? `Kies de grondstof waarin “${mergeSource.name}” moet opgaan. Voorraadloten, formules, batches en ontbrekende velden (inclusief IFRA en allergenen) gaan mee over; daarna wordt “${mergeSource.name}” verwijderd.`
                : `Pick the material to keep. Stock lots, formulas, batches, and missing fields (including IFRA and allergens) from “${mergeSource.name}” will move over before it is removed.`}
            </p>
            <Input
              type="text"
              placeholder={nl ? 'Zoek op naam of CAS…' : 'Search by name or CAS…'}
              value={mergeQuery}
              onChange={(e) => setMergeQuery(e.target.value)}
            />
            <div className="max-h-[240px] divide-y divide-line overflow-y-auto rounded-control border border-line">
              {mergeCandidates.length ? (
                mergeCandidates.map((cand) => {
                  const selected = mergeTargetId === cand.id;
                  const meta = ifraMeta(cand);
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => setMergeTargetId(cand.id)}
                      className={cx(
                        'flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors',
                        selected ? 'bg-tint text-accent-ink' : 'hover:bg-fill/60',
                      )}
                    >
                      <div className="min-w-0">
                        <span className="block truncate font-medium text-ink">{cand.name}</span>
                        <span className="block truncate font-mono text-2xs text-muted tabular-nums">
                          {[
                            cand.cas,
                            stock[cand.id] != null ? formatGrams(stock[cand.id]) : null,
                            meta.isUnknown
                              ? null
                              : meta.limit != null && meta.status !== 'over'
                                ? `IFRA ${category}: ${meta.isAnnex ? '~' : ''}${meta.limit >= 100 ? A.aIfraNoLimit : ifraPct(fmtA, meta.limit)}`
                                : meta.copy.label,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                      {selected && (
                        <span className="shrink-0 text-2xs font-semibold text-accent-ink">
                          {nl ? 'Bewaren' : 'Keep'}
                        </span>
                      )}
                    </button>
                  );
                })
              ) : (
                <p className="m-0 px-3 py-4 text-center text-xs text-muted">
                  {nl ? 'Geen andere grondstoffen gevonden.' : 'No other materials found.'}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="quiet" size="sm" disabled={mergeBusy} onClick={() => setMergeSource(null)}>
                {L.cancel}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!mergeTargetId || mergeBusy}
                aria-busy={mergeBusy}
                onClick={confirmManualMerge}
              >
                {nl ? 'Samenvoegen' : 'Merge'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {dilute && <MakeDilution key={dilute.id} open={diluteOpen} onClose={() => setDiluteOpen(false)} {...dilutionFor(dilute, rows, stock, solvent)} start={{ pct: 10 }} nl={nl} />}

      {menuRow &&
        menuBox &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`${L.moreActions}: ${menuRow.name}`}
            className="card popover z-[75] grid min-w-[228px] max-w-[calc(100vw-16px)] gap-2.5 rounded-card p-3 text-left shadow-lift"
            style={{
              position: 'fixed',
              right: menuBox.right,
              ...(menuBox.top !== undefined ? { top: menuBox.top } : {}),
              ...(menuBox.bottom !== undefined ? { bottom: menuBox.bottom } : {}),
            }}
          >
            <Link role="menuitem" href={`/app/materials/edit/${menuRow.id}`} className={cx(menuLink, 'text-ink hover:no-underline')}>
              {L.edit}
            </Link>
            {!menuRow.parent_id && !menuRow.is_solvent && (
              <button
                type="button"
                role="menuitem"
                className={cx(menuLink, 'text-ink')}
                onClick={() => {
                  setMenuRowId(null);
                  setDilute(menuRow);
                  setDiluteOpen(true);
                }}
              >
                {kText(nl).kDilAction}
              </button>
            )}
            {!menuRow.parent_id && visible.length > 1 && (
              <button
                type="button"
                role="menuitem"
                className={cx(menuLink, 'text-ink')}
                onClick={() => {
                  setMenuRowId(null);
                  setMergeSource(menuRow);
                  setMergeQuery('');
                  setMergeTargetId('');
                }}
              >
                {nl ? 'Samenvoegen met…' : 'Merge into…'}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className={cx(menuLink, 'text-danger')}
              onClick={() => remove(menuRow)}
            >
              {L.del}
            </button>
          </div>,
          document.body,
        )}

      {node}
    </>
  );
}
