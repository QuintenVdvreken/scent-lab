'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bookmark, BookmarkCheck, Check, ExternalLink, GripHorizontal, ImagePlus, Link2, MessageCircleQuestion, Music, Palette, Pencil, Plus, Shuffle, Sparkles, SplitSquareHorizontal, X } from 'lucide-react';
import { AutoTextarea, buttonClass, cx } from '@/components/ui';
import { QUESTIONS, QUESTION_KEYS, cleanUrl, drawSpark, isMusicUrl, pickPairs, type BoardQuestionPrefs, type CustomQuestion, type IdeaBoardData, type IdeaNote, type QuestionKey } from '@/lib/formulas/ideaBoard';
import { removeBoardImage, signBoardImages, uploadBoardImage } from '@/app/actions/formulas';
import { shrinkPhoto } from '@/lib/media/shrink';
import { pushToast } from '@/components/ui/ToastProvider';
import { en as cEn, nl as cNl } from '@/lib/utils/i18n/wp/c';
import { MenuButton } from './MenuButton';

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
/* Stille starters op het lege bord: tekstlinks op het papier, licht en donker leesbaar, minstens 24 px hoog. */
const starterLink = 'inline-flex min-h-7 items-center gap-1 rounded-control px-1.5 font-medium text-[#1d5fbf] hover:underline dark:text-[#8db8f2] [&_svg]:shrink-0';
const tone = (key: string) => NOTE_COLORS.find((color) => color.key === key) ?? NOTE_COLORS[0];

/* Elk kaartje hangt een tikje scheef aan zijn eigen punaise; vast per kaartje, zodat het niet verspringt. */
const PIN_COLORS = ['#c8564f', '#4f74b8', '#4d8a64', '#c4952f', '#7f63ad'];
const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pinOf = (id: string) => PIN_COLORS[hash(id) % PIN_COLORS.length];
const tiltOf = (id: string) => `${(((hash(id) >> 3) % 5) - 2) * 0.5}deg`;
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
  aiEnabled = true,
  seedUrls,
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
  /** Zonder Lumen beloven we ook niet dat ze reageert. */
  aiEnabled?: boolean;
  /** Al ondertekende links naar foto's op het bord, zodat ze meteen verschijnen. */
  seedUrls?: Record<string, string>;
}) {
  const lang = nl ? 'nl' : 'en';
  const C = nl ? cNl : cEn;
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
    canvas.current!.querySelector<HTMLTextAreaElement>(`[data-ask="${askFocus}"]`)?.focus();
    setAskFocus(null);
  }, [askFocus]);

  useEffect(() => {
    if (!focusId) return;
    canvas.current!.querySelector<HTMLTextAreaElement>(`[data-note="${focusId}"]`)?.focus();
    setFocusId(null);
  }, [focusId]);

  const setNotes = (recipe: (current: IdeaNote[]) => IdeaNote[]) => update((current) => ({ ...current, notes: recipe(current.notes) }));
  const patch = (id: string, change: Partial<IdeaNote>) => setNotes((current) => current.map((note) => (note.id === id ? { ...note, ...change } : note)));

  /* De knoppen die kaartjes toevoegen zijn uitgeschakeld zodra het bord vol is (of staan alleen op het lege bord). */
  const addFree = () => {
    const id = noteId();
    setNotes((current) => [...current, { id, text: '', color: (['sun', 'mint', 'lilac', 'sky', 'rose'] as const)[current.length % 5], ...freeSpot(current) }]);
    const note = { id };
    setFront(note.id);
    setFocusId(note.id);
  };

  /* Het menu toont alleen vragen die nog niet op het bord staan. */
  const addQuestion = (key: QuestionKey) => {
    const id = noteId();
    setNotes((current) => (current.some((entry) => entry.q === key) ? current : [...current, { id, text: '', q: key, color: QUESTION_COLOR[key], ...freeSpot(current) }]));
    const note = { id };
    setFront(note.id);
    setFocusId(note.id);
  };

  /** Een eigen vraag: leeg om zelf te typen, of uit je vaste lijst. */
  const addAsk = (custom?: CustomQuestion) => {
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
    if (remembering) return;
    setRemembering(note.id);
    /* De bewaarknop staat er alleen als onRemember is meegegeven. */
    const cq = await onRemember!(note);
    setRemembering(null);
    if (cq) patch(note.id, { cq });
  };

  const remove = (note: IdeaNote) => {
    update((current) => ({
      ...current,
      notes: current.notes.filter((entry) => entry.id !== note.id),
      answers: note.q ? { ...current.answers, [note.q]: '' } : current.answers,
    }));
    if (note.img) void removeBoardImage(note.img);
  };

  /* ---------- Moodboard: foto's, kleuren en links ---------- */
  const fileInput = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<Record<string, string>>(seedUrls ?? {});
  const [uploading, setUploading] = useState(0);
  const [editLink, setEditLink] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  const imagePaths = notes.map((note) => note.img).filter(Boolean).join('|');
  useEffect(() => {
    const missing = imagePaths.split('|').filter((path) => path && !urls[path]);
    if (!missing.length) return;
    let live = true;
    signBoardImages(missing)
      .then((signed) => live && setUrls((current) => ({ ...current, ...signed })))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imagePaths]);

  const addImages = async (files: File[]) => {
    const images = files.filter((file) => file.type.startsWith('image/')).slice(0, Math.max(0, MAX_NOTES - notes.length));
    if (!images.length) return;
    setUploading((n) => n + images.length);
    for (const file of images) {
      try {
        const blob = await shrinkPhoto(file, 1400);
        const fd = new FormData();
        fd.set('photo', new File([blob], 'board.jpg', { type: 'image/jpeg' }));
        const res = await uploadBoardImage(fd);
        if (!res.ok || !res.path) throw new Error('upload');
        if (res.url) setUrls((current) => ({ ...current, [res.path!]: res.url! }));
        const id = noteId();
        setNotes((current) => (current.length >= MAX_NOTES ? current : [...current, { id, text: '', kind: 'image', img: res.path, color: 'sun', ...freeSpot(current) }]));
        setFront(id);
      } catch {
        pushToast({ message: nl ? 'Deze foto kon niet op het bord. Kies een JPG, PNG of WebP tot 5 MB.' : 'This photo couldn’t be added. Choose a JPG, PNG or WebP up to 5 MB.', tone: 'bad' });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const addSwatch = () => {
    const id = noteId();
    const hex = ['#c9a27e', '#7d8c6a', '#b86a6a', '#6c7fa6', '#e2c178'][notes.length % 5];
    setNotes((current) => [...current, { id, text: '', kind: 'swatch', hex, color: 'sun', ...freeSpot(current) }]);
    setFront(id);
    setFocusId(id);
  };

  const addLink = () => {
    const id = noteId();
    setNotes((current) => [...current, { id, text: '', kind: 'link', url: '', color: 'sky', ...freeSpot(current) }]);
    setFront(id);
    setEditLink(id);
  };

  /* ---------- Speelse starters ---------- */
  const [playing, setPlaying] = useState(false);

  /** Trekt een prikkel en legt hem als kaartje op het bord; jij schrijft erbij. */
  const addSpark = () => {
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
    const rect = canvas.current!.getBoundingClientRect();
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
      {/* Gereedschap: drie knoppen. Kaartje, een vraag, en de rest onder Meer. Verborgen zolang het bord leeg is. */}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        aria-label={C.cPhotoInput}
        onChange={(event) => {
          void addImages([...event.target.files!]);
          event.target.value = '';
        }}
      />
      {notes.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={addFree} disabled={full} className={buttonClass('secondary', 'sm')}>
            <Plus className="size-3.5" aria-hidden="true" />
            {C.cAddCard}
          </button>
          <MenuButton
            label={C.cAddQuestion}
            icon={<MessageCircleQuestion className="size-3.5" aria-hidden="true" />}
            disabled={full}
            items={[
              ...open.map((key) => ({
                key,
                label: QUESTIONS[key][lang].label,
                icon: <span className="size-2 rounded-full" style={{ background: tone(QUESTION_COLOR[key]).edge }} aria-hidden="true" />,
                onSelect: () => addQuestion(key),
              })),
              ...openCustom.map((custom) => ({
                key: `cq-${custom.id}`,
                label: custom.label,
                title: custom.question,
                icon: <span className="size-2 rounded-full border border-dashed" style={{ background: tone('lilac').edge }} aria-hidden="true" />,
                onSelect: () => addAsk(custom),
              })),
              {
                key: 'own',
                label: C.cOwnQuestion,
                icon: <Pencil className="size-3.5 text-muted" aria-hidden="true" />,
                onSelect: () => addAsk(),
                separator: open.length + openCustom.length > 0,
              },
            ]}
          />
          <MenuButton
            label={C.cMore}
            disabled={full}
            items={[
              { key: 'spark', label: nl ? 'Trek een kaartje' : 'Draw a card', icon: <Shuffle className="size-3.5 text-muted" aria-hidden="true" />, onSelect: addSpark },
              { key: 'pairs', label: nl ? 'Dit of dat' : 'This or that', icon: <SplitSquareHorizontal className="size-3.5 text-muted" aria-hidden="true" />, onSelect: () => setPlaying(true), disabled: playing },
              { key: 'photo', label: nl ? 'Foto' : 'Photo', icon: <ImagePlus className="size-3.5 text-muted" aria-hidden="true" />, onSelect: () => fileInput.current!.click(), disabled: uploading > 0, separator: true },
              { key: 'swatch', label: nl ? 'Kleur' : 'Colour', icon: <Palette className="size-3.5 text-muted" aria-hidden="true" />, onSelect: addSwatch },
              { key: 'link', label: nl ? 'Link of muziek' : 'Link or music', icon: <Link2 className="size-3.5 text-muted" aria-hidden="true" />, onSelect: addLink },
            ]}
          />
          {uploading > 0 && (
            <span className="text-sm text-muted" role="status" aria-busy="true">
              {nl ? 'Foto laden…' : 'Adding photo…'}
            </span>
          )}
        </div>
      )}

      {playing && <ThisOrThat nl={nl} onDone={finishPairs} onCancel={() => setPlaying(false)} />}

      <div
        ref={canvas}
        onDragOver={(event) => {
          if (![...event.dataTransfer.types].includes('Files')) return;
          event.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setDropping(false);
          void addImages([...event.dataTransfer.files]);
        }}
        className={cx(
          'corkboard relative flex flex-col gap-5 rounded-card p-4 pt-6',
          'sm:block sm:h-[480px] sm:overflow-hidden sm:p-0',
          dropping && 'ring-2 ring-accent/60 ring-offset-2 ring-offset-transparent',
        )}
      >
        {!notes.length && !playing && (
          <div className="grid place-items-center px-1 py-4 text-center sm:absolute sm:inset-0 sm:px-4">
            <div className="relative w-full max-w-[480px] rounded-control bg-[#fffdf9] px-5 pt-7 pb-5 text-[#2b2620] shadow-[0_8px_22px_rgba(20,18,15,.12)] dark:bg-[#2b2925] dark:text-[#f2eee6]">
              <span className="pushpin" style={{ '--pin': '#c8564f' } as CSSProperties} aria-hidden="true" />
              <p className="m-0 text-md font-semibold">{nl ? 'Het bord is nog leeg' : 'The board is still empty'}</p>
              <p className="mt-1 mb-0 text-sm leading-relaxed text-[#2b2620]/65 dark:text-[#f2eee6]/75">
                {nl ? 'Schrijf een herinnering, een plek of een geur op.' : 'Write down a memory, a place or a scent.'}
                {aiEnabled && (nl ? ' Lumen reageert pas als er iets van jou op staat.' : ' Lumen responds once something of yours is on it.')}
              </p>
              {/* Eén hoofdactie; de speelse starters staan er stil onder. De werkbalk verschijnt na het eerste kaartje. */}
              <button type="button" onClick={addFree} className={buttonClass('primary', 'md', 'mt-5')}>
                <Plus className="size-4" aria-hidden="true" />
                {C.cAddFirstCard}
              </button>
              <p className="mt-4 mb-0 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-sm text-[#2b2620]/65 dark:text-[#f2eee6]/75">
                <span>{C.cBoardOr}</span>
                <button type="button" onClick={addSpark} className={starterLink}>
                  <Shuffle className="size-3.5" aria-hidden="true" />
                  {nl ? 'Trek een kaartje' : 'Draw a card'}
                </button>
                <button type="button" onClick={() => setPlaying(true)} className={starterLink}>
                  <SplitSquareHorizontal className="size-3.5" aria-hidden="true" />
                  {nl ? 'Dit of dat' : 'This or that'}
                </button>
                <button type="button" onClick={() => addQuestion('goal')} className={starterLink}>
                  <MessageCircleQuestion className="size-3.5" aria-hidden="true" />
                  {C.cStartPurpose}
                </button>
              </p>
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
          if (note.kind) {
            return (
              <MediaNote
                key={note.id}
                note={note}
                nl={nl}
                src={note.img ? urls[note.img] : undefined}
                editing={editLink === note.id || (note.kind === 'link' && !note.url)}
                onEdit={(on) => setEditLink(on ? note.id : null)}
                patch={(change) => patch(note.id, change)}
                onRemove={() => remove(note)}
                dragging={dragging === note.id}
                inFront={front === note.id}
                onFront={() => setFront(note.id)}
                drag={{
                  onPointerDown: (event) => startDrag(event, note),
                  onPointerMove: moveDrag,
                  onPointerUp: endDrag,
                  onPointerCancel: endDrag,
                }}
              />
            );
          }
          return (
            <article
              key={note.id}
              onPointerDown={() => setFront(note.id)}
              style={{ '--x': `${note.x}%`, '--y': `${clamp(note.y, 14, 80)}%`, '--tilt': tiltOf(note.id), background: color.bg, borderColor: color.edge } as CSSProperties}
              className={cx(
                'group relative w-full animate-pop-in rounded-card border text-[#2b2620]',
                'sm:absolute sm:top-[var(--y)] sm:left-[var(--x)] sm:w-[208px] sm:-translate-x-1/2 sm:-translate-y-1/2',
                dragging === note.id
                  ? 'z-30 rotate-[-1deg] shadow-[0_16px_32px_rgba(20,18,15,.22)]'
                  : 'rotate-[var(--tilt)] shadow-[0_6px_16px_rgba(20,18,15,.12)] transition-[box-shadow,rotate] duration-200 focus-within:rotate-0',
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
                    <span className="flex items-center gap-1.5 text-xs font-medium text-[#2b2620]/60">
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
                    <p className="m-0 mt-0.5 text-sm leading-snug font-semibold">{question.question}</p>
                  </div>
                ) : isAsk ? (
                  <div className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-[#2b2620]/60">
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
                      <p className="m-0 mt-0.5 text-sm leading-snug font-semibold">{note.ask}</p>
                    ) : note.src === 'pick' ? null : (
                    <AutoTextarea
                      data-ask={note.id}
                      /* Een vraagkaartje (isAsk) heeft altijd een vraagtekst, ook als die leeg is. */
                      value={note.ask!}
                      maxLength={160}
                      minRows={1}
                      aria-label={nl ? 'Je vraag' : 'Your question'}
                      placeholder={nl ? 'Typ je vraag…' : 'Type your question…'}
                      onPointerDown={(event) => event.stopPropagation()}
                      onChange={(event) => patch(note.id, { ask: event.target.value.replace(/\n/g, ' ').slice(0, 160) })}
                      onFocus={() => setFront(note.id)}
                      className="m-0 mt-0.5 block w-full bg-transparent p-0 text-sm leading-snug font-semibold text-[#2b2620] placeholder:font-normal placeholder:text-[#2b2620]/40 focus:outline-none"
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
                className="block w-full bg-transparent px-3 pt-1 pb-2.5 text-sm leading-snug text-[#2b2620] placeholder:text-[#2b2620]/40 focus:outline-none"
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
      <p className="mt-2 mb-0 text-xs text-muted max-sm:hidden">
        {nl
          ? 'Sleep een kaartje aan zijn bovenrand, of sleep foto’s van je computer op het bord. Alles wordt vanzelf bewaard.'
          : 'Drag a card by its top edge, or drop photos from your computer onto the board. Everything saves automatically.'}
      </p>
    </div>
  );
}

type DragHandlers = Pick<React.DOMAttributes<HTMLElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;

/** Een moodboardkaartje: een foto als polaroid, een kleurstaal of een link, telkens met een onderschrift. */
function MediaNote({
  note,
  nl,
  src,
  editing,
  onEdit,
  patch,
  onRemove,
  dragging,
  inFront,
  onFront,
  drag,
}: {
  note: IdeaNote;
  nl: boolean;
  src?: string;
  editing: boolean;
  onEdit: (on: boolean) => void;
  patch: (change: Partial<IdeaNote>) => void;
  onRemove: () => void;
  dragging: boolean;
  inFront: boolean;
  onFront: () => void;
  drag: DragHandlers;
}) {
  const [draft, setDraft] = useState(note.url ?? '');
  const [bad, setBad] = useState(false);
  const music = note.kind === 'link' && note.url ? isMusicUrl(note.url) : false;
  const host = note.url ? (() => { try { return new URL(note.url).hostname.replace(/^www\./, ''); } catch { return note.url; } })() : '';
  const label =
    note.kind === 'image' ? (nl ? 'Foto' : 'Photo') : note.kind === 'swatch' ? (nl ? 'Kleur' : 'Colour') : music ? (nl ? 'Muziek' : 'Music') : 'Link';
  const placeholder =
    note.kind === 'image'
      ? nl ? 'Wat zie je erin?' : 'What do you see in it?'
      : note.kind === 'swatch'
        ? nl ? 'Waarom deze kleur?' : 'Why this colour?'
        : nl ? 'Wat hoor of zie je erin?' : 'What do you hear or see in it?';

  const commitLink = () => {
    const clean = cleanUrl(draft);
    if (!draft.trim()) {
      setBad(false);
      return;
    }
    if (!clean) {
      setBad(true);
      return;
    }
    setBad(false);
    patch({ url: clean });
    onEdit(false);
  };

  const color = tone(note.color);
  const paper = note.kind === 'link' ? { background: color.bg, borderColor: color.edge } : { background: '#fffdf9', borderColor: '#e8e1d6' };

  return (
    <article
      onPointerDown={onFront}
      style={{ '--x': `${note.x}%`, '--y': `${clamp(note.y, 14, 80)}%`, '--tilt': tiltOf(note.id), ...paper } as CSSProperties}
      className={cx(
        'group relative w-full animate-pop-in rounded-card border text-[#2b2620]',
        'sm:absolute sm:top-[var(--y)] sm:left-[var(--x)] sm:w-[208px] sm:-translate-x-1/2 sm:-translate-y-1/2',
        dragging
          ? 'z-30 rotate-[-1deg] shadow-[0_16px_32px_rgba(20,18,15,.22)]'
          : 'rotate-[var(--tilt)] shadow-[0_6px_16px_rgba(20,18,15,.12)] transition-[box-shadow,rotate] duration-200 focus-within:rotate-0',
        inFront && !dragging && 'z-20',
      )}
    >
      <span className="pushpin" style={{ '--pin': pinOf(note.id) } as CSSProperties} aria-hidden="true" />
      <header {...drag} className="flex items-center gap-1.5 px-3 pt-2.5 pb-1.5 sm:cursor-grab sm:touch-none sm:active:cursor-grabbing">
        <span className="flex flex-1 items-center gap-1.5 text-xs font-medium text-[#2b2620]/60">
          {note.kind === 'image' ? <ImagePlus className="size-3" aria-hidden="true" /> : note.kind === 'swatch' ? <Palette className="size-3" aria-hidden="true" /> : music ? <Music className="size-3" aria-hidden="true" /> : <Link2 className="size-3" aria-hidden="true" />}
          {label}
        </span>
        {note.kind === 'link' && note.url && !editing && (
          <button
            type="button"
            aria-label={nl ? 'Link aanpassen' : 'Edit link'}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              /* Deze knop staat er alleen bij een link met adres. */
              setDraft(note.url!);
              onEdit(true);
            }}
            className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[#2b2620]/50 transition hover:bg-black/10 hover:text-[#2b2620] sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
          >
            <Pencil className="size-3" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-label={nl ? 'Kaartje verwijderen' : 'Remove card'}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onRemove}
          className="-mt-0.5 -mr-1.5 grid size-6 shrink-0 place-items-center rounded-full text-[#2b2620]/50 transition hover:bg-black/10 hover:text-[#2b2620] sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </header>

      {note.kind === 'image' && (
        <div className="mx-2.5 overflow-hidden rounded-sm bg-[#efe9df]">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={note.text || (nl ? 'Foto op het bord' : 'Photo on the board')} draggable={false} className="block max-h-[150px] w-full object-cover" />
          ) : (
            <div className="h-[110px] animate-pulse" aria-label={nl ? 'Foto laden' : 'Loading photo'} />
          )}
        </div>
      )}

      {note.kind === 'swatch' && (
        <label className="relative mx-2.5 block h-[84px] cursor-pointer overflow-hidden rounded-sm border border-black/10" style={{ background: note.hex }}>
          <span className="absolute bottom-1.5 left-2 rounded-full bg-white/85 px-2 py-0.5 font-mono text-2xs text-[#2b2620]">{note.hex}</span>
          <input
            type="color"
            value={note.hex ?? '#c9a27e'}
            onChange={(event) => patch({ hex: event.target.value.toLowerCase() })}
            onFocus={onFront}
            aria-label={nl ? 'Kies een kleur' : 'Pick a colour'}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      )}

      {note.kind === 'link' &&
        (editing ? (
          <form
            className="px-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              commitLink();
            }}
          >
            <input
              autoFocus
              type="url"
              inputMode="url"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitLink}
              onPointerDown={(event) => event.stopPropagation()}
              placeholder={nl ? 'Plak een link: liedje, beeld, plek…' : 'Paste a link: song, image, place…'}
              aria-label={nl ? 'Webadres' : 'Web address'}
              aria-invalid={bad}
              className="block w-full rounded-sm border border-black/10 bg-white/70 px-2 py-1.5 text-sm text-[#2b2620] placeholder:text-[#2b2620]/40 focus:border-black/25 focus:outline-none"
            />
            {bad && <p className="m-0 mt-1 text-xs text-[#a1302a]">{nl ? 'Dit is geen geldig webadres.' : 'That isn’t a valid web address.'}</p>}
          </form>
        ) : (
          <a
            href={note.url}
            target="_blank"
            rel="noreferrer noopener"
            onPointerDown={(event) => event.stopPropagation()}
            className="mx-3 flex items-center gap-1.5 truncate rounded-sm bg-white/60 px-2 py-1.5 text-sm font-medium text-[#2b2620] hover:bg-white/90"
          >
            <span className="truncate">{host}</span>
            <ExternalLink className="size-3 shrink-0 opacity-60" aria-hidden="true" />
          </a>
        ))}

      <AutoTextarea
        data-note={note.id}
        value={note.text}
        maxLength={600}
        minRows={1}
        placeholder={placeholder}
        aria-label={nl ? 'Onderschrift' : 'Caption'}
        onChange={(event) => patch({ text: event.target.value.slice(0, 600) })}
        onFocus={onFront}
        className="block w-full bg-transparent px-3 pt-2 pb-2.5 text-sm leading-snug text-[#2b2620] placeholder:text-[#2b2620]/40 focus:outline-none"
      />
    </article>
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
      className="card mb-3 animate-pop-in rounded-card p-4"
    >
      <div className="flex items-center gap-3">
        <p className="m-0 flex-1 text-sm text-muted" aria-live="polite">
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
              'h-20 rounded-card border text-lg font-semibold tracking-tight text-[#2b2620] shadow-[0_6px_16px_rgba(20,18,15,.08)] transition-transform hover:-translate-y-0.5 active:scale-[.97] focus-visible:ring-3 focus-visible:ring-accent/40 focus-visible:outline-none',
              i === 0 ? 'border-[#EFD98C] bg-[#FFF4C9]' : 'border-[#C9B7EA] bg-[#EBE3FA]',
            )}
          >
            {option}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-h-5 text-sm text-muted">{picks.length ? picks.join(', ') : nl ? 'Kies op gevoel, niet te lang nadenken.' : 'Go with your gut, don’t overthink it.'}</p>
        <button type="button" onClick={() => choose(null)} className="text-sm font-medium text-muted hover:text-ink">
          {nl ? 'Maakt niet uit' : 'Don’t mind'}
        </button>
      </div>
    </section>
  );
}
