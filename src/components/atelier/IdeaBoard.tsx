'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Info, RotateCcw, Sparkles, X } from 'lucide-react';
import { saveBoard } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { Button, cx } from '@/components/ui';

export interface IdeaNote {
  id: string;
  text: string;
  x: number;
  y: number;
  color: 'sun' | 'rose' | 'mint' | 'sky' | 'lilac';
}
export interface IdeaBoardData {
  notes: IdeaNote[];
}

/* Pastelkaartjes met donkere tekst: leesbaar in licht en donker thema. */
const COLORS = [
  { key: 'sun', bg: '#FFF4C9', edge: '#EFD98C' },
  { key: 'rose', bg: '#FFE1E6', edge: '#F3B8C2' },
  { key: 'mint', bg: '#DCF3E4', edge: '#A9D9BD' },
  { key: 'sky', bg: '#DDEDFB', edge: '#AFCFEC' },
  { key: 'lilac', bg: '#EBE3FA', edge: '#C9B7EA' },
] as const;

const tone = (key: string) => COLORS.find((color) => color.key === key) ?? COLORS[0];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `n${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const MAX_NOTES = 40;

function pickFreeSpot(existing: { x: number; y: number }[]): { x: number; y: number } {
  const candidates: { x: number; y: number }[] = [];
  for (const y of [22, 46, 72]) {
    for (const x of [18, 39, 61, 82]) {
      candidates.push({ x, y });
    }
  }
  let best = candidates[0];
  let bestDist = -1;
  for (const c of candidates) {
    const minDist = existing.length
      ? Math.min(...existing.map((e) => Math.hypot(e.x - c.x, e.y - c.y)))
      : 100;
    if (minDist > bestDist) {
      bestDist = minDist;
      best = c;
    }
  }
  return best;
}

/**
 * Het ideeënbord: kaartjes die je vrij over een raster sleept, zoals een prikbord met post-its.
 * Posities zijn procenten, zodat het bord op elk scherm klopt. Bewaren gaat vanzelf.
 */
export default function IdeaBoard({
  formulaId,
  initial,
  L,
  formulaName = '',
  aiEnabled = true,
  locale = 'nl',
}: {
  formulaId: string;
  initial: IdeaBoardData;
  L: Record<string, string>;
  formulaName?: string;
  aiEnabled?: boolean;
  locale?: string;
}) {
  const ctx = useInspirationContext();
  const [notes, setNotes] = useState<IdeaNote[]>(() => (Array.isArray(initial?.notes) ? initial.notes : []));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMeta, setAiMeta] = useState<{
    say?: string;
    reasoning?: string;
    contextUsed?: string[];
    model?: string | null;
  } | null>(null);
  const [whyOpen, setWhyOpen] = useState(true);
  const [undoNotes, setUndoNotes] = useState<IdeaNote[] | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; w: number; h: number } | null>(null);
  const mounted = useRef(false);

  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;

  useEffect(() => {
    ctx?.setNotes(notes);
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Elke wijziging wordt even later bewaard; tijdens slepen dus één keer, aan het einde. */
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    setStatus('saving');
    const timer = setTimeout(async () => {
      const result = await saveBoard(formulaId, { notes: notes.map(({ id, text, x, y, color }) => ({ id, text, x, y, color })) });
      setStatus(result.ok ? 'saved' : 'error');
    }, 700);
    return () => clearTimeout(timer);
  }, [notes, formulaId]);

  useEffect(() => {
    if (!focusId) return;
    canvas.current?.querySelector<HTMLTextAreaElement>(`[data-note="${focusId}"]`)?.focus();
    setFocusId(null);
  }, [focusId]);

  const add = (text = '', position?: { x: number; y: number }) => {
    if (notes.length >= MAX_NOTES) return;
    const note: IdeaNote = {
      id: uid(),
      text,
      color: COLORS[notes.length % COLORS.length].key,
      x: position?.x ?? clamp(24 + Math.random() * 52, 14, 86),
      y: position?.y ?? clamp(26 + Math.random() * 42, 16, 80),
    };
    setNotes((current) => [...current, note]);
    setFocusId(note.id);
  };

  const runAiMoodboard = async () => {
    if (aiBusy || notes.length >= MAX_NOTES) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'moodboard',
          formulaName: ctx?.formulaName ?? formulaName,
          brief: ctx?.brief ?? '',
          moodboardNotes: notes.map((n) => n.text.trim()).filter(Boolean),
          currentTree: (ctx?.tree ?? []).map((i) => ({
            name: i.name,
            position: i.position,
            family: i.family ?? null,
          })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        reasoning?: string;
        contextUsed?: string[];
        model?: string;
        cards?: { text: string; color: IdeaNote['color'] }[];
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok || !Array.isArray(body.cards) || !body.cards.length) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      setUndoNotes(notes);
      setAiMeta({
        say: body.say,
        reasoning: body.reasoning,
        contextUsed: body.contextUsed,
        model: body.model ?? null,
      });
      setWhyOpen(true);
      setNotes((current) => {
        const placed = [...current];
        for (const c of body.cards ?? []) {
          if (placed.length >= MAX_NOTES) break;
          const pos = pickFreeSpot(placed);
          placed.push({
            id: uid(),
            text: c.text,
            color: c.color,
            x: pos.x,
            y: pos.y,
          });
        }
        return placed;
      });
    } catch {
      setAiError(nl ? 'Netwerkfout bij het maken van kaartjes.' : 'Network error generating cards.');
    } finally {
      setAiBusy(false);
    }
  };

  const update = (id: string, patch: Partial<IdeaNote>) => setNotes((current) => current.map((note) => (note.id === id ? { ...note, ...patch } : note)));
  const remove = (id: string) => setNotes((current) => current.filter((note) => note.id !== id));

  const startDrag = (event: React.PointerEvent<HTMLDivElement>, note: IdeaNote) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { id: note.id, sx: event.clientX, sy: event.clientY, ox: note.x, oy: note.y, w: rect.width, h: rect.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    update(current.id, {
      x: clamp(current.ox + ((event.clientX - current.sx) / current.w) * 100, 11, 89),
      y: clamp(current.oy + ((event.clientY - current.sy) / current.h) * 100, 13, 85),
    });
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const seeds = [
    { text: L.ideaSeed1, x: 30, y: 34 },
    { text: L.ideaSeed2, x: 70, y: 34 },
    { text: L.ideaSeed3, x: 50, y: 68 },
  ];

  return (
    <section className="mb-4 min-w-0 rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl" aria-labelledby="idea-board">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[11px] font-semibold text-accent-ink tabular-nums">03</span>
            <h2 id="idea-board">{L.ideaBoardTitle}</h2>
            {notes.length > 0 && (
              <span className="font-mono text-[11px] text-muted tabular-nums">{notes.length}</span>
            )}
            {status === 'saving' && (
              <span className="text-[11px] text-muted">{nl ? 'Opslaan…' : 'Saving…'}</span>
            )}
            {status === 'saved' && (
              <span className="text-[11px] text-muted">{nl ? 'Opgeslagen' : 'Saved'}</span>
            )}
          </div>
          <p className="mt-1 mb-0 text-[12px] text-muted">{L.ideaBoardHelp}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status === 'error' && (
            <span aria-live="polite" className="text-[12px] text-danger">
              {L.ideaBoardError}
            </span>
          )}
          {undoNotes !== null && (
            <Button
              size="sm"
              variant="quiet"
              onClick={() => {
                setNotes(undoNotes);
                setUndoNotes(null);
                setAiMeta(null);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {nl ? 'Terugdraaien' : 'Undo'}
            </Button>
          )}
          {effectiveAi && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void runAiMoodboard()}
              disabled={aiBusy || notes.length >= MAX_NOTES}
              aria-busy={aiBusy}
            >
              <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
              {aiBusy ? (nl ? 'Kaartjes maken…' : 'Creating…') : nl ? 'AI kaartjes' : 'AI cards'}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => add()} disabled={notes.length >= MAX_NOTES}>
            + {L.ideaBoardAdd}
          </Button>
        </div>
      </div>

      {aiError && (
        <p role="alert" className="mt-0 mb-3 rounded-control border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
          {aiError}
        </p>
      )}

      {aiMeta && !aiError && (
        <div className="mb-3 rounded-control border border-line bg-fill/50 px-3 py-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate font-medium text-ink">
              {aiMeta.say || (nl ? 'Moodboard-kaartjes toegevoegd.' : 'Moodboard cards added.')}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {aiMeta.model && (
                <span className="font-mono text-[10.5px] text-muted">{formatAiModelBadge(aiMeta.model)}</span>
              )}
              {(aiMeta.reasoning || aiMeta.contextUsed?.length) && (
                <button
                  type="button"
                  onClick={() => setWhyOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink hover:underline"
                >
                  <Info className="size-3" aria-hidden="true" />
                  {nl ? 'Waarom?' : 'Why?'}
                  {whyOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                </button>
              )}
              <button
                type="button"
                aria-label={nl ? 'Sluit' : 'Dismiss'}
                onClick={() => setAiMeta(null)}
                className="grid size-5 place-items-center rounded-control text-muted hover:bg-fill hover:text-ink"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>
          {whyOpen && (aiMeta.reasoning || aiMeta.contextUsed?.length) && (
            <div className="mt-1.5 border-t border-line/70 pt-1.5 text-[11.5px] leading-relaxed text-muted">
              {aiMeta.reasoning && <p className="m-0 text-ink/90">{aiMeta.reasoning}</p>}
              {aiMeta.contextUsed && aiMeta.contextUsed.length > 0 && (
                <p className="m-0 mt-1 text-[10.5px] text-muted">
                  <span className="font-semibold text-ink/80">{nl ? 'Gebruikte context: ' : 'Context used: '}</span>
                  {aiMeta.contextUsed.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Op smalle schermen schuift het bord mee in plaats van de kaartjes op elkaar te stapelen. */}
      <div className="relative min-w-0">
      <div className="overflow-x-auto rounded-card border border-line">
      <div
        ref={canvas}
        className="relative h-[440px] min-w-[560px] touch-pan-y overflow-hidden bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] [background-size:22px_22px] sm:h-[520px] sm:min-w-0"
      >
        {!notes.length && (
          <div className="absolute inset-0 grid place-items-center p-6">
            <div className="max-w-[380px] text-center">
              <p className="text-[13px] font-medium text-muted">{L.ideaBoardStart}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {seeds.map((seed) => (
                  <button
                    key={seed.text}
                    type="button"
                    onClick={() => add(seed.text, { x: seed.x, y: seed.y })}
                    className="rounded-full border border-line bg-solid px-3 py-1 text-[12px] text-muted transition-colors hover:bg-fill hover:text-ink"
                  >
                    {seed.text}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {notes.map((note) => {
          const color = tone(note.color);
          return (
            <div
              key={note.id}
              className="group absolute w-[170px] rounded-[10px] sm:w-[190px] shadow-[0_10px_24px_rgba(20,18,15,.14)] transition-shadow focus-within:shadow-[0_14px_30px_rgba(20,18,15,.2)]"
              style={{ left: `${note.x}%`, top: `${note.y}%`, transform: 'translate(-50%,-50%)', background: color.bg, border: `1px solid ${color.edge}` }}
            >
              <div
                onPointerDown={(event) => startDrag(event, note)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                title={L.ideaBoardDrag}
                className="flex cursor-grab touch-none items-center justify-between px-1.5 pt-1.5 active:cursor-grabbing"
              >
                <span className="flex gap-0.5 px-1 text-[#6b6152]/50" aria-hidden="true">
                  <i className="block size-1 rounded-full bg-current" />
                  <i className="block size-1 rounded-full bg-current" />
                  <i className="block size-1 rounded-full bg-current" />
                </span>
                <button
                  type="button"
                  aria-label={L.ideaBoardDelete}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => remove(note.id)}
                  className="grid size-5 place-items-center rounded-full text-[14px] leading-none text-[#6b6152]/70 transition-colors hover:bg-black/10 hover:text-[#2b2620]"
                >
                  ×
                </button>
              </div>

              <textarea
                data-note={note.id}
                value={note.text}
                rows={3}
                maxLength={600}
                placeholder={L.ideaBoardNotePh}
                onChange={(event) => update(note.id, { text: event.target.value })}
                className="mt-0.5 max-h-[150px] min-h-[64px] w-full resize-none bg-transparent px-2.5 pb-1 text-[13px] leading-snug text-[#2b2620] placeholder:text-[#2b2620]/40 focus:outline-none"
              />

              <div className="flex items-center gap-1 px-2 pb-1.5">
                {COLORS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => update(note.id, { color: option.key })}
                    aria-label={`${L.ideaBoardColor}: ${option.key}`}
                    aria-pressed={note.color === option.key}
                    className={cx('size-3.5 rounded-full border border-black/10 transition-transform hover:scale-110', note.color === option.key && 'ring-2 ring-[#2b2620]/35')}
                    style={{ background: option.bg }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-surface to-transparent sm:hidden" aria-hidden="true" />
      </div>
    </section>
  );
}
