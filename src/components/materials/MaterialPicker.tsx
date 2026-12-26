'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Tier } from '@/lib/types/materials';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import type { MotifKey } from '@/lib/materials/photos';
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
  /** Waar het naar ruikt, als foto (`scentPhoto`). */
  photo?: MotifKey | null;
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

const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const TIER_CLS: Record<Tier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};

const TIER_ORDER: Record<string, number> = { top: 0, heart: 1, base: 2 };

/* Only called from effects and event listeners, so document always exists. */
function measureBottomDock(): number {
  const el = document.querySelector<HTMLElement>('[data-lumen-dock="float"]');
  if (!el) return 96;
  const r = el.getBoundingClientRect();
  // van top van de zwevende Lumen-balk tot onderkant viewport + buffer
  const clearance = Math.ceil(window.innerHeight - r.top) + 20;
  return Math.min(Math.max(clearance, 80), Math.floor(window.innerHeight * 0.6));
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

  /* Het menu hangt aan body met vaste coördinaten: geen clipping door tabellen,
     altijd binnen de viewport, en vrij van de zwevende Lumen-balk onderaan. */
  const place = () => {
    /* place runs from the open effect and its listeners, which are removed on unmount, so the field is mounted. */
    const rect = field.current!.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(420, vw - 16);
    const width = Math.min(Math.max(rect.width, 310), maxWidth);
    const left = Math.max(8, Math.min(rect.left, vw - width - 8));
    const gap = 6;
    const aiDock = measureBottomDock();
    const spaceBelow = vh - rect.bottom - gap - aiDock;
    const spaceAbove = rect.top - 12;
    // Prefer upward near the floating AI bar
    const openUp = spaceBelow < 200 || (spaceBelow < spaceAbove && spaceBelow < 280);
    const available = openUp ? spaceAbove : Math.max(0, spaceBelow);
    const maxHeight = Math.max(160, Math.min(320, available));
    setBox({
      left,
      width,
      maxWidth,
      maxHeight,
      ...(openUp
        ? { bottom: vh - rect.top + gap }
        : { top: rect.bottom + gap }),
    });
  };

  useEffect(() => {
    if (autoFocus) {
      inputRef.current!.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (!open) return;
    place();
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      /* The listener is added after the open render, and place() has already set the box, so the popover is mounted. */
      if (!field.current!.contains(target) && !popover.current!.contains(target)) {
        setOpen(false);
        setQuery('');
        setTier('all');
        onCancel?.();
      }
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    const dock = document.querySelector('[data-lumen-dock="float"]');
    const ro = new ResizeObserver(() => place());
    if (dock) ro.observe(dock);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      ro.disconnect();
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
              'card popover z-[100] flex flex-col overflow-hidden rounded-card shadow-lift',
              'animate-[panel-in_0.2s_cubic-bezier(0.32,0.72,0,1)_both]',
            )}
            style={{
              position: 'fixed',
              left: box.left,
              ...(box.top !== undefined ? { top: box.top } : {}),
              ...(box.bottom !== undefined ? { bottom: box.bottom, transformOrigin: 'bottom center' } : {}),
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
                          'rounded-sm px-2 py-1 text-2xs font-medium whitespace-nowrap transition-colors',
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
                          'flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left transition-colors',
                          idx === activeIndex ? 'bg-fill/80' : 'hover:bg-fill/60',
                        )}
                      >
                        <ScentThumb photo={option.photo} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="min-w-0 truncate text-sm font-medium text-ink">
                              {option.name}
                              {option.dilutionPct < 100 && (
                                <span className="ml-1 font-mono text-2xs font-normal text-muted tabular-nums">
                                  {option.dilutionPct}%
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-2xs whitespace-nowrap">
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
                            <p className="mt-0.5 mb-0 line-clamp-2 text-xs leading-snug text-muted">
                              {metaParts.length > 0 && (
                                <span className="text-ink/75">{metaParts.join(' · ')}</span>
                              )}
                              {metaParts.length > 0 && option.odor ? ' · ' : ''}
                              {option.odor}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })
              ) : (
                <li className="px-2.5 py-3 text-center text-xs text-muted">{empty}</li>
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
