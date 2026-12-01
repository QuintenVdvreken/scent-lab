'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveScentIdeas } from '@/app/actions/atelier';
import { scentKey, scentLabel } from '@/lib/scentFamilies';
import type { Locale } from '@/lib/i18n/dict';
import { Button, Input, Select, chipClass, cx } from './ui';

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
/** Wat we uit de grondstoffen kennen: naam, laag in de piramide en geurfamilie. */
export interface ScentMaterial {
  name: string;
  position: string | null;
  family: string | null;
}

const POSITIONS: ScentTier[] = ['top', 'heart', 'base'];
const norm = (value: string) => value.trim().toLowerCase();
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const tierOf = (value: string | null): ScentTier | null => (value === 'top' || value === 'heart' || value === 'base' ? value : null);

interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
}

type Drag = { kind: 'library'; name: string; family: string } | { kind: 'item'; id: string };

/**
 * De richting van een idee: een piramide met de geuren die je voor ogen hebt.
 * Bewerken gebeurt in een dialoog: links je geuren (op laag en familie), rechts de piramide
 * waar je kaartjes naartoe sleept. De lijst bewaren we per formule.
 */
export default function ScentIdeas({
  formulaId,
  initial,
  materials,
  L,
  locale,
  families,
}: {
  formulaId: string;
  initial: ScentIdeaData;
  materials: ScentMaterial[];
  L: Record<string, string>;
  locale: Locale;
  families: { key: string; label: string }[];
}) {
  const [items, setItems] = useState<ScentIdea[]>(() => (Array.isArray(initial?.items) ? initial.items : []));
  const [custom, setCustom] = useState<LibraryEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [family, setFamily] = useState('all');
  const [query, setQuery] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftFamily, setDraftFamily] = useState('');
  const [mounted, setMounted] = useState(false);
  const drag = useRef<Drag | null>(null);

  const commit = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
  };

  /* Alles wat je al hebt, aangevuld met wat je hier zelf aanmaakt. */
  const library = useMemo<LibraryEntry[]>(() => {
    const seen = new Set<string>();
    const out: LibraryEntry[] = [];
    for (const material of materials) {
      const name = material.name.trim();
      if (!name || seen.has(norm(name))) continue;
      seen.add(norm(name));
      out.push({ key: `m-${norm(name).slice(0, 60)}`, name, position: tierOf(material.position), family: material.family ?? '' });
    }
    for (const entry of custom) {
      if (seen.has(norm(entry.name))) continue;
      seen.add(norm(entry.name));
      out.push(entry);
    }
    return out;
  }, [materials, custom]);

  const available = library.filter((entry) => !items.some((item) => norm(item.name) === norm(entry.name)));
  const familiesInUse = useMemo(() => {
    const keys = new Set(available.map((entry) => scentKey(entry.family)).filter(Boolean));
    return families.filter((option) => keys.has(option.key));
  }, [available, families]);
  const search = norm(query);
  const filtered = available.filter(
    (entry) => (family === 'all' || scentKey(entry.family) === family) && (!search || norm(entry.name).includes(search)),
  );
  const groups: { position: ScentTier | null; entries: LibraryEntry[] }[] = [
    ...POSITIONS.map((position) => ({ position, entries: filtered.filter((entry) => entry.position === position) })),
    { position: null, entries: filtered.filter((entry) => !entry.position) },
  ].filter((group) => group.entries.length);

  const tierLabel = (tier: ScentTier) => (tier === 'top' ? L.noteTop : tier === 'heart' ? L.noteHeart : L.noteBase);

  const place = (name: string, entryFamily: string, position: ScentTier) => {
    if (!name.trim() || items.some((item) => norm(item.name) === norm(name))) return;
    void commit([...items, { id: uid(), name: name.trim().slice(0, 80), position, family: entryFamily || null }]);
  };

  const drop = (position: ScentTier) => (event: React.DragEvent) => {
    event.preventDefault();
    const payload = drag.current;
    drag.current = null;
    if (!payload) return;
    if (payload.kind === 'library') place(payload.name, payload.family, position);
    else void commit(items.map((item) => (item.id === payload.id ? { ...item, position } : item)));
  };

  const create = () => {
    const name = draftName.trim().slice(0, 80);
    if (!name || library.some((entry) => norm(entry.name) === norm(name))) return;
    setCustom((current) => [...current, { key: `c-${uid()}`, name, position: null, family: draftFamily }]);
    setDraftName('');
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

  return (
    <section className="mb-4 flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl" aria-labelledby="scent-ideas">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="scent-ideas">{L.scentIdeasTitle}</h2>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <span aria-live="polite" className="text-[12px] text-muted">
            {status === 'saving' ? L.scentIdeasSaving : status === 'saved' ? L.scentIdeasSaved : status === 'error' ? L.scentIdeasError : ''}
          </span>
          <span className="rounded-full bg-fill px-2 py-0.5 text-[12px] font-semibold text-muted">{L.scentIdeasCount.replace('{n}', String(items.length))}</span>
          <Button size="sm" onClick={() => setOpen(true)}>
            {L.scentIdeasEdit}
          </Button>
        </div>
      </div>
      <p className="mt-1 mb-4 text-[12px] leading-snug text-muted">{L.scentIdeasHelp}</p>

      {items.length ? (
        <div className="grid flex-1 content-start gap-2">
          {POSITIONS.map((tier) => {
            const group = items.filter((item) => item.position === tier);
            return (
              <div
                key={tier}
                className={cx(
                  'rounded-control border border-line/70 bg-fill/60 px-3 py-2.5',
                  tier === 'top' && 'mx-auto w-full sm:w-[62%]',
                  tier === 'heart' && 'mx-auto w-full sm:w-[81%]',
                )}
              >
                <p className="m-0 mb-1.5 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{tierLabel(tier)}</p>
                {group.length ? (
                  <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                    {group.map((item) => (
                      <li key={item.id} className="flex items-center gap-1.5 rounded-full border border-line bg-solid py-0.5 pr-2.5 pl-3 text-[13px]">
                        <span>{item.name}</span>
                        {item.family && <span className="text-[11px] text-muted">{scentLabel(item.family, locale)}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 text-[12px] text-muted">{L.scentIdeasEmpty}</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="m-0 flex-1 rounded-control border border-dashed border-line/80 bg-fill/40 px-3 py-4 text-[12px] text-muted">{L.scentIdeasEmptyCard}</p>
      )}

      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-2 sm:items-center sm:p-4">
          <button type="button" aria-label={L.scentIdeasDone} className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scent-dialog"
            className="animate-rise relative flex max-h-[92vh] w-[min(1040px,96vw)] flex-col overflow-hidden rounded-shell border border-line bg-solid shadow-lift"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 id="scent-dialog" className="m-0 text-[17px]">
                  {L.scentIdeasDialogTitle}
                </h2>
                <p className="mt-0.5 mb-0 text-[12px] leading-snug text-muted">{L.scentIdeasDialogHelp}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span aria-live="polite" className="hidden text-[12px] text-muted sm:inline">
                  {status === 'saving' ? L.scentIdeasSaving : status === 'saved' ? L.scentIdeasSaved : status === 'error' ? L.scentIdeasError : ''}
                </span>
                <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                  {L.scentIdeasDone}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 overflow-y-auto p-4 md:h-[62vh] md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] md:overflow-hidden">
              {/* Links: je geuren, op laag en familie. Slepen of klikken zet ze rechts. */}
              <div className="flex flex-col gap-2.5 md:min-h-0">
                <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={L.scentIdeasSearch} aria-label={L.scentIdeasSearch} autoComplete="off" />
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={L.scentIdeasFilter}>
                  <button type="button" className={chipClass(family === 'all')} aria-pressed={family === 'all'} onClick={() => setFamily('all')}>
                    {L.scentIdeasAll}
                  </button>
                  {familiesInUse.map((option) => (
                    <button key={option.key} type="button" className={chipClass(family === option.key)} aria-pressed={family === option.key} onClick={() => setFamily(option.key)}>
                      {option.label}
                    </button>
                  ))}
                </div>

                <div className="max-h-[45vh] min-h-[120px] overflow-y-auto rounded-control border border-line bg-fill/40 p-2 md:max-h-none md:min-h-0 md:flex-1">
                  {groups.length ? (
                    groups.map((group) => (
                      <div key={group.position ?? 'none'} className="mb-2 last:mb-0">
                        <p className="m-0 mb-1 px-1 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">
                          {group.position ? tierLabel(group.position) : L.scentIdeasUnplaced}
                        </p>
                        <ul className="m-0 flex list-none flex-col gap-1 p-0">
                          {group.entries.map((entry) => (
                            <li key={entry.key}>
                              <div
                                role="button"
                                tabIndex={0}
                                draggable
                                onDragStart={(event) => {
                                  drag.current = { kind: 'library', name: entry.name, family: entry.family };
                                  event.dataTransfer.setData('text/plain', entry.name);
                                  event.dataTransfer.effectAllowed = 'copyMove';
                                }}
                                onDragEnd={() => {
                                  drag.current = null;
                                }}
                                onClick={() => place(entry.name, entry.family, entry.position ?? 'heart')}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    place(entry.name, entry.family, entry.position ?? 'heart');
                                  }
                                }}
                                className="flex w-full cursor-grab items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-tint hover:text-accent-ink focus-visible:ring-3 focus-visible:ring-accent/25 focus-visible:outline-none active:cursor-grabbing"
                              >
                                <span className="truncate">{entry.name}</span>
                                {entry.family && <span className="shrink-0 text-[11px] text-muted">{scentLabel(entry.family, locale)}</span>}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  ) : (
                    <p className="m-0 p-1 text-[12px] text-muted">{L.scentIdeasNoMatch}</p>
                  )}
                </div>

                <div className="rounded-control border border-line bg-fill/40 p-2">
                  <p className="m-0 mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{L.scentIdeasCreate}</p>
                  <div className="flex gap-1.5">
                    <Input
                      value={draftName}
                      placeholder={L.scentIdeasCreatePh}
                      aria-label={L.scentIdeasCreatePh}
                      autoComplete="off"
                      maxLength={80}
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          create();
                        }
                      }}
                      className="min-w-0 flex-1"
                    />
                    <Button size="sm" variant="outline" onClick={create} disabled={!draftName.trim()}>
                      {L.scentIdeasCreateAdd}
                    </Button>
                  </div>
                  <Select
                    value={draftFamily}
                    aria-label={L.scentIdeasFamily}
                    onChange={(event) => setDraftFamily(event.target.value)}
                    className="mt-1.5 h-8 text-[13px]"
                  >
                    <option value="">{L.scentIdeasFamilyAny}</option>
                    {families.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Rechts: de piramide. Sleep een kaartje hierheen om het in die laag te zetten. */}
              <div className="grid gap-3 sm:grid-cols-3 md:h-full md:min-h-0">
                {POSITIONS.map((tier) => {
                  const group = items.filter((item) => item.position === tier);
                  return (
                    <div
                      key={tier}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={drop(tier)}
                      className="flex min-h-[130px] min-w-0 flex-col rounded-control border border-dashed border-line bg-fill/30 p-2 md:min-h-0"
                    >
                      <p className="m-0 mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{tierLabel(tier)}</p>
                      {group.length ? (
                        <ul className="m-0 flex min-h-0 list-none flex-col gap-1.5 overflow-y-auto p-0">
                          {group.map((item) => (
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
                              }}
                              className="group flex cursor-grab items-center gap-1.5 rounded-control border border-line bg-solid py-1 pr-1 pl-2.5 text-[13px] active:cursor-grabbing"
                            >
                              <span className="min-w-0 flex-1 truncate">
                                {item.name}
                                {item.family && <span className="block text-[11px] text-muted">{scentLabel(item.family, locale)}</span>}
                              </span>
                              <button
                                type="button"
                                onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                                aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                                className="grid size-5 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
                              >
                                ×
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="m-0 px-1 text-[11px] leading-snug text-muted">{L.scentIdeasDropHere}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
              <span className="text-[12px] text-muted">{L.scentIdeasCount.replace('{n}', String(items.length))}</span>
              <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                {L.scentIdeasDone}
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
