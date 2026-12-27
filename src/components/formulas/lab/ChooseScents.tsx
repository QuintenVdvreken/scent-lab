'use client';

import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Check, Search, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { AiNote, type AiNoteData } from '@/components/ai/AiNote';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { Button, Drawer, Input, Notice, chipClass, cx } from '@/components/ui';
import { Spinner } from '@/components/ui/Spinner';
import type { SavedAccord } from '@/lib/formulas/accords';
import { TIERS, filterWall, type ChosenScent, type WallScent } from '@/lib/formulas/scentChoice';
import { fill, lText, type LText } from '@/lib/i18n/wp/m';
import { num } from '@/lib/materials';
import { scentLabel } from '@/lib/materials/families';
import { SCENT_GROUPS } from '@/lib/materials/gallery';
import { photoLabel, photoSrc } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';
import { makeFormat } from '@/lib/utils/format';
import { ScentMenu } from './ScentMenu';
import { StrengthBars, TIER_BG_CLS, TIER_OVER_CLS, TIER_RING_CLS, TIER_SOFT_CLS, TIER_TEXT_CLS, TierChips, tierNames, tierWhen } from './tiers';
import { useScentDrag } from './useScentDrag';

export interface LumenPick {
  name: string;
  position: Tier;
  family: string | null;
  reason: string;
}
export type LumenAnswer = { picks: LumenPick[]; note: AiNoteData } | { error: string } | null;

export interface ChooseScentsProps {
  open: boolean;
  onClose: () => void;
  /** Geopend met de + van een laag: die geuren staan vooraan en een klik zet ze daar. */
  tier: Tier | null;
  /** De geur die je vervangt; dan kies je er één en gaat het venster dicht. */
  swap: ChosenScent | null;
  wall: WallScent[];
  chosen: ChosenScent[];
  /** Geuren die bij je formule passen, met waarom. */
  goesWith: { id: string; reason: string }[];
  onPut: (scent: WallScent, tier: Tier | null) => void;
  /** Meerdere tegelijk, als één stap terug. */
  onPutAll: (picks: { scent: WallScent; tier: Tier | null }[]) => void;
  onSwap: (scent: WallScent) => void;
  onMove: (key: string, tier: Tier) => void;
  onRemove: (key: string) => void;
  onUndo: () => void;
  canUndo: boolean;
  /** Wat er net gebeurde; staat op de vaste regel boven de bakjes, dus nooit over iets heen. */
  message: string | null;
  accords: SavedAccord[];
  accordsBusy: boolean;
  onInsertAccord: (accord: SavedAccord, grams: number) => void;
  onDeleteAccord: (id: string) => void;
  /** Vraagt Lumen om geuren bij een paar woorden; ontbreekt zonder Lumen. */
  onAsk?: (text: string) => Promise<LumenAnswer>;
  nl: boolean;
  L: Record<string, string>;
}

const coarse = () => window.matchMedia('(pointer: coarse)').matches;

/** "Kies geuren": een muur met foto's, en onderaan top, hart en basis om ze in te zetten. */
export default function ChooseScents(props: ChooseScentsProps) {
  const l = lText(props.nl);
  const first = useRef<HTMLElement>(null);
  return (
    <Drawer
      open={props.open}
      onClose={props.onClose}
      title={props.swap ? fill(l.lSwap, { name: props.swap.name }) : l.lChoose}
      hideHeader
      ask={false}
      swipeInContent={false}
      initialFocus={first}
      bodyClassName="flex min-h-0 flex-col overflow-hidden p-0"
      className="max-sm:h-[calc(100dvh-1rem)] max-sm:max-h-none! sm:top-[max(1rem,calc(50dvh-26rem))]! sm:right-auto! sm:bottom-[max(1rem,calc(50dvh-26rem))]! sm:left-[max(1rem,calc(50vw-35rem))]! sm:w-[min(70rem,calc(100vw-2rem))]!"
    >
      <Inner {...props} l={l} first={first} />
    </Drawer>
  );
}

function Inner({ onClose, tier, swap, wall, chosen, goesWith, onPut, onPutAll, onSwap, onMove, onRemove, onUndo, canUndo, message, accords, accordsBusy, onInsertAccord, onDeleteAccord, onAsk, nl, L, l, first }: ChooseScentsProps & { l: LText; first: RefObject<HTMLElement | null> }) {
  const F = makeFormat(nl ? 'nl' : 'en');
  const names = tierNames(L);
  const when = tierWhen(l);
  const [touch] = useState(coarse);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [inStock, setInStock] = useState(false);
  const [view, setView] = useState<'scents' | 'accords'>('scents');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<{ q: string; value: NonNullable<LumenAnswer> } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const byKey = useMemo(() => new Map(wall.map((scent) => [scent.key, scent])), [wall]);
  const chosenBy = useMemo(() => new Map([...chosen].reverse().map((scent) => [scent.scent, scent])), [chosen]);

  useScentDrag(
    root,
    (id, to) => {
      const [kind, key] = [id.slice(0, 2), id.slice(2)];
      if (kind === 'c:') return onMove(key, to);
      const scent = byKey.get(key)!;
      const there = chosenBy.get(key);
      if (there) onMove(there.key, to);
      else onPut(scent, to);
    },
    { enabled: !swap, scrollPage: false },
  );

  const words = (scent: WallScent) => {
    const kind = SCENT_GROUPS.find((entry) => entry.key === scent.group);
    return [scent.family && scentLabel(scent.family, nl ? 'nl' : 'en'), scent.photo && photoLabel(scent.photo, nl), kind && (nl ? kind.nl : kind.en)].filter(Boolean).join(' ');
  };
  const query = q.trim();
  const plain = !query && group === 'all' && !inStock;
  const found = filterWall(wall, { q, group, inStock }, words).filter((scent) => !swap || (scent.id && scent.key !== swap.scent));
  const own = found.filter((scent) => scent.id);
  const usual = tier ? own.filter((scent) => scent.tier === tier) : own;
  const rest = tier ? own.filter((scent) => scent.tier !== tier) : [];
  const others = found.filter((scent) => !scent.id);
  const reasons = new Map(goesWith.map((entry) => [`m:${entry.id}`, entry.reason]));
  const fits = plain && !swap ? goesWith.flatMap((entry) => byKey.get(`m:${entry.id}`) ?? []) : [];

  const filter = (next: string) => {
    setView('scents');
    setGroup(next);
    scroller.current!.scrollTop = 0;
  };

  const press = (scent: WallScent) => {
    if (swap) return onSwap(scent);
    const there = chosenBy.get(scent.key);
    if (there) onRemove(there.key);
    else onPut(scent, scent.solvent ? null : (tier ?? scent.tier));
  };

  const ask = async () => {
    setAsking(true);
    const value = await onAsk!(query);
    setAsking(false);
    if (!value) return;
    setAnswer({ q: query, value });
    setQ('');
    scroller.current!.scrollTop = 0;
  };

  /* Wat Lumen noemt staat in je collectie; staat het al in je formule, dan is er niets meer voor te stellen. */
  const picks = answer && 'picks' in answer.value ? answer.value.picks.flatMap((pick) => wall.find((scent) => scent.id && scent.name.toLowerCase() === pick.name.toLowerCase()) ? [{ pick, scent: wall.find((scent) => scent.id && scent.name.toLowerCase() === pick.name.toLowerCase())! }] : []) : [];
  const open = picks.filter(({ scent }) => !chosenBy.has(scent.key));

  const tile = (scent: WallScent, reason?: string, to?: Tier) => {
    const there = chosenBy.get(scent.key);
    const taken = Boolean(swap && there);
    const place = there ? (there.tier ? fill(l.lInLayer, { layer: names[there.tier] }) : l.lInFormula) : scent.tier && fill(l.lUsually, { layer: names[scent.tier] });
    const out = scent.id !== undefined && scent.stock !== null && scent.stock <= 0;
    const facts = [scent.dilution < 100 && F.pct(scent.dilution), scent.stock !== null && (out ? l.lNoneLeft : F.g(scent.stock, { dp: 1 }))].filter(Boolean).join(', ');
    return (
      <li key={scent.key} className="min-w-0">
        <button
          type="button"
          data-drag={swap || scent.solvent ? undefined : `s:${scent.key}`}
          data-photo={scent.photo ? photoSrc(scent.photo) : undefined}
          aria-pressed={swap ? undefined : Boolean(there)}
          aria-disabled={taken || undefined}
          aria-keyshortcuts={swap || scent.solvent ? undefined : '1 2 3'}
          aria-label={[scent.name, scent.odor, place, facts, scent.strength && `${l.lStrength} ${scent.strength}/4`, reason].filter(Boolean).join(', ')}
          onClick={() => {
            if (taken) return;
            if (to && !there) onPut(scent, to);
            else press(scent);
          }}
          onKeyDown={(event) => {
            const at = ['1', '2', '3'].indexOf(event.key);
            if (at < 0 || swap || scent.solvent) return;
            if (there) onMove(there.key, TIERS[at]);
            else onPut(scent, TIERS[at]);
          }}
          className={cx('press block w-full touch-manipulation rounded-card text-left select-none', taken && 'cursor-not-allowed opacity-40')}
        >
          <span className={cx('relative grid aspect-[5/4] w-full place-items-center overflow-hidden rounded-card bg-fill sm:aspect-square', there && !swap && cx('ring-3', there.tier ? TIER_RING_CLS[there.tier] : 'ring-ink/60'))}>
            {scent.photo ? (
              /* eslint-disable-next-line @next/next/no-img-element -- al op maat gemaakt (640 px webp) */
              <img src={photoSrc(scent.photo)} alt="" width={640} height={480} loading="lazy" decoding="async" draggable={false} className={cx('absolute inset-0 size-full object-cover', (!scent.id || out) && !there && 'opacity-60 grayscale-[40%]')} />
            ) : (
              <ScentThumb photo={null} className="size-full! rounded-card!" />
            )}
            {there && !swap && (
              <span className={cx('absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-solid', there.tier ? TIER_BG_CLS[there.tier] : 'bg-ink')}>
                <Check className="size-3" aria-hidden="true" />
                {there.tier ? names[there.tier] : there.solvent ? l.lSolvent : l.lNoLayer}
              </span>
            )}
          </span>
          <span className="mt-1.5 block truncate text-sm leading-tight font-semibold text-ink">{scent.name}</span>
          <span className={cx('block text-xs text-muted', reason ? 'my-0.5 leading-snug break-words' : 'truncate')}>{reason ?? scent.odor ?? (scent.photo ? photoLabel(scent.photo, nl) : ' ')}</span>
          {scent.id && (facts || scent.strength) ? (
            <span className={cx('flex items-center gap-1.5 text-xs tabular-nums', out ? 'text-warn-ink' : 'text-muted')}>
              <span className="truncate">{facts}</span>
              {scent.strength ? <StrengthBars level={scent.strength} /> : null}
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  const section = (title: string, scents: ReactNode[], extra?: ReactNode, className?: string) =>
    scents.length > 0 && (
      <section className="mt-4 first:mt-1">
        <div className="mb-2 flex min-h-7 items-center justify-between gap-3">
          <h3 className="m-0 text-sm font-semibold text-muted">{title}</h3>
          {extra}
        </div>
        <ul className={cx('m-0 grid list-none grid-cols-3 gap-x-2.5 gap-y-3.5 p-0 sm:grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] sm:gap-x-3', className)}>{scents}</ul>
      </section>
    );

  const chip = 'shrink-0 pointer-coarse:h-11 pointer-coarse:px-4';

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 px-4 pt-2 sm:px-5 sm:pt-4">
        <div className="flex items-center gap-2">
          <h2 ref={touch ? (first as RefObject<HTMLHeadingElement>) : undefined} tabIndex={-1} className="m-0 min-w-0 flex-1 truncate text-xl font-semibold text-ink outline-none">
            {swap ? fill(l.lSwap, { name: swap.name }) : l.lChoose}
          </h2>
          {!swap && (
            <Button variant="quiet" onClick={onUndo} disabled={!canUndo} aria-label={l.lUndo} title={l.lUndo} className="w-9 px-0! pointer-coarse:size-11">
              <Undo2 className="size-4" aria-hidden="true" />
            </Button>
          )}
          <Button variant={swap ? 'secondary' : 'primary'} onClick={onClose} className="pointer-coarse:h-11">
            {swap ? l.lCancel : l.lDone}
          </Button>
        </div>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <Input
            ref={touch ? undefined : (first as RefObject<HTMLInputElement>)}
            type="search"
            value={q}
            placeholder={l.lSearch}
            aria-label={l.lSearch}
            autoComplete="off"
            className="h-11! pl-10! text-base!"
            onChange={(event) => {
              setQ(event.target.value);
              setView('scents');
              setGroup('all');
              scroller.current!.scrollTop = 0;
            }}
          />
        </div>
        <div role="group" aria-label={l.lKinds} className="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
          <button type="button" aria-pressed={view === 'scents' && group === 'all'} onClick={() => filter('all')} className={cx(chipClass(view === 'scents' && group === 'all'), chip)}>
            {l.lAll}
          </button>
          <button type="button" aria-pressed={inStock} onClick={() => { setInStock(!inStock); setView('scents'); }} className={cx(chipClass(inStock), chip)}>
            {l.lInStock}
          </button>
          {SCENT_GROUPS.map((entry) => (
            <button key={entry.key} type="button" aria-pressed={view === 'scents' && group === entry.key} onClick={() => filter(entry.key)} className={cx(chipClass(view === 'scents' && group === entry.key), chip)}>
              {nl ? entry.nl : entry.en}
            </button>
          ))}
          <button type="button" aria-pressed={view === 'scents' && group === 'solvent'} onClick={() => filter('solvent')} className={cx(chipClass(view === 'scents' && group === 'solvent'), chip)}>
            {l.lSolvents}
          </button>
          {!swap && (
            <button type="button" aria-pressed={view === 'accords'} onClick={() => setView('accords')} className={cx(chipClass(view === 'accords'), chip)}>
              {l.lAccords}
            </button>
          )}
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5">
        {view === 'accords' ? (
          <Accords accords={accords} busy={accordsBusy} wall={byKey} onInsert={onInsertAccord} onDelete={onDeleteAccord} nl={nl} l={l} />
        ) : (
          <>
            {!swap && onAsk && (query || asking) && (
              <button type="button" onClick={() => void ask()} disabled={asking} aria-busy={asking || undefined} className="press mb-1 flex min-h-11 w-full items-center gap-2.5 rounded-control bg-tint px-3.5 text-left text-sm font-medium text-accent-ink">
                {asking ? <Spinner size={16} /> : <Sparkles className="size-4 shrink-0" aria-hidden="true" />}
                <span className="truncate">{asking ? l.lAsking : fill(l.lAsk, { q: query })}</span>
              </button>
            )}
            {answer && !query && !swap && ('error' in answer.value ? (
              <Notice tone="bad" role="alert">{answer.value.error}</Notice>
            ) : (
              <>
                <AiNote note={answer.value.note} nl={nl} onDismiss={() => setAnswer(null)} className="mb-2" />
                {section(
                  fill(l.lSuggests, { q: answer.q }),
                  picks.map(({ pick, scent }) => tile(scent, pick.reason, pick.position)),
                  <span className="flex gap-1">
                    {open.length > 0 && (
                      <Button size="sm" onClick={() => onPutAll(open.map(({ pick, scent }) => ({ scent, tier: pick.position })))}>
                        {l.lAddAll}
                      </Button>
                    )}
                    <Button size="sm" variant="quiet" onClick={() => setAnswer(null)}>
                      {l.lDismiss}
                    </Button>
                  </span>,
                )}
              </>
            ))}
            {!found.length && !fits.length && (
              <div className="grid justify-items-center gap-3 px-4 py-8 text-center">
                <p className="m-0 text-md font-semibold text-ink">{query && !inStock ? fill(l.lNoHit, { q: query }) : l.lNoHitFilter}</p>
                {query && !inStock && !swap ? (
                  <>
                    <p className="m-0 text-sm text-muted">{l.lNoHitHelp}</p>
                    <TierChips
                      names={names}
                      label={l.lWhichLayer}
                      onPick={(to) => onPut({ key: '', name: query.slice(0, 80), tier: to, photo: null, group: null, odor: null, family: null, solvent: false, dilution: 100, stock: null, strength: null }, to)}
                    />
                  </>
                ) : (
                  <Button onClick={() => { setQ(''); setInStock(false); setGroup('all'); }}>{l.lClear}</Button>
                )}
              </div>
            )}
            {section(l.lGoes, fits.map((scent) => tile(scent, reasons.get(scent.key))), undefined, /* op een telefoon één rij, zodat je collectie in beeld blijft */ 'max-sm:[&>:nth-child(n+4)]:hidden')}
            {section(tier ? fill(l.lYourLayer, { layer: names[tier] }) : l.lYours, usual.map((scent) => tile(scent)))}
            {section(l.lYourRest, rest.map((scent) => tile(scent)))}
            {section(l.lNotYours, others.map((scent) => tile(scent)))}
          </>
        )}
      </div>

      <footer className="shrink-0 border-t border-line bg-fill/30 px-3 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
        <p role="status" className={cx('m-0 flex min-h-7 items-center px-1 text-xs', message ? 'font-medium text-ink' : 'text-muted')}>
          <span className="truncate">{message ?? (swap ? l.lHintSwap : touch ? l.lHintTouch : l.lHint)}</span>
        </p>
        {!swap && (
          <>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
              {TIERS.map((at) => (
                <Tray key={at} title={names[at]} sub={when[at]} zone={at} scents={chosen.filter((scent) => scent.tier === at)} onMove={onMove} onRemove={onRemove} l={l} L={L} />
              ))}
            </div>
            {chosen.some((scent) => !scent.tier) && (
              <div className="mt-2">
                <Tray title={l.lOther} scents={chosen.filter((scent) => !scent.tier)} onMove={onMove} onRemove={onRemove} l={l} L={L} />
              </div>
            )}
          </>
        )}
      </footer>
    </div>
  );
}

/** Een bakje met wat je koos. Met `zone` kun je er geuren in laten vallen. */
function Tray({ title, sub, zone, scents, onMove, onRemove, l, L }: { title: string; sub?: string; zone?: Tier; scents: ChosenScent[]; onMove: (key: string, tier: Tier) => void; onRemove: (key: string) => void; l: LText; L: Record<string, string> }) {
  return (
    <section data-zone={zone} aria-label={title} className={cx('min-w-0 rounded-card p-2 transition-colors sm:px-3', zone ? cx('min-h-28 sm:min-h-30 [@media(max-height:800px)]:sm:min-h-24', TIER_SOFT_CLS[zone], TIER_OVER_CLS[zone]) : 'flex items-center gap-3 bg-fill py-1.5')}>
      <h3 className={cx('m-0 flex shrink-0 items-baseline gap-1.5 text-sm font-semibold', zone ? TIER_TEXT_CLS[zone] : 'text-muted')}>
        {title}
        {sub && <span className="truncate text-xs font-normal text-muted max-sm:hidden">{sub}</span>}
      </h3>
      {scents.length ? (
        <ul className={cx('m-0 flex min-w-0 list-none gap-1 overflow-auto p-0 sm:gap-2', zone && 'mt-1 max-sm:max-h-22 max-sm:flex-col')}>
          {scents.map((scent) => (
            <li key={scent.key} className="shrink-0 animate-pop-in">
              <ScentMenu
                scent={scent}
                onMove={(tier) => onMove(scent.key, tier)}
                onRemove={() => onRemove(scent.key)}
                l={l}
                L={L}
                trigger={
                  <button
                    type="button"
                    aria-label={fill(l.lMoveOr, { name: scent.name })}
                    data-drag={scent.solvent ? undefined : `c:${scent.key}`}
                    data-photo={scent.photo ? photoSrc(scent.photo) : undefined}
                    className={cx('press flex min-w-0 touch-manipulation items-center gap-1.5 rounded-control text-left select-none', zone ? 'w-full sm:w-16 sm:flex-col sm:gap-1 sm:text-center' : 'min-h-9 pr-2')}
                  />
                }
              >
                <ScentThumb photo={scent.photo} className={cx(zone ? 'size-7! sm:size-14! sm:rounded-control! [@media(max-height:800px)]:sm:size-10!' : 'size-8!', !scent.owned && 'opacity-60')} />
                <span className={cx('min-w-0 flex-1 text-2xs leading-tight text-ink', zone && 'line-clamp-2 sm:line-clamp-1 sm:w-full')}>{scent.name}</span>
              </ScentMenu>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 mt-1 text-xs text-muted">{l.lNothing}</p>
      )}
    </section>
  );
}

/** Je bewaarde akkoorden: in dezelfde verhouding toevoegen, of weggooien. */
function Accords({ accords, busy, wall, onInsert, onDelete, nl, l }: { accords: SavedAccord[]; busy: boolean; wall: Map<string, WallScent>; onInsert: (accord: SavedAccord, grams: number) => void; onDelete: (id: string) => void; nl: boolean; l: LText }) {
  const F = makeFormat(nl ? 'nl' : 'en');
  const [grams, setGrams] = useState<Record<string, string>>({});
  if (!accords.length) return <p className="m-0 px-4 py-10 text-center text-sm text-muted">{l.lAccNone}</p>;
  return (
    <ul className="m-0 mt-1 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {accords.map((accord) => {
        const lines = accord.items.flatMap((item) => {
          const scent = wall.get(`m:${item.material_id}`);
          return scent && item.grams > 0 ? [{ scent, grams: item.grams }] : [];
        });
        const sum = lines.reduce((total, line) => total + line.grams, 0);
        const text = grams[accord.id] ?? '2';
        const amount = num(text);
        return (
          <li key={accord.id}>
            <form
              className="card flex h-full flex-col rounded-card p-3.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (amount && amount > 0) onInsert(accord, amount);
              }}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="m-0 truncate text-sm font-semibold text-ink">{accord.name}</h3>
                  <p className="m-0 mt-0.5 line-clamp-2 text-xs text-muted">{lines.map((line) => `${line.scent.name} ${F.pct((line.grams / sum) * 100, 0)}`).join(', ')}</p>
                </div>
                <Button size="sm" variant="quiet" disabled={busy} onClick={() => onDelete(accord.id)} aria-label={fill(l.lAccDelete, { name: accord.name })} className="w-7 px-0! pointer-coarse:size-11">
                  <Trash2 className="size-4 text-muted" aria-hidden="true" />
                </Button>
              </div>
              <div className="my-3 flex gap-1.5 overflow-hidden" aria-hidden="true">
                {lines.slice(0, 5).map((line) => (
                  <ScentThumb key={line.scent.key} photo={line.scent.photo} className="size-11! rounded-control!" />
                ))}
              </div>
              <div className="mt-auto flex items-center gap-2">
                <span className="relative w-20">
                  <Input type="text" inputMode="decimal" value={text} aria-label={fill(l.lAccGrams, { name: accord.name })} onChange={(event) => setGrams({ ...grams, [accord.id]: event.target.value })} className="pr-6! text-right tabular-nums pointer-coarse:h-11!" />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted" aria-hidden="true">g</span>
                </span>
                <Button type="submit" disabled={!lines.length || !amount || amount <= 0} className="pointer-coarse:h-11">
                  {l.lAccAdd}
                </Button>
              </div>
            </form>
          </li>
        );
      })}
    </ul>
  );
}
