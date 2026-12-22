'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Keyboard, ListChecks, StickyNote, X } from 'lucide-react';
import { weighRes } from '@/lib/batches/calc';
import {
  devStatus, lineTol, mgHint, nextOpen, plannedShare, projectedTotal, stripScaleInput, sumTopUps, weighTotals, pendingTopUps,
  type DevStatus, type WeighLabel,
} from '@/lib/batches/weigh';
import { kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import { plural } from '@/lib/utils/i18n/plural';
import { Button, Drawer, Notice, SaveIndicator, chipClass, cx } from '@/components/ui';
import { confirmAction } from '@/components/ui/Confirm';
import { pushToast } from '@/components/ui/ToastProvider';
import type { WeighItem } from '@/components/batches/BatchWeigh';
import QuickNote from '@/components/batches/QuickNote';
import ToleranceMeter from './ToleranceMeter';
import WeighEntry from './WeighEntry';
import WeighKeypad from './WeighKeypad';
import WeighLines, { type SheetLine } from './WeighLines';
import WeighProgress, { FlashChip, type Segment } from './WeighProgress';
import WeighPrompt from './WeighPrompt';
import WeighReadout from './WeighReadout';
import WeighShortcuts from './WeighShortcuts';
import { nowPrimary } from '@/components/batches/now/focus';
import { useWakeLock } from './useWakeLock';
import { useWeighQueue } from './useWeighQueue';
import { useWeighSession, type Flash, type WeighModeLine } from './useWeighSession';
import { weighStore, useWeighStore } from './weighStore';

/** Toetsen die sneller dan dit na elkaar komen, komen van een weegschaal of scanner (F3). */
export const BURST_MS = 35;
const kbd = 'rounded-sm bg-fill px-1.5 py-px font-sans text-2xs text-muted';

export interface WeighModeProps {
  batchId: string;
  number: string;
  status: string;
  items: WeighItem[];
  unmeasured: string[];
  weigh: WeighLabel;
  /** Of de batch al een eigen tarrakeuze heeft (anders geldt je laatste keuze op dit apparaat). */
  tareSet: boolean;
  tolerance: number;
  weighMode: string;
  dropsPerMl: number;
  /** De lotkolom bestaat en de module lotnummers staat aan. */
  showLots: boolean;
  /** De notities van de batch, of null zonder kolom notes (dan geen notitieknop en geen N). */
  notes?: string | null;
  /** Regels die al in het mengsel zitten: niet meer wegen, wel tonen. */
  mixed?: string[];
  locale: string;
  L: Record<string, string>;
}

/** Op een aanraakscherm: eigen cijfertoetsen in plaats van het schermtoetsenbord. */
function useCoarse() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(pointer: coarse)');
    const update = () => setCoarse(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return coarse;
}

/** Een telefoon (aanraken en smaller dan 640 px): de weegmodus past dan zonder scrollen in het scherm (R1-D2). */
function usePhoneLayout(coarse: boolean) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 639.98px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return coarse && narrow;
}

/**
 * De weegmodus op elk apparaat: één regel tegelijk, het doel in grote cijfers, toetsenbord, weegschaal en
 * voetpedaal, een vraag bij een grote afwijking en een wachtrij op dit apparaat zodat geen meting verloren gaat.
 * Gaat open op `scentlab:weigh-mode` ({ at, view }) en `#weigh`. Blijft gemonteerd als hij dicht is.
 */
export default function WeighMode(props: WeighModeProps) {
  const { items, weighMode, dropsPerMl, mixed } = props;
  const lines = useMemo<WeighModeLine[]>(
    () =>
      items
        .filter((item) => item.planned > 0 && !mixed?.includes(item.id))
        .map((item) => {
          const res = weighRes(weighMode, item.density, dropsPerMl);
          return { id: item.id, name: item.name, planned: item.planned, dilution: item.dilution, isSolvent: item.isSolvent, res, dropG: weighMode === 'drops' ? res : null };
        }),
    [items, weighMode, dropsPerMl, mixed],
  );
  if (!lines.length) return null;
  return <WeighModeInner {...props} lines={lines} />;
}

function WeighModeInner({ batchId, number, status, items, unmeasured, weigh, tareSet, tolerance, weighMode, showLots, notes = null, mixed = [], locale, L, lines }: WeighModeProps & { lines: WeighModeLine[] }) {
  const router = useRouter();
  const nl = locale === 'nl';
  const f = makeFormat(nl ? 'nl' : 'en');
  /* Zit er al iets in het glas, dan kan niets meer meeschalen: dat deel ligt vast. */
  const fixed = mixed.length > 0;
  const dp = weighMode === 'g2' ? 2 : 3;
  const g = (v: number) => f.g(v, { dp, fixed: true });
  /* Afwijkingen in gram altijd op de resolutie van de weegschaal (R1-D9). */
  const sg = (v: number) => f.signed(v, 'g', dp, true);
  const server = useMemo(
    () => ({ items: items.map((item) => ({ id: item.id, actual: item.actual, lot: item.lot })), unmeasured, weigh, status }),
    [items, unmeasured, weigh, status],
  );
  const state = useWeighStore(batchId, server, (result) => {
    if (result.short) pushToast({ message: L.stockDeductShort.replace('{n}', String(result.short)), tone: 'warn' });
    router.refresh();
  });
  const queue = useWeighQueue(batchId, state, (n) => pushToast(plural(L, 'hSynced', n)));
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  /* M23/M19: de melding en het signaal vervagen even (animate-leave) voor ze verdwijnen. */
  const [bannerOut, setBannerOut] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [flashOut, setFlashOut] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [lineAnnounce, setLineAnnounce] = useState('');
  const coarse = useCoarse();
  const phone = usePhoneLayout(coarse);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /* De hoofdknop van het tussenscherm (drager) of het eindscherm: krijgt de focus, zodat Enter verder gaat. */
  const viewActionRef = useRef<HTMLButtonElement>(null);
  const lotRef = useRef<HTMLInputElement>(null);
  const skipRef = useRef<HTMLDivElement>(null);
  const lastName = useRef('');
  const burst = useRef<{ buf: string; last: number; active: boolean; native: boolean } | null>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shortcutTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useWakeLock(open);

  const onFlash = (st: DevStatus, kept: boolean) => {
    const text = kept ? `${st.dir === 'under' ? '↓' : '↑'} ${L.hKept.replace('{pct}', f.dev(st.dpct))}` : `✓ ${sg(st.dg)}`;
    /* De strook heeft role="status": dat is meteen de melding bij bevestigen. */
    setFlash((cur) => ({ text, tone: kept ? 'warn' : 'ok', n: (cur?.n ?? 0) + 1 }));
  };
  const s = useWeighSession({
    batchId,
    lines,
    state,
    tolerance,
    enqueue: (entries, w) => {
      const id = Object.keys(entries)[0];
      if (id) lastName.current = lines.find((l) => l.id === id)!.name;
      queue.enqueue(entries, w);
    },
    onFlash,
  });
  const { line, values, targets } = s;
  /* De richting van een regelwissel (M13/M14/M20): terug (ongedaan maken, ↑) komt van boven binnen. */
  const [lineDir, setLineDir] = useState<{ index: number; dir: 1 | -1 }>({ index: s.index, dir: 1 });
  if (lineDir.index !== s.index) setLineDir({ index: s.index, dir: s.index < lineDir.index ? -1 : 1 });

  /* Openen: via een gebeurtenis of #weigh. */
  const openMode = (detail?: { at?: string; view?: 'lines' }) => {
    if (!tareSet && s.done === 0) {
      const local = localStorage.getItem('scentlab:tare');
      if ((local === 'cumulative' || local === 'line') && local !== state.weigh.tare) weighStore(batchId).setWeigh({ ...state.weigh, tare: local });
    }
    s.start(detail?.at);
    setOpen(true);
    setSheet(detail?.view === 'lines');
    if (s.done > 0 && s.done < lines.length) {
      const last = state.weigh.events.at(-1)?.at;
      setBanner(L.hResumed.replace('{done}', String(s.done)).replace('{total}', String(lines.length)) + (last ? L.hResumedAt.replace('{time}', f.time(last)) : ''));
    }
  };
  const openRef = useRef(openMode);
  openRef.current = openMode;
  useEffect(() => {
    const onMode = (event: Event) => openRef.current((event as CustomEvent<{ at?: string; view?: 'lines' } | null>).detail ?? undefined);
    window.addEventListener('scentlab:weigh-mode', onMode);
    if (window.location.hash === '#weigh') {
      openRef.current();
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    return () => {
      window.removeEventListener('scentlab:weigh-mode', onMode);
    };
  }, []);

  useEffect(() => {
    if (!banner) return;
    setBannerOut(false);
    const fade = setTimeout(() => setBannerOut(true), 3820);
    const timer = setTimeout(() => setBanner(null), 4000);
    return () => {
      clearTimeout(fade);
      clearTimeout(timer);
    };
  }, [banner]);
  useEffect(() => {
    if (!flash) return;
    setFlashOut(false);
    const fade = setTimeout(() => setFlashOut(true), 720);
    const timer = setTimeout(() => setFlash(null), 900);
    return () => {
      clearTimeout(fade);
      clearTimeout(timer);
    };
  }, [flash]);
  useEffect(() => {
    if (!open) return;
    if (s.view !== 'line') {
      viewActionRef.current?.focus();
      return;
    }
    inputRef.current?.focus();
    if (s.select) inputRef.current?.select();
  }, [s.focusN, open, s.view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (s.prompt?.kind === 'skip') skipRef.current?.focus();
  }, [s.prompt]);
  useEffect(() => {
    /* E5: tijdens bijvullen zegt de schermlezer wat erbij moet (of tot waar je giet), niet het hele doel. */
    const text =
      s.topupFor == null
        ? L.hLineAnnounce.replace('{n}', String(s.index + 1)).replace('{total}', String(lines.length)).replace('{g}', g(s.target))
        : s.topupReading
          ? L.r3TopUpAnnounceCum.replace('{g}', g(s.grandTotal + s.topupNeed))
          : L.r3TopUpAnnounce.replace('{add}', g(s.topupNeed)).replace('{g}', g(s.target));
    setLineAnnounce(text.replace('{name}', line.name));
  }, [s.index, line.id, s.topupFor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      clearTimeout(burstTimer.current);
      clearTimeout(shortcutTimer.current);
    },
    [],
  );

  const close = async () => {
    if (queue.pending > 0) {
      const ok = await confirmAction({ title: plural(L, 'hUnsyncedTitle', queue.pending), body: L.hUnsyncedBody, confirmLabel: L.hLeaveAnyway, cancelLabel: L.cancel });
      if (!ok) return;
    }
    setOpen(false);
    setSheet(false);
    setKeysOpen(false);
  };

  /* De status in woorden, en na 500 ms zonder typen voor de schermlezer (niet bij elke toets). */
  const st = s.current.status;
  const statusText = st
    ? `${st.dir === 'ok' ? `✓ ${L.hWithin}` : st.dir === 'under' ? `↓ ${L.hUnder}` : `↑ ${L.hOver}`} ${sg(st.dg)} · ${f.dev(st.dpct)}`
    : null;
  /* Iets dat geen getal is (1.200.99): zeg het, en Bevestigen blijft uit (B1). Een los scheidingsteken is nog bezig. */
  const invalid = s.current.parsed == null && s.draft.trim() !== '' && !/^[.,]$/.test(s.draft.trim());
  useEffect(() => {
    const timer = setTimeout(() => setAnnounce(statusText ?? ''), 500);
    return () => clearTimeout(timer);
  }, [statusText]);

  const runShortcut = (key: string) => {
    if (key === 's') {
      /* Bij een bijvulling: meteen overslaan (geen reden nodig, C1). */
      if (s.topupFor) s.skipTopup();
      else if (s.view === 'line' && !s.prompt) s.setPrompt({ kind: 'skip' });
    } else if (key === 'u') s.undo();
    else if (key === 'r' && !fixed) s.rescale();
    else if (key === 'l') lotRef.current?.focus();
    else if (key === 'a') setSheet(true);
    else if (key === 'n' && notes != null) setNoteOpen(true);
    else if (key === '?') setKeysOpen((v) => !v);
  };

  const endBurst = () => {
    const b = burst.current;
    burst.current = null;
    if (b?.active && (!b.native || /[^\d.,]/.test(b.buf))) s.edit(stripScaleInput(b.buf));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!rootRef.current!.contains(target) || target.closest('[data-weigh-field]')) return;
    const key = event.key;
    const now = Date.now();
    const inInput = target === inputRef.current;
    const mod = event.ctrlKey || event.metaKey || event.altKey;
    const digit = /^[\d.,]$/.test(key);

    if (key.length === 1 && !mod) {
      const b = burst.current;
      clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(endBurst, BURST_MS);
      if (b && now - b.last < BURST_MS) {
        /* Een weegschaal typt: alles verzamelen, letters doen niets. */
        b.buf += key;
        b.last = now;
        b.active = true;
        clearTimeout(shortcutTimer.current);
        if (!digit || !inInput) {
          event.preventDefault();
          if (digit) b.native = false;
        }
        return;
      }
      burst.current = { buf: key, last: now, active: false, native: true };
      if (digit) {
        /* Buiten het veld, of met een open vraag (B1): het teken vervangt dan wat er stond en de vraag gaat dicht. */
        const asking = s.prompt != null && s.prompt.kind !== 'skip';
        if ((!inInput || asking) && s.view === 'line') {
          event.preventDefault();
          s.type(key);
          inputRef.current?.focus();
        }
        return;
      }
      if (/^[a-z]$/i.test(key)) {
        if (inInput) event.preventDefault();
        /* Lettertoetsen alleen met een leeg veld (F3), of als er een vraag openstaat (R, houden). */
        if (s.draft !== '' && !s.prompt) return;
        event.preventDefault();
        shortcutTimer.current = setTimeout(() => runShortcut(key.toLowerCase()), BURST_MS);
        return;
      }
      /* `?` (met Shift) toont de sneltoetsen, ook alleen met een leeg veld. */
      if (key === '?') {
        event.preventDefault();
        if (s.draft === '') shortcutTimer.current = setTimeout(() => runShortcut('?'), BURST_MS);
        return;
      }
      if (inInput) event.preventDefault();
      return;
    }
    /* Elke andere toets sluit een reeks af (Enter aan het eind van een weegschaalreeks bevestigt hem hieronder). */
    const b = burst.current;
    burst.current = null;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
      /* Met tekst in het veld: de gewone tekst-undo van de browser. */
      if (s.draft === '') {
        event.preventDefault();
        s.undo();
      }
      return;
    }
    if (key === 'Enter') {
      /* Een weegschaal die eindigt op Enter bevestigt, ook als de focus op een knop staat (die drukt hij dan niet in). */
      const scale = b?.active && now - b.last < BURST_MS;
      if (target.tagName === 'BUTTON' && !scale) return;
      event.preventDefault();
      if (scale) {
        clearTimeout(burstTimer.current);
        s.confirm(!b.native || /[^\d.,]/.test(b.buf) ? stripScaleInput(b.buf) : undefined);
        return;
      }
      /* Op het tussen- en eindscherm heeft de knop de focus: Enter drukt hem in (hierboven). */
      s.confirm();
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      const dir = key === 'ArrowDown' ? 1 : -1;
      if (s.prompt?.kind === 'skip') {
        const buttons = [...skipRef.current!.querySelectorAll('button')];
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[at < 0 ? (dir > 0 ? 0 : buttons.length - 1) : (at + dir + buttons.length) % buttons.length].focus();
        return;
      }
      s.move(dir);
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      if (keysOpen) setKeysOpen(false);
      else if (s.prompt) {
        s.setPrompt(null);
        s.focus();
      } else if (s.draft !== '') s.setDraft('');
      else void close();
    }
  };

  /* Afgeleide teksten en waarden. */
  const totals = weighTotals(lines, values, targets, state.weigh.skips);
  const tolGrams = lineTol(s.target, line, state.weigh, tolerance);
  const progressText = `${L.hProgress.replace('{done}', String(totals.done)).replace('{total}', String(totals.total)).replace('{g}', g(totals.grams)).replace('{target}', g(totals.target))} · ${L.hTotalDelta.replace('{pct}', f.dev(totals.deltaPct))}`;
  const nextIndex = nextOpen(lines, values, s.index);
  const nextText = nextIndex >= 0 ? L.hNext.replace('{name}', lines[nextIndex].name).replace('{g}', g(targets[lines[nextIndex].id])) : null;
  /* Alleen voor gewogen regels. */
  const bandOf = (l: WeighModeLine) => devStatus(targets[l.id], values[l.id]!, state.weigh.tol[l.id] ?? tolerance, l.res).band;
  const segments: Segment[] = lines.map((l) => ({
    id: l.id,
    state: values[l.id] == null ? 'open' : state.weigh.skips[l.id] ? 'skipped' : bandOf(l) === 'ok' ? 'done' : 'off',
  }));
  const outCount = (filter: (l: WeighModeLine) => boolean) => lines.filter((l) => filter(l) && segments.find((x) => x.id === l.id)!.state === 'off').length;
  const skipText = (id: string) => L.hSkipped.replace('{why}', state.weigh.skips[id] === 'stock' ? L.hSkipStock : L.hSkipOmit);
  const pending = s.pending;
  const toppedText = (id: string) => (pending[id] ? ` · ${L.r2NotToppedUpShort}` : '');

  const sheetLines: SheetLine[] = lines.map((l) => {
    const v = values[l.id];
    const st2 = v == null ? null : devStatus(targets[l.id], v, state.weigh.tol[l.id] ?? tolerance, l.res);
    const skipped = v != null && Boolean(state.weigh.skips[l.id]);
    return {
      id: l.id,
      name: l.name,
      status: v == null ? 'open' : skipped ? 'skipped' : 'done',
      statusText: v == null ? L.hStatusOpen : skipped ? skipText(l.id) : L.hStatusDone,
      target: g(targets[l.id]),
      actual: v == null ? '—' : g(v),
      delta: st2 && !skipped ? `${sg(st2.dg)} · ${f.dev(st2.dpct)}` : '',
      deltaTone: st2 && !skipped ? st2.band : null,
      lot: state.lines.find((x) => x.id === l.id)!.lot,
      tol: state.weigh.tol[l.id] ?? null,
      topUp: pending[l.id] ? L.hTopUp.replace('{g}', sg(pending[l.id])) : null,
    };
  });

  /* De vraag bij een grote afwijking. */
  const prompt = s.prompt;
  let promptNode = null;
  /* Een conflict staat boven elke weergave (ook als de laatste regel al op het eindscherm uitkwam). */
  const conflictNode = queue.conflict ? (
    <Notice tone="bad" role="alert">
      <p className="m-0">{L.hConflict.replace('{name}', lastName.current)}</p>
      <Button variant="secondary" size="sm" className="mt-2" onClick={() => setOpen(false)}>
        {L.hClose}
      </Button>
    </Notice>
  ) : null;
  if (prompt?.kind === 'skip') {
    promptNode = (
      <div ref={skipRef} tabIndex={-1} role="group" aria-labelledby="weigh-skip-why" className="animate-pop-in rounded-card bg-fill p-4 outline-none">
        <p id="weigh-skip-why" className="m-0 font-medium text-ink">
          {L.hSkipWhy}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" className={coarse ? '!h-16' : '!h-12'} onClick={() => s.skip('stock')}>
            {L.hSkipStock}
          </Button>
          <Button variant="secondary" className={coarse ? '!h-16' : '!h-12'} onClick={() => s.skip('omit')}>
            {L.hSkipOmit}
          </Button>
        </div>
      </div>
    );
  } else if (prompt) {
    const pst = devStatus(s.target, prompt.value, s.tolPct, line.res);
    const by = { g: f.g(Math.abs(pst.dg), { dp, fixed: true }), pct: f.dev(pst.dpct) };
    const factor = prompt.value / s.target;
    /* Wat Meeschalen vraagt: dezelfde bijvullingen die daarna als stap komen (C1), en de batch zoals hij eindigt als je alles volgt (G1). */
    const withNew = { ...state.weigh, rescales: [...state.weigh.rescales, { after: line.id, factor, at: '' }] };
    const promptValues = { ...values, [line.id]: prompt.value };
    const upsMap = pendingTopUps(lines, promptValues, withNew);
    const ups = lines.filter((l) => upsMap[l.id]).map((l) => ({ id: l.id, g: upsMap[l.id] }));
    const becomes = projectedTotal(lines, promptValues, withNew);
    const remaining = lines.filter((l, i) => i !== s.index && values[l.id] == null).length;
    const parts = [remaining > 0 ? plural(L, 'r2OverNext', remaining) : '', ups.length ? plural(L, 'r2OverUps', ups.length) : ''].filter(Boolean);
    const title = L.hOverBy.replace('{g}', by.g).replace('{pct}', by.pct);
    promptNode =
      prompt.kind === 'over' ? (
        <WeighPrompt
          kind="over"
          /* Telefoon: het doel is weg zolang de vraag openstaat, dus de naam staat in de kop (C2). */
          title={phone ? `${line.name} · ${title}` : title}
          help={fixed ? kText(nl).kMixFixed : parts.length ? L.hOverHelp.replace('{parts}', parts.join(L.r2And)).replace('{g}', g(becomes)) : L.r2OverNothing}
          /* Telefoon (E4): geen apart blok "Als je meeschaalt", de samenvatting staat als tweede regel op de knop. */
          topUps={phone ? [] : ups.map((u) => ({ id: u.id, text: `${lines.find((l) => l.id === u.id)!.name}: ${L.hTopUp.replace('{g}', sg(u.g))}` }))}
          topUpsTitle={L.hTopUps}
          rescaleLabel={L.hRescale}
          rescaleDetail={phone && ups.length ? plural(L, 'r2TopUpSum', ups.length).replace('{g}', g(sumTopUps(upsMap))) : undefined}
          reenterLabel={L.hReenter}
          onRescale={fixed ? undefined : s.rescale}
          onReenter={() => s.reenter()}
          coarse={coarse}
          compact={phone}
        />
      ) : (
        <WeighPrompt
          kind="under"
          title={L.hUnderBy.replace('{g}', by.g).replace('{pct}', by.pct)}
          help={L.hUnderHelp}
          topUps={[]}
          topUpsTitle={L.hTopUps}
          rescaleLabel={L.hRescale}
          reenterLabel={L.hTopUpReenter}
          onRescale={s.rescale}
          onReenter={() => s.reenter(true)}
          coarse={coarse}
          compact={phone}
        />
      );
  }

  const decimal = nl ? ',' : '.';
  /* Bijvullen (C1): het doel is wat erbij moet; cumulatief giet je tot het totaal plus dat. */
  const topping = s.topupFor != null;
  const targetDigits = topping ? g(s.topupReading ? s.grandTotal + s.topupNeed : s.topupNeed) : s.readingMode ? g(s.prevTotal + s.target) : g(s.target);
  /* E5: tijdens bijvullen zegt de bovenbalk "Bijvullen · 1/8" in plaats van "Regel 1 van 8". */
  const lineIndexText = (topping ? L.r3TopUpIndex : L.hLine).replace('{n}', String(s.index + 1)).replace('{total}', String(lines.length));
  const storeLine = state.lines.find((x) => x.id === line.id)!;
  const hint = mgHint(s.target);
  const tareLocked = s.done > 0;

  /* Ongedaan maken zegt wat het terugdraait (B10): "Ongedaan maken" en daaronder de regel met haar waarde. */
  const undoLast = s.undoLast;
  const undoGrams = undoLast ? values[undoLast.id] : null;
  /* v8 ignore next -- an undo entry that is not a skip always has a confirmed value; '—' only guards stale data */
  const undoValue = undoGrams == null ? '—' : g(undoGrams);
  const undoDetail = undoLast
    ? undoLast.topupSkip
      ? L.r2UndoTopupSkipped.replace('{name}', s.undoName)
      : undoLast.skip
        ? L.hUndoSkipped.replace('{name}', s.undoName)
        : L.hUndoDetail.replace('{name}', s.undoName).replace('{g}', undoValue)
    : null;
  const undoAria = s.canUndo ? L.hUndoLine.replace('{name}', s.undoName) : L.hUndo;
  /* Regels buiten de marge, met naam en verschil (B14). */
  const outLines = lines.flatMap((l) => {
    if (segments.find((x) => x.id === l.id)!.state !== 'off') return [];
    const d = devStatus(targets[l.id], values[l.id]!, state.weigh.tol[l.id] ?? tolerance, l.res);
    return [{ id: l.id, name: l.name, text: `${sg(d.dg)} · ${f.dev(d.dpct)}${toppedText(l.id)}` }];
  });

  const saveNode =
    queue.view === 'queued' ? (
      <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted">
        <span className="size-2 rounded-full bg-warn" aria-hidden="true" />
        <span className="max-[389px]:hidden">{L.hSavedDevice}</span>
        <span className="min-[390px]:hidden">{L.hSyncingShort}</span>
      </span>
    ) : (
      <SaveIndicator state={queue.view} nl={nl} onRetry={queue.conflict ? undefined : queue.retry} />
    );

  const doneView = (
    <section className="card flex flex-col items-start gap-3 rounded-shell p-8 max-sm:p-5">
      <h2 className="m-0 text-2xl font-semibold text-ink">{L.hAllDone.replace('{n}', String(lines.length))}</h2>
      {/* De strook onderaan toont de stand al; hier alleen wat buiten de marge viel, met naam (B14). */}
      {outLines.length === 0 ? (
        <p className="m-0 text-sm text-muted">{L.hAllWithin}</p>
      ) : (
        <div className="w-full max-w-md">
          <p className="m-0 text-sm font-medium text-ink">{L.hOutOfTol}</p>
          <ul className="m-0 mt-1 list-none p-0" data-testid="weigh-out-lines">
            {outLines.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm last:border-0">
                <span className="min-w-0 truncate text-ink">{o.name}</span>
                <span className="font-mono text-xs text-warn-ink tabular-nums">{o.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button ref={viewActionRef} variant="primary" className="!h-12 px-6" onClick={() => void close()}>
          {L.hDone}
        </Button>
        <Button variant="secondary" className="!h-12" onClick={s.undo} disabled={!s.canUndo} aria-label={undoAria}>
          <span className="flex flex-col items-start leading-tight">
            <span>{L.hUndo}</span>
            {undoDetail && <span className="text-xs font-normal text-muted">{undoDetail}</span>}
          </span>
        </Button>
      </div>
    </section>
  );

  const concentrate = lines.filter((l) => !l.isSolvent);
  /* Hoeveel draagstof de geplande sterkte geeft bij het concentraat dat je echt woog (alleen ter info, B8). */
  const concActual = concentrate.reduce((sum, l) => sum + (values[l.id] ?? 0), 0);
  /* De geplande sterkte komt uit het plan, nooit uit herschaalde doelen (C1). */
  const share = plannedShare(lines);
  const otherCarrier = lines.filter((l) => l.isSolvent && l.id !== line.id).reduce((sum, l) => sum + (values[l.id] ?? 0), 0);
  const carrierFor = Math.max(0, concActual / share - concActual - otherCarrier);
  const openUps = lines.filter((l) => pending[l.id]);
  const carrierView = (
    <section className="card flex flex-col items-start gap-3 rounded-shell p-8 max-sm:p-5">
      <h2 className="m-0 text-2xl font-semibold text-ink">{L.hConcDone}</h2>
      <p className="m-0 font-mono text-sm text-muted tabular-nums">
        {L.hConcSummary
          .replace('{g}', g(concentrate.reduce((sum, l) => sum + (values[l.id] ?? 0), 0)))
          .replace('{target}', g(concentrate.reduce((sum, l) => sum + targets[l.id], 0)))
          .replace('{n}', String(outCount((l) => !l.isSolvent)))}
      </p>
      <p className="m-0 text-md text-ink">{L.hCarrierNext.replace('{g}', g(s.target)).replace('{name}', line.name)}</p>
      {/* Na een herschaling is het doel van de draagstof al deze hoeveelheid: dan zegt de zin erboven het al. */}
      {!fixed && Math.abs(carrierFor - s.target) > 0.0005 && (
        <p className="m-0 text-sm text-muted tabular-nums" data-testid="weigh-carrier-for">
          {L.hCarrierFor.replace('{pct}', f.pct(share * 100, 1)).replace('{g}', g(carrierFor)).replace('{name}', line.name)}
        </p>
      )}
      {/* Bijvullingen die nog openstaan (overgeslagen of uit Alle regels): vóór de draagstof (C1). */}
      {openUps.length > 0 && (
        <div className="w-full max-w-md rounded-card bg-warn/10 px-3 py-2" data-testid="weigh-open-topups">
          <p className="m-0 text-sm font-medium text-ink">{L.r2StillTopUp}</p>
          <ul className="m-0 mt-1 list-none p-0 font-mono text-sm tabular-nums">
            {openUps.map((l) => (
              <li key={l.id}>
                {l.name}: {L.hTopUp.replace('{g}', sg(pending[l.id]))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Button ref={viewActionRef} variant="primary" className="!h-12 px-6" onClick={s.continueOn}>
          {L.hContinue}
          <kbd className="rounded-sm bg-white/20 px-1.5 py-px font-sans text-2xs" aria-hidden="true">
            ⏎
          </kbd>
        </Button>
        {openUps.length > 0 && (
          <Button variant="secondary" className="!h-12" onClick={s.topupNow}>
            {L.r2TopUpNow}
          </Button>
        )}
      </div>
    </section>
  );

  const readout = (
    <WeighReadout
      lineKey={line.id}
      dir={lineDir.dir}
      name={topping ? L.r2TopUpName.replace('{name}', line.name) : line.name}
      compact={phone}
      dilution={line.dilution < 100 ? f.pct(line.dilution, 1) : L.hNeat}
      lot={
        showLots
          ? {
              label: L.bLot,
              value: storeLine.lot,
              ref: lotRef,
              onChange: (lot) => {
                weighStore(batchId).setLine(line.id, { lot });
                weighStore(batchId).schedule(600);
              },
              onBlur: () => void weighStore(batchId).flush(),
              onDone: () => s.focus(),
            }
          : null
      }
      targetLabel={s.readingMode || s.topupReading ? L.hPourUntil.replace('{g}', '').trim() : topping ? L.r2TopUpTarget : L.hTarget}
      digits={targetDigits.replace(/\s?g$/, '')}
      unit="g"
      meta={
        <>
          {s.readingMode && <span>{L.hThisLine.replace('{g}', g(s.target))}</span>}
          {topping && s.stored != null && <span>{L.r2TopUpHave.replace('{have}', g(s.stored)).replace('{target}', g(s.stored + s.topupNeed))}</span>}
          <span>{L.hTol.replace('{g}', f.g(tolGrams, { dp, fixed: true })).replace('{pct}', f.pct(s.tolPct, 1))}</span>
          {hint && <span>{hint}</span>}
          {line.dropG && <span>{L.hDrops.replace('{n}', f.num(s.target / line.dropG, 0))}</span>}
          {state.weigh.skips[line.id] && s.stored != null && <span className="text-warn-ink">{skipText(line.id)}</span>}
        </>
      }
      meter={<ToleranceMeter target={topping ? s.topupNeed : s.target} actual={s.current.lineValue} tol={tolGrams} labels={[L.hUnder, L.devOk, L.hOver]} compact={phone} />}
    />
  );

  return (
    <Drawer
      open={open}
      onClose={() => void close()}
      title={`${L.hWeighMode} · ${number}`}
      size="full"
      phone="side"
      hideHeader
      swipeInContent={false}
      escapeCloses={false}
      initialFocus={inputRef}
      finalFocus={nowPrimary}
      /* Telefoon: geen scrollvlak, alles staat in het scherm (R1-D2). */
      bodyClassName={phone ? 'p-2 !overflow-hidden' : 'p-3 sm:p-4'}
    >
      <div ref={rootRef} onKeyDown={onKeyDown} data-layout={phone ? 'phone' : 'wide'} className={cx('relative flex flex-col', phone ? 'h-full gap-2' : 'min-h-full gap-3')}>
        <header className="card relative flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-card px-3 py-2 max-sm:min-h-12 max-sm:py-0.5">
          {/* Op een telefoon zijn de knoppen in de bovenbalk iconen (44 px) met hun naam voor schermlezers. */}
          <Button variant="quiet" onClick={() => void close()} className="max-sm:size-11 max-sm:px-0">
            <X aria-hidden="true" />
            <span className="max-sm:sr-only">{L.hClose}</span>
            <kbd className={cx(kbd, 'max-sm:hidden')} aria-hidden="true">
              esc
            </kbd>
          </Button>
          {/* Telefoon: eerst de teller (4/8), het batchnummer wordt afgekapt (B14). */}
          <p className="m-0 min-w-0 flex-1 truncate font-medium text-ink">
            <span className="font-mono tabular-nums sm:hidden">
              {topping ? lineIndexText : `${s.index + 1}/${lines.length}`} ·{' '}
            </span>
            <span className="font-mono">{number}</span>
            <span className="max-sm:hidden"> · {lineIndexText}</span>
          </p>
          {saveNode}
          {phone ? (
            /* Telefoon (C10): één chip in de bovenbalk (tikken wisselt), zodat het doel op regel 1 even groot is. Vastgelegd: weg. */
            !tareLocked && (
              <button
                type="button"
                className={cx(chipClass(false), 'h-11 shrink-0')}
                aria-label={`${L.hTare}: ${s.tare === 'line' ? L.hTareLine : L.hTareCum}`}
                onClick={() => s.setTare(s.tare === 'line' ? 'cumulative' : 'line')}
                data-testid="weigh-tare-chip"
              >
                {L.r2Tare.replace('{mode}', s.tare === 'line' ? L.hTareLine : L.hTareCum)}
              </button>
            )
          ) : (
          <div
            role="group"
            aria-label={L.hTare}
            /* Telefoon: de keuze op een eigen rij zolang ze kan; vastgelegd verdwijnt ze daar (de readout zegt het al). */
            className={cx('inline-flex gap-1', tareLocked ? 'max-sm:hidden' : 'max-sm:order-last max-sm:w-full')}
            title={tareLocked ? L.hTareLocked : undefined}
          >
            {(['line', 'cumulative'] as const).map((t) => (
              <button key={t} type="button" aria-pressed={s.tare === t} disabled={tareLocked} aria-describedby={tareLocked ? 'weigh-tare-locked' : undefined} className={cx(chipClass(s.tare === t), 'disabled:opacity-60')} onClick={() => s.setTare(t)}>
                {t === 'line' ? L.hTareLine : L.hTareCum}
              </button>
            ))}
            {tareLocked && (
              <span id="weigh-tare-locked" className="sr-only">
                {L.hTareLocked}
              </span>
            )}
          </div>
          )}
          {notes != null && (
            <Button variant="quiet" size="sm" onClick={() => setNoteOpen(true)} className="max-sm:size-11 max-sm:px-0">
              <StickyNote aria-hidden="true" />
              <span className="max-sm:sr-only">{L.hNote}</span>
              <kbd className={cx(kbd, 'max-sm:hidden')} aria-hidden="true">
                N
              </kbd>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setSheet(true)} className="max-sm:size-11 max-sm:px-0">
            <ListChecks className="sm:hidden" aria-hidden="true" />
            <span className="max-sm:sr-only">{L.hAllLines}</span>
            <kbd className={cx(kbd, 'bg-solid max-sm:hidden')} aria-hidden="true">
              A
            </kbd>
          </Button>
          {!coarse && (
            <Button variant="quiet" size="sm" aria-label={L.hShortcuts} aria-expanded={keysOpen} aria-controls="weigh-keys" title={L.hShortcuts} onClick={() => setKeysOpen((v) => !v)}>
              <Keyboard aria-hidden="true" />
              <kbd className={kbd} aria-hidden="true">
                ?
              </kbd>
            </Button>
          )}
          {keysOpen && (
            <WeighShortcuts
              id="weigh-keys"
              title={L.hShortcuts}
              closeLabel={L.hClose}
              note={L.hKeysOnlyEmpty}
              onClose={() => {
                setKeysOpen(false);
                s.focus();
              }}
              rows={[
                { keys: ['0–9', ',', '.'], text: L.hKeyType },
                { keys: ['⏎'], text: L.hKeyConfirm },
                { keys: ['↑', '↓'], text: L.hKeyMove },
                { keys: ['S'], text: L.hKeySkip },
                { keys: ['U'], text: L.hKeyUndo },
                ...(fixed ? [] : [{ keys: ['R'], text: L.hKeyRescale }]),
                ...(showLots ? [{ keys: ['L'], text: L.hKeyLot }] : []),
                ...(notes != null ? [{ keys: ['N'], text: L.hKeyNote }] : []),
                { keys: ['A'], text: L.hKeyAll },
                { keys: ['Esc'], text: L.hKeyEsc },
                { keys: ['?'], text: L.hKeyHelp },
              ]}
            />
          )}
        </header>

        {/* Telefoon: een dunne voortgangsbalk onder de bovenbalk; de tekststrook staat onderaan (alleen op een hoog scherm). */}
        {phone && <WeighProgress segments={segments} bar />}

        {banner && (
          <p
            className={cx(
              'm-0 rounded-card px-4 py-2 text-sm text-ink',
              /* Telefoon: de melding ligt net onder de bovenbalk (dekkend) en duwt niets naar beneden; Sluiten blijft zichtbaar (C3). */
              phone ? 'pointer-events-none absolute inset-x-0 top-[3.25rem] z-20 flex min-h-12 items-center bg-solid shadow-lift' : 'bg-tint',
              bannerOut ? 'animate-leave' : 'animate-pop-in',
            )}
            role="status"
          >
            {banner}
          </p>
        )}

        {conflictNode}

        {s.view === 'done' ? (
          doneView
        ) : s.view === 'carrier' ? (
          carrierView
        ) : (
          <div className={phone ? 'flex min-h-0 flex-1 flex-col gap-2' : 'grid flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]'}>
            {phone ? (
              /* Telefoon: het doel, of de open vraag op dezelfde plek, zodat veld, toetsen en Bevestigen nooit verschuiven. */
              <div className="relative min-h-0 flex-1 [container-type:size]" data-testid="weigh-readout-area">
                {promptNode ? <div className="h-full overflow-y-auto overscroll-contain">{promptNode}</div> : readout}
                {flash && (
                  <div className="pointer-events-none absolute top-2 right-2">
                    <FlashChip flash={flash} out={flashOut} />
                  </div>
                )}
              </div>
            ) : (
              readout
            )}
            <WeighEntry
              label={s.readingMode || s.topupReading ? L.hScaleReads : s.topupFor ? L.hAddedNow : L.hActual}
              inputId="weigh-actual"
              inputRef={inputRef}
              value={s.draft}
              onChange={(v) => s.edit(v)}
              coarse={coarse}
              compact={phone}
              unit="g"
              below={s.current.below ? L.hBelowTotal : invalid ? L.hNotNumber : null}
              derived={(s.readingMode || s.topupReading) && s.current.lineValue != null ? L.hThisLine.replace('{g}', g(s.current.lineValue)) : null}
              /* Met een open vraag zegt de vraag het al (B7). */
              status={statusText && st && !prompt ? { text: statusText, tone: st.band } : null}
              hint={s.reopened === line.id ? L.hReopened : null}
              prompt={phone ? null : promptNode}
              keypad={
                coarse ? (
                  <WeighKeypad
                    decimal={decimal}
                    label={L.hKeypad}
                    deleteLabel={L.hKeyDelete}
                    onKey={(k) => s.type(k)}
                    onDelete={() => s.edit(s.draft.slice(0, -1))}
                    compact={phone}
                  />
                ) : null
              }
              confirmLabel={prompt && prompt.kind !== 'skip' ? L.hKeep.replace('{g}', sg(prompt.value - s.target)) : L.hConfirm}
              canConfirm={prompt ? prompt.kind !== 'skip' : s.current.isNew}
              onConfirm={() => s.confirm()}
              undoLabel={L.hUndo}
              undoDetail={undoDetail}
              undoAria={undoAria}
              canUndo={s.canUndo}
              onUndo={s.undo}
              skipLabel={topping ? L.r2SkipTopUp : L.hSkip}
              canSkip
              onSkip={() => (topping ? s.skipTopup() : s.setPrompt({ kind: 'skip' }))}
              locked={Boolean(prompt)}
            />
          </div>
        )}

        {phone ? (
          <WeighProgress segments={segments} text={progressText} next={nextText} flash={null} tallOnly />
        ) : (
          <WeighProgress segments={segments} text={progressText} next={nextText} flash={flash} flashOut={flashOut} />
        )}
        <p className="sr-only" role="status" data-testid="weigh-announce">
          {announce}
        </p>
        <p className="sr-only" aria-live="polite" data-testid="weigh-line-announce">
          {lineAnnounce}
        </p>
      </div>

      <WeighLines
        open={sheet}
        onClose={() => setSheet(false)}
        title={L.hAllLines}
        lines={sheetLines}
        mixed={fixed ? { title: kText(nl).kInMix, rows: items.filter((item) => mixed.includes(item.id)).map((item) => ({ id: item.id, name: item.name, g: g(item.planned) })) } : null}
        current={line.id}
        showLots={showLots}
        L={L}
        onJump={(id) => {
          setSheet(false);
          s.jump(id);
        }}
        onTopUp={(id) => {
          setSheet(false);
          s.jump(id, 'topup');
        }}
        onLot={(id, lot) => {
          weighStore(batchId).setLine(id, { lot });
          weighStore(batchId).schedule(600);
        }}
        onLotDone={() => void weighStore(batchId).flush()}
        onTol={s.setTol}
      />
      {notes != null && <QuickNote batchId={batchId} notes={notes} open={noteOpen} onClose={() => setNoteOpen(false)} locale={locale} L={L} />}
    </Drawer>
  );
}
