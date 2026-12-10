'use client';

import { useMemo, useState } from 'react';
import { Check, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { TIERS, TIER_BG, TIER_TEXT, tierCopy } from '@/components/atelier/scentIdeasModel';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { AiNote, type AiNoteData } from '@/components/ai/AiNote';
import { AutoTextarea, Button, Panel, SaveIndicator, cx, type SaveState } from '@/components/ui';
import { usePresence } from '@/lib/utils/presence';
import { QUESTIONS, QUESTION_KEYS, whyKey, type IdeaBoardData, type IdeaNote, type QuestionKey } from '@/lib/formulas/ideaBoard';

export type { IdeaBoardData, IdeaNote } from '@/lib/formulas/ideaBoard';

const uid = () => (globalThis.crypto?.randomUUID?.() ?? `n${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

/**
 * Het idee uitgewerkt in vragen: doel, moment, gevoel… plus per noot waarvoor hij dient.
 * Alles bewaart vanzelf; Lumen vult alleen aan wat nog leeg is.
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
  const nl = locale === 'nl';
  const lang = nl ? 'nl' : 'en';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;
  const tree = ctx?.tree ?? [];

  const board: IdeaBoardData = ctx?.board ?? initial ?? { notes: [] };
  const status: SaveState = ctx?.boardStatus ?? 'idle';
  const update = (recipe: (current: IdeaBoardData) => IdeaBoardData) => ctx?.updateBoard(recipe);
  const flush = () => ctx?.flushBoard();

  const setAnswer = (key: QuestionKey, value: string) =>
    update((current) => ({ ...current, answers: { ...current.answers, [key]: value.slice(0, 600) } }));
  const setWhy = (name: string, value: string) =>
    update((current) => ({ ...current, why: { ...current.why, [whyKey(name)]: value.slice(0, 240) } }));

  const answered = QUESTION_KEYS.filter((key) => board.answers?.[key]?.trim()).length;

  /* ---------- Lumen ---------- */
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<AiNoteData | null>(null);
  const [undo, setUndo] = useState<IdeaBoardData | null>(null);
  const [filled, setFilled] = useState<Set<string>>(new Set());

  const runAi = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const answers = Object.fromEntries(
        Object.entries(board.answers ?? {}).filter(([, value]) => value?.trim()),
      ) as Record<string, string>;
      const why = Object.fromEntries(Object.entries(board.why ?? {}).filter(([, value]) => value?.trim()));
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'questions',
          formulaName: ctx?.formulaName ?? formulaName,
          brief: ctx?.brief ?? '',
          currentTree: tree.map((item) => ({ name: item.name, position: item.position, family: item.family ?? null })),
          answers,
          why,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        reasoning?: string;
        contextUsed?: string[];
        answers?: Partial<Record<QuestionKey, string>>;
        why?: { name: string; reason: string }[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      const newAnswers = body.answers ?? {};
      const newWhy = body.why ?? [];
      if (!Object.keys(newAnswers).length && !newWhy.length) {
        setAiNote({ say: nl ? 'Alles is al ingevuld. Niets aangepast.' : 'Everything is filled in already. Nothing changed.' });
        return;
      }
      setUndo(board);
      setFilled(new Set([...Object.keys(newAnswers), ...newWhy.map((entry) => `why:${whyKey(entry.name)}`)]));
      update((current) => {
        const answersNext = { ...current.answers };
        for (const key of QUESTION_KEYS) {
          const value = newAnswers[key];
          if (value && !answersNext[key]?.trim()) answersNext[key] = value;
        }
        const whyNext = { ...current.why };
        for (const entry of newWhy) {
          const key = whyKey(entry.name);
          if (!whyNext[key]?.trim()) whyNext[key] = entry.reason;
        }
        return { ...current, answers: answersNext, why: whyNext };
      });
      setAiNote({ say: body.say ?? '', reasoning: body.reasoning, contextUsed: body.contextUsed, model: body.model ?? null });
    } catch {
      setAiError(nl ? 'Lumen is niet bereikbaar. Controleer je verbinding.' : 'Lumen is unreachable. Check your connection.');
    } finally {
      setAiBusy(false);
    }
  };

  /* ---------- Notities ---------- */
  const notes = usePresence(board.notes, (note) => note.id);
  const addNote = () =>
    update((current) =>
      current.notes.length >= 40
        ? current
        : { ...current, notes: [...current.notes, { id: uid(), text: '', x: 50, y: 50, color: 'sun' } satisfies IdeaNote] },
    );

  /* ---------- Noten met reden ---------- */
  const treeByTier = useMemo(() => TIERS.map((tier) => ({ tier, items: tree.filter((item) => item.position === tier) })), [tree]);
  const whyDone = tree.filter((item) => board.why?.[whyKey(item.name)]?.trim()).length;

  return (
    <Panel
      title={nl ? 'Je idee in vragen' : 'Your idea in questions'}
      meta={
        <span className="inline-flex items-center gap-2">
          <span className="tabular-nums">
            {answered}/{QUESTION_KEYS.length} {nl ? 'beantwoord' : 'answered'}
          </span>
          <SaveIndicator state={status} nl={nl} onRetry={() => void flush()} />
        </span>
      }
      description={
        nl
          ? 'Korte antwoorden maken je idee scherp. Ze sturen ook wat Lumen voorstelt.'
          : 'Short answers sharpen your idea. They also guide what Lumen suggests.'
      }
      actions={
        <>
          {undo && (
            <Button
              size="sm"
              variant="quiet"
              onClick={() => {
                const previous = undo;
                setUndo(null);
                setAiNote(null);
                update(() => previous);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {nl ? 'Ongedaan maken' : 'Undo'}
            </Button>
          )}
          {effectiveAi && (
            <Button size="sm" variant="tinted" onClick={() => void runAi()} disabled={aiBusy} aria-busy={aiBusy}>
              <Sparkles className={cx('size-3.5', aiBusy && 'animate-pulse')} aria-hidden="true" />
              {aiBusy ? (nl ? 'Lumen denkt…' : 'Lumen is thinking…') : nl ? 'Vul aan met Lumen' : 'Fill in with Lumen'}
            </Button>
          )}
        </>
      }
    >
      {aiError && (
        <p role="alert" className="mt-0 mb-4 animate-pop-in rounded-control bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
          {aiError}
        </p>
      )}
      {aiNote && !aiError && <AiNote note={aiNote} nl={nl} onDismiss={() => setAiNote(null)} className="mb-4" />}

      {/* Vragen */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {QUESTION_KEYS.map((key) => {
          const copy = QUESTIONS[key][lang];
          const value = board.answers?.[key] ?? '';
          const done = Boolean(value.trim());
          return (
            <label
              key={key}
              className={cx(
                'group flex cursor-text flex-col rounded-card border p-3.5 transition-[background,border-color,box-shadow] duration-200',
                'focus-within:border-accent focus-within:bg-solid focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--blue)_16%,transparent)]',
                done ? 'border-line bg-solid' : 'border-dashed border-line bg-fill/25 hover:bg-fill/40',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted">{copy.label}</span>
                <span
                  className={cx(
                    'grid size-4 place-items-center rounded-full transition-all duration-300',
                    done ? 'scale-100 bg-success text-white opacity-100' : 'scale-50 opacity-0',
                  )}
                  aria-hidden="true"
                >
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
              </span>
              <span className="mt-1 text-[13.5px] font-medium text-ink">{copy.question}</span>
              <AutoTextarea
                key={filled.has(key) ? `${key}-ai` : key}
                value={value}
                onChange={(event) => setAnswer(key, event.target.value)}
                placeholder={copy.hint}
                maxLength={600}
                className={cx(
                  'mt-1.5 bg-transparent p-0 text-[13.5px] leading-relaxed text-ink placeholder:text-muted/70 focus:outline-none',
                  filled.has(key) && 'animate-pop-in',
                )}
              />
            </label>
          );
        })}
      </div>

      {/* Waarom deze noten? */}
      <div className="mt-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="m-0 text-[14px] font-semibold text-ink">{nl ? 'Waarom deze noten?' : 'Why these notes?'}</h3>
          {tree.length > 0 && (
            <span className="text-[12px] text-muted tabular-nums">
              {whyDone}/{tree.length} {nl ? 'met reden' : 'with a reason'}
            </span>
          )}
        </div>
        {tree.length ? (
          <div className="divide-y divide-line overflow-hidden rounded-card border border-line">
            {treeByTier
              .filter((group) => group.items.length)
              .map(({ tier, items }) => (
                <div key={tier} className="grid gap-x-4 px-4 py-2 sm:grid-cols-[104px_minmax(0,1fr)]">
                  <span className={cx('pt-2.5 text-[12px] font-semibold', TIER_TEXT[tier])}>{tierCopy(tier, L, nl).label}</span>
                  <WhyRows items={items} tier={tier} board={board} filled={filled} nl={nl} onChange={setWhy} />
                </div>
              ))}
          </div>
        ) : (
          <p className="m-0 rounded-card border border-dashed border-line px-4 py-5 text-center text-[12.5px] text-muted">
            {nl ? 'Kies eerst geuren in je piramide. Dan kun je hier per noot noteren waarvoor hij dient.' : 'Pick scents in your pyramid first. Then note here what each one is for.'}
          </p>
        )}
      </div>

      {/* Losse notities */}
      <div className="mt-7">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="m-0 text-[14px] font-semibold text-ink">{nl ? 'Losse notities' : 'Loose notes'}</h3>
          <button type="button" onClick={addNote} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-ink hover:underline">
            <Plus className="size-3.5" aria-hidden="true" />
            {nl ? 'Notitie' : 'Note'}
          </button>
        </div>
        {notes.length ? (
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {notes.map(({ item: note, leaving }) => (
              <li
                key={note.id}
                className={cx(
                  'group relative rounded-card border border-line bg-fill/25 py-2.5 pr-9 pl-3.5 focus-within:border-accent focus-within:bg-solid',
                  leaving ? 'pointer-events-none animate-leave' : 'animate-enter',
                )}
              >
                <AutoTextarea
                  value={note.text}
                  autoFocus={!note.text && !leaving}
                  onChange={(event) =>
                    update((current) => ({
                      ...current,
                      notes: current.notes.map((entry) => (entry.id === note.id ? { ...entry, text: event.target.value.slice(0, 600) } : entry)),
                    }))
                  }
                  placeholder={nl ? 'Een gedachte, beeld of woord…' : 'A thought, image or word…'}
                  className="bg-transparent p-0 text-[13px] leading-relaxed text-ink placeholder:text-muted/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => update((current) => ({ ...current, notes: current.notes.filter((entry) => entry.id !== note.id) }))}
                  aria-label={nl ? 'Notitie verwijderen' : 'Remove note'}
                  className="absolute top-2 right-2 grid size-6 place-items-center rounded-full text-muted opacity-60 transition hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-[12.5px] text-muted">{nl ? 'Voor alles wat niet in een vraag past.' : 'For anything that doesn’t fit a question.'}</p>
        )}
      </div>
    </Panel>
  );
}

function WhyRows({
  items,
  tier,
  board,
  filled,
  nl,
  onChange,
}: {
  items: { id: string; name: string }[];
  tier: (typeof TIERS)[number];
  board: IdeaBoardData;
  filled: Set<string>;
  nl: boolean;
  onChange: (name: string, value: string) => void;
}) {
  const rows = usePresence(items, (item) => item.id);
  return (
    <ul className="m-0 list-none p-0">
      {rows.map(({ item, leaving }) => {
        const key = whyKey(item.name);
        const value = board.why?.[key] ?? '';
        const ai = filled.has(`why:${key}`);
        return (
          <li
            key={item.id}
            className={cx('flex items-baseline gap-2 py-1.5 text-[13px]', leaving ? 'pointer-events-none animate-leave' : 'animate-enter')}
          >
            <span className={cx('size-1.5 shrink-0 translate-y-[-2px] rounded-full', TIER_BG[tier])} aria-hidden="true" />
            <span className="shrink-0 font-medium text-ink">{item.name}</span>
            <span className="shrink-0 text-muted">{nl ? 'voor' : 'for'}</span>
            <AutoTextarea
              key={ai ? `${key}-ai` : key}
              value={value}
              onChange={(event) => onChange(item.name, event.target.value)}
              placeholder={nl ? 'bv. een frisse, zonnige opening' : 'e.g. a fresh, sunny opening'}
              aria-label={`${nl ? 'Waarom' : 'Why'} ${item.name}`}
              maxLength={240}
              className={cx(
                'min-w-0 flex-1 rounded-[6px] bg-transparent px-1.5 py-0.5 text-ink placeholder:text-muted/60 hover:bg-fill/50 focus:bg-fill/60 focus:outline-none',
                ai && 'animate-pop-in',
              )}
            />
          </li>
        );
      })}
    </ul>
  );
}
