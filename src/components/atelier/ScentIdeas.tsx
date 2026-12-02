'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveScentIdeas } from '@/app/actions/formulas';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { STARTER } from '@/lib/materials/starter';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, Input, Select, chipClass, cx } from '@/components/ui';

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

/** De startset als catalogus: alles wat een parfumeur meestal in huis heeft, ook als jij het nog niet hebt. */
const CATALOGUE: { name: string; position: ScentTier | null; family: string }[] = STARTER.filter((entry) => !entry.solvent).map((entry) => ({
  name: entry.name,
  position: entry.pos ?? null,
  family: entry.family,
}));

interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
  /** Staat deze geur in je eigen grondstoffen (je collectie)? */
  owned: boolean;
}

type Drag = { kind: 'library'; name: string; family: string } | { kind: 'item'; id: string };
type Level = 'all' | ScentTier;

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
  const [level, setLevel] = useState<Level>('all');
  const [family, setFamily] = useState('all');
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftFamily, setDraftFamily] = useState('');
  const [over, setOver] = useState<ScentTier | null>(null);
  const [mounted, setMounted] = useState(false);
  const drag = useRef<Drag | null>(null);

  const commit = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
  };

  /* Je eigen grondstoffen eerst (die bezit je), dan de startset als catalogus, dan wat je zelf typte. */
  const library = useMemo<LibraryEntry[]>(() => {
    const seen = new Set<string>();
    const out: LibraryEntry[] = [];
    const push = (name: string, position: ScentTier | null, entryFamily: string, owned: boolean) => {
      const trimmed = name.trim();
      if (!trimmed || seen.has(norm(trimmed))) return;
      seen.add(norm(trimmed));
      out.push({ key: `${owned ? 'm' : 'c'}-${norm(trimmed).slice(0, 60)}`, name: trimmed, position, family: entryFamily, owned });
    };
    for (const material of materials) push(material.name, tierOf(material.position), material.family ?? '', true);
    for (const entry of CATALOGUE) push(entry.name, entry.position, entry.family, false);
    for (const entry of custom) push(entry.name, entry.position, entry.family, false);
    return out;
  }, [materials, custom]);

  const available = useMemo(() => {
    const taken = new Set(items.map((item) => norm(item.name)));
    return library
      .filter((entry) => !taken.has(norm(entry.name)))
      .sort((a, b) => (a.owned === b.owned ? a.name.localeCompare(b.name, locale) : a.owned ? -1 : 1));
  }, [library, items, locale]);

  const familiesInUse = useMemo(() => {
    const keys = new Set(available.map((entry) => scentKey(entry.family)).filter(Boolean));
    return families.filter((option) => keys.has(option.key));
  }, [available, families]);

  const search = norm(query);
  const filtered = available.filter(
    (entry) =>
      (level === 'all' || entry.position === level) &&
      (family === 'all' || scentKey(entry.family) === family) &&
      (!ownedOnly || entry.owned) &&
      (!search || norm(entry.name).includes(search)),
  );
  const ownedTotal = available.filter((entry) => entry.owned).length;

  const tierLabel = (tier: ScentTier) => (tier === 'top' ? L.noteTop : tier === 'heart' ? L.noteHeart : L.noteBase);

  /** Sleep of klik: een gekozen laag wint, anders de laag die de geur normaal heeft. */
  const target = (entry: LibraryEntry): ScentTier => (level === 'all' ? (entry.position ?? 'heart') : level);

  const place = (name: string, entryFamily: string, position: ScentTier) => {
    if (!name.trim() || items.some((item) => norm(item.name) === norm(name))) return;
    void commit([...items, { id: uid(), name: name.trim().slice(0, 80), position, family: entryFamily || null }]);
  };

  const move = (id: string, position: ScentTier) => {
    if (items.some((item) => item.id === id && item.position === position)) return;
    void commit(items.map((item) => (item.id === id ? { ...item, position } : item)));
  };

  const drop = (position: ScentTier) => (event: React.DragEvent) => {
    event.preventDefault();
    const payload = drag.current;
    drag.current = null;
    setOver(null);
    if (!payload) return;
    if (payload.kind === 'library') place(payload.name, payload.family, position);
    else move(payload.id, position);
  };

  const create = () => {
    const name = draftName.trim().slice(0, 80);
    if (!name || library.some((entry) => norm(entry.name) === norm(name))) return;
    setCustom((current) => [...current, { key: `c-${uid()}`, name, position: null, family: draftFamily, owned: false }]);
    setDraftName('');
    setDraftFamily('');
    setCreating(false);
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
    <section className="mb-4 flex flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl" aria-labelledby="scent-ideas">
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
        <div className="grid gap-2">
          {POSITIONS.map((tier) => {
            const group = items.filter((item) => item.position === tier);
            return (
              <div
                key={tier}
                className={cx(
                  'rounded-control border border-line/70 bg-fill/60 px-3 py-2',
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
        <p className="m-0 rounded-control border border-dashed border-line/80 bg-fill/40 px-3 py-4 text-[12px] text-muted">{L.scentIdeasEmptyCard}</p>
      )}

      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-2 sm:items-center sm:p-4">
          <button type="button" aria-label={L.scentIdeasDone} className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          {/* Vaste hoogte: het werkvlak verspringt niet meer terwijl je sleept. */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scent-dialog"
            className="animate-rise relative flex h-[92vh] w-[min(1080px,96vw)] flex-col overflow-hidden rounded-shell border border-line bg-solid shadow-lift md:h-[min(88vh,780px)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3">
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

            <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-4 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] md:overflow-hidden">
              {/* Links: zoeken, filteren op laag en familie, dan je geuren. Slepen of klikken zet ze rechts. */}
              <div className="flex min-h-0 flex-col gap-2">
                <div className="flex flex-col gap-1.5">
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={L.scentIdeasSearch}
                    aria-label={L.scentIdeasSearch}
                    autoComplete="off"
                    className="h-8 px-2 text-[12px]"
                  />
                  <div className="flex gap-1.5">
                    <Select
                      value={level}
                      aria-label={L.scentIdeasLevel}
                      onChange={(event) => setLevel(event.target.value as Level)}
                      className="h-8 min-w-0 flex-1 px-1.5 text-[12px]"
                    >
                      <option value="all">{L.scentIdeasLevelAll}</option>
                      {POSITIONS.map((tier) => (
                        <option key={tier} value={tier}>
                          {tierLabel(tier)}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={family}
                      aria-label={L.scentIdeasFilter}
                      onChange={(event) => setFamily(event.target.value)}
                      className="h-8 min-w-0 flex-1 px-1.5 text-[12px]"
                    >
                      <option value="all">{L.scentIdeasFamilyAll}</option>
                      {familiesInUse.map((option) => (
                        <option key={option.key} value={option.key}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <label className="flex items-center gap-1.5 text-muted">
                    <input
                      type="checkbox"
                      className="size-3.5 shrink-0 accent-[var(--blue)]"
                      checked={ownedOnly}
                      onChange={(event) => setOwnedOnly(event.target.checked)}
                    />
                    {L.scentIdeasOwnedOnly}
                  </label>
                  <span className="text-muted">{L.scentIdeasOwnedCount.replace('{n}', String(ownedTotal))}</span>
                </div>

                <div className="max-h-[38vh] min-h-[120px] overflow-y-auto rounded-control border border-line bg-fill/40 p-1.5 md:max-h-none md:min-h-0 md:flex-1">
                  {filtered.length ? (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {filtered.map((entry) => (
                        <li key={entry.key}>
                          <div
                            role="button"
                            tabIndex={0}
                            draggable
                            title={entry.family ? scentLabel(entry.family, locale) : undefined}
                            onDragStart={(event) => {
                              drag.current = { kind: 'library', name: entry.name, family: entry.family };
                              event.dataTransfer.setData('text/plain', entry.name);
                              event.dataTransfer.effectAllowed = 'copyMove';
                            }}
                            onDragEnd={() => {
                              drag.current = null;
                              setOver(null);
                            }}
                            onClick={() => place(entry.name, entry.family, target(entry))}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                place(entry.name, entry.family, target(entry));
                              }
                            }}
                            className="flex w-full cursor-grab items-center justify-between gap-2 rounded-control border border-line bg-solid px-2 py-1 text-left text-[12px] transition-colors hover:bg-tint hover:text-accent-ink focus-visible:ring-3 focus-visible:ring-accent/25 focus-visible:outline-none active:cursor-grabbing"
                          >
                            <span className="truncate">{entry.name}</span>
                            <span className={cx('shrink-0 text-[10px] leading-none', entry.owned ? 'font-semibold text-success' : 'text-muted')}>
                              {entry.owned ? `✓ ${L.scentIdeasOwned}` : L.scentIdeasNotOwned}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="m-0 p-1 text-[12px] text-muted">{L.scentIdeasNoMatch}</p>
                  )}
                </div>

                {creating ? (
                  <div className="rounded-control border border-line bg-fill/40 p-2">
                    <Input
                      value={draftName}
                      placeholder={L.scentIdeasCreatePh}
                      aria-label={L.scentIdeasCreatePh}
                      autoComplete="off"
                      maxLength={80}
                      autoFocus
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          create();
                        }
                        if (event.key === 'Escape') setCreating(false);
                      }}
                      className="h-8 px-2 text-[12px]"
                    />
                    <div className="mt-1.5 flex gap-1.5">
                      <Select
                        value={draftFamily}
                        aria-label={L.scentIdeasFamily}
                        onChange={(event) => setDraftFamily(event.target.value)}
                        className="h-8 min-w-0 flex-1 px-1.5 text-[12px]"
                      >
                        <option value="">{L.scentIdeasFamilyAny}</option>
                        {families.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                      <Button size="sm" variant="outline" onClick={create} disabled={!draftName.trim()}>
                        {L.scentIdeasCreateAdd}
                      </Button>
                      <Button size="sm" variant="quiet" onClick={() => setCreating(false)}>
                        {L.scentIdeasCancel}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="quiet" size="sm" className="self-start" onClick={() => setCreating(true)}>
                    + {L.scentIdeasCreateCta}
                  </Button>
                )}
              </div>

              {/* Rechts: de piramide, laag op laag, met de top bovenaan. Sleep een kaartje naar de laag waar het hoort. */}
              <div className="flex min-h-0 flex-col gap-2 overflow-y-auto md:h-full">
                {POSITIONS.map((tier) => {
                  const group = items.filter((item) => item.position === tier);
                  return (
                    <div
                      key={tier}
                      onDragOver={(event) => {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        if (over !== tier) setOver(tier);
                      }}
                      onDrop={drop(tier)}
                      className={cx(
                        'mx-auto flex min-h-[96px] w-full flex-col rounded-control border border-dashed p-2.5 transition-colors md:min-h-0',
                        over === tier ? 'border-accent bg-tint/60' : 'border-line bg-fill/40',
                        tier === 'top' && 'md:w-[58%] md:flex-[0.8]',
                        tier === 'heart' && 'md:w-[79%] md:flex-[1]',
                        tier === 'base' && 'md:flex-[1.25]',
                      )}
                    >
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 px-0.5">
                        <p className="m-0 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{tierLabel(tier)}</p>
                        <span className="text-[10px] tabular-nums text-muted">{group.length}</span>
                      </div>
                      {group.length ? (
                        <ul className="m-0 flex min-h-0 list-none flex-wrap content-start gap-1.5 overflow-y-auto p-0">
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
                                setOver(null);
                              }}
                              className="flex max-w-full cursor-grab items-center gap-1.5 rounded-full border border-line bg-solid py-0.5 pr-1 pl-2.5 text-[12px] active:cursor-grabbing"
                            >
                              <span className="min-w-0 truncate">{item.name}</span>
                              {item.family && <span className="shrink-0 text-[10px] text-muted">{scentLabel(item.family, locale)}</span>}
                              <button
                                type="button"
                                onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                                aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                                className="grid size-4 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
                              >
                                ×
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="m-0 px-0.5 text-[11px] leading-snug text-muted">{L.scentIdeasDropHere}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}
