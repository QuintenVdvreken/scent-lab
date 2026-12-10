'use client';

import Link from 'next/link';
import { createPortal } from 'react-dom';
import { Plus, Search, X } from 'lucide-react';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { Button, Input, Select, cx } from '@/components/ui';

/** Collection browser modal extracted from ScentIdeas for file-size limits. */
export default function ScentIdeasCollectionDialog({ v }: { v: any }) {
  const {
    nl,
    L,
    open,
    setOpen,
    mounted,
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
    filtered,
    familiesInUse,
    ownedTotal,
    place,
    target,
    drag,
    over,
    setOver,
    formatStock,
    POSITIONS,
    TIER_TONE,
    TIER_SHORT,
    locale,
    families,
    tierLabel,
    commit,
    items,
    create,
    nonSolventOwned,
  } = v;

  return (
    <>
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

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                  <Input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={nl ? 'Zoek in collectie…' : 'Search collection…'}
                    className="!h-9 !pl-8 text-[13px]"
                  />
                </div>
                <Select value={level} onChange={(e) => setLevel(e.target.value as any)} className="!h-9 !w-auto text-[12.5px]">
                  <option value="all">{nl ? 'Alle lagen' : 'All layers'}</option>
                  <option value="top">{L.noteTop}</option>
                  <option value="heart">{L.noteHeart}</option>
                  <option value="base">{L.noteBase}</option>
                </Select>
                {familiesInUse.length > 0 && (
                  <Select value={family} onChange={(e) => setFamily(e.target.value)} className="!h-9 !w-auto max-w-[160px] text-[12.5px]">
                    <option value="all">{nl ? 'Alle families' : 'All families'}</option>
                    {familiesInUse.map((f: any) => (
                      <option key={f.key} value={f.key}>{f.label}</option>
                    ))}
                  </Select>
                )}
                <button
                  type="button"
                  aria-pressed={ownedOnly}
                  onClick={() => setOwnedOnly((v: boolean) => !v)}
                  className={cx(
                    'h-9 rounded-control border px-2.5 text-[12px] font-medium',
                    ownedOnly ? 'border-accent bg-tint text-accent-ink' : 'border-line text-muted',
                  )}
                >
                  {nl ? 'Eigen' : 'Owned'}
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto rounded-card border border-line">
                <ul className="m-0 list-none divide-y divide-line/70 p-0">
                  {filtered.length === 0 ? (
                    <li className="px-4 py-8 text-center text-[13px] text-muted">
                      {nl ? 'Geen resultaten' : 'No results'}
                    </li>
                  ) : (
                    filtered.map((entry: any) => {
                      const stockText = formatStock(entry.stock);
                      return (
                        <li key={entry.key} className="flex items-center gap-2 px-3 py-2.5">
                          <button
                            type="button"
                            draggable
                            onDragStart={(event) => {
                              drag.current = { kind: 'library', name: entry.name, family: entry.family };
                              event.dataTransfer.setData('text/plain', entry.name);
                              event.dataTransfer.effectAllowed = 'copy';
                            }}
                            onDragEnd={() => {
                              drag.current = null;
                              setOver(null);
                            }}
                            onClick={() => place(entry.name, entry.family, target(entry))}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span className="text-[13px] font-medium text-ink">{entry.name}</span>
                            {stockText && (
                              <span className="ml-1.5 font-mono text-[11px] text-muted tabular-nums">{stockText}</span>
                            )}
                            {entry.odorDesc && (
                              <span className="mt-0.5 block truncate text-[11.5px] text-muted">{entry.odorDesc}</span>
                            )}
                          </button>
                          <div className="flex shrink-0 gap-0.5">
                            {POSITIONS.map((t: any) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => place(entry.name, entry.family, t)}
                                className={cx('rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold', TIER_TONE[t], 'bg-fill/50 hover:bg-fill')}
                              >
                                {TIER_SHORT[t]}
                              </button>
                            ))}
                          </div>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
