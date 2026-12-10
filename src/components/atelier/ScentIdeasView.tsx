'use client';

import Link from 'next/link';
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
import { formatAiModelBadge } from '@/lib/ai/providers';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { Button, Input, Select, cx } from '@/components/ui';
import ScentIdeasCollectionDialog from './ScentIdeasCollectionDialog';

export default function ScentIdeasView({ v }: { v: any }) {
  const {
    formulaId,
    formulaName,
    initial,
    materials,
    L,
    locale,
    families,
    openLabHref,
    aiEnabled,
    nl,
    effectiveAi,
    router,
    ctx,
    items,
    setItems,
    custom,
    setCustom,
    open,
    setOpen,
    status,
    setStatus,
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
    over,
    setOver,
    cardOver,
    setCardOver,
    mounted,
    setMounted,
    drag,
    quickQuery,
    setQuickQuery,
    quickOpen,
    setQuickOpen,
    quickBox,
    setQuickBox,
    activeNoteId,
    setActiveNoteId,
    noteBox,
    setNoteBox,
    quickRef,
    quickMenuRef,
    noteBtnRefs,
    noteMenuRef,
    aiInstruction,
    setAiInstruction,
    aiBusyMode,
    setAiBusyMode,
    aiError,
    setAiError,
    aiNote,
    setAiNote,
    whyOpen,
    setWhyOpen,
    aiSuggestions,
    setAiSuggestions,
    undoItems,
    setUndoItems,
    activeNote,
    placeQuick,
    placeNoteMenu,
    measureLumenDock,
    commit,
    nonSolventOwned,
    ownedByNormName,
    library,
    available,
    quickResults,
    familiesInUse,
    search,
    filtered,
    ownedTotal,
    readyInCollection,
    tierLabel,
    tierHint,
    target,
    place,
    move,
    dropTo,
    create,
    runAiTree,
    addAllSuggestions,
    handleUndo,
    POSITIONS,
    TIER_SHORT,
    TIER_TONE,
    TIER_BAR,
    TIER_BAR_WIDTH,
    norm,
    uid,
    tierOf,
    CATALOGUE,
    formatStock,
  } = v;

  return (
    <section className="rounded-card border border-line bg-solid p-4 shadow-soft sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="m-0 text-[15px] font-semibold tracking-tight text-ink">
            {nl ? 'Geuren die je wilt gebruiken' : 'Notes you want to use'}
          </h2>
          <p className="mt-0.5 mb-0 text-[12px] text-muted">
            {items.length} {items.length === 1 ? (nl ? 'noot' : 'note') : (nl ? 'noten' : 'notes')}
            {readyInCollection > 0 && items.length > 0 ? ` · ${readyInCollection} ${nl ? 'in collectie' : 'in collection'}` : ''}
          </p>
          <p className="mt-1 mb-0 text-[12px] text-muted">
            {nl ? 'Klik of sleep geuren uit je eigen collectie per laag.' : 'Pick or drag notes from your collection into each layer.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-fill/40 px-2.5 text-[12px] font-medium text-ink transition-colors hover:bg-fill/70"
        >
          <Search className="size-3.5 text-muted" aria-hidden="true" />
          {nl ? 'Volledige collectie' : 'Browse collection'}
          <span className="font-mono text-[11px] text-muted tabular-nums">{ownedTotal}</span>
        </button>
      </div>

      <div ref={quickRef} className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <Input
          type="search"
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
              className="z-[100] overflow-y-auto rounded-card border border-line bg-solid p-1.5 shadow-lift animate-[panel-in_0.2s_cubic-bezier(0.32,0.72,0,1)_both]"
              style={{
                position: 'fixed',
                left: quickBox.left,
                width: quickBox.width,
                maxHeight: quickBox.maxHeight,
                transformOrigin: quickBox.bottom !== undefined ? 'bottom center' : 'top center',
                ...(quickBox.top !== undefined ? { top: quickBox.top } : {}),
                ...(quickBox.bottom !== undefined ? { bottom: quickBox.bottom } : {}),
              }}
            >
              {quickResults.length ? (
                <ul className="m-0 list-none divide-y divide-line/60 p-0">
                  {quickResults.map((entry: any) => {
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
                          {stockText && (
                            <span className="ml-1.5 font-mono text-[11px] text-muted tabular-nums">{stockText}</span>
                          )}
                          {entry.odorDesc && (
                            <span className="mt-0.5 block truncate text-[11px] text-muted">{entry.odorDesc}</span>
                          )}
                        </button>
                        <div className="flex shrink-0 gap-0.5">
                          {POSITIONS.map((t: any) => (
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
                                'rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold',
                                TIER_TONE[t],
                                'bg-fill/50 hover:bg-fill',
                              )}
                            >
                              {TIER_SHORT[t]}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="m-0 px-2.5 py-3 text-center text-[12px] text-muted">
                  {nl ? 'Geen match in je collectie' : 'No match in your collection'}
                </p>
              )}
            </div>,
            document.body,
          )}
      </div>

      {/* AI helper */}
      {effectiveAi && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Input
            value={aiInstruction}
            onChange={(e) => setAiInstruction(e.target.value)}
            placeholder={nl ? 'Optionele instructie voor Lumen…' : 'Optional instruction for Lumen…'}
            className="h-8 min-w-[180px] flex-1 text-[12.5px]"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void runAiTree('build');
              }
            }}
          />
          <button
            type="button"
            disabled={!!aiBusyMode}
            onClick={() => void runAiTree('build')}
            className="inline-flex h-8 items-center gap-1.5 rounded-control bg-accent px-2.5 text-[12px] font-medium text-on-accent disabled:opacity-50"
          >
            <Wand2 className="size-3.5" aria-hidden="true" />
            {aiBusyMode === 'build' ? (nl ? 'Bezig…' : 'Working…') : nl ? 'Bouw boom' : 'Build tree'}
          </button>
          <button
            type="button"
            disabled={!!aiBusyMode}
            onClick={() => void runAiTree('suggest')}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-fill/40 px-2.5 text-[12px] font-medium text-ink disabled:opacity-50"
          >
            <Sparkles className="size-3.5 text-muted" aria-hidden="true" />
            {aiBusyMode === 'suggest' ? (nl ? 'Bezig…' : 'Working…') : nl ? 'Suggesties' : 'Suggest'}
          </button>
          {undoItems && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex h-8 items-center gap-1 rounded-control border border-line px-2 text-[12px] text-muted hover:text-ink"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {nl ? 'Ongedaan' : 'Undo'}
            </button>
          )}
        </div>
      )}

      {aiError && (
        <p className="mb-2 text-[12px] text-danger">{aiError}</p>
      )}

      {aiNote?.say && (
        <div className="mb-3 rounded-control border border-line/70 bg-fill/25 px-3 py-2 text-[12.5px] text-ink">
          <p className="m-0">{aiNote.say}</p>
          {aiNote.model && (
            <p className="mt-1 mb-0 font-mono text-[11px] text-muted">{formatAiModelBadge(aiNote.model)}</p>
          )}
        </div>
      )}

      {aiSuggestions.length > 0 && (
        <div className="mb-3 rounded-card border border-line p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-ink">{nl ? 'Suggesties' : 'Suggestions'}</span>
            <button type="button" onClick={addAllSuggestions} className="text-[12px] font-medium text-accent-ink hover:underline">
              {nl ? 'Alles toevoegen' : 'Add all'}
            </button>
          </div>
          <ul className="m-0 list-none space-y-1 p-0">
            {aiSuggestions.map((s: any) => (
              <li key={s.name} className="flex items-center justify-between gap-2 text-[12.5px]">
                <button
                  type="button"
                  onClick={() => {
                    place(s.name, s.family, s.position);
                    setAiSuggestions((prev: any[]) => prev.filter((x) => x.name !== s.name));
                  }}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="font-medium text-ink">{s.name}</span>
                  <span className={cx('ml-2 text-[11px] font-medium', TIER_TONE[s.position])}>{tierLabel(s.position)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Pyramid tiers */}
      <div className="grid gap-3 sm:grid-cols-3">
        {POSITIONS.map((tier: any) => {
          const tierItems = items.filter((i: any) => i.position === tier);
          return (
            <div
              key={tier}
              onDragOver={(e) => {
                e.preventDefault();
                setCardOver(tier);
              }}
              onDragLeave={() => setCardOver(null)}
              onDrop={dropTo(tier, () => setCardOver(null))}
              className={cx(
                'rounded-card border p-3 transition-colors',
                cardOver === tier ? 'border-accent bg-tint/40' : 'border-line bg-fill/15',
              )}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className={cx('text-[12.5px] font-semibold', TIER_TONE[tier])}>{tierLabel(tier)}</span>
                <span className="font-mono text-[11px] text-muted tabular-nums">{tierItems.length}</span>
              </div>
              <div className={cx('mb-2 h-1 rounded-full bg-fill', TIER_BAR[tier])} style={{ width: `${TIER_BAR_WIDTH[tier]}%` }} />
              <p className="mb-2 text-[11px] text-muted">{tierHint(tier)}</p>
              {tierItems.length ? (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {tierItems.map((item: any) => (
                    <li
                      key={item.id}
                      className="relative animate-[chip-in_0.32s_cubic-bezier(0.32,0.72,0,1)_both]"
                    >
                      <div
                        draggable
                        onDragStart={(event) => {
                          drag.current = { kind: 'item', id: item.id };
                          event.dataTransfer.setData('text/plain', item.id);
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          drag.current = null;
                          setCardOver(null);
                        }}
                        className="inline-flex w-full cursor-grab items-center gap-1.5 rounded-control border border-line bg-solid py-1 pr-1 pl-2.5 text-[12.5px] active:cursor-grabbing"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium text-ink">{item.name}</span>
                        <button
                          type="button"
                          ref={(el) => {
                            noteBtnRefs.current[item.id] = el;
                          }}
                          onClick={() => setActiveNoteId((id: string | null) => (id === item.id ? null : item.id))}
                          className="grid size-6 place-items-center rounded text-muted hover:bg-fill hover:text-ink"
                          aria-label={nl ? 'Verplaats' : 'Move'}
                        >
                          <ChevronDown className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void commit(items.filter((entry: any) => entry.id !== item.id))}
                          aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                          className="grid size-6 place-items-center rounded text-muted hover:text-danger"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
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

      {status === 'saving' && (
        <p className="mt-2 mb-0 text-[11px] text-muted">{nl ? 'Opslaan…' : 'Saving…'}</p>
      )}
      {status === 'saved' && (
        <p className="mt-2 mb-0 text-[11px] text-success">{nl ? 'Opgeslagen' : 'Saved'}</p>
      )}

      {mounted &&
        activeNote &&
        noteBox &&
        createPortal(
          <div
            ref={noteMenuRef}
            className="z-[100] flex flex-col gap-0.5 rounded-control border border-line bg-solid p-1 shadow-lift"
            style={{
              position: 'fixed',
              left: noteBox.left,
              ...(noteBox.top !== undefined ? { top: noteBox.top } : {}),
              ...(noteBox.bottom !== undefined ? { bottom: noteBox.bottom } : {}),
            }}
          >
            {POSITIONS.map((t: any) => (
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

      <ScentIdeasCollectionDialog v={v} />
    </section>
  );
}
