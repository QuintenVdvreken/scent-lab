import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendEvent, devStatus, effectiveTargets, firstOpen, lineFromReading, nextOpen, parseAmount, previousTotal, promptFor,
  type DevStatus, type Rescale, type SkipReason, type Tare, type TopUp, type Values, type WeighLabel, type WeighLine,
} from '@/lib/batches/weigh';
import { sendable, weighStore, type WeighStoreState } from './weighStore';

export interface WeighModeLine extends WeighLine {
  name: string;
  dilution: number;
  isSolvent: boolean;
  /** In druppelmodus: gram per druppel. */
  dropG: number | null;
}
/** `text`: precies wat in het veld stond toen de vraag openging. Alleen dan geldt Houden (B1). */
export type Prompt = { kind: 'over' | 'under'; value: number; text: string } | { kind: 'skip' } | null;
export type View = 'line' | 'carrier' | 'done';
interface UndoEntry {
  id: string;
  index: number;
  prev: number | null;
  rescale?: Rescale;
  skip?: boolean;
  /** Een overgeslagen regel die toch gewogen werd: de reden komt terug bij ongedaan maken. */
  unskip?: SkipReason;
  topup?: TopUp;
}
export interface Flash {
  text: string;
  tone: 'ok' | 'warn';
  n: number;
}
type Enqueue = (lines: Record<string, number | null>, weigh?: WeighLabel) => void;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const stamp = () => new Date().toISOString();
export const CONFIRM_DEBOUNCE_MS = 400;

/**
 * De toestand van één weegsessie: welke regel, wat je typte (per regel bewaard), de vraag bij een grote
 * afwijking, ongedaan maken, overslaan, herschalen en bijvullen. Alles wat bewaard wordt gaat via de wachtrij.
 */
export function useWeighSession({
  batchId,
  lines,
  state,
  tolerance,
  enqueue,
  onFlash,
}: {
  batchId: string;
  /** Nooit leeg: zonder regels toont de weegmodus niets. */
  lines: WeighModeLine[];
  state: WeighStoreState;
  tolerance: number;
  enqueue: Enqueue;
  onFlash: (status: DevStatus, kept: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [view, setView] = useState<View>('line');
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [topupFor, setTopupFor] = useState<string | null>(null);
  const [focusN, setFocusN] = useState(0);
  const [select, setSelect] = useState(false);
  const [reopened, setReopened] = useState<string | null>(null);
  const lastConfirm = useRef(-Infinity);
  const carrierShown = useRef(false);
  const undoneId = useRef<string | null>(null);

  const values: Values = useMemo(() => {
    const out: Values = {};
    for (const line of state.lines) out[line.id] = sendable(line.actual) ? parseAmount(line.actual) : null;
    return out;
  }, [state.lines]);
  const targets = useMemo(() => effectiveTargets(lines, state.weigh), [lines, state.weigh]);
  const tare: Tare = state.weigh.tare;
  const done = lines.filter((line) => values[line.id] != null).length;

  const safeIndex = Math.min(index, lines.length - 1);
  const line = lines[safeIndex];
  const stored = values[line.id] ?? null;
  const target = targets[line.id];
  const tolPct = state.weigh.tol[line.id] ?? tolerance;
  const readingMode = tare === 'cumulative' && stored == null && !topupFor;
  const prevTotal = previousTotal(safeIndex, lines, values);
  const draft = drafts[line.id] ?? '';

  const focus = (selectAll = false) => {
    setSelect(selectAll);
    setFocusN((n) => n + 1);
  };

  /** Wat een getypte tekst betekent voor deze regel. */
  const evaluate = useCallback(
    (text: string) => {
      const parsed = parseAmount(text);
      const lineValue = parsed == null ? null : readingMode ? lineFromReading(parsed, prevTotal) : round3(parsed);
      const below = readingMode && parsed != null && lineValue == null;
      const status = lineValue != null && !topupFor ? devStatus(target, lineValue, tolPct, line.res) : null;
      const isNew = lineValue != null && (topupFor ? lineValue > 0 : stored == null || Math.abs(lineValue - stored) > 1e-9);
      return { parsed, lineValue, below, status, isNew };
    },
    [readingMode, prevTotal, line, topupFor, target, tolPct, stored],
  );
  const current = evaluate(draft);

  const setDraft = (text: string, id = line.id) => {
    setDrafts((d) => ({ ...d, [id]: text }));
  };
  const asking = prompt != null && prompt.kind !== 'skip';
  /** Het veld aanpassen (typen, plakken, wissen): een open vraag over een andere waarde gaat dicht (B1). */
  const edit = (text: string) => {
    if (asking && text !== prompt.text) setPrompt(null);
    setDraft(text);
  };
  /** Eén teken (toetsenbord buiten het veld of de cijfertoetsen). Met een open vraag: opnieuw invoeren met dit teken. */
  const type = (key: string) => {
    if (asking) {
      setPrompt(null);
      setDraft(key);
      return;
    }
    setDraft(draft + key);
  };

  const advance = (vals: Values, from: number) => {
    setPrompt(null);
    setTopupFor(null);
    setReopened(null);
    const at = lines[from];
    const openConcentrate = lines.some((l) => !l.isSolvent && vals[l.id] == null);
    const openCarrier = lines.findIndex((l) => l.isSolvent && vals[l.id] == null);
    if (!at.isSolvent && !openConcentrate && openCarrier >= 0 && !carrierShown.current) {
      carrierShown.current = true;
      setIndex(openCarrier);
      setView('carrier');
      return;
    }
    const next = nextOpen(lines, vals, from);
    if (next === -1) setView('done');
    else setIndex(next);
    focus();
  };

  /** Bewaart de regel (eerst op dit apparaat) en gaat verder. */
  const commit = (value: number, kind: { type: string; rescale?: boolean; skip?: SkipReason; dpct?: number }) => {
    const id = line.id;
    let weigh = state.weigh;
    const entry: UndoEntry = { id, index: safeIndex, prev: stored };
    let amount = round3(value);
    if (kind.skip) {
      weigh = { ...weigh, skips: { ...weigh.skips, [id]: kind.skip } };
      entry.skip = true;
      amount = 0;
    } else if (weigh.skips[id]) {
      entry.unskip = weigh.skips[id];
      const skips = { ...weigh.skips };
      delete skips[id];
      weigh = { ...weigh, skips };
    }
    if (kind.rescale) {
      const rescale = { after: id, factor: amount / target, at: stamp() };
      weigh = { ...weigh, rescales: [...weigh.rescales, rescale] };
      entry.rescale = rescale;
    }
    weigh = appendEvent(weigh, {
      type: kind.skip ? 'skip' : kind.rescale ? 'rescale' : kind.type,
      id,
      at: stamp(),
      g: amount,
      ...(kind.dpct != null ? { dpct: Math.round(kind.dpct * 100) / 100 } : {}),
    });
    setUndoStack((s) => [...s, entry]);
    if (state.unmeasured.includes(id)) weighStore(batchId).setUnmeasured(state.unmeasured.filter((x) => x !== id));
    enqueue({ [id]: amount }, weigh);
    setDraft('', id);
    lastConfirm.current = Date.now();
    advance({ ...values, [id]: amount }, safeIndex);
  };

  const commitTopup = (added: number) => {
    const id = line.id;
    const topup = { id, g: round3(added), at: stamp() };
    /* Bijvullen kan alleen bij een gewogen regel (alleen die staan in de lijst). */
    const amount = round3(stored! + added);
    const weigh = appendEvent({ ...state.weigh, topups: [...state.weigh.topups, topup] }, { type: 'topup', id, at: topup.at, g: topup.g });
    setUndoStack((s) => [...s, { id, index: safeIndex, prev: stored, topup }]);
    enqueue({ [id]: amount }, weigh);
    setDraft('', id);
    lastConfirm.current = Date.now();
    advance({ ...values, [id]: amount }, safeIndex);
  };

  /** Enter of de knop: bevestigen, of bij een open vraag "houden". `text` komt van een weegschaal die als toetsenbord typt. */
  const confirm = (text?: string) => {
    if (prompt?.kind === 'skip' || view !== 'line') return;
    if (Date.now() - lastConfirm.current < CONFIRM_DEBOUNCE_MS) return;
    /* Houden alleen als het veld nog precies de waarde van de vraag toont; anders is het een nieuwe meting. */
    if (asking && text === undefined && draft === prompt.text) {
      const status = devStatus(target, prompt.value, tolPct, line.res);
      onFlash(status, true);
      commit(prompt.value, { type: 'kept', dpct: status.dpct });
      return;
    }
    if (asking) setPrompt(null);
    const result = text === undefined ? current : evaluate(text);
    if (text !== undefined) setDraft(text);
    if (!result.isNew || result.lineValue == null) return;
    if (topupFor) {
      commitTopup(result.lineValue);
      return;
    }
    const status = result.status!;
    const ask = promptFor(status);
    lastConfirm.current = Date.now();
    if (ask !== 'none') {
      setPrompt({ kind: ask, value: result.lineValue, text: text ?? draft });
      return;
    }
    onFlash(status, status.band === 'warn');
    commit(result.lineValue, { type: status.band === 'warn' ? 'kept' : 'confirm', dpct: status.dpct });
  };

  const rescale = () => {
    if (prompt?.kind !== 'over') return;
    commit(prompt.value, { type: 'rescale', rescale: true });
  };

  const skip = (why: SkipReason) => commit(0, { type: 'skip', skip: why });

  const undo = () => {
    const entry = undoStack.at(-1);
    if (!entry || prompt) return;
    setUndoStack((s) => s.slice(0, -1));
    let weigh = state.weigh;
    const { rescale: added, topup } = entry;
    if (added) weigh = { ...weigh, rescales: weigh.rescales.filter((r) => !(r.at === added.at && r.after === added.after)) };
    if (entry.skip || entry.unskip) {
      const skips = { ...weigh.skips };
      delete skips[entry.id];
      if (entry.unskip) skips[entry.id] = entry.unskip;
      weigh = { ...weigh, skips };
    }
    if (topup) weigh = { ...weigh, topups: weigh.topups.filter((t) => !(t.at === topup.at && t.id === topup.id)) };
    weigh = appendEvent(weigh, { type: 'undo', id: entry.id, at: stamp() });
    undoneId.current = entry.id;
    enqueue({ [entry.id]: entry.prev }, weigh);
    setIndex(entry.index);
    setView('line');
    setTopupFor(null);
    setDraft('', entry.id);
    focus();
  };

  /* Ongedaan maken na het automatisch doorzetten naar "gewogen": de server hield de waarde, de regel gaat weer open. */
  useEffect(() => {
    const id = undoneId.current;
    if (!id || !state.reopened.ids.includes(id)) return;
    undoneId.current = null;
    const kept = state.lines.find((l) => l.id === id)!.actual;
    setReopened(id);
    setDrafts((d) => ({ ...d, [id]: kept }));
    focus(true);
  }, [state.reopened.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const reenter = (keep = false) => {
    if (!keep) setDraft('');
    setPrompt(null);
    focus(keep);
  };

  const move = (dir: 1 | -1) => {
    setIndex(Math.min(lines.length - 1, Math.max(0, safeIndex + dir)));
    setPrompt(null);
    setTopupFor(null);
    setView('line');
    focus();
  };

  const jump = (id: string, mode?: 'topup') => {
    setIndex(lines.findIndex((l) => l.id === id));
    setPrompt(null);
    setView('line');
    setTopupFor(mode === 'topup' ? id : null);
    focus();
  };

  /** Bij openen: naar `at`, of de eerste open regel. */
  const start = (at?: string) => {
    const wanted = at ? lines.findIndex((l) => l.id === at) : -1;
    const first = firstOpen(lines, values);
    setIndex(wanted >= 0 ? wanted : Math.max(0, first));
    setPrompt(null);
    setTopupFor(null);
    setReopened(null);
    setView('line');
    carrierShown.current = false;
    focus();
  };

  const setTare = (next: Tare) => {
    if (done > 0 || next === tare) return;
    try {
      localStorage.setItem('scentlab:tare', next);
    } catch {
      /* Privémodus zonder opslag: de keuze geldt dan alleen voor deze batch. */
    }
    enqueue({}, appendEvent({ ...state.weigh, tare: next }, { type: 'tare', at: stamp() }));
  };

  const setTol = (id: string, pct: number | null) => {
    const tol = { ...state.weigh.tol };
    if (pct == null) delete tol[id];
    else tol[id] = pct;
    enqueue({}, { ...state.weigh, tol });
  };

  const continueOn = () => {
    setView('line');
    focus();
  };

  return {
    values,
    targets,
    tare,
    done,
    index: safeIndex,
    line,
    stored,
    target,
    tolPct,
    readingMode,
    prevTotal,
    draft,
    current,
    prompt,
    view,
    topupFor,
    reopened,
    focusN,
    select,
    canUndo: undoStack.length > 0,
    undoName: undoStack.length ? lines.find((l) => l.id === undoStack.at(-1)!.id)!.name : '',
    /** Wat Ongedaan maken terugdraait: de regel, en de waarde of "overgeslagen". */
    undoLast: undoStack.length ? { id: undoStack.at(-1)!.id, skip: Boolean(undoStack.at(-1)!.skip) } : null,
    setDraft,
    edit,
    type,
    setPrompt,
    setView,
    confirm,
    rescale,
    skip,
    undo,
    reenter,
    move,
    jump,
    start,
    setTare,
    setTol,
    continueOn,
    focus,
  };
}
