'use client';

import { makeFormat } from '@/lib/utils/format';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Eye, EyeOff, Heart, Trophy } from 'lucide-react';
import { dipRound, pickWinner, saveMoment, weighRound } from '@/app/actions/rounds';
import SplitWeigh, { type SplitStrip } from '@/components/rounds/SplitWeigh';
import VariantBoard, { type BoardCard } from '@/components/rounds/VariantBoard';
import { kText } from '@/lib/i18n/wp/k';
import { MOMENTS, momentState, type Mod } from '@/lib/rounds';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, ButtonLink, Input, chipClass, cx, segBar, segItem } from '@/components/ui';

export interface Strip {
  batchId: string;
  number: string;
  mod: Mod;
  change: string;
  version: number | null;
  status: string;
  weighed: boolean;
  items: { material_id: string; name: string; planned_g: number }[];
}
export interface RoundEval {
  batch_id: string;
  timepoint_min: number;
  intensity: number | null;
  notes: string | null;
  created_at: string;
}

/* Elke strip zijn eigen papierkleur, zodat je ze op tafel en op het scherm uit elkaar houdt. */
const INK: Record<Mod, { dip: string; text: string }> = {
  A: { dip: '#c9a764', text: '#6b5220' },
  B: { dip: '#6f93cf', text: '#284a80' },
  C: { dip: '#cf7fae', text: '#7a2f5d' },
  D: { dip: '#79b08a', text: '#2c5c3b' },
};

/* Letter op een gekleurd bolletje: mengt met de tekstkleur, zodat hij in licht en donker leesbaar blijft. */
const badgeInk = (mod: Mod) => `color-mix(in srgb, ${INK[mod].dip} 50%, currentColor)`;

const WORDS = {
  nl: ['fris', 'zoet', 'houtig', 'poederig', 'scherp', 'rond', 'vlak', 'warm', 'zeepachtig'],
  en: ['fresh', 'sweet', 'woody', 'powdery', 'sharp', 'round', 'flat', 'warm', 'soapy'],
};

/** Een vaste, willekeurig ogende code per strip voor blind ruiken. */
const codeOf = (batchId: string) => {
  let h = 0;
  for (const ch of batchId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return String(100 + (h % 900));
};

function Blotter({ strip, label, dipped, fav, winner, small }: { strip: Strip; label: string; dipped: boolean; fav?: boolean; winner?: boolean; small?: boolean }) {
  const ink = INK[strip.mod];
  return (
    <div className={cx('relative flex flex-col items-center', small ? 'w-9' : 'w-12')} aria-hidden="true">
      <div
        className={cx(
          'relative overflow-hidden rounded-t-sm rounded-b-card bg-[#fbfaf6] shadow-[0_1px_0_rgba(0,0,0,.06),0_6px_14px_rgba(40,30,10,.12)] ring-1 ring-black/5 dark:bg-[#efece4]',
          small ? 'h-16 w-7' : 'h-32 w-10',
          winner && 'ring-2 ring-[#c9a764]',
        )}
      >
        <span className={cx('absolute inset-x-0 top-1.5 text-center font-semibold', small ? 'text-2xs' : 'text-xs')} style={{ color: ink.text }}>
          {label}
        </span>
        <span
          className="absolute inset-x-0 bottom-0 transition-[height] duration-700 ease-[cubic-bezier(.32,.72,0,1)]"
          style={{ height: dipped ? '42%' : '0%', background: `linear-gradient(to top, ${ink.dip}cc, ${ink.dip}33)` }}
        />
      </div>
      {(fav || winner) && (
        <span className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-solid shadow-soft">
          {winner ? <Trophy className="size-3 text-[#b08a3a]" /> : <Heart className="size-3 fill-current text-[#d0507f]" />}
        </span>
      )}
    </div>
  );
}

const fmtG = (n: number, nl: boolean) => makeFormat(nl ? 'nl' : 'en').g(n, { dp: 3, fixed: true });

export default function RoundSession({
  roundId,
  formulaId,
  strips,
  dippedAt,
  winner,
  evaluations,
  split = null,
  nl,
}: {
  roundId: string;
  formulaId: string | null;
  strips: Strip[];
  dippedAt: string | null;
  winner: string | null;
  evaluations: RoundEval[];
  /** Varianten uit een gemengde batch: overgieten en aanvullen in plaats van alles afwegen. */
  split?: { parent: { id: string; number: string }; strips: SplitStrip[]; left: number; tolerance: number; step: number; solo: boolean; L: { ok: string; warn: string; over: string }; board: { cards: BoardCard[]; defaultDays: number; aiEnabled: boolean; L: Record<string, string> } | null } | null;
  nl: boolean;
}) {
  const router = useRouter();
  const lang = nl ? 'nl' : 'en';
  const allWeighed = strips.every((strip) => strip.weighed);
  const initialStep = winner ? 4 : !allWeighed && !split ? 1 : !dippedAt ? 2 : 3;
  const [step, setStep] = useState(initialStep);
  /* Varianten uit een mengsel leven elk verder; vergelijken op strips is een zijstap. */
  const [comparing, setComparing] = useState(false);
  const [blind, setBlind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [won, setWon] = useState<{ version?: number } | null>(null);

  useEffect(() => setStep(initialStep), [initialStep]);
  useEffect(() => {
    setBlind(window.localStorage.getItem(`round-blind-${roundId}`) === '1');
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [roundId]);

  /* Een splitsing weeg je op letter: blind kan pas als alles gewogen is. */
  const canBlind = !split || allWeighed;
  const revealed = !blind || !canBlind || Boolean(winner);
  const order = useMemo(() => (revealed ? strips : [...strips].sort((a, b) => codeOf(a.batchId).localeCompare(codeOf(b.batchId)))), [strips, revealed]);
  const labelOf = (strip: Strip) => (revealed ? strip.mod : codeOf(strip.batchId));
  const moment = momentState(dippedAt, now);
  const [momentIndex, setMomentIndex] = useState(moment.due);
  useEffect(() => setMomentIndex(moment.due), [moment.due]);

  const evalsAt = (batchId: string, min: number) => evaluations.filter((e) => e.batch_id === batchId && e.timepoint_min === min);
  const momentDone = (min: number) => strips.some((strip) => evalsAt(strip.batchId, min).length > 0);
  const hearts = (batchId: string) => evaluations.filter((e) => e.batch_id === batchId && (e.notes ?? '').startsWith('♥')).length;
  const favAt = (min: number) => strips.find((strip) => evalsAt(strip.batchId, min).some((e) => (e.notes ?? '').startsWith('♥')))?.batchId ?? null;

  const toggleBlind = () => {
    const next = !blind;
    setBlind(next);
    window.localStorage.setItem(`round-blind-${roundId}`, next ? '1' : '0');
  };

  const run = async (work: () => Promise<{ ok: boolean }>, failText: string) => {
    setBusy(true);
    const result = await work().catch(() => ({ ok: false }));
    setBusy(false);
    if (!result.ok) pushToast({ message: failText, tone: 'bad' });
    else router.refresh();
    return result.ok;
  };

  const allSteps = [
    { n: 1, label: nl ? 'Afwegen' : 'Weigh', done: allWeighed },
    { n: 2, label: nl ? 'Strips dopen' : 'Dip blotters', done: Boolean(dippedAt) },
    { n: 3, label: nl ? 'Ruiken' : 'Smell', done: MOMENTS.some((m) => momentDone(m.min)) },
    { n: 4, label: nl ? 'Kiezen' : 'Choose', done: Boolean(winner) },
  ];
  const steps = split ? allSteps.slice(1) : allSteps;
  const reachable = (n: number) => n === 1 || (n === 2 && allWeighed) || (n >= 3 && Boolean(dippedAt));

  if (split && !split.board) return <SplitWeigh roundId={roundId} parent={split.parent} strips={split.strips} left={split.left} tolerance={split.tolerance} step={split.step} solo={split.solo} L={split.L} onDone={() => router.refresh()} nl={nl} />;
  if (split?.board && !comparing) return <VariantBoard {...split.board} onCompare={allWeighed || dippedAt ? () => setComparing(true) : null} nl={nl} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {split && (
        <Button variant="quiet" onClick={() => setComparing(false)} className="justify-self-start">
          <ArrowLeft aria-hidden="true" />
          {kText(nl).kBoardBack}
        </Button>
      )}
      {/* De strips op tafel: altijd zichtbaar, ze tonen wat er al gebeurd is. */}
      <section className="card flex flex-wrap items-end justify-between gap-4 rounded-card px-5 py-4">
        <div className="flex flex-wrap items-start gap-3 sm:gap-5">
          {order.map((strip) => (
            <div key={strip.batchId} className="flex w-24 flex-col items-center gap-2">
              <Blotter strip={strip} label={labelOf(strip)} dipped={Boolean(dippedAt)} winner={winner === strip.batchId} fav={!winner && favAt(MOMENTS[momentIndex].min) === strip.batchId} />
              <span className="max-w-[120px] text-center text-xs leading-tight text-muted">
                {revealed ? strip.change || (nl ? `Versie ${strip.version}` : `Version ${strip.version}`) : nl ? 'Verborgen' : 'Hidden'}
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
        {dippedAt && !winner && (
          <p className="m-0 max-w-[34ch] text-sm text-muted sm:text-right">
            {nl
              ? `Gedoopt om ${makeFormat('nl').time(dippedAt)}. ${moment.next ? `${MOMENTS.find((x) => x.min === moment.next!.min)!.nl} is het volgende moment.` : 'Alle momenten zijn voorbij.'}`
              : `Dipped at ${makeFormat('en').time(dippedAt)}. ${moment.next ? `${MOMENTS.find((x) => x.min === moment.next!.min)!.en} is the next moment.` : 'All moments have passed.'}`}
          </p>
        )}
        {!winner && canBlind && (
          <Button size="sm" variant="secondary" className={blind ? 'border-accent text-accent-ink' : undefined} onClick={toggleBlind} aria-pressed={blind}>
            {blind ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            {blind ? (nl ? 'Blind: aan' : 'Blind: on') : nl ? 'Blind ruiken' : 'Smell blind'}
          </Button>
        )}
        </div>
      </section>

      <ol className={cx(segBar, 'm-0 list-none')} aria-label={nl ? 'Stappen' : 'Steps'}>
        {steps.map((item, i) => (
          <li key={item.n}>
            <button
              type="button"
              disabled={!reachable(item.n)}
              aria-current={step === item.n ? 'step' : undefined}
              onClick={() => setStep(item.n)}
              className={cx(segItem(step === item.n), 'pl-1.5 disabled:opacity-40')}
            >
              <span className={cx('grid size-5 place-items-center rounded-full text-2xs', step === item.n ? 'bg-accent text-on-accent' : item.done ? 'bg-success/15 text-success-ink' : 'bg-fill')}>
                {item.done && step !== item.n ? <Check className="size-3" aria-hidden="true" /> : i + 1}
              </span>
              {item.label}
            </button>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <section className="card rounded-card p-5">
          <h2 className="m-0 text-lg">{nl ? 'Eén weegblad voor alle proefjes' : 'One weighing sheet for all samples'}</h2>
          <p className="mt-1 mb-4 max-w-[60ch] text-sm text-muted">
            {nl
              ? 'Zet een flesje per letter klaar en weeg rij per rij. De vetgedrukte grammen zijn waar een variant afwijkt van A.'
              : 'Put out one vial per letter and weigh row by row. Bold grams are where a variant differs from A.'}
          </p>
          <WeighSheet strips={order} labelOf={labelOf} ticked={ticked} setTicked={setTicked} nl={nl} />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={busy || allWeighed}
              aria-busy={busy}
              onClick={() =>
                run(
                  () => weighRound(roundId, strips.filter((s) => !s.weighed).map((s) => s.batchId)),
                  nl ? 'Afwegen bewaren lukte niet.' : 'Could not save the weighing.',
                ).then((ok) => ok && setStep(2))
              }
            >
              {allWeighed ? (nl ? 'Alles is afgewogen' : 'Everything is weighed') : nl ? 'Alles afgewogen' : 'All weighed'}
            </Button>
            <span className="text-sm text-muted">
              {nl ? 'Wijkt een gewicht af? Pas het aan op de pagina van die batch.' : 'Off by a bit? Adjust it on that batch’s page.'}
            </span>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="card rounded-card p-5">
          <h2 className="m-0 text-lg">{nl ? 'Strips dopen' : 'Dip the blotters'}</h2>
          <p className="mt-1 mb-4 max-w-[60ch] text-sm text-muted">
            {nl
              ? `Schrijf ${blind ? 'de code' : 'de letter'} op elke strip en doop ze tegelijk, elk in zijn eigen proefje. Vanaf dan lopen de ruikmomenten: meteen, na een uur, na vier uur en de volgende dag.`
              : `Write ${blind ? 'the code' : 'the letter'} on each blotter and dip them together, each in its own sample. From then on the smelling moments run: right away, after an hour, after four hours and the next day.`}
          </p>
          <Button
            variant="primary"
            disabled={busy || Boolean(dippedAt)}
            aria-busy={busy}
            onClick={() => run(() => dipRound(roundId), nl ? 'Dat lukte niet. Probeer opnieuw.' : 'That did not work. Try again.').then((ok) => ok && setStep(3))}
          >
            {dippedAt ? (nl ? 'Gedoopt' : 'Dipped') : nl ? 'De strips zijn gedoopt' : 'The blotters are dipped'}
          </Button>
        </section>
      )}

      {step === 3 && dippedAt && (
        <MomentPanel
          key={`${momentIndex}-${evaluations.length}`}
          roundId={roundId}
          strips={order}
          labelOf={labelOf}
          index={momentIndex}
          setIndex={setMomentIndex}
          dueIndex={moment.due}
          nextInMs={moment.next?.inMs ?? null}
          dippedAt={dippedAt}
          now={now}
          evalsAt={evalsAt}
          momentDone={momentDone}
          onSaved={() => router.refresh()}
          onChoose={() => setStep(4)}
          nl={nl}
          lang={lang}
        />
      )}

      {step === 4 && (
        <section className="card rounded-card p-5">
          <h2 className="m-0 text-lg">{winner ? (nl ? 'De winnaar' : 'The winner') : split ? kText(nl).kPickWhich : nl ? 'Welke wordt je volgende versie?' : 'Which becomes your next version?'}</h2>
          <p className="mt-1 mb-4 max-w-[60ch] text-sm text-muted">
            {winner
              ? split
                ? kText(nl).kPickedSplit
                : nl
                ? 'De winnaar staat als nieuwe versie bovenaan in The Lab. De andere proefjes staan op afgekeurd; hun notities blijven bewaard.'
                : 'The winner is the newest version in The Lab. The other samples are marked rejected; their notes are kept.'
              : nl
                ? 'Hartjes zijn de momenten waarop een strip je favoriet was. De lijn toont hoe sterk hij bleef.'
                : 'Hearts are the moments a blotter was your favourite. The line shows how strong it stayed.'}
          </p>
          <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
            {order.map((strip) => {
              const isWinner = winner === strip.batchId;
              return (
                <li key={strip.batchId} className={cx('flex flex-col gap-3 rounded-card border p-4', isWinner ? 'border-[#c9a764] bg-[#c9a764]/8' : 'border-line')}>
                  <div className="flex items-start gap-3">
                    <Blotter strip={strip} label={labelOf(strip)} dipped small winner={isWinner} />
                    <div className="min-w-0">
                      <strong className="block text-base text-ink">{revealed ? strip.change || (nl ? 'Zoals ze was' : 'As it was') : nl ? `Strip ${labelOf(strip)}` : `Blotter ${labelOf(strip)}`}</strong>
                      <span className="flex items-center gap-1 text-sm text-muted">
                        <Heart className="size-3.5 fill-current text-[#d0507f]" aria-hidden="true" />
                        {hearts(strip.batchId)} {nl ? 'keer favoriet' : 'times favourite'}
                      </span>
                    </div>
                  </div>
                  <Curve values={MOMENTS.map((m) => evalsAt(strip.batchId, m.min).at(-1)?.intensity ?? null)} color={INK[strip.mod].dip} nl={nl} />
                  <ul className="m-0 grid list-none gap-1 p-0 text-sm text-ink/80">
                    {MOMENTS.map((m) => {
                      const note = evalsAt(strip.batchId, m.min).map((e) => (e.notes ?? '').replace(/^♥\s*/, '')).filter(Boolean).join(', ');
                      return note ? (
                        <li key={m.min}>
                          <span className="text-muted">{m[lang]}:</span> {note}
                        </li>
                      ) : null;
                    })}
                  </ul>
                  {!winner && (
                    <Button
                      className="mt-auto"
                      variant="secondary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        const result = await pickWinner(roundId, strip.batchId, nl).catch(() => ({ ok: false }) as { ok: boolean; version?: number });
                        setBusy(false);
                        if (!result.ok) {
                          pushToast({ message: nl ? 'Kiezen lukte niet. Probeer opnieuw.' : 'Could not pick. Try again.', tone: 'bad' });
                          return;
                        }
                        setWon({ version: result.version });
                        router.refresh();
                      }}
                    >
                      <Trophy className="size-4" aria-hidden="true" />
                      {nl ? `Kies ${labelOf(strip)}` : `Pick ${labelOf(strip)}`}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {(winner || won) && formulaId && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <ButtonLink href={`/app/atelier/${formulaId}?tab=lab${won?.version ? `&v=${won.version}` : ''}`} variant="primary">
                {nl ? 'Verder in The Lab' : 'Continue in The Lab'}
              </ButtonLink>
              {won?.version && <span className="text-sm text-muted">{nl ? `Dat is nu versie ${won.version}.` : `That is now version ${won.version}.`}</span>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function WeighSheet({ strips, labelOf, ticked, setTicked, nl }: { strips: Strip[]; labelOf: (s: Strip) => string; ticked: Set<string>; setTicked: (s: Set<string>) => void; nl: boolean }) {
  /* Elke ronde heeft een strip A: de formule zoals ze is. */
  const a = strips.find((s) => s.mod === 'A')!;
  const names = new Map<string, string>();
  for (const strip of strips) for (const item of strip.items) names.set(item.material_id, item.name);
  const rows = [...names.entries()];
  const gramsOf = (strip: Strip, id: string) => strip.items.find((i) => i.material_id === id)?.planned_g ?? 0;
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[420px] border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-2 pr-3 font-medium">{nl ? 'Grondstof' : 'Material'}</th>
            {strips.map((strip) => (
              <th key={strip.batchId} className="w-24 py-2 text-right font-medium">
                <span className="rounded-full px-2 py-0.5 font-semibold" style={{ color: badgeInk(strip.mod), background: `${INK[strip.mod].dip}22` }}>
                  {labelOf(strip)}
                </span>
              </th>
            ))}
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {rows.map(([id, name]) => {
            const done = ticked.has(id);
            return (
              <tr key={id} className={cx('border-t border-line', done && 'text-muted')}>
                <td className={cx('py-2 pr-3', done && 'line-through')}>{name}</td>
                {strips.map((strip) => {
                  const g = gramsOf(strip, id);
                  const differs = strip !== a && Math.abs(g - gramsOf(a, id)) > 0.0005;
                  return (
                    <td key={strip.batchId} className={cx('py-2 text-right font-mono tabular-nums', differs && 'font-semibold text-accent-ink')}>
                      {g ? fmtG(g, nl) : '–'}
                    </td>
                  );
                })}
                <td className="py-2 text-right">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--blue)]"
                    checked={done}
                    aria-label={nl ? `${name} afgewogen` : `${name} weighed`}
                    onChange={() => {
                      const next = new Set(ticked);
                      if (done) next.delete(id);
                      else next.add(id);
                      setTicked(next);
                    }}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Curve({ values, color, nl }: { values: (number | null)[]; color: string; nl: boolean }) {
  const pts = values.map((v, i) => (v == null ? null : [8 + i * 48, 44 - v * 7] as const));
  const known = pts.filter((p): p is readonly [number, number] => p != null);
  return (
    <svg viewBox="0 0 168 52" className="h-12 w-full" role="img" aria-label={nl ? 'Sterkte per ruikmoment' : 'Strength per moment'}>
      <line x1="8" x2="152" y1="44" y2="44" stroke="currentColor" className="text-line" />
      {known.length > 1 && <polyline points={known.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
      {pts.map((p, i) => (p ? <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={color} /> : <circle key={i} cx={8 + i * 48} cy={44} r="2" className="fill-line" />))}
    </svg>
  );
}

function MomentPanel({
  roundId,
  strips,
  labelOf,
  index,
  setIndex,
  dueIndex,
  nextInMs,
  dippedAt,
  now,
  evalsAt,
  momentDone,
  onSaved,
  onChoose,
  nl,
  lang,
}: {
  roundId: string;
  strips: Strip[];
  labelOf: (s: Strip) => string;
  index: number;
  setIndex: (i: number) => void;
  dueIndex: number;
  nextInMs: number | null;
  dippedAt: string;
  now: number;
  evalsAt: (batchId: string, min: number) => RoundEval[];
  momentDone: (min: number) => boolean;
  onSaved: () => void;
  onChoose: () => void;
  nl: boolean;
  lang: 'nl' | 'en';
}) {
  const m = MOMENTS[index];
  const [draft, setDraft] = useState<Record<string, { intensity: number | null; notes: string }>>({});
  const [fav, setFav] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = momentDone(m.min);
  const dueAt = new Date(dippedAt).getTime() + m.min * 60000;
  const early = dueAt > now;
  const wait = (ms: number) => {
    const min = Math.ceil(ms / 60000);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    return nl ? `${h} u ${min % 60} min` : `${h} h ${min % 60} min`;
  };
  const words = WORDS[lang];
  const edit = (batchId: string, patch: Partial<{ intensity: number | null; notes: string }>) =>
    setDraft((cur) => ({ ...cur, [batchId]: { intensity: cur[batchId]?.intensity ?? null, notes: cur[batchId]?.notes ?? '', ...patch } }));
  const hasInput = Object.values(draft).some((d) => d.intensity != null || d.notes.trim()) || fav != null;

  const save = async () => {
    setBusy(true);
    const result = await saveMoment(roundId, {
      minutes: m.min,
      favourite: fav,
      strips: strips.map((s) => ({ batchId: s.batchId, intensity: draft[s.batchId]?.intensity ?? null, notes: draft[s.batchId]?.notes.trim() ?? '' })),
    }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!result.ok) {
      pushToast({ message: nl ? 'Bewaren lukte niet. Probeer opnieuw.' : 'Could not save. Try again.', tone: 'bad' });
      return;
    }
    pushToast({ message: nl ? `${m.nl} bewaard.` : `${m.en} saved.`, tone: 'ok' });
    onSaved();
  };

  return (
    <section className="card rounded-card p-5">
      <div className={cx(segBar, 'mb-4')} role="tablist" aria-label={nl ? 'Ruikmomenten' : 'Smelling moments'}>
        {MOMENTS.map((item, i) => (
          <button
            key={item.min}
            type="button"
            role="tab"
            aria-selected={i === index}
            onClick={() => setIndex(i)}
            className={segItem(i === index)}
          >
            {momentDone(item.min) ? <Check className="size-3.5" aria-hidden="true" /> : i === dueIndex ? <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" /> : null}
            {item[lang]}
          </button>
        ))}
      </div>

      <p className="m-0 text-sm text-ink">{m.hint[lang]}</p>
      <p className="mt-0.5 mb-4 text-sm text-muted">
        {early
          ? nl
            ? `Dit moment is over ${wait(dueAt - now)}. Je kunt al noteren als je wilt.`
            : `This moment is in ${wait(dueAt - now)}. You can already take notes.`
          : index === dueIndex && nextInMs != null
            ? nl
              ? `Het volgende moment is over ${wait(nextInMs)}.`
              : `The next moment is in ${wait(nextInMs)}.`
            : null}
      </p>

      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {strips.map((strip) => {
          const saved = evalsAt(strip.batchId, m.min);
          const d = draft[strip.batchId] ?? { intensity: null, notes: '' };
          const isFav = fav === strip.batchId;
          return (
            <li key={strip.batchId} className="flex flex-col gap-3 rounded-card border border-line p-3.5">
              <div className="flex items-center gap-2">
                <span className="grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-xs font-semibold" style={{ color: badgeInk(strip.mod), background: `${INK[strip.mod].dip}26` }}>
                  {labelOf(strip)}
                </span>
                <span className="flex-1" />
                {!done && (
                  <button
                    type="button"
                    onClick={() => setFav(isFav ? null : strip.batchId)}
                    aria-pressed={isFav}
                    className={cx('flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors', isFav ? 'bg-[#d0507f]/12 text-[#b03a68]' : 'text-muted hover:bg-fill')}
                  >
                    <Heart className={cx('size-3.5', isFav && 'fill-current')} aria-hidden="true" />
                    {nl ? 'Favoriet' : 'Favourite'}
                  </button>
                )}
              </div>

              {done ? (
                saved.length ? (
                  saved.map((e, k) => (
                    <div key={k} className="text-sm">
                      {e.intensity != null && <Dots value={e.intensity} />}
                      {e.notes && <p className="m-0 mt-1 text-ink/85">{e.notes.startsWith('♥') ? <><Heart className="mr-1 inline size-3 fill-current text-[#d0507f]" aria-hidden="true" />{e.notes.slice(1).trim()}</> : e.notes}</p>}
                    </div>
                  ))
                ) : (
                  <p className="m-0 text-sm text-muted">{nl ? 'Niets genoteerd.' : 'Nothing noted.'}</p>
                )
              ) : (
                <>
                  <div>
                    <p className="m-0 mb-1 text-xs text-muted">{nl ? 'Hoe sterk' : 'How strong'}</p>
                    <div className="flex gap-1" role="radiogroup" aria-label={nl ? 'Sterkte' : 'Strength'}>
                      {[1, 2, 3, 4, 5].map((v) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={d.intensity === v}
                          aria-label={String(v)}
                          onClick={() => edit(strip.batchId, { intensity: d.intensity === v ? null : v })}
                          className={cx('size-7 rounded-full border transition-colors', d.intensity != null && v <= d.intensity ? 'border-transparent' : 'border-line hover:bg-fill')}
                          style={d.intensity != null && v <= d.intensity ? { background: INK[strip.mod].dip } : undefined}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {words.map((word) => {
                      const on = d.notes.split(/,\s*/).includes(word);
                      return (
                        <button
                          key={word}
                          type="button"
                          aria-pressed={on}
                          className={cx(chipClass(on), 'px-2.5 py-0.5 text-xs')}
                          onClick={() => {
                            const parts = d.notes.split(/,\s*/).filter(Boolean);
                            edit(strip.batchId, { notes: (on ? parts.filter((p) => p !== word) : [...parts, word]).join(', ') });
                          }}
                        >
                          {word}
                        </button>
                      );
                    })}
                  </div>
                  <Input value={d.notes} onChange={(event) => edit(strip.batchId, { notes: event.target.value })} placeholder={nl ? 'Wat ruik je?' : 'What do you smell?'} maxLength={480} />
                </>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!done && (
          <Button variant="primary" onClick={save} disabled={busy || !hasInput} aria-busy={busy}>
            {nl ? 'Bewaar dit moment' : 'Save this moment'}
          </Button>
        )}
        <Button variant={done ? 'primary' : 'quiet'} onClick={onChoose}>
          {nl ? 'Naar kiezen' : 'Go to choosing'}
        </Button>
      </div>
    </section>
  );
}

function Dots({ value }: { value: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((v) => (
        <span key={v} className={cx('size-2 rounded-full', v <= value ? 'bg-ink/70' : 'bg-line')} />
      ))}
    </span>
  );
}
