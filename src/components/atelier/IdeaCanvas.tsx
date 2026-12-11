'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bookmark, BookmarkCheck, Check, GripHorizontal, MessageCircleQuestion, Plus, Shuffle, Sparkles, SplitSquareHorizontal, X } from 'lucide-react';
import { AutoTextarea, cx } from '@/components/ui';
import { QUESTIONS, QUESTION_KEYS, drawSpark, pickPairs, type BoardQuestionPrefs, type CustomQuestion, type IdeaBoardData, type IdeaNote, type QuestionKey } from '@/lib/formulas/ideaBoard';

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

/* Elk kaartje hangt een tikje scheef aan zijn eigen punaise; vast per kaartje, zodat het niet verspringt. */
const PIN_COLORS = ['#e5484d', '#3e7bfa', '#30a46c', '#f5b400', '#8e4ec6'];
const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pinOf = (id: string) => PIN_COLORS[hash(id) % PIN_COLORS.length];
const tiltOf = (id: string) => `${((hash(id) >> 3) % 5) - 2}deg`;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const noteId = () => (globalThis.crypto?.randomUUID?.() ?? `n${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

/** Zoekt de plek op het bord die het verst van de andere kaartjes ligt. */
export function freeSpot(existing: { x: number; y: number }[]): { x: number; y: number } {
  let best = { x: 50, y: 50 };
  let bestDistance = -1;
  for (const y of [20, 46, 72]) {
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

  /* ---------- Speelse starters ---------- */
  const [playing, setPlaying] = useState(false);

  /** Trekt een prikkel en legt hem als kaartje op het bord; jij schrijft erbij. */
  const addSpark = () => {
    if (full) return;
    const id = noteId();
    setNotes((current) => [...current, { id, text: '', ask: drawSpark({ ...board, notes: current }, nl), src: 'spark', color: 'sun', ...freeSpot(current) }]);
    setFront(id);
    setFocusId(id);
  };

  const reshuffle = (note: IdeaNote) =>
    update((current) => ({
      ...current,
      notes: current.notes.map((entry) => (entry.id === note.id ? { ...entry, ask: drawSpark(current, nl) } : entry)),
    }));

  /** De keuzes uit dit-of-dat worden één kaartje met jouw richting. */
  const finishPairs = (picks: string[]) => {
    setPlaying(false);
    if (!picks.length || full) return;
    const id = noteId();
    setNotes((current) => [...current, { id, text: picks.join(', '), ask: nl ? 'Dit of dat' : 'This or that', src: 'pick', color: 'sky', ...freeSpot(current) }]);
    setFront(id);
  };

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
      y: clamp(current.oy + ((event.clientY - current.sy) / current.h) * 100, 14, 80),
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
          onClick={addSpark}
          disabled={full}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-solid px-3.5 text-[13px] font-medium text-ink transition-[transform,background] hover:bg-fill active:scale-95 disabled:opacity-40"
        >
          <Shuffle className="size-3.5" aria-hidden="true" />
          {nl ? 'Trek een kaartje' : 'Draw a card'}
        </button>
        <button
          type="button"
          onClick={() => setPlaying(true)}
          disabled={full || playing}
          aria-expanded={playing}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-solid px-3.5 text-[13px] font-medium text-ink transition-[transform,background] hover:bg-fill active:scale-95 disabled:opacity-40"
        >
          <SplitSquareHorizontal className="size-3.5" aria-hidden="true" />
          {nl ? 'Dit of dat' : 'This or that'}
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

      {playing && <ThisOrThat nl={nl} onDone={finishPairs} onCancel={() => setPlaying(false)} />}

      <div
        ref={canvas}
        className={cx(
          'corkboard relative flex flex-col gap-5 rounded-[14px] p-4 pt-6',
          'sm:block sm:h-[480px] sm:overflow-hidden sm:p-0',
        )}
      >
        {!notes.length && !playing && (
          <div className="grid place-items-center px-1 py-4 text-center sm:absolute sm:inset-0 sm:px-4">
            <div className="relative w-full max-w-[480px] rotate-[-0.6deg] rounded-[6px] bg-[#fffdf7] px-5 pt-7 pb-5 text-[#2b2620] shadow-[0_12px_26px_rgba(40,22,8,.32)]">
              <span className="pushpin" style={{ '--pin': '#e5484d' } as CSSProperties} aria-hidden="true" />
              <p className="m-0 text-[15px] font-semibold">{nl ? 'Nog geen idee? Begin met spelen.' : 'No idea yet? Start by playing.'}</p>
              <p className="mt-1 mb-0 text-[12.5px] leading-relaxed text-[#2b2620]/65">
                {nl ? 'Jij bedenkt, het bord vangt het op. Lumen denkt pas mee als er iets van jou staat.' : 'You come up with it, the board catches it. Lumen joins in once something of yours is here.'}
              </p>
              <div className="mt-5 grid gap-3 text-left sm:grid-cols-2">
                <button
                  type="button"
                  onClick={addSpark}
                  className="group rounded-card border border-[#EFD98C] bg-[#FFF4C9] p-4 text-left text-[#2b2620] shadow-[0_8px_20px_rgba(20,18,15,.10)] transition-transform hover:-rotate-1 active:scale-[.98]"
                >
                  <Shuffle className="size-5 text-[#2b2620]/60 transition-transform group-hover:rotate-12" aria-hidden="true" />
                  <span className="mt-2 block text-[14px] font-semibold">{nl ? 'Trek een kaartje' : 'Draw a card'}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-[#2b2620]/65">
                    {nl ? 'Een prikkel om op te reageren: een plek, een kleur, een moment.' : 'A prompt to respond to: a place, a colour, a moment.'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying(true)}
                  className="group rounded-card border border-[#AFCFEC] bg-[#DDEDFB] p-4 text-left text-[#2b2620] shadow-[0_8px_20px_rgba(20,18,15,.10)] transition-transform hover:rotate-1 active:scale-[.98]"
                >
                  <SplitSquareHorizontal className="size-5 text-[#2b2620]/60" aria-hidden="true" />
                  <span className="mt-2 block text-[14px] font-semibold">{nl ? 'Dit of dat' : 'This or that'}</span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-[#2b2620]/65">
                    {nl ? 'Vijf snelle keuzes. Licht of donker, warm of koel…' : 'Five quick choices. Light or dark, warm or cool…'}
                  </span>
                </button>
              </div>
              <button type="button" onClick={() => addQuestion('goal')} className="mt-4 text-[12.5px] font-medium text-[#1d5fbf] hover:underline">
                {nl ? 'Of begin meteen met het doel' : 'Or start right away with the purpose'}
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
              style={{ '--x': `${note.x}%`, '--y': `${clamp(note.y, 14, 80)}%`, '--tilt': tiltOf(note.id), background: color.bg, borderColor: color.edge } as CSSProperties}
              className={cx(
                'group relative w-full animate-pop-in rounded-[12px] border text-[#2b2620]',
                'sm:absolute sm:top-[var(--y)] sm:left-[var(--x)] sm:w-[208px] sm:-translate-x-1/2 sm:-translate-y-1/2',
                dragging === note.id
                  ? 'z-30 rotate-[-1.5deg] shadow-[0_22px_40px_rgba(40,22,8,.40)]'
                  : 'rotate-[var(--tilt)] shadow-[0_10px_18px_rgba(40,22,8,.28)] transition-[box-shadow,rotate] duration-200 focus-within:rotate-0',
                front === note.id && dragging !== note.id && 'z-20',
                note.src === 'lumen' && 'border-dashed',
                fresh && 'ring-2 ring-accent/50',
              )}
            >
              <span className="pushpin" style={{ '--pin': pinOf(note.id) } as CSSProperties} aria-hidden="true" />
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
                      {note.src === 'lumen' && <Sparkles className="size-3" aria-hidden="true" />}
                      {note.src === 'spark' && <Shuffle className="size-3" aria-hidden="true" />}
                      {note.src === 'lumen'
                        ? nl ? 'Lumen vraagt' : 'Lumen asks'
                        : note.src === 'spark'
                          ? nl ? 'Getrokken kaartje' : 'Drawn card'
                          : note.src === 'pick'
                            ? nl ? 'Dit of dat' : 'This or that'
                            : (questions.custom.find((custom) => custom.id === note.cq)?.label ?? (nl ? 'Eigen vraag' : 'Own question'))}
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
                    {note.src === 'spark' || note.src === 'lumen' ? (
                      <p className="m-0 mt-0.5 text-[13px] leading-snug font-semibold">{note.ask}</p>
                    ) : note.src === 'pick' ? null : (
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
                    )}
                  </div>
                ) : (
                  <GripHorizontal className="mt-0.5 size-4 flex-1 text-[#2b2620]/30 max-sm:hidden" aria-hidden="true" />
                )}
                {isAsk && !note.src && onRemember && note.ask?.trim() && (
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
                {note.src === 'spark' && !note.text.trim() && (
                  <button
                    type="button"
                    aria-label={nl ? 'Ander kaartje trekken' : 'Draw another card'}
                    title={nl ? 'Ander kaartje' : 'Another card'}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => reshuffle(note)}
                    className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[#2b2620]/50 transition hover:bg-black/10 hover:text-[#2b2620] active:rotate-180"
                  >
                    <Shuffle className="size-3.5" aria-hidden="true" />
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
                placeholder={
                  question
                    ? question.hint
                    : note.src === 'spark'
                      ? nl ? 'Wat komt er bij je op?' : 'What comes to mind?'
                      : isAsk
                        ? nl ? 'Je antwoord…' : 'Your answer…'
                        : nl ? 'Een geur, plek of herinnering…' : 'A scent, place or memory…'
                }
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

/** Dit of dat: vijf snelle keuzes; wat je kiest wordt een kaartje op het bord. */
function ThisOrThat({ nl, onDone, onCancel }: { nl: boolean; onDone: (picks: string[]) => void; onCancel: () => void }) {
  const [pairs] = useState(() => pickPairs());
  const [round, setRound] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const first = useRef<HTMLButtonElement>(null);
  const lang = nl ? 'nl' : 'en';

  useEffect(() => {
    first.current?.focus();
  }, [round]);

  const choose = (value: string | null) => {
    const next = value ? [...picks, value] : picks;
    if (round + 1 >= pairs.length) {
      onDone(next);
      return;
    }
    setPicks(next);
    setRound(round + 1);
  };

  const [a, b] = pairs[round][lang];
  return (
    <section
      aria-label={nl ? 'Dit of dat' : 'This or that'}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="mb-3 animate-pop-in rounded-card border border-line bg-solid p-4 shadow-soft"
    >
      <div className="flex items-center gap-3">
        <p className="m-0 flex-1 text-[12.5px] text-muted" aria-live="polite">
          {nl ? `Ronde ${round + 1} van ${pairs.length}` : `Round ${round + 1} of ${pairs.length}`}
        </p>
        <div className="flex gap-1" aria-hidden="true">
          {pairs.map((_, i) => (
            <span key={i} className={cx('h-1.5 w-5 rounded-full transition-colors', i < round ? 'bg-accent' : i === round ? 'bg-accent/40' : 'bg-fill')} />
          ))}
        </div>
        <button type="button" onClick={onCancel} aria-label={nl ? 'Stoppen' : 'Stop'} className="grid size-7 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div key={round} className="mt-3 grid animate-pop-in grid-cols-2 gap-3">
        {[a, b].map((option, i) => (
          <button
            key={option}
            ref={i === 0 ? first : undefined}
            type="button"
            onClick={() => choose(option)}
            className={cx(
              'h-20 rounded-card border text-[18px] font-semibold tracking-tight text-[#2b2620] shadow-[0_6px_16px_rgba(20,18,15,.08)] transition-transform hover:-translate-y-0.5 active:scale-[.97] focus-visible:ring-3 focus-visible:ring-accent/40 focus-visible:outline-none',
              i === 0 ? 'border-[#EFD98C] bg-[#FFF4C9]' : 'border-[#C9B7EA] bg-[#EBE3FA]',
            )}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-h-5 text-[12.5px] text-muted">{picks.length ? picks.join(', ') : nl ? 'Kies op gevoel, niet te lang nadenken.' : 'Go with your gut, don’t overthink it.'}</p>
        <button type="button" onClick={() => choose(null)} className="text-[12.5px] font-medium text-muted hover:text-ink">
          {nl ? 'Maakt niet uit' : 'Don’t mind'}
        </button>
      </div>
    </section>
  );
}
