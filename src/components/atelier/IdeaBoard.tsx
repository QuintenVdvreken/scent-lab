'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircleQuestion, RotateCcw, Sparkles } from 'lucide-react';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import IdeaCanvas, { freeSpot, noteId, pinAnswered, MAX_NOTES } from '@/components/atelier/IdeaCanvas';
import { TIERS, TIER_BG, TIER_TEXT, buildLibrary, tierCopy, type ScentMaterial } from '@/components/atelier/scentIdeasModel';
import { matchMaterial } from '@/lib/lab/voice';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { AiNote, type AiNoteData } from '@/components/ai/AiNote';
import { AutoTextarea, Button, Panel, SaveIndicator, cx, type SaveState } from '@/components/ui';
import { usePresence } from '@/lib/utils/presence';
import { QUESTION_KEYS, hasOwnWords, whyKey, type BoardQuestionPrefs, type IdeaBoardData, type IdeaNote } from '@/lib/formulas/ideaBoard';
import { saveBoardQuestions } from '@/app/actions/prefs';
import { saveVersionNotes } from '@/app/actions/formulas';
import { requestAiNotice } from '@/components/ai/AiNotice'; // WP-E

export type { IdeaBoardData, IdeaNote } from '@/lib/formulas/ideaBoard';

/** Voorbeeld per laag: wat een noot op die plek meestal doet. */
const WHY_HINT = {
  top: { nl: 'bv. een frisse, sprankelende opening', en: 'e.g. a fresh, sparkling opening' },
  heart: { nl: 'bv. het bloemige karakter van de geur', en: 'e.g. the floral character of the scent' },
  base: { nl: 'bv. warmte die uren blijft hangen', en: 'e.g. warmth that lingers for hours' },
} as const;

/**
 * Het ideeënbord: de plek waar je idee groeit. Jij schrijft; Lumen vraagt hooguit door op jouw woorden.
 * Bovenaan staat je idee in één zin, daaronder de kaartjes. Alles bewaart vanzelf.
 */
export default function IdeaBoard({
  formulaId,
  versionId,
  initialBrief = '',
  initial,
  L,
  formulaName = '',
  aiEnabled = true,
  locale = 'en',
  questions: initialQuestions = { hidden: [], custom: [] },
}: {
  formulaId: string;
  /** De versie waarbij je zin hoort (versienotities). */
  versionId?: string;
  initialBrief?: string;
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

  /* ---------- Lumen vraagt door ---------- */
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNote, setAiNote] = useState<AiNoteData | null>(null);
  const [undo, setUndo] = useState<IdeaBoardData | null>(null);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const own = hasOwnWords(board, ctx?.brief ?? '');

  /* The ask button is disabled while Lumen is busy. */
  const followUp = async () => {
    setAiError(null);
    if (!own) {
      setAiNote({ say: nl ? 'Schrijf eerst zelf iets op je bord. Lumen vraagt dan door op jouw woorden.' : 'Write something on your board first. Lumen will then ask about your words.' });
      return;
    }
    if (board.notes.length >= MAX_NOTES) {
      setAiNote({ say: nl ? 'Je bord is vol. Haal eerst een kaartje weg.' : 'Your board is full. Remove a card first.' });
      return;
    }
    if (!(await requestAiNotice())) return; // WP-E
    setAiBusy(true);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'followup',
          formulaName: ctx?.formulaName ?? formulaName,
          brief: ctx?.brief ?? '',
          moodboardNotes: ctx?.boardContext ?? [],
          currentTree: tree.map((item) => ({ name: item.name, position: item.position, family: item.family ?? null })),
          asked: board.notes.filter((note) => note.src === 'lumen' && note.ask).map((note) => note.ask!.slice(0, 200)),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        say?: string;
        questions?: string[];
        model?: string;
        error?: string;
        tried?: string[];
        retryAfterSec?: number;
      };
      if (!res.ok) {
        setAiError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      const onBoard = new Set(board.notes.map((note) => note.ask?.trim().toLowerCase()).filter(Boolean));
      const asked = (body.questions ?? []).filter((q) => q.trim() && !onBoard.has(q.trim().toLowerCase()));
      if (!asked.length) {
        setAiNote({ say: nl ? 'Lumen heeft even geen vraag. Schrijf nog wat verder.' : 'Lumen has no question right now. Keep writing.' });
        return;
      }
      setUndo(board);
      const ids: string[] = [];
      update((current) => {
        const notes = [...current.notes];
        for (const ask of asked) {
          if (notes.length >= MAX_NOTES) break;
          const id = noteId();
          ids.push(id);
          notes.push({ id, text: '', ask: ask.slice(0, 160), src: 'lumen', color: 'lilac', ...freeSpot(notes) });
        }
        return { ...current, notes };
      });
      setFilled(new Set(ids));
      setAiNote(body.say ? { say: body.say, model: body.model ?? null } : null);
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
        (nl ? 'Losse gedachten, vragen en kaartjes over deze geur.' : 'Loose thoughts, questions and cards about this scent.') +
        (effectiveAi ? (nl ? ' Lumen stelt vragen bij wat je opschrijft.' : ' Lumen asks about what you write down.') : '')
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
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void followUp()}
              disabled={aiBusy}
              aria-busy={aiBusy}
              className={cx(!own && 'opacity-60')}
              title={own ? undefined : nl ? 'Schrijf eerst iets, dan vraagt Lumen door' : 'Write something first, then Lumen asks'}
            >
              <MessageCircleQuestion className={cx('size-3.5', aiBusy && 'animate-pulse')} aria-hidden="true" />
              {aiBusy ? (nl ? 'Lumen denkt…' : 'Lumen is thinking…') : nl ? 'Lumen vraagt door' : 'Lumen asks'}
            </Button>
          )}
        </>
      }
    >
      {aiError && (
        <p role="alert" className="mt-0 mb-4 animate-pop-in rounded-control bg-danger/10 px-3 py-2 text-sm text-danger">
          {aiError}
        </p>
      )}
      {aiNote && !aiError && <AiNote note={aiNote} nl={nl} onDismiss={() => setAiNote(null)} className="mb-4" />}

      {versionId && <IdeaSentence versionId={versionId} initial={initialBrief} nl={nl} aiEnabled={effectiveAi} />}

      <IdeaCanvas
        board={board}
        update={(recipe) => update(recipe)}
        nl={nl}
        freshKeys={filled}
        questions={questions}
        onRemember={rememberQuestion}
        aiEnabled={effectiveAi}
      />

    </Panel>
  );
}

/** Je idee in je eigen woorden, in zoveel regels als je wilt. Lumen kan hem enkel samenvatten uit jouw eigen woorden op het bord. */
function IdeaSentence({ versionId, initial, nl, aiEnabled }: { versionId: string; initial: string; nl: boolean; aiEnabled: boolean }) {
  const ctx = useInspirationContext();
  const [text, setText] = useState(initial);
  const [status, setStatus] = useState<SaveState>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boardHasWords = hasOwnWords(ctx?.board ?? { notes: [] });

  useEffect(() => {
    ctx?.setBrief(text);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = async (value: string) => {
    if (value === saved.current) return setStatus('idle');
    setStatus('saving');
    const result = await saveVersionNotes(versionId, value).catch(() => ({ ok: false }));
    if (result.ok) saved.current = value;
    setStatus(result.ok ? 'saved' : 'error');
  };

  useEffect(() => {
    if (text === saved.current) return;
    setStatus('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(text), 700);
    /* The timer was set just above, so there is always one to clear. */
    return () => clearTimeout(timer.current!);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  /* The sum-up button only shows when the board has your own words, and is disabled while busy. */
  const summarise = async () => {
    if (!(await requestAiNotice())) return; // WP-E
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        /* Sum up only shows when the shared board has your words, so there is always a provider here. */
        body: JSON.stringify({ task: 'brief', formulaName: ctx!.formulaName, brief: text, moodboardNotes: ctx!.boardContext }),
      });
      const body = (await res.json().catch(() => ({}))) as { brief?: string; error?: string; tried?: string[]; retryAfterSec?: number };
      if (!res.ok || !body.brief) {
        setError(formatAiErrorMessage(res.status, body, nl));
        return;
      }
      setUndo(text);
      setText(body.brief);
    } catch {
      setError(nl ? 'Lumen is niet bereikbaar. Controleer je verbinding.' : 'Lumen is unreachable. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4">
      <div className="rounded-card border border-line bg-fill/40 px-3.5 py-2.5 focus-within:border-accent/50 focus-within:ring-3 focus-within:ring-accent/15">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <label htmlFor={`sentence-${versionId}`} className="text-sm font-semibold text-muted">
            {nl ? 'Het idee' : 'The idea'}
          </label>
          <span className="flex shrink-0 items-center gap-1.5">
            <SaveIndicator state={status} nl={nl} onRetry={() => void persist(text)} />
            {undo !== null && (
              <Button
                size="sm"
                variant="quiet"
                onClick={() => {
                  setText(undo);
                  setUndo(null);
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {nl ? 'Terug' : 'Undo'}
              </Button>
            )}
            {aiEnabled && boardHasWords && (
              <Button size="sm" variant="quiet" onClick={() => void summarise()} disabled={busy} aria-busy={busy} title={nl ? 'Vat samen met jouw woorden van het bord' : 'Sum up using your own words from the board'}>
                <Sparkles className={cx('size-3.5', busy && 'animate-pulse')} aria-hidden="true" />
                {busy ? (nl ? 'Even…' : 'One moment…') : nl ? 'Vat samen' : 'Sum up'}
              </Button>
            )}
          </span>
        </div>
        <AutoTextarea
          id={`sentence-${versionId}`}
          value={text}
          minRows={3}
          maxLength={2000}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => void persist(text)}
          placeholder={nl ? 'Wat wil je maken? Meerdere regels mag, en het mag ook later.' : 'What do you want to make? Several lines are fine, and it can wait.'}
          className="mt-1 bg-transparent p-0 text-base leading-relaxed text-ink placeholder:text-muted/70 focus:outline-none"
        />
      </div>
      {error && (
        <p role="alert" className="mt-1.5 mb-0 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/* Woorden die parfumeurs gebruiken voor de rol van een noot: om aan te tikken, de zin blijft van jou. */
const ROLE_WORDS: Record<(typeof TIERS)[number], { nl: string[]; en: string[] }> = {
  top: { nl: ['de opening', 'frisheid', 'sprankel', 'lichtheid'], en: ['the opening', 'freshness', 'sparkle', 'lightness'] },
  heart: { nl: ['het karakter', 'een brug', 'volume', 'zachtheid'], en: ['the character', 'a bridge', 'volume', 'softness'] },
  base: { nl: ['fixatie', 'warmte', 'uitstraling', 'diepte'], en: ['fixation', 'warmth', 'diffusion', 'depth'] },
};

/** Waarom deze noten? Per geur uit je piramide schrijf je waarvoor hij dient. */
export function NoteReasons({ L, locale = 'en', materials = [] }: { L: Record<string, string>; locale?: string; materials?: ScentMaterial[] }) {
  const ctx = useInspirationContext();
  const nl = locale === 'nl';
  const tree = ctx?.tree ?? [];
  /* Waar ruikt elke noot naar? Eerst je eigen beschrijving, anders die uit de catalogus. */
  const smellOf = useMemo(() => {
    const withSmell = buildLibrary(materials, [])
      .filter((entry) => entry.odorDesc?.trim())
      .map((entry) => ({ id: entry.key, name: entry.name, odor: entry.odorDesc!.trim() }));
    const byId = new Map(withSmell.map((entry) => [entry.id, entry.odor]));
    const cache = new Map<string, string | null>();
    return (name: string) => {
      if (!cache.has(name)) {
        const hit = matchMaterial(name, withSmell);
        cache.set(name, hit ? byId.get(hit.id)! : null);
      }
      return cache.get(name) ?? null;
    };
  }, [materials]);
  const board: IdeaBoardData = ctx?.board ?? { notes: [] };
  const treeByTier = useMemo(() => TIERS.map((tier) => ({ tier, items: tree.filter((item) => item.position === tier) })), [tree]);
  const whyDone = tree.filter((item) => board.why?.[whyKey(item.name)]?.trim()).length;
  const setWhy = (name: string, value: string) =>
    ctx?.updateBoard((current) => ({ ...current, why: { ...current.why, [whyKey(name)]: value.slice(0, 240) } }));

  return (
    <Panel
      title={nl ? 'Waarom deze noten?' : 'Why these notes?'}
      meta={
        tree.length > 0 ? (
          <span className="tabular-nums">
            {whyDone}/{tree.length} {nl ? 'met reden' : 'with a reason'}
          </span>
        ) : undefined
      }
      description={nl ? 'Per geur in je eigen woorden: waarvoor zit hij erin?' : 'For each scent, in your own words: what is it there for?'}
    >
      {tree.length ? (
        <div className="divide-y divide-line overflow-hidden rounded-card border border-line">
          {treeByTier
            .filter((group) => group.items.length)
            .map(({ tier, items }) => (
              <div key={tier} className="px-4 pt-2.5 pb-1.5">
                <span className={cx('text-xs font-semibold', TIER_TEXT[tier])}>{tierCopy(tier, L, nl).label}</span>
                <WhyRows items={items} tier={tier} board={board} nl={nl} onChange={setWhy} smellOf={smellOf} />
              </div>
            ))}
        </div>
      ) : (
        <p className="m-0 rounded-card border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
          {nl ? 'Kies eerst geuren in je piramide. Dan noteer je hier per noot waarvoor hij dient.' : 'Pick scents in your pyramid first. Then note here what each one is for.'}
        </p>
      )}
    </Panel>
  );
}

function WhyRows({
  items,
  tier,
  board,
  nl,
  onChange,
  smellOf,
}: {
  items: { id: string; name: string }[];
  tier: (typeof TIERS)[number];
  board: IdeaBoardData;
  nl: boolean;
  onChange: (name: string, value: string) => void;
  smellOf: (name: string) => string | null;
}) {
  const rows = usePresence(items, (item) => item.id);
  return (
    <ul className="m-0 list-none p-0">
      {rows.map(({ item, leaving }) => {
        const key = whyKey(item.name);
        const value = board.why?.[key] ?? '';
        return (
          <li
            key={item.id}
            className={cx('group py-1.5 text-sm', leaving ? 'pointer-events-none animate-leave' : 'animate-enter')}
          >
            <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={cx('size-1.5 shrink-0 translate-y-[-2px] rounded-full', TIER_BG[tier])} aria-hidden="true" />
            <span className="shrink-0 font-medium text-ink">{item.name}</span>
            <span className="shrink-0 text-muted">{nl ? 'voor' : 'for'}</span>
            <AutoTextarea
              key={key}
              value={value}
              onChange={(event) => onChange(item.name, event.target.value)}
              placeholder={WHY_HINT[tier][nl ? 'nl' : 'en']}
              aria-label={`${nl ? 'Waarom' : 'Why'} ${item.name}`}
              maxLength={240}
              className="min-w-[180px] flex-1 rounded-sm bg-transparent px-1.5 py-0.5 text-ink placeholder:text-muted/60 hover:bg-fill/50 focus:bg-fill/60 focus:outline-none"
            />
            </div>
            {(() => {
              const smell = smellOf(item.name);
              return smell ? (
                <p className="m-0 mt-0.5 pl-3.5 text-xs text-muted">
                  {nl ? 'Ruikt naar ' : 'Smells of '}
                  {smell}
                </p>
              ) : null;
            })()}
            <div className="mt-1 hidden flex-wrap gap-1 pl-3.5 group-focus-within:flex" role="group" aria-label={nl ? 'Woorden om te gebruiken' : 'Words to use'}>
              {ROLE_WORDS[tier][nl ? 'nl' : 'en'].map((word) => (
                <button
                  key={word}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChange(item.name, value.trim() ? `${value.trim().replace(/[,.]$/, '')}, ${word}` : word)}
                  className="h-6 rounded-pill border border-line bg-solid px-2 text-xs text-muted transition-colors hover:border-accent hover:text-accent-ink"
                >
                  {word}
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
