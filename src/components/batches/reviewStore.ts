import { useCallback, useSyncExternalStore } from 'react';
import { saveBatchReview } from '@/app/actions/batches';
import type { BatchReviewItemNote, BatchVerdict } from '@/lib/batches/label';
import type { SaveState } from '@/components/ui/Panel';

/*
 * De review van een batch (oordeel, indruk, balans per grondstof), gedeeld tussen de reviewkaart en het
 * oordeel in het Nu-paneel (F9). saveBatchReview vervangt label.review in zijn geheel, dus elke bewaring
 * stuurt de volledige review: een oordeel uit het Nu-paneel laat indruk en markeringen staan.
 */

export interface Review {
  verdict: BatchVerdict | null;
  summary: string;
  items: Record<string, BatchReviewItemNote>;
}
export interface ReviewState {
  review: Review;
  save: SaveState;
}

interface Store {
  state: ReviewState;
  server: string | null;
  dirty: boolean;
  saving: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
}

const EMPTY: Review = { verdict: null, summary: '', items: {} };
const stores = new Map<string, Store>();
const storeOf = (batchId: string) => {
  let store = stores.get(batchId);
  if (!store) {
    store = { state: { review: EMPTY, save: 'idle' }, server: null, dirty: false, saving: false, timer: null, listeners: new Set() };
    stores.set(batchId, store);
  }
  return store;
};

/** Alleen voor tests: alle winkels vergeten. */
export function resetReviewStores() {
  for (const s of stores.values()) clearTimeout(s.timer as ReturnType<typeof setTimeout>);
  stores.clear();
}

const normalize = (raw: Partial<Review> | null | undefined): Review => ({ verdict: raw?.verdict ?? null, summary: raw?.summary ?? '', items: raw?.items ?? {} });

export function reviewStore(batchId: string) {
  const s = storeOf(batchId);
  const set = (next: Partial<ReviewState>) => {
    s.state = { ...s.state, ...next };
    for (const listener of s.listeners) listener();
  };

  const flush = async (): Promise<boolean> => {
    if (s.timer) {
      clearTimeout(s.timer);
      s.timer = null;
    }
    if (s.saving) return true;
    s.saving = true;
    s.dirty = false;
    set({ save: 'saving' });
    const res = await saveBatchReview(batchId, s.state.review);
    s.saving = false;
    if (!res.ok) {
      s.dirty = true;
      set({ save: 'error' });
      return false;
    }
    if (s.dirty) return flush();
    set({ save: 'saved' });
    return true;
  };

  return {
    /** De review van de server (tijdens het renderen, zonder luisteraars te wekken); onbewaarde wijzigingen blijven. */
    seed(raw: Partial<Review> | null | undefined) {
      const key = JSON.stringify(raw ?? null);
      if (s.server === key) return;
      s.server = key;
      if (s.dirty || s.saving) return;
      s.state = { ...s.state, review: normalize(raw) };
    },
    /** Past een deel van de review aan en bewaart de hele review na `delay` ms. */
    update(patch: Partial<Review>, delay: number) {
      s.dirty = true;
      set({ review: { ...s.state.review, ...patch }, save: 'pending' });
      if (s.timer) clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        s.timer = null;
        void flush();
      }, delay);
    },
    /** Bewaar wat nog wacht (voor een nieuwe versie, bij verlaten, opnieuw proberen). */
    flush: () => (s.dirty ? flush() : Promise.resolve(true)),
  };
}

/** De review van een batch; `server` zaait de winkel met label.review van de pagina. */
export function useReview(batchId: string, server: Partial<Review> | null | undefined): ReviewState {
  reviewStore(batchId).seed(server);
  const subscribe = useCallback(
    (listener: () => void) => {
      const s = storeOf(batchId);
      s.listeners.add(listener);
      return () => void s.listeners.delete(listener);
    },
    [batchId],
  );
  const get = () => storeOf(batchId).state;
  return useSyncExternalStore(subscribe, get, get);
}
