'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Tier } from '@/lib/types/materials';
import { Input, cx } from '@/components/ui';

export interface PickerOption {
  id: string;
  name: string;
  dilutionPct: number;
  odor?: string | null;
  family?: string | null;
  position?: Tier | null;
  isSolvent?: boolean;
  cas?: string | null;
  strength?: number | null;
  stockLabel?: string | null;
}

type TierFilter = 'all' | Tier;

interface MaterialPickerProps {
  id?: string;
  value: string;
  options: PickerOption[];
  onChange: (id: string) => void;
  placeholder: string;
  empty: string;
  nameLabel?: string;
  scentLabel?: string;
  tierLabels?: {
    all: string;
    top: string;
    heart: string;
    base: string;
    solvent?: string;
    added?: string;
  };
  inFormulaIds?: Set<string>;
  autoFocus?: boolean;
  onCancel?: () => void;
}

const norm = (v: string | null | undefined) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const TIER_CLS: Record<Tier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};

const TIER_ORDER: Record<string, number> = { top: 0, heart: 1, base: 2 };

/** Meet de echte hoogte van de zwevende Lumen-balk (incl. margin tot onderkant viewport). */
function measureBottomDock(): number {
  if (typeof document === 'undefined') return 120;
  const el = document.querySelector<HTMLElement>('[data-lumen-dock="float"]');
  if (!el) return 96;
  const r = el.getBoundingClientRect();
  // Hoeveel de balk de onderkant van het scherm bezet (bottom margin inbegrepen)
  const occupied = Math.max(0, window.innerHeight - r.top);
  // Extra ademruimte zodat de dropdown nooit tegen de glass edge plakt
  return Math.min(window.innerHeight * 0.72, occupied + 12);
}

export default function MaterialPicker({
  id,
  value,
  options,
  onChange,
  placeholder,
  empty,
  tierLabels,
  inFormulaIds,
  autoFocus,
  onCancel,
}: MaterialPickerProps) {
  const selected = options.find((option) => option.id === value);
  const [open, setOpen] = useState(Boolean(autoFocus));
  const [query, setQuery] = useState('');
  const [tier, setTier] = useState<TierFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [box, setBox] = useState<{
    left: number;
    width: number;
    maxWidth: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
    openUp: boolean;
  } | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popover = useRef<HTMLDivElement>(null);

  const labels = {
    all: tierLabels?.all ?? 'Alle',
    top: tierLabels?.top ?? 'Top',
    heart: tierLabels?.heart ?? 'Hart',
    base: tierLabels?.base ?? 'Basis',
    solvent: tierLabels?.solvent ?? 'Oplosmiddel',
    added: tierLabels?.added ?? 'In formule',
  };

  /* Menu via portal op body: geen clipping, binnen viewport, en altijd vrij van de Lumen-balk. */
  const place = () => {
    const rect = field.current?.getBoundingClientRect();
    if (!rect) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(420, vw - 16);
    const width = Math.min(Math.max(rect.width, 310), maxWidth);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const gap = 6;
    const aiDock = measureBottomDock();
    const spaceBelow = vh - rect.bottom - gap - aiDock;
    const spaceAbove = rect.top - 12;
    // Prefer upward near the dock, or when below has less usable room than above
    const openUp =
      spaceBelow < 200 || (spaceAbove > spaceBelow + 24 && spaceBelow < 260);
    const available = openUp ? spaceAbove : Math.max(0, spaceBelow);
    const maxHeight = Math.max(140, Math.min(340, available));
    setBox({
      left,
      width,
      maxWidth,
      maxHeight,
      openUp,
      ...(openUp ? { bottom: vh - rect.top + gap } : { top: rect.bottom + gap }),
    });
  };

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (!open) return;
    place();
    // Herplaats bij resize van de Lumen-balk (expand/collapse)
    const dock = document.querySelector('[data-lumen-dock="float"]');
    const ro = dock ? new ResizeObserver(() => place()) : null;
    if (dock && ro) ro.observe(dock);

    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!field.current?.contains(target) && !popover.current?.contains(target)) {
        setOpen(false);
        setQuery('');
        setTier('all');
        onCancel?.();
      }
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      ro?.disconnect();
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, onCancel]);

  const hasPositions = useMemo(() => options.some((option) => option.position != null), [options]);

  const list = useMemo(() => {
    const scoped = tier === 'all' ? options : options.filter((o) => !o.isSolvent && o.position === tier);
    const term = norm(query.trim());
    if (!term) {
      return [...scoped]
        .sort((a, b) => {
          const oa = a.isSolvent ? 4 : a.position ? TIER_ORDER[a.position] : 3;
          const ob = b.isSolvent ? 4 : b.position ? TIER_ORDER[b.position] : 3;
          if (oa !== ob) return oa - ob;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 30);
    }

    const starts: PickerOption[] = [];
    const nameMatch: PickerOption[] = [];
    const scentMatch: PickerOption[] = [];
    for (const option of scoped) {
      const n = norm(option.name);
      if (n.startsWith(term)) starts.push(option);
      else if (n.includes(term)) nameMatch.push(option);
      else if (norm(`${option.family ?? ''} ${option.odor ?? ''} ${option.cas ?? ''}`).includes(term)) {
        scentMatch.push(option);
      }
    }
    return [...starts, ...nameMatch, ...scentMatch].slice(0, 30);
  }, [options, query, tier]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, tier, open]);

  const choose = (option: PickerOption) => {
    onChange(option.id);
    setQuery('');
    setTier('all');
    setOpen(false);
  };

  return (
    <div className="relative" ref={field}>
      <Input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={open ? query : (selected?.name ?? '')}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            setQuery('');
            setTier('all');
            onCancel?.();
            return;
          }
          if (!open) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((i) => Math.min(list.length - 1, i + 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((i) => Math.max(0, i - 1));
          } else if (event.key === 'Enter' && list[activeIndex]) {
            event.preventDefault();
            choose(list[activeIndex]);
          }
        }}
      />
      {open &&
        box &&
        createPortal(
          <div
            ref={popover}
            className={cx(
              'z-[100] flex flex-col overflow-hidden rounded-card border border-line bg-solid shadow-lift',
              'animate-[panel-in_0.22s_cubic-bezier(0.32,0.72,0,1)_both]',
              box.openUp ? 'origin-bottom' : 'origin-top',
            )}
            style={{
              position: 'fixed',
              left: box.left,
              ...(box.top !== undefined ? { top: box.top } : {}),
              ...(box.bottom !== undefined ? { bottom: box.bottom } : {}),
              width: box.width,
              maxWidth: box.maxWidth,
              maxHeight: box.maxHeight,
            }}
          >
            {hasPositions && (
              <div className="shrink-0 border-b border-line bg-fill/35 p-1.5">
                <div className="grid grid-cols-4 gap-0.5 rounded-control bg-fill p-0.5" role="group" aria-label={labels.all}>
                  {(['all', 'top', 'heart', 'base'] as const).map((key) => {
                    const active = tier === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => setTier(key)}
                        className={cx(
                          'rounded-[6px] px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150',
                          active
                            ? 'bg-solid text-ink shadow-soft'
                            : 'text-muted hover:text-ink',
                        )}
                      >
                        {labels[key]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <ul role="listbox" className="m-0 min-h-0 flex-1 list-none divide-y divide-line/60 overflow-auto p-1">
              {list.length ? (
                list.map((option, idx) => {
                  const alreadyUsed = Boolean(inFormulaIds?.has(option.id)) && option.id !== value;
                  const metaParts = [option.family, option.stockLabel].filter(Boolean);
                  return (
                    <li key={option.id} role="option" aria-selected={option.id === value}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => choose(option)}
                        className={cx(
                          'block w-full rounded-[7px] px-2.5 py-2 text-left transition-colors duration-100',
                          idx === activeIndex ? 'bg-fill/80' : 'hover:bg-fill/60',
                        )}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-[13px] font-medium text-ink">
                            {option.name}
                            {option.dilutionPct < 100 && (
                              <span className="ml-1 font-mono text-[11px] font-normal text-muted tabular-nums">
                                {option.dilutionPct}%
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-[11px] whitespace-nowrap">
                            {alreadyUsed && <span className="mr-1.5 text-accent-ink">{labels.added}</span>}
                            {option.isSolvent ? (
                              <span className="text-muted">{labels.solvent}</span>
                            ) : option.position ? (
                              <span className={cx('font-medium', TIER_CLS[option.position])}>
                                {labels[option.position]}
                              </span>
                            ) : null}
                          </span>
                        </div>
                        {(metaParts.length > 0 || option.odor) && (
                          <p className="mt-0.5 mb-0 line-clamp-2 text-[11.5px] leading-snug text-muted">
                            {metaParts.length > 0 && (
                              <span className="text-ink/75">{metaParts.join(' · ')}</span>
                            )}
                            {metaParts.length > 0 && option.odor ? ' · ' : ''}
                            {option.odor ?? ''}
                          </p>
                        )}
                      </button>
                    </li>
                  );
                })
              ) : (
                <li className="px-2.5 py-3 text-center text-[12px] text-muted">{empty}</li>
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
