'use client';

import { confirmAction } from '@/components/ui/Confirm';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Printer, RefreshCw, Target, X } from 'lucide-react';
import { assignBlindCodes, saveTrainingAnswer } from '@/app/actions/training';
import { choicesFor, familyScores, isRight, pickRound, type TrainAnswer, type TrainMaterial, type TrainMode } from '@/lib/training/pick';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Input, Segmented, cx } from '@/components/ui';

export interface TrainInfo {
  /** Wat je zelf over dit flesje schreef, getoond na je antwoord. */
  words: string | null;
}

const ROUND = 5;

/** Een ronde: één flesje tegelijk, je antwoordt, dan zie je wat het was. */
function Round({
  round,
  all,
  mode,
  info,
  nl,
  onDone,
}: {
  round: TrainMaterial[];
  all: TrainMaterial[];
  mode: TrainMode;
  info: Record<string, TrainInfo>;
  nl: boolean;
  onDone: (results: { m: TrainMaterial; correct: boolean }[]) => void;
}) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [results, setResults] = useState<{ m: TrainMaterial; correct: boolean }[]>([]);
  const target = round[index];
  const choices = useMemo(() => (mode === 'free' ? [] : choicesFor(target, all, mode)), [target, all, mode]);
  const correct = answer != null && isRight(answer, target, mode);

  const submit = (value: string) => {
    if (answer != null || !value.trim()) return;
    setAnswer(value);
    const ok = isRight(value, target, mode);
    setResults((r) => [...r, { m: target, correct: ok }]);
    void saveTrainingAnswer({ materialId: target.id, mode, answer: value.slice(0, 200), correct: ok }).catch(() => undefined);
  };

  const next = () => {
    if (index + 1 >= round.length) {
      onDone(results);
      return;
    }
    setIndex(index + 1);
    setAnswer(null);
    setTyped('');
  };

  const question = mode === 'family' ? (nl ? 'Welke familie ruik je?' : 'Which family do you smell?') : nl ? 'Welke grondstof is het?' : 'Which material is it?';

  return (
    <section className="max-w-[640px] rounded-card border border-line bg-solid p-6 shadow-soft" aria-live="polite">
      <p className="m-0 text-sm text-muted tabular-nums">
        {nl ? `Flesje ${index + 1} van ${round.length}` : `Bottle ${index + 1} of ${round.length}`}
      </p>
      <div className="my-5 flex items-center gap-5">
        <span className="grid h-24 min-w-24 place-items-center rounded-shell border-2 border-ink/80 px-4 font-mono text-[44px] font-semibold tracking-wider text-ink tabular-nums">
          {target.code}
        </span>
        <p className="m-0 text-md leading-relaxed text-ink">
          {nl ? 'Pak het flesje met deze code, dip een strookje en ruik. ' : 'Take the bottle with this code, dip a blotter and smell. '}
          <span className="text-muted">{question}</span>
        </p>
      </div>

      {mode === 'free' ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit(typed);
          }}
        >
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={answer != null} placeholder={nl ? 'Typ de naam' : 'Type the name'} aria-label={question} autoFocus />
          <Button type="submit" variant="primary" disabled={answer != null || !typed.trim()}>
            {nl ? 'Antwoord' : 'Answer'}
          </Button>
        </form>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={question}>
          {choices.map((choice) => {
            const isTarget = isRight(choice, target, mode);
            const picked = answer === choice;
            return (
              <button
                key={choice}
                type="button"
                onClick={() => submit(choice)}
                disabled={answer != null}
                className={cx(
                  'flex min-h-11 items-center justify-between gap-2 rounded-control border px-3.5 py-2 text-left text-base transition-colors',
                  answer == null && 'border-line hover:border-accent/50 hover:bg-tint',
                  answer != null && isTarget && 'border-success/60 bg-success/10 text-ink',
                  answer != null && picked && !isTarget && 'border-danger/50 bg-danger/8 text-ink',
                  answer != null && !picked && !isTarget && 'border-line text-muted',
                )}
              >
                {choice}
                {answer != null && isTarget && <Check className="size-4 text-success" aria-hidden="true" />}
                {answer != null && picked && !isTarget && <X className="size-4 text-danger" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}

      {answer != null && (
        <div className="mt-5 rounded-card bg-fill/60 p-4">
          <p className={cx('m-0 text-base font-semibold', correct ? 'text-success' : 'text-ink')}>
            {correct ? (nl ? 'Goed geroken.' : 'Well smelled.') : nl ? 'Nog niet.' : 'Not yet.'}{' '}
            <span className="font-normal text-ink">
              {target.code} {nl ? 'is' : 'is'} <b>{target.name}</b>
              {target.family ? ` (${target.family})` : ''}.
            </span>
          </p>
          {info[target.id]?.words && (
            <p className="m-0 mt-1.5 text-sm text-muted">
              {nl ? 'Jij schreef eerder: ' : 'You wrote before: '}“{info[target.id]!.words}”
            </p>
          )}
          <Button variant="primary" className="mt-3" onClick={next} autoFocus>
            {index + 1 >= round.length ? (nl ? 'Klaar' : 'Done') : nl ? 'Volgend flesje' : 'Next bottle'}
          </Button>
        </div>
      )}
    </section>
  );
}

export default function NoseTraining({
  materials,
  uncoded,
  answers,
  info,
  defaultMode,
  levelLabel,
  nl,
}: {
  materials: TrainMaterial[];
  /** Pure grondstoffen die nog geen code hebben. */
  uncoded: number;
  answers: TrainAnswer[];
  info: Record<string, TrainInfo>;
  defaultMode: TrainMode;
  levelLabel: string | null;
  nl: boolean;
}) {
  const router = useRouter();
  const families = new Set(materials.map((m) => m.family).filter(Boolean)).size;
  const familyOk = families >= 2 && materials.every((m) => m.family);
  const [mode, setMode] = useState<TrainMode>(defaultMode === 'family' && !familyOk ? 'name' : defaultMode);
  const [round, setRound] = useState<TrainMaterial[] | null>(null);
  const [last, setLast] = useState<{ m: TrainMaterial; correct: boolean }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);

  const pool = mode === 'family' ? materials.filter((m) => m.family) : materials;
  const canTrain = pool.length >= 4;

  const start = () => {
    setLast(null);
    setRound(pickRound(pool, answers, Math.min(ROUND, pool.length)));
  };

  const codes = async (fresh: boolean) => {
    if (fresh && !(await confirmAction({ title: nl ? 'Alle flesjes nieuwe codes geven?' : 'Give every bottle a new code?', body: nl ? 'Je moet de stickers dan opnieuw plakken.' : 'You will need to re-apply the stickers.', confirmLabel: nl ? 'Nieuwe codes' : 'New codes' }))) return;
    setBusy(true);
    const result = await assignBlindCodes(fresh).catch(() => ({ ok: false }) as { ok: boolean; n?: number });
    setBusy(false);
    pushToast({
      message: result.ok ? (nl ? `${result.n ?? 0} flesjes kregen een code.` : `${result.n ?? 0} bottles got a code.`) : nl ? 'Codes geven lukte niet.' : 'Could not assign codes.',
      tone: result.ok ? 'ok' : 'bad',
    });
    router.refresh();
  };

  /* Afdrukken: enkel het stickervel, via hetzelfde printmechanisme als de etiketten. */
  useEffect(() => {
    if (!printing) return;
    document.body.dataset.printingLabel = '1';
    const done = () => {
      delete document.body.dataset.printingLabel;
      setPrinting(false);
    };
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  const scores = familyScores(materials, answers);
  const recent = answers.slice(0, 50);
  const accuracy = recent.length ? Math.round((recent.filter((a) => a.correct).length / recent.length) * 100) : null;

  if (round) {
    return (
      <Round
        key={round.map((m) => m.id).join()}
        round={round}
        all={pool}
        mode={mode}
        info={info}
        nl={nl}
        onDone={(results) => {
          setRound(null);
          setLast(results);
          router.refresh();
        }}
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] lg:items-start">
      <div className="grid gap-4">
        {last && (
          <section className="rounded-card border border-line bg-solid p-5 shadow-soft" aria-live="polite">
            <h2 className="m-0 text-md font-semibold">
              {nl ? `${last.filter((r) => r.correct).length} van ${last.length} goed` : `${last.filter((r) => r.correct).length} of ${last.length} right`}
            </h2>
            <ul className="m-0 mt-3 grid list-none gap-1.5 p-0">
              {last.map(({ m, correct }) => (
                <li key={m.id} className="flex items-center gap-2 text-sm">
                  {correct ? <Check className="size-4 text-success" aria-hidden="true" /> : <X className="size-4 text-danger" aria-hidden="true" />}
                  <span className="font-mono text-muted">{m.code}</span>
                  <Link href={`/app/materials/edit/${m.id}#impressions`} className="text-ink hover:text-accent-ink">
                    {m.name}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="m-0 mt-3 text-sm text-muted">
              {nl ? 'Wat je mist, komt de volgende keer vaker terug.' : 'What you miss comes back more often next time.'}
            </p>
          </section>
        )}

        <section className="rounded-card border border-line bg-solid p-5 shadow-soft" aria-labelledby="train-start">
          <h2 id="train-start" className="m-0 text-md font-semibold tracking-tight">
            {nl ? 'Een ronde van vijf flesjes' : 'A round of five bottles'}
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {nl
              ? 'Je flesjes dragen een code in plaats van een naam. Je ruikt, kiest, en ziet dan wat het was. Een paar minuten per dag maakt je neus scherper dan je denkt.'
              : 'Your bottles carry a code instead of a name. You smell, choose, and then see what it was. A few minutes a day sharpens your nose more than you think.'}
          </p>
          <div className="mb-4">
            <Segmented
              label={nl ? 'Wat raad je?' : 'What do you guess?'}
              value={mode}
              onChange={setMode}
              options={[
                ...(familyOk ? [{ value: 'family' as const, label: nl ? 'Familie' : 'Family' }] : []),
                { value: 'name' as const, label: nl ? 'Naam (keuze)' : 'Name (choice)' },
                { value: 'free' as const, label: nl ? 'Naam (zelf typen)' : 'Name (typed)' },
              ]}
            />
            {levelLabel && (
              <p className="m-0 mt-2 text-sm text-muted">
                {nl ? `Je niveau is “${levelLabel}”. ` : `Your level is “${levelLabel}”. `}
                {defaultMode === 'family'
                  ? nl
                    ? 'We beginnen bij families: dat is de basis van elke neus. Gaat het vlot? Kies dan Naam.'
                    : 'We start with families: the base of every nose. Going well? Choose Name.'
                  : nl
                    ? 'We vragen meteen naar de naam. Wil je jezelf uitdagen? Typ hem zelf.'
                    : 'We ask for the name straight away. Want a challenge? Type it yourself.'}
              </p>
            )}
          </div>
          {canTrain ? (
            <Button variant="primary" onClick={start}>
              <Target className="size-4" aria-hidden="true" />
              {nl ? 'Start een ronde' : 'Start a round'}
            </Button>
          ) : (
            <p className="m-0 rounded-card bg-fill/60 p-3 text-sm text-ink">
              {materials.length < 4
                ? nl
                  ? 'Geef minstens vier flesjes een code om te beginnen.'
                  : 'Give at least four bottles a code to begin.'
                : nl
                  ? 'Vul bij minstens vier flesjes een familie in om families te raden.'
                  : 'Add a family to at least four bottles to guess families.'}
            </p>
          )}
        </section>

        {scores.length > 0 && (
          <section className="rounded-card border border-line bg-solid p-5 shadow-soft" aria-labelledby="train-scores">
            <h2 id="train-scores" className="m-0 mb-3 text-md font-semibold tracking-tight">
              {nl ? 'Waar is je neus sterk in?' : 'What is your nose good at?'}
            </h2>
            <ul className="m-0 grid list-none gap-2.5 p-0">
              {scores.slice(0, 10).map((row) => {
                const pct = Math.round((row.right / row.total) * 100);
                return (
                  <li key={row.family} className="grid grid-cols-[120px_minmax(0,1fr)_64px] items-center gap-3 text-sm">
                    <span className="truncate text-ink">{row.family}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-right text-muted tabular-nums">
                      {row.right}/{row.total}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <aside className="grid gap-4">
        <section className="rounded-card border border-line bg-solid p-5 shadow-soft" aria-labelledby="train-codes">
          <h2 id="train-codes" className="m-0 text-md font-semibold tracking-tight">
            {nl ? 'Codes op je flesjes' : 'Codes on your bottles'}
          </h2>
          <p className="mt-1 mb-3 text-sm text-muted">
            {nl
              ? `${materials.length} flesjes hebben een code. Druk het stickervel af en plak elke code op de bodem of dop. Laat iemand anders het doen als je het niet wilt weten.`
              : `${materials.length} bottles have a code. Print the sticker sheet and put each code on the bottom or cap. Let someone else do it if you would rather not know.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {uncoded > 0 && (
              <Button variant="primary" onClick={() => codes(false)} disabled={busy}>
                {nl ? `Geef ${uncoded} flesjes een code` : `Code ${uncoded} bottles`}
              </Button>
            )}
            {materials.length > 0 && (
              <Button onClick={() => setPrinting(true)}>
                <Printer className="size-4" aria-hidden="true" />
                {nl ? 'Stickervel afdrukken' : 'Print sticker sheet'}
              </Button>
            )}
            {materials.length > 0 && (
              <Button variant="quiet" onClick={() => codes(true)} disabled={busy}>
                <RefreshCw className="size-4" aria-hidden="true" />
                {nl ? 'Nieuwe codes' : 'New codes'}
              </Button>
            )}
          </div>
        </section>
        {accuracy != null && (
          <section className="rounded-card border border-line bg-solid p-5 shadow-soft">
            <p className="m-0 text-sm text-muted">{nl ? 'Je laatste 50 antwoorden' : 'Your last 50 answers'}</p>
            <p className="m-0 mt-1 text-2xl font-semibold tracking-tight text-ink tabular-nums">
              {accuracy}%<span className="ml-1.5 text-sm font-normal text-muted">{nl ? 'goed' : 'right'}</span>
            </p>
          </section>
        )}
      </aside>

      {printing &&
        createPortal(
          <div data-label-print="1" className="bg-white p-[10mm] text-black">
            <p className="m-0 mb-[4mm] text-[9pt]">{nl ? 'Stickers: knip uit en plak op de bodem of dop.' : 'Stickers: cut out and put on the bottom or cap.'}</p>
            <div className="grid grid-cols-[repeat(auto-fill,18mm)] gap-[3mm]">
              {materials.map((m) => (
                <div key={m.id} className="grid h-[12mm] w-[18mm] place-items-center rounded-[2mm] border border-black font-mono text-[14pt] font-semibold">
                  {m.code}
                </div>
              ))}
            </div>
            <div className="mt-[10mm] break-before-page">
              <p className="m-0 mb-[3mm] text-[10pt] font-semibold">{nl ? 'Sleutel (niet bij je strookjes leggen)' : 'Key (keep away from your blotters)'}</p>
              <table className="w-full border-collapse text-[9pt]">
                <tbody>
                  {materials
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((m) => (
                      <tr key={m.id}>
                        <td className="border-b border-black/20 py-[1mm] pr-[4mm]">{m.name}</td>
                        <td className="border-b border-black/20 py-[1mm] font-mono font-semibold">{m.code}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
