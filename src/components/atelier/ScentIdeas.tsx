'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, Plus, RotateCcw, Search, Sparkles, Wand2, X } from 'lucide-react';
import { saveScentIdeas } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { STARTER } from '@/lib/materials/starter';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, Input, Select, cx } from '@/components/ui';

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
const TIER_BAR_WIDTH: Record<ScentTier, number> = { top: 44, heart: 72, base: 100 };
const norm = (value: string) => value.trim().toLowerCase();
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const tierOf = (value: string | null): ScentTier | null => (value === 'top' || value === 'heart' || value === 'base' ? value : null);

/** De startset als catalogus: alles wat een parfumeur meestal in huis heeft, ook als jij het nog niet hebt. */
const CATALOGUE: { name: string; position: ScentTier | null; family: string }[] = STARTER.filter((entry) => !entry.solvent).map((entry) => ({
  name: entry.name,
  position: entry.pos ?? null,
  family: entry.family,
}));

const ACCORD_PRESETS: {
  key: 'scentPresetFresh' | 'scentPresetFloral' | 'scentPresetWarm';
  items: { name: string; position: ScentTier; family: string }[];
}[] = [
  {
    key: 'scentPresetFresh',
    items: [
      { name: 'Bergamotolie', position: 'top', family: 'citrus' },
      { name: 'Lavendelolie', position: 'heart', family: 'aromatisch' },
      { name: 'Iso E Super (OTNE)', position: 'base', family: 'houtig' },
      { name: 'Ambroxan', position: 'base', family: 'amber' },
    ],
  },
  {
    key: 'scentPresetFloral',
    items: [
      { name: 'Linalool', position: 'top', family: 'bloemig' },
      { name: 'Hedione (methyldihydrojasmonaat)', position: 'heart', family: 'bloemig' },
      { name: 'Geraniumolie', position: 'heart', family: 'bloemig' },
      { name: 'Ethyleenbrassylaat', position: 'base', family: 'muskus' },
    ],
  },
  {
    key: 'scentPresetWarm',
    items: [
      { name: 'Zoete sinaasappelolie', position: 'top', family: 'citrus' },
      { name: 'Eugenol', position: 'heart', family: 'kruidig' },
      { name: 'Vanilline', position: 'base', family: 'zoet' },
      { name: 'Patchouliolie', position: 'base', family: 'houtig' },
    ],
  },
];

interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
  /** Staat deze geur in je eigen grondstoffen (je collectie)? */
  owned: boolean;
}

interface AiTreeSuggestion {
  name: string;
  position: ScentTier;
  family: string | null;
  reason: string;
}

type Drag = { kind: 'library'; name: string; family: string } | { kind: 'item'; id: string };
type Level = 'all' | ScentTier;

/**
 * De richting van een idee: een piramide met de geuren die je voor ogen hebt.
 * Bewerken gebeurt in een dialoog of meteen via AI op basis van het geschreven idee en moodboard.
 */
export default function ScentIdeas({
  formulaId,
  formulaName = '',
  initial,
  materials,
  L,
  locale,
  families,
  openLabHref,
  aiEnabled = true,
}: {
  formulaId: string;
  formulaName?: string;
  initial: ScentIdeaData;
  materials: ScentMaterial[];
  L: Record<string, string>;
  locale: Locale;
  families: { key: string; label: string }[];
  openLabHref?: string;
  aiEnabled?: boolean;
}) {
  const router = useRouter();
  const ctx = useInspirationContext();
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

  /* AI-boom assistent */
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusyMode, setAiBusyMode] = useState<'build' | 'suggest' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<{ say: string; model: string | null } | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<AiTreeSuggestion[]>([]);
  const [undoItems, setUndoItems] = useState<ScentIdea[] | null>(null);

  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  useEffect(() => {
    ctx?.setTree(items);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
    if (result.ok) router.refresh();
  };

  const ownedNames = useMemo(() => new Set(materials.map((m) => norm(m.name))), [materials]);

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
  const readyInCollection = items.filter((item) => ownedNames.has(norm(item.name))).length;

  const tierLabel = (tier: ScentTier) => (tier === 'top' ? L.noteTop : tier === 'heart' ? L.noteHeart : L.noteBase);

  /** Sleep of klik: een gekozen laag wint, anders de laag die de geur normaal heeft. */
  const target = (entry: LibraryEntry): ScentTier => (level === 'all' ? (entry.position ?? 'heart') : level);

  const place = (name: string, entryFamily: string | null | undefined, position: ScentTier) => {
    if (!name.trim() || items.some((item) => norm(item.name) === norm(name))) return;
    void commit([...items, { id: uid(), name: name.trim().slice(0, 80), position, family: entryFamily || null }]);
  };

  const applyPreset = (presetItems: { name: string; position: ScentTier; family: string }[]) => {
    setUndoItems(items);
    const next = presetItems.map((p) => ({
      id: uid(),
      name: p.name,
      position: p.position,
      family: p.family,
    }));
    void commit(next);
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

  const runAiTree = async (mode: 'build' | 'suggest') => {
    if (aiBusyMode) return;
    setAiBusyMode(mode);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'scent_tree',
          mode,
          formulaId,
          formulaName: ctx?.formulaName ?? formulaName,
          brief: ctx?.brief ?? '',
          moodboardNotes: (ctx?.notes ?? []).map((n) => n.text.trim()).filter(Boolean),
          currentTree: items.map((i) => ({ name: i.name, position: i.position, family: i.family ?? null })),
          instruction: aiInstruction.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        notes?: AiTreeSuggestion[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      const returned = Array.isArray(body.notes) ? body.notes : [];
      if (!returned.length) {
        setAiError(nl ? 'AI gaf geen bruikbare noten terug. Probeer het met wat extra uitleg in je idee.' : 'AI did not return notes. Try adding a bit more detail to your idea.');
        return;
      }
      setAiNote({ say: body.say ?? '', model: body.model ?? null });

      if (mode === 'build') {
        setUndoItems(items);
        setAiSuggestions([]);
        const next: ScentIdea[] = returned.map((n) => ({
          id: uid(),
          name: n.name,
          position: n.position,
          family: n.family,
        }));
        await commit(next);
      } else {
        const existing = new Set(items.map((i) => norm(i.name)));
        setAiSuggestions(returned.filter((n) => !existing.has(norm(n.name))));
      }
    } catch {
      setAiError(nl ? 'Netwerkfout bij het opvragen van AI-suggesties.' : 'Network error requesting AI suggestions.');
    } finally {
      setAiBusyMode(null);
    }
  };

  const addAllSuggestions = () => {
    if (!aiSuggestions.length) return;
    setUndoItems(items);
    const seen = new Set(items.map((i) => norm(i.name)));
    const additions: ScentIdea[] = [];
    for (const s of aiSuggestions) {
      if (seen.has(norm(s.name))) continue;
      seen.add(norm(s.name));
      additions.push({ id: uid(), name: s.name, position: s.position, family: s.family });
    }
    setAiSuggestions([]);
    if (additions.length) void commit([...items, ...additions]);
  };

  const handleUndo = () => {
    if (!undoItems) return;
    const prev = undoItems;
    setUndoItems(null);
    void commit(prev);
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

  const aiControls = effectiveAi && (
    <div className="mb-3 rounded-control border border-line bg-fill/45 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          value={aiInstruction}
          onChange={(e) => setAiInstruction(e.target.value)}
          placeholder={nl ? 'Richting (optioneel), bv. iets rokeriger of frisser…' : 'Direction (optional), e.g. smokier or fresher…'}
          aria-label={nl ? 'Extra richting voor de AI-geurpiramide' : 'Direction for AI scent tree'}
          maxLength={350}
          className="!h-8 min-w-[160px] flex-1 bg-solid px-2.5 text-[12px]"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void runAiTree('build');
            }
          }}
        />
        <Button
          size="sm"
          variant="primary"
          disabled={aiBusyMode !== null}
          aria-busy={aiBusyMode === 'build'}
          onClick={() => void runAiTree('build')}
          title={nl ? 'Laat AI automatisch een gebalanceerde boom maken op basis van je idee' : 'Let AI compose a balanced tree from your idea'}
        >
          <Wand2 className="size-3.5" aria-hidden="true" />
          {aiBusyMode === 'build'
            ? nl ? 'Bouwen…' : 'Building…'
            : nl ? 'AI bouwt boom' : 'AI builds tree'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={aiBusyMode !== null}
          aria-busy={aiBusyMode === 'suggest'}
          onClick={() => void runAiTree('suggest')}
          title={nl ? 'Laat AI losse geuren voorstellen die je zelf toevoegt' : 'Let AI propose individual notes'}
        >
          <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
          {aiBusyMode === 'suggest'
            ? nl ? 'Zoeken…' : 'Thinking…'
            : nl ? 'AI stelt voor' : 'AI suggests'}
        </Button>
        {undoItems !== null && (
          <Button size="sm" variant="quiet" onClick={handleUndo}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {nl ? 'Terugdraaien' : 'Undo'}
          </Button>
        )}
      </div>

      {aiError && (
        <p role="alert" className="mt-2 mb-0 rounded-control border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-[12px] text-danger">
          {aiError}
        </p>
      )}

      {aiNote && !aiError && (
        <p className="mt-2 mb-0 text-[11.5px] leading-snug text-muted">
          <span className="font-medium text-ink">{aiNote.say}</span>
          {aiNote.model && <span> · {formatAiModelBadge(aiNote.model)}</span>}
        </p>
      )}

      {aiSuggestions.length > 0 && (
        <div className="mt-2.5 border-t border-line/70 pt-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[.1em] text-muted">
              {nl ? 'AI-voorstellen (klik om toe te voegen)' : 'AI proposals (click to add)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addAllSuggestions}
                className="text-[11.5px] font-semibold text-accent-ink hover:underline"
              >
                {nl ? 'Alles toevoegen' : 'Add all'}
              </button>
              <button
                type="button"
                onClick={() => setAiSuggestions([])}
                className="text-[11.5px] text-muted hover:text-ink"
              >
                {nl ? 'Sluit' : 'Dismiss'}
              </button>
            </div>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {aiSuggestions.map((s) => {
              const owned = ownedNames.has(norm(s.name));
              return (
                <li
                  key={`${s.position}-${s.name}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-[12px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cx('size-1.5 shrink-0 rounded-full', owned ? 'bg-success' : 'bg-muted/40')}
                        title={owned ? L.scentIdeasOwned : L.scentIdeasNotOwned}
                        aria-hidden="true"
                      />
                      <span className="font-medium text-ink">{s.name}</span>
                      <span className="text-[10.5px] uppercase tracking-wider text-muted">{tierLabel(s.position)}</span>
                    </div>
                    {s.reason && <p className="m-0 mt-0.5 text-[11px] text-muted">{s.reason}</p>}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      place(s.name, s.family, s.position);
                      setAiSuggestions((cur) => cur.filter((x) => norm(x.name) !== norm(s.name)));
                    }}
                  >
                    <Plus className="size-3" aria-hidden="true" />
                    {nl ? 'Toevoegen' : 'Add'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );

  return (
    <section
      className="flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl"
      aria-labelledby="scent-ideas"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="scent-ideas">{L.scentIdeasTitle}</h2>
          {items.length > 0 && (
            <span className="font-mono text-[12px] text-muted tabular-nums">{items.length}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {status === 'error' && (
            <span aria-live="polite" className="text-[12px] text-danger">
              {L.scentIdeasError}
            </span>
          )}
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="size-3.5" aria-hidden="true" />
            {L.scentIdeasEdit}
          </Button>
        </div>
      </div>
      <p className="mt-0 mb-3 text-[12px] leading-snug text-muted">{L.scentIdeasHelp}</p>

      {aiControls}

      {items.length ? (
        <div className="flex-1 divide-y divide-line">
          {POSITIONS.map((tier) => {
            const group = items.filter((item) => item.position === tier);
            return (
              <div key={tier} className="py-2.5 first:pt-0 last:pb-0">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-muted">
                    {tierLabel(tier)}
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {group.length || '—'}
                  </span>
                </div>
                <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-fill">
                  <div
                    className="h-full rounded-full bg-accent/65 transition-all duration-300"
                    style={{ width: `${group.length ? TIER_BAR_WIDTH[tier] : 0}%` }}
                  />
                </div>
                {group.length ? (
                  <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                    {group.map((item) => {
                      const owned = ownedNames.has(norm(item.name));
                      return (
                        <li
                          key={item.id}
                          className="group inline-flex max-w-full items-center gap-1.5 rounded-control border border-line bg-solid py-1 pr-1.5 pl-2.5 text-[12px] leading-none"
                          title={owned ? L.scentIdeasOwned : L.scentIdeasNotOwned}
                        >
                          <span
                            className={cx('size-1.5 shrink-0 rounded-full', owned ? 'bg-success' : 'bg-muted/40')}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-ink">{item.name}</span>
                          {item.family && (
                            <span className="hidden text-[10px] text-muted sm:inline">
                              {scentLabel(item.family, locale)}
                            </span>
                          )}
                          {!owned && (
                            <Link
                              href={`/app/materials/edit/new?name=${encodeURIComponent(item.name)}&pos=${item.position}${item.family ? `&family=${encodeURIComponent(item.family)}` : ''}&lookup=1&returnTo=${encodeURIComponent(`/app/atelier/${formulaId}`)}`}
                              title={`${L.matNew}: ${item.name}`}
                              aria-label={`${L.matNew}: ${item.name}`}
                              className="grid size-4 shrink-0 place-items-center rounded-control text-accent-ink transition-colors hover:bg-tint"
                            >
                              <Plus className="size-3" aria-hidden="true" />
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                            aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                            className="grid size-4 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
                          >
                            <X className="size-3" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <span className="text-[12px] text-muted/70">—</span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4 rounded-control border border-dashed border-line bg-fill/35 p-4">
          <p className="m-0 text-[12px] leading-relaxed text-muted">{L.scentIdeasEmptyCard}</p>
          <div>
            <p className="m-0 mb-2 flex items-center gap-1.5 text-[11px] font-medium text-muted">
              <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
              {L.scentPresetTitle}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ACCORD_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyPreset(preset.items)}
                  className="rounded-control border border-line bg-solid px-2.5 py-1.5 text-[12px] font-medium text-ink transition-colors hover:border-accent/50 hover:bg-fill"
                >
                  {L[preset.key]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {items.length > 0 && openLabHref && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <span className="text-[12px] text-muted">
            {L.scentReadyCount
              .replace('{n}', String(readyInCollection))
              .replace('{total}', String(items.length))}
          </span>
          <Link
            href={openLabHref}
            onClick={(event) => {
              if (openLabHref.includes('tab=lab')) {
                event.preventDefault();
                window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
              }
            }}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent-ink transition-colors hover:underline"
          >
            {L.scentOpenInLab}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-2 sm:items-center sm:p-4">
          <button type="button" aria-label={L.scentIdeasDone} className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scent-dialog"
            className="animate-rise relative flex h-[92vh] w-[min(1080px,96vw)] flex-col overflow-hidden rounded-shell border border-line bg-solid shadow-lift md:h-[min(88vh,780px)]"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="min-w-0">
                <h2 id="scent-dialog" className="m-0 text-[17px]">
                  {L.scentIdeasDialogTitle}
                </h2>
                <p className="mt-0.5 mb-0 text-[12px] leading-snug text-muted">{L.scentIdeasDialogHelp}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2.5">
                {status === 'error' && (
                  <span aria-live="polite" className="hidden text-[12px] text-danger sm:inline">
                    {L.scentIdeasError}
                  </span>
                )}
                {effectiveAi && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={aiBusyMode !== null}
                    onClick={() => void runAiTree('build')}
                  >
                    <Wand2 className="size-3.5 text-accent-ink" aria-hidden="true" />
                    {aiBusyMode === 'build' ? (nl ? 'Bouwen…' : 'Building…') : nl ? 'AI bouwt boom' : 'AI builds tree'}
                  </Button>
                )}
                <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                  {L.scentIdeasDone}
                </Button>
              </div>
            </div>

            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)] md:overflow-hidden">
              {/* Links: zoeken, filteren op laag en familie, dan je geuren. Slepen of klikken zet ze rechts. */}
              <div className="flex min-h-0 flex-col gap-2">
                <div className="flex flex-col gap-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={L.scentIdeasSearch}
                      aria-label={L.scentIdeasSearch}
                      autoComplete="off"
                      className="h-8 pr-2 pl-8 text-[12px]"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <Select
                      value={level}
                      aria-label={L.scentIdeasLevel}
                      onChange={(event) => setLevel(event.target.value as Level)}
                      className="h-8 min-w-0 flex-1 px-2 text-[12px]"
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
                      className="h-8 min-w-0 flex-1 px-2 text-[12px]"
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
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {L.scentIdeasOwnedCount.replace('{n}', String(ownedTotal))}
                  </span>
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
                            className="flex w-full cursor-grab items-center justify-between gap-2 rounded-control border border-line bg-solid px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-tint hover:text-accent-ink focus-visible:ring-3 focus-visible:ring-accent/25 focus-visible:outline-none active:cursor-grabbing"
                          >
                            <span className="truncate font-medium">{entry.name}</span>
                            <span
                              className={cx(
                                'inline-flex shrink-0 items-center gap-1 text-[10px] leading-none',
                                entry.owned ? 'font-semibold text-success' : 'text-muted',
                              )}
                            >
                              {entry.owned && <Check className="size-3" aria-hidden="true" />}
                              {entry.owned ? L.scentIdeasOwned : L.scentIdeasNotOwned}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="m-0 p-2 text-[12px] text-muted">{L.scentIdeasNoMatch}</p>
                  )}
                </div>

                {creating ? (
                  <div className="rounded-control border border-line bg-fill/40 p-2.5">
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
                        className="h-8 min-w-0 flex-1 px-2 text-[12px]"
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
                    <Plus className="size-3.5" aria-hidden="true" />
                    {L.scentIdeasCreateCta}
                  </Button>
                )}
              </div>

              {/* Rechts: de piramide, laag op laag, met de top bovenaan. Sleep een kaartje naar de laag waar het hoort. */}
              <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto md:h-full">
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
                        'mx-auto flex min-h-[100px] w-full flex-col rounded-card border border-dashed p-3 transition-colors md:min-h-0',
                        over === tier ? 'border-accent bg-tint/60' : 'border-line bg-fill/35',
                        tier === 'top' && 'md:w-[62%] md:flex-[0.85]',
                        tier === 'heart' && 'md:w-[82%] md:flex-[1]',
                        tier === 'base' && 'md:flex-[1.2]',
                      )}
                    >
                      <div className="mb-2 flex items-baseline justify-between gap-2 px-0.5">
                        <p className="m-0 text-[10px] font-semibold uppercase tracking-[.14em] text-muted">{tierLabel(tier)}</p>
                        <span className="font-mono text-[11px] text-muted tabular-nums">{group.length}</span>
                      </div>
                      {group.length ? (
                        <ul className="m-0 flex min-h-0 list-none flex-wrap content-start gap-1.5 overflow-y-auto p-0">
                          {group.map((item) => {
                            const owned = ownedNames.has(norm(item.name));
                            return (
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
                                className="flex max-w-full cursor-grab items-center gap-1.5 rounded-control border border-line bg-solid py-1 pr-1.5 pl-2.5 text-[12px] active:cursor-grabbing"
                              >
                                <span
                                  className={cx('size-1.5 shrink-0 rounded-full', owned ? 'bg-success' : 'bg-muted/40')}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 truncate font-medium">{item.name}</span>
                                {item.family && (
                                  <span className="shrink-0 text-[10px] text-muted">{scentLabel(item.family, locale)}</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void commit(items.filter((entry) => entry.id !== item.id))}
                                  aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                                  className="grid size-4 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink"
                                >
                                  <X className="size-3" aria-hidden="true" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="m-0 px-0.5 text-[12px] leading-snug text-muted">{L.scentIdeasDropHere}</p>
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
