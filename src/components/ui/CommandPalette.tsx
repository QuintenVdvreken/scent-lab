'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { searchAll, type SearchHit, type SearchKind } from '@/app/actions/search';
import { cx } from '@/components/ui';

const KIND_DOT: Record<SearchKind, string> = {
  material: 'bg-accent',
  formula: 'bg-success',
  batch: 'bg-[#E2A23B]',
};

/** ⌘K / Ctrl+K: van elke pagina direct naar een grondstof, formule of batch. */
export default function CommandPalette({ L }: { L: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const sequence = useRef(0);
  const router = useRouter();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      }
      if (event.key === 'Escape') setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scentlab:search', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scentlab:search', onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHits([]);
    setActive(0);
    const timer = setTimeout(() => input.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    setBusy(true);
    const id = ++sequence.current;
    const timer = setTimeout(async () => {
      const result = await searchAll(q);
      if (sequence.current !== id) return;
      setHits(result);
      setActive(0);
      setBusy(false);
    }, 180);
    return () => clearTimeout(timer);
  }, [query, open]);

  useEffect(() => {
    document.getElementById(`hit-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (hit?: SearchHit) => {
    if (!hit) return;
    setOpen(false);
    router.push(hit.href);
  };

  if (!open) return null;

  const groups = (
    [
      ['material', L.searchMaterials],
      ['formula', L.searchFormulas],
      ['batch', L.searchBatches],
    ] as const
  )
    .map(([kind, label]) => ({ kind, label, items: hits.filter((hit) => hit.kind === kind) }))
    .filter((group) => group.items.length);

  return (
    <div className="fixed inset-0 z-[80]">
      <button type="button" aria-label={L.searchTitle} className="absolute inset-0 bg-black/35 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L.searchTitle}
        className="animate-rise relative mx-auto mt-[9vh] w-[min(620px,92vw)] overflow-hidden rounded-shell border border-line bg-solid shadow-lift"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5">
          <svg viewBox="0 0 24 24" className="size-[18px] shrink-0 fill-none stroke-current stroke-[1.8] text-muted [stroke-linecap:round]" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <input
            ref={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((current) => Math.min(hits.length - 1, current + 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((current) => Math.max(0, current - 1));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                go(hits[active]);
              }
            }}
            placeholder={L.searchPlaceholder}
            aria-label={L.searchPlaceholder}
            className="h-12 w-full bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none"
          />
          <kbd className="hidden shrink-0 rounded border border-line bg-fill px-1.5 py-0.5 font-sans text-[10px] text-muted sm:block">esc</kbd>
        </div>

        <div className="max-h-[min(58vh,420px)] overflow-y-auto p-1.5">
          {query.trim().length < 2 ? (
            <p className="m-0 px-3 py-6 text-center text-[13px] text-muted">{L.searchEmpty}</p>
          ) : busy && !hits.length ? (
            <p className="m-0 px-3 py-6 text-center text-[13px] text-muted">{L.loading}</p>
          ) : !hits.length ? (
            <p className="m-0 px-3 py-6 text-center text-[13px] text-muted">{L.searchNoResults.replace('{q}', query.trim())}</p>
          ) : (
            groups.map((group) => (
              <div key={group.kind} className="mb-1 last:mb-0">
                <p className="mb-1 mt-2 px-3 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{group.label}</p>
                {group.items.map((hit) => {
                  const index = hits.indexOf(hit);
                  return (
                    <button
                      key={`${hit.kind}-${hit.id}`}
                      id={`hit-${index}`}
                      type="button"
                      onClick={() => go(hit)}
                      onMouseEnter={() => setActive(index)}
                      className={cx(
                        'flex w-full items-center gap-3 rounded-control px-3 py-2 text-left transition-colors',
                        index === active ? 'bg-tint' : 'hover:bg-fill',
                      )}
                    >
                      <span className={cx('size-1.5 shrink-0 rounded-full', KIND_DOT[hit.kind])} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-ink">{hit.title}</span>
                        {hit.sub && <span className="block truncate font-mono text-[11px] text-muted">{hit.sub}</span>}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted/80">{group.label}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <p className="m-0 border-t border-line px-3.5 py-2 text-[11px] text-muted">{L.searchHint}</p>
      </div>
    </div>
  );
}
