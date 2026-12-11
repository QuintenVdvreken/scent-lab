'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Sparkles } from 'lucide-react';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import IdeaCanvas, { pinAnswered } from '@/components/atelier/IdeaCanvas';
import { TIERS, TIER_BG, TIER_TEXT, tierCopy } from '@/components/atelier/scentIdeasModel';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { AiNote, type AiNoteData } from '@/components/ai/AiNote';
import { AutoTextarea, Button, Panel, SaveIndicator, cx, type SaveState } from '@/components/ui';
import { usePresence } from '@/lib/utils/presence';
import { QUESTION_KEYS, whyKey, type BoardQuestionPrefs, type IdeaBoardData, type IdeaNote, type QuestionKey } from '@/lib/formulas/ideaBoard';
import { saveBoardQuestions } from '@/app/actions/prefs';

export type { IdeaBoardData, IdeaNote } from '@/lib/formulas/ideaBoard';

/** Voorbeeld per laag: wat een noot op die plek meestal doet. */
const WHY_HINT = {
  top: { nl: 'bv. een frisse, sprankelende opening', en: 'e.g. a fresh, sparkling opening' },
  heart: { nl: 'bv. het bloemige karakter van de geur', en: 'e.g. the floral character of the scent' },
  base: { nl: 'bv. warmte die uren blijft hangen', en: 'e.g. warmth that lingers for hours' },
} as const;

/**
 * Het ideeënbord: vrije kaartjes en vraagkaartjes (doel, moment…), plus per noot waarvoor hij dient.
 * Alles bewaart vanzelf; Lumen vult alleen aan wat nog leeg is.
 */
export default function IdeaBoard({
  formulaId,
  initial,
  L,
  formulaName = '',
  aiEnabled = true,
  locale = 'nl',
  questions: initialQuestions = { hidden: [], custom: [] },
}: {
  formulaId: string;
  /** Verborgen en eigen vragen uit je instellingen. */
  questions?: BoardQuestionPrefs;
  initial: IdeaBoardData;
  L: Record<string, string>;
  formulaName?: string;
  aiEnabled?: boolean;
  locale?: string;
}) {
  const ctx = useInspirationContext();
  const nl = locale === 'nl';
  const effectiveAi = ctx?.aiEnabled ?? aiEnabled;
  const tree = ctx?.tree ?? [];

  const board: IdeaBoardData = ctx?.board ?? initial ?? { notes: [] };
  const status: SaveState = ctx?.boardStatus ?? 'idle';
  const update = (recipe: (current: IdeaBoardData) => IdeaBoardData) => ctx?.updateBoard(recipe);
  const flush = () => ctx?.flushBoard();

  const setWhy = (name: string, value: string) =>
    update((current) => ({ ...current, why: { ...current.why, [whyKey(name)]: value.slice(0, 240) } }));

  /* Vragen op dit bord: de ingebouwde die je niet verborg, plus elke eigen vraag. */
  const [questions, setQuestions] = useState<BoardQuestionPrefs>(initialQuestions);
  const visibleKeys = QUESTION_KEYS.filter((key) => !questions.hidden.includes(key));
  const askNotes = board.notes.filter((note) => note.ask !== undefined && !note.q);
  const totalQuestions = visibleKeys.length + askNotes.length;
  const answered =
    visibleKeys.filter((key) => board.answers?.[key]?.trim()).length + askNotes.filter((note) => note.text.trim()).length;

  /** Een eigen vraag van het bord bewaren voor al je ideeën. */
  const rememberQuestion = async (note: IdeaNote): Promise<string | null> => {
    const question = note.ask?.trim();
    if (!question) return null;
    const existing = questions.custom.find((custom) => custom.question.toLowerCase() === question.toLowerCase());
    if (existing) return existing.id;
    const id = `c${Date.now().toString(36)}`;
    const next = { ...questions, custom: [...questions.custom, { id, question, label: question.replace(/\?$/, '').slice(0, 30) }] };
    const result = await saveBoardQuestions(next);
    if (!result.ok) return null;
    setQuestions(next);
    return id;
  };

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
          skip: questions.hidden,
          custom: askNotes
            .filter((note) => note.ask?.trim())
            .map((note) => ({ id: note.id, question: note.ask!.trim().slice(0, 160), answer: note.text.trim().slice(0, 600) })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        reasoning?: string;
        contextUsed?: string[];
        answers?: Partial<Record<QuestionKey, string>>;
        why?: { name: string; reason: string }[];
        custom?: { id: string; answer: string }[];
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
      const newCustom = new Map((body.custom ?? []).map((entry) => [entry.id, entry.answer]));
      if (!Object.keys(newAnswers).length && !newWhy.length && !newCustom.size) {
        setAiNote({ say: nl ? 'Alles is al ingevuld. Niets aangepast.' : 'Everything is filled in already. Nothing changed.' });
        return;
      }
      setUndo(board);
      setFilled(new Set([...Object.keys(newAnswers), ...newCustom.keys(), ...newWhy.map((entry) => `why:${whyKey(entry.name)}`)]));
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
        const notesNext = current.notes.map((note) => {
          const answer = newCustom.get(note.id);
          return answer && !note.text.trim() ? { ...note, text: answer.slice(0, 600) } : note;
        });
        const next = { ...current, answers: answersNext, why: whyNext, notes: notesNext };
        return { ...next, notes: pinAnswered(next, visibleKeys) };
      });
      setAiNote({ say: body.say ?? '', reasoning: body.reasoning, contextUsed: body.contextUsed, model: body.model ?? null });
    } catch {
      setAiError(nl ? 'Lumen is niet bereikbaar. Controleer je verbinding.' : 'Lumen is unreachable. Check your connection.');
    } finally {
      setAiBusy(false);
    }
  };

  /* Antwoorden van vroeger (zonder kaartje) komen één keer als vraagkaartje op het bord. */
  const migrated = useRef(false);
  useEffect(() => {
    if (migrated.current || !ctx) return;
    migrated.current = true;
    if (visibleKeys.some((key) => board.answers?.[key]?.trim() && !board.notes.some((note) => note.q === key))) {
      update((current) => ({ ...current, notes: pinAnswered(current, visibleKeys) }));
    }
  }, [ctx]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Noten met reden ---------- */
  const treeByTier = useMemo(() => TIERS.map((tier) => ({ tier, items: tree.filter((item) => item.position === tier) })), [tree]);
  const whyDone = tree.filter((item) => board.why?.[whyKey(item.name)]?.trim()).length;

  return (
    <Panel
      title={nl ? 'Ideeënbord' : 'Idea board'}
      meta={
        <span className="inline-flex items-center gap-2">
          <span className="tabular-nums">
            {answered}/{totalQuestions} {nl ? 'beantwoord' : 'answered'}
          </span>
          <SaveIndicator state={status} nl={nl} onRetry={() => void flush()} />
        </span>
      }
      description={
        nl
          ? 'Losse gedachten en vragen die je idee scherp maken. Lumen leest mee.'
          : 'Loose thoughts and questions that sharpen your idea. Lumen reads along.'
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

      <IdeaCanvas
        board={board}
        update={(recipe) => update(recipe)}
        nl={nl}
        freshKeys={filled}
        questions={questions}
        onRemember={rememberQuestion}
      />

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
              placeholder={WHY_HINT[tier][nl ? 'nl' : 'en']}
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
