'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bookmark, BookmarkCheck, Check, GripHorizontal, HelpCircle, MessageCircleQuestion, Plus, X } from 'lucide-react';
import { AutoTextarea, cx } from '@/components/ui';
import { QUESTIONS, QUESTION_KEYS, type BoardQuestionPrefs, type CustomQuestion, type IdeaBoardData, type IdeaNote, type QuestionKey } from '@/lib/formulas/ideaBoard';

/* Pastelkaartjes met donkere tekst: leesbaar in licht en donker thema. */
export const NOTE_COLORS = [
  { key: 'sun', bg: '#FFF4C9', edge: '#EFD98C' },
  { key: 'rose', bg: '#FFE1E6', edge: '#F3B8C2' },
  { key: 'mint', bg: '#DCF3E4', edge: '#A9D9BD' },
  { key: 'sky', bg: '#DDEDFB', edge: '#AFCFEC' },
  { key: 'lilac', bg: '#EBE3FA', edge: '#C9B7EA' },
] as const;

/** Elke vraag heeft een vaste kleur, zodat je ze op het bord herkent. */
const QUESTION_COLOR: Record<QuestionKey, IdeaNote['color']> = {
  goal: 'sky',
  moment: 'sun',
  feeling: 'rose',
  wearer: 'mint',
  reference: 'lilac',
  avoid: 'rose',
};

export const MAX_NOTES = 40;
const tone = (key: string) => NOTE_COLORS.find((color) => color.key === key) ?? NOTE_COLORS[0];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const noteId = () => (globalThis.crypto?.randomUUID?.() ?? `n${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

/** Zoekt de plek op het bord die het verst van de andere kaartjes ligt. */
export function freeSpot(existing: { x: number; y: number }[]): { x: number; y: number } {
  let best = { x: 50, y: 50 };
  let bestDistance = -1;
  for (const y of [18, 42, 66, 86]) {
    for (const x of [14, 33, 52, 71, 88]) {
      const distance = existing.length ? Math.min(...existing.map((e) => Math.hypot((e.x - x) * 1.4, e.y - y))) : 100;
      if (distance > bestDistance) {
        bestDistance = distance;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Zet vraagkaartjes op het bord voor antwoorden die nog geen kaartje hebben. */
export function pinAnswered(board: IdeaBoardData, keys: readonly QuestionKey[] = QUESTION_KEYS): IdeaNote[] {
  const notes = [...board.notes];
  for (const key of keys) {
    if (!board.answers?.[key]?.trim() || notes.some((note) => note.q === key) || notes.length >= MAX_NOTES) continue;
    notes.push({ id: noteId(), text: '', q: key, color: QUESTION_COLOR[key], ...freeSpot(notes) });
  }
  return notes;
}

/**
 * Het ideeënbord: vrije kaartjes en vraagkaartjes die je over een raster sleept.
 * Op een smal scherm staan ze gewoon onder elkaar.
 */
export default function IdeaCanvas({
  board,
  update,
  nl,
  freshKeys,
  questions = { hidden: [], custom: [] },
  onRemember,
}: {
  board: IdeaBoardData;
  update: (recipe: (current: IdeaBoardData) => IdeaBoardData) => void;
  nl: boolean;
  /** Kaartjes die Lumen net invulde: krijgen een korte oplichting. */
  freshKeys: Set<string>;
  /** Je vraagvoorkeuren uit de instellingen: verborgen vragen en eigen vragen. */
  questions?: BoardQuestionPrefs;
  /** Bewaart een eigen vraag voor al je ideeën; geeft de nieuwe sleutel terug. */
  onRemember?: (note: IdeaNote) => Promise<string | null>;
}) {
  const lang = nl ? 'nl' : 'en';
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [front, setFront] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const notes = board.notes;
  const pinned = new Set(notes.map((note) => note.q).filter(Boolean) as QuestionKey[]);
  const hidden = new Set(questions.hidden);
  const open = QUESTION_KEYS.filter((key) => !pinned.has(key) && !hidden.has(key));
  const openCustom = questions.custom.filter((custom) => !notes.some((note) => note.cq === custom.id));
  const [askFocus, setAskFocus] = useState<string | null>(null);
  const [remembering, setRemembering] = useState<string | null>(null);
  const full = notes.length >= MAX_NOTES;

  useEffect(() => {
    if (!askFocus) return;
    canvas.current?.querySelector<HTMLTextAreaElement>(`[data-ask="${askFocus}"]`)?.focus();
    setAskFocus(null);
  }, [askFocus]);

  useEffect(() => {
    if (!focusId) return;
    canvas.current?.querySelector<HTMLTextAreaElement>(`[data-note="${focusId}"]`)?.focus();
    setFocusId(null);
  }, [focusId]);

  const setNotes = (recipe: (current: IdeaNote[]) => IdeaNote[]) => update((current) => ({ ...current, notes: recipe(current.notes) }));
  const patch = (id: string, change: Partial<IdeaNote>) => setNotes((current) => current.map((note) => (note.id === id ? { ...note, ...change } : note)));

  const addFree = () => {
    if (full) return;
    const id = noteId();
    setNotes((current) => [...current, { id, text: '', color: (['sun', 'mint', 'lilac', 'sky', 'rose'] as const)[current.length % 5], ...freeSpot(current) }]);
    const note = { id };
    setFront(note.id);
    setFocusId(note.id);
  };

  const addQuestion = (key: QuestionKey) => {
    if (full || pinned.has(key)) return;
    const id = noteId();
    setNotes((current) => (current.some((entry) => entry.q === key) ? current : [...current, { id, text: '', q: key, color: QUESTION_COLOR[key], ...freeSpot(current) }]));
    const note = { id };
    setFront(note.id);
    setFocusId(note.id);
  };

  /** Een eigen vraag: leeg om zelf te typen, of uit je vaste lijst. */
  const addAsk = (custom?: CustomQuestion) => {
    if (full) return;
    const id = noteId();
    setNotes((current) =>
      custom && current.some((entry) => entry.cq === custom.id)
        ? current
        : [...current, { id, text: '', ask: custom?.question ?? '', ...(custom ? { cq: custom.id } : {}), color: 'lilac', ...freeSpot(current) }],
    );
    setFront(id);
    if (custom) setFocusId(id);
    else setAskFocus(id);
  };

  const remember = async (note: IdeaNote) => {
    if (!onRemember || remembering) return;
    setRemembering(note.id);
    const cq = await onRemember(note);
    setRemembering(null);
    if (cq) patch(note.id, { cq });
  };

  const remove = (note: IdeaNote) =>
    update((current) => ({
      ...current,
      notes: current.notes.filter((entry) => entry.id !== note.id),
      answers: note.q ? { ...current.answers, [note.q]: '' } : current.answers,
    }));

  const startDrag = (event: React.PointerEvent<HTMLElement>, note: IdeaNote) => {
    if ((event.pointerType === 'mouse' && event.button !== 0) || window.matchMedia('(max-width: 639px)').matches) return;
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { id: note.id, sx: event.clientX, sy: event.clientY, ox: note.x, oy: note.y, w: rect.width, h: rect.height };
    setDragging(note.id);
    setFront(note.id);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: React.PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    patch(current.id, {
      x: clamp(current.ox + ((event.clientX - current.sx) / current.w) * 100, 9, 91),
      y: clamp(current.oy + ((event.clientY - current.sy) / current.h) * 100, 10, 90),
    });
  };
  const endDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div>
      {/* Gereedschap: vrij kaartje of een vraag op het bord zetten. */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addFree}
          disabled={full}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-medium text-solid transition-transform active:scale-95 disabled:opacity-40"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          {nl ? 'Kaartje' : 'Card'}
        </button>
        <button
          type="button"
          onClick={() => addAsk()}
          disabled={full}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-solid px-3.5 text-[13px] font-medium text-ink transition-[transform,background] hover:bg-fill active:scale-95 disabled:opacity-40"
        >
          <MessageCircleQuestion className="size-3.5" aria-hidden="true" />
          {nl ? 'Eigen vraag' : 'Own question'}
        </button>
        {open.length + openCustom.length > 0 && (
          <>
            <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
            <span className="text-[12.5px] text-muted">{nl ? 'Vraag erbij:' : 'Add a question:'}</span>
            {open.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => addQuestion(key)}
                disabled={full}
                className="inline-flex h-8 animate-pop-in items-center gap-1.5 rounded-full border border-line bg-solid px-3 text-[12.5px] text-ink transition-[transform,background] hover:bg-fill active:scale-95"
              >
                <span className="size-2 rounded-full" style={{ background: tone(QUESTION_COLOR[key]).edge }} aria-hidden="true" />
                {QUESTIONS[key][lang].label}
              </button>
            ))}
            {openCustom.map((custom) => (
              <button
                key={custom.id}
                type="button"
                onClick={() => addAsk(custom)}
                disabled={full}
                title={custom.question}
                className="inline-flex h-8 animate-pop-in items-center gap-1.5 rounded-full border border-dashed border-line bg-solid px-3 text-[12.5px] text-ink transition-[transform,background] hover:bg-fill active:scale-95"
              >
                <span className="size-2 rounded-full" style={{ background: tone('lilac').edge }} aria-hidden="true" />
                {custom.label}
              </button>
            ))}
          </>
        )}
      </div>

      <div
        ref={canvas}
        className={cx(
          'relative flex flex-col gap-3 rounded-card border border-line p-3',
          'bg-[radial-gradient(circle_at_1px_1px,var(--line)_1px,transparent_0)] [background-size:22px_22px]',
          'sm:block sm:h-[460px] sm:overflow-hidden sm:p-0',
        )}
      >
        {!notes.length && (
          <div className="grid place-items-center px-6 py-10 text-center sm:absolute sm:inset-0">
            <div className="max-w-[360px]">
              <HelpCircle className="mx-auto size-6 text-muted/60" aria-hidden="true" />
              <p className="mt-2 mb-0 text-[14px] font-medium text-ink">{nl ? 'Je bord is nog leeg' : 'Your board is empty'}</p>
              <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-muted">
                {nl
                  ? 'Zet een vraag op het bord (begin met het doel) of schrijf een vrij kaartje: een geur, een plek, een herinnering.'
                  : 'Pin a question (start with the purpose) or write a free card: a scent, a place, a memory.'}
              </p>
              <button
                type="button"
                onClick={() => addQuestion('goal')}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-transform active:scale-95"
              >
                {nl ? 'Begin met het doel' : 'Start with the purpose'}
              </button>
            </div>
          </div>
        )}

        {notes.map((note) => {
          const color = tone(note.color);
          const question = note.q ? QUESTIONS[note.q][lang] : null;
          const value = note.q ? (board.answers?.[note.q] ?? '') : note.text;
          const isAsk = note.ask !== undefined && !note.q;
          const answered = Boolean((question || isAsk) && value.trim());
          const fresh = note.q ? freshKeys.has(note.q) : freshKeys.has(note.id);
          return (
            <article
              key={note.id}
              onPointerDown={() => setFront(note.id)}
              style={{ '--x': `${note.x}%`, '--y': `${note.y}%`, background: color.bg, borderColor: color.edge } as CSSProperties}
              className={cx(
                'group w-full animate-pop-in rounded-[12px] border text-[#2b2620]',
                'sm:absolute sm:top-[var(--y)] sm:left-[var(--x)] sm:w-[208px] sm:-translate-x-1/2 sm:-translate-y-1/2',
                dragging === note.id
                  ? 'z-30 rotate-[-1.5deg] shadow-[0_18px_36px_rgba(20,18,15,.24)]'
                  : 'shadow-[0_8px_20px_rgba(20,18,15,.12)] transition-[box-shadow,rotate] duration-200',
                front === note.id && dragging !== note.id && 'z-20',
                fresh && 'ring-2 ring-accent/50',
              )}
            >
              <header
                onPointerDown={(event) => startDrag(event, note)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="flex items-start gap-1.5 px-3 pt-2.5 sm:cursor-grab sm:touch-none sm:active:cursor-grabbing"
              >
                {question ? (
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#2b2620]/60">
                      {question.label}
                      <span
                        className={cx(
                          'grid size-3.5 place-items-center rounded-full bg-[#248a3d] text-white transition-all duration-300',
                          answered ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                    </span>
                    <p className="m-0 mt-0.5 text-[13px] leading-snug font-semibold">{question.question}</p>
                  </div>
                ) : isAsk ? (
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#2b2620]/60">
                      {questions.custom.find((custom) => custom.id === note.cq)?.label ?? (nl ? 'Eigen vraag' : 'Own question')}
                      <span
                        className={cx(
                          'grid size-3.5 place-items-center rounded-full bg-[#248a3d] text-white transition-all duration-300',
                          answered ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
                        )}
                        aria-hidden="true"
                      >
                        <Check className="size-2.5" strokeWidth={3} />
                      </span>
                    </span>
                    <AutoTextarea
                      data-ask={note.id}
                      value={note.ask ?? ''}
                      maxLength={160}
                      minRows={1}
                      aria-label={nl ? 'Je vraag' : 'Your question'}
                      placeholder={nl ? 'Typ je vraag…' : 'Type your question…'}
                      onPointerDown={(event) => event.stopPropagation()}
                      onChange={(event) => patch(note.id, { ask: event.target.value.replace(/\n/g, ' ').slice(0, 160) })}
                      onFocus={() => setFront(note.id)}
                      className="m-0 mt-0.5 block w-full bg-transparent p-0 text-[13px] leading-snug font-semibold text-[#2b2620] placeholder:font-normal placeholder:text-[#2b2620]/40 focus:outline-none"
                    />
                  </div>
                ) : (
                  <GripHorizontal className="mt-0.5 size-4 flex-1 text-[#2b2620]/30 max-sm:hidden" aria-hidden="true" />
                )}
                {isAsk && onRemember && note.ask?.trim() && (
                  <button
                    type="button"
                    aria-label={note.cq ? (nl ? 'Staat in je vaste vragen' : 'In your saved questions') : nl ? 'Bewaar voor al je ideeën' : 'Save for all your ideas'}
                    title={note.cq ? (nl ? 'Staat in je vaste vragen' : 'In your saved questions') : nl ? 'Bewaar voor al je ideeën' : 'Save for all your ideas'}
                    disabled={Boolean(note.cq) || remembering === note.id}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => remember(note)}
                    className={cx(
                      '-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[#2b2620]/50 transition hover:bg-black/10 hover:text-[#2b2620] disabled:hover:bg-transparent',
                      !note.cq && 'sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100',
                    )}
                  >
                    {note.cq ? <BookmarkCheck className="size-3.5" aria-hidden="true" /> : <Bookmark className="size-3.5" aria-hidden="true" />}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={nl ? 'Kaartje verwijderen' : 'Remove card'}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => remove(note)}
                  className="-mt-0.5 -mr-1.5 ml-auto grid size-6 shrink-0 place-items-center rounded-full text-[#2b2620]/50 transition hover:bg-black/10 hover:text-[#2b2620] sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </header>

              <AutoTextarea
                data-note={note.id}
                value={value}
                maxLength={600}
                minRows={2}
                placeholder={question ? question.hint : isAsk ? (nl ? 'Je antwoord…' : 'Your answer…') : nl ? 'Een geur, plek of herinnering…' : 'A scent, place or memory…'}
                onChange={(event) =>
                  note.q
                    ? update((current) => ({ ...current, answers: { ...current.answers, [note.q as QuestionKey]: event.target.value.slice(0, 600) } }))
                    : patch(note.id, { text: event.target.value.slice(0, 600) })
                }
                onFocus={() => setFront(note.id)}
                className="block w-full bg-transparent px-3 pt-1 pb-2.5 text-[13px] leading-snug text-[#2b2620] placeholder:text-[#2b2620]/40 focus:outline-none"
              />

              {!note.q && !isAsk && (
                <div className="flex items-center gap-1 border-t border-black/5 px-3 py-1.5 sm:hidden sm:group-focus-within:flex sm:group-hover:flex">
                  {NOTE_COLORS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => patch(note.id, { color: option.key })}
                      aria-label={`${nl ? 'Kleur' : 'Colour'} ${option.key}`}
                      aria-pressed={note.color === option.key}
                      className={cx(
                        'size-4 rounded-full border border-black/10 transition-transform hover:scale-110',
                        note.color === option.key && 'ring-2 ring-[#2b2620]/35 ring-offset-1 ring-offset-transparent',
                      )}
                      style={{ background: option.bg }}
                    />
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-2 mb-0 text-[12px] text-muted max-sm:hidden">
        {nl ? 'Sleep een kaartje aan zijn bovenrand. Alles wordt vanzelf bewaard.' : 'Drag a card by its top edge. Everything saves automatically.'}
      </p>
    </div>
  );
}
