import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { saveWeights } from '@/app/actions/batches';
import type { SaveState } from '@/components/ui/Panel';
import { parseAmount, type WeighLabel } from '@/lib/batches/weigh';

/*
 * Eén plek voor de gewichten van een batch in de browser: de weegtabel en de weegmodus lezen en schrijven
 * alleen hierlangs. Bewaren loopt door één rij (nooit twee saveWeights tegelijk voor één batch) en stuurt
 * alleen wat veranderde ten opzichte van wat de server laatst bevestigde, met strictNull (F1).
 */

export interface StoreLine {
  id: string;
  actual: string;
  lot: string;
  /** Verschilt van wat de server laatst bevestigde. */
  dirty: boolean;
}
export interface ServerWeigh {
  items: { id: string; actual: number | null; lot: string | null }[];
  unmeasured: string[];
  weigh: WeighLabel;
  status: string;
}
interface Confirmed {
  actual: number | null;
  lot: string;
}
export interface WeighStoreState {
  lines: StoreLine[];
  unmeasured: string[];
  weigh: WeighLabel;
  status: string;
  save: SaveState;
  /** Reden van de laatste mislukte poging ('vergrendeld' = de batch is verder gezet). */
  detail: string | null;
  /** Mislukte pogingen op rij; terug op 0 na een gelukte. */
  failures: number;
  confirmed: Record<string, Confirmed>;
  confirmedUnmeasured: string[];
  confirmedWeigh: string;
  /** Regels die de server niet liet wissen (al gewogen): de waarde bleef staan. `n` telt elke keer op. */
  reopened: { ids: string[]; n: number };
}
export type SaveResult = Awaited<ReturnType<typeof saveWeights>>;

interface Store {
  state: WeighStoreState;
  seeded: boolean;
  listeners: Set<() => void>;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  again: boolean;
  onSaved: ((result: SaveResult) => void) | null;
}

const stores = new Map<string, Store>();
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const str = (n: number | null) => (n == null ? '' : String(n));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Een getal dat bewaard mag worden: leeg, of een getal ≥ 0 zonder komma of punt aan het eind. */
export function sendable(actual: string): boolean {
  const t = actual.trim();
  if (!t) return true;
  return !/[.,]$/.test(t) && parseAmount(t) != null;
}
const valueOf = (actual: string) => {
  const v = parseAmount(actual);
  return v == null ? null : round3(v);
};
const isDirty = (line: Pick<StoreLine, 'actual' | 'lot'>, conf: Confirmed) =>
  !sendable(line.actual) || valueOf(line.actual) !== conf.actual || line.lot !== conf.lot;

function confirmedOf(server: ServerWeigh) {
  return Object.fromEntries(server.items.map((it) => [it.id, { actual: it.actual == null ? null : round3(it.actual), lot: it.lot ?? '' }]));
}

/** Wat de server meegaf, als begintoestand (ook de eerste weergave, en op de server zelf). */
export function initialState(server: ServerWeigh): WeighStoreState {
  return {
    lines: server.items.map((it) => ({ id: it.id, actual: str(it.actual), lot: it.lot ?? '', dirty: false })),
    unmeasured: server.unmeasured,
    weigh: server.weigh,
    status: server.status,
    save: 'idle',
    detail: null,
    failures: 0,
    confirmed: confirmedOf(server),
    confirmedUnmeasured: server.unmeasured,
    confirmedWeigh: JSON.stringify(server.weigh),
    reopened: { ids: [], n: 0 },
  };
}

function create(): Store {
  return {
    state: initialState({ items: [], unmeasured: [], weigh: { tare: 'line', rescales: [], skips: {}, tol: {}, topups: [], events: [] }, status: 'planned' }),
    seeded: false,
    listeners: new Set(),
    timer: null,
    inFlight: false,
    again: false,
    onSaved: null,
  };
}

function set(store: Store, patch: Partial<WeighStoreState>) {
  store.state = { ...store.state, ...patch };
  for (const listener of store.listeners) listener();
}

/** Wat er nu verstuurd moet worden: alleen regels die veranderden en bewaard kunnen worden, en de lijsten als die veranderden. */
function work(state: WeighStoreState) {
  const sent = state.lines
    .filter((line) => line.dirty && sendable(line.actual))
    .map((line) => {
      const conf = state.confirmed[line.id];
      const actual = valueOf(line.actual);
      const lotChanged = line.lot !== conf.lot;
      return {
        line,
        lotChanged,
        item: {
          id: line.id,
          actual_g: actual,
          ...(lotChanged ? { lot_code: line.lot } : {}),
          ...(actual == null && conf.actual != null ? { clear: true } : {}),
        },
      };
    });
  const unmeasuredChanged = !same(state.unmeasured, state.confirmedUnmeasured);
  const weighJson = JSON.stringify(state.weigh);
  const weighChanged = weighJson !== state.confirmedWeigh;
  return { sent, unmeasuredChanged, weighJson, weighChanged, any: sent.length > 0 || unmeasuredChanged || weighChanged };
}

async function flush(batchId: string, store: Store): Promise<SaveResult | null> {
  if (store.timer) {
    clearTimeout(store.timer);
    store.timer = null;
  }
  if (store.inFlight) {
    store.again = true;
    return null;
  }
  const state = store.state;
  const { sent, unmeasuredChanged, weighJson, weighChanged, any } = work(state);
  if (!any) {
    if (state.save === 'pending') set(store, { save: 'idle' });
    return null;
  }
  store.inFlight = true;
  store.again = false;
  const unmeasured = state.unmeasured;
  const weigh = state.weigh;
  set(store, { save: 'saving' });
  let result: SaveResult;
  try {
    result = await saveWeights(batchId, {
      items: sent.map((s) => s.item),
      strictNull: true,
      ...(unmeasuredChanged ? { unmeasured } : {}),
      ...(weighChanged ? { weigh } : {}),
    });
  } catch {
    result = { ok: false };
  }
  store.inFlight = false;
  if (!result.ok) {
    set(store, { save: 'error', detail: result.detail ?? null, failures: store.state.failures + 1 });
    return result;
  }
  /* Een al gewogen batch laat geen regel wissen: de server hield de oude waarde. */
  const refused = result.status && result.status !== 'planned' ? sent.filter((s) => s.item.clear).map((s) => s.item.id) : [];
  const now = store.state;
  const confirmed = { ...now.confirmed };
  for (const s of sent) {
    if (refused.includes(s.item.id)) continue;
    confirmed[s.item.id] = { actual: s.item.actual_g, lot: s.lotChanged ? s.line.lot : confirmed[s.item.id].lot };
  }
  const lines = now.lines.map((line) => {
    if (refused.includes(line.id)) return { ...line, actual: str(confirmed[line.id].actual), dirty: false };
    return { ...line, dirty: isDirty(line, confirmed[line.id]) };
  });
  set(store, {
    lines,
    confirmed,
    confirmedUnmeasured: unmeasuredChanged ? unmeasured : now.confirmedUnmeasured,
    confirmedWeigh: weighChanged ? weighJson : now.confirmedWeigh,
    status: result.status ?? now.status,
    save: 'saved',
    detail: null,
    failures: 0,
    reopened: refused.length ? { ids: refused, n: now.reopened.n + 1 } : now.reopened,
  });
  store.onSaved?.(result);
  if (store.again || work(store.state).any) void flush(batchId, store);
  return result;
}

function seed(store: Store, server: ServerWeigh) {
  const st = store.state;
  const confirmed = confirmedOf(server);
  const sameIds = store.seeded && st.lines.length === server.items.length && st.lines.every((line, i) => line.id === server.items[i].id);
  const lines = server.items.map((it, i) => {
    const cur = sameIds ? st.lines[i] : null;
    if (cur?.dirty) return { ...cur, dirty: isDirty(cur, confirmed[it.id]) };
    return { id: it.id, actual: str(it.actual), lot: it.lot ?? '', dirty: false };
  });
  const keepUnmeasured = store.seeded && !same(st.unmeasured, st.confirmedUnmeasured);
  const keepWeigh = store.seeded && JSON.stringify(st.weigh) !== st.confirmedWeigh;
  store.seeded = true;
  set(store, {
    lines,
    confirmed,
    unmeasured: keepUnmeasured ? st.unmeasured : server.unmeasured,
    confirmedUnmeasured: server.unmeasured,
    weigh: keepWeigh ? st.weigh : server.weigh,
    confirmedWeigh: JSON.stringify(server.weigh),
    status: server.status,
  });
}

/** De winkel van één batch (gemaakt als hij er nog niet is). Alleen in de browser gebruiken. */
export function weighStore(batchId: string) {
  let store = stores.get(batchId);
  if (!store) {
    store = create();
    stores.set(batchId, store);
  }
  const s = store;
  return {
    get: () => s.state,
    /** Bewaart alles wat nog openstaat en wacht erop. false: het lukte niet. */
    async settle(): Promise<boolean> {
      await flush(batchId, s);
      while (s.inFlight) {
        await new Promise<void>((done) => {
          const listener = () => {
            s.listeners.delete(listener);
            done();
          };
          s.listeners.add(listener);
        });
      }
      return s.state.save !== 'error';
    },
    seed: (server: ServerWeigh) => seed(s, server),
    setLine(id: string, patch: { actual?: string; lot?: string }) {
      const lines = s.state.lines.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, ...patch };
        return { ...next, dirty: isDirty(next, s.state.confirmed[id]) };
      });
      set(s, { lines });
    },
    setUnmeasured: (unmeasured: string[]) => set(s, { unmeasured }),
    setWeigh: (weigh: WeighLabel) => set(s, { weigh }),
    /** Bewaar na `delay` ms (een nieuwe wijziging zet de klok terug). */
    schedule(delay: number) {
      if (s.timer) clearTimeout(s.timer);
      set(s, { save: 'pending' });
      s.timer = setTimeout(() => {
        s.timer = null;
        void flush(batchId, s);
      }, delay);
    },
    flush: () => flush(batchId, s),
    /** Of er een bewaarklok loopt. */
    pending: () => s.timer != null,
  };
}

function acquire(batchId: string, listener: () => void) {
  weighStore(batchId);
  const store = stores.get(batchId)!;
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size) return;
    if (store.timer) clearTimeout(store.timer);
    stores.delete(batchId);
  };
}

/**
 * Leest de winkel van een batch en zaait hem met wat de server meegaf. Na een refresh worden regels
 * die niet gewijzigd zijn vervangen door de serverwaarde; gewijzigde regels houden wat je typte.
 * `onSaved` draait na elke gelukte bewaring (de laatst gemonteerde gebruiker wint).
 */
export function useWeighStore(batchId: string, server: ServerWeigh, onSaved?: (result: SaveResult) => void): WeighStoreState {
  const key = JSON.stringify(server);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fallback = useMemo(() => initialState(server), [key]);
  const subscribe = useCallback((listener: () => void) => acquire(batchId, listener), [batchId]);
  const state = useSyncExternalStore(
    subscribe,
    () => {
      const store = stores.get(batchId);
      return store?.seeded ? store.state : fallback;
    },
    () => fallback,
  );
  useEffect(() => {
    weighStore(batchId).seed(server);
  }, [batchId, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const savedRef = useRef(onSaved);
  savedRef.current = onSaved;
  useEffect(() => {
    weighStore(batchId);
    const store = stores.get(batchId)!;
    const handler = (result: SaveResult) => savedRef.current?.(result);
    store.onSaved = handler;
    return () => {
      if (store.onSaved === handler) store.onSaved = null;
    };
  }, [batchId]);
  /* Er kwam net een regel bij (of ging eruit) en de winkel weet dat nog niet: toon de regels van de server, met wat je al typte. */
  return useMemo(() => {
    const known = new Map(state.lines.map((line) => [line.id, line]));
    if (known.size === fallback.lines.length && fallback.lines.every((line) => known.has(line.id))) return state;
    return { ...state, lines: fallback.lines.map((line) => known.get(line.id) ?? line) };
  }, [state, fallback]);
}
