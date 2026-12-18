import { useCallback, useEffect, useState } from 'react';
import { parseWeighLabel, type WeighLabel } from '@/lib/batches/weigh';
import { weighStore, type WeighStoreState } from './weighStore';

/*
 * De wachtrij van de weegmodus op dit apparaat: een bevestigde meting staat eerst in localStorage
 * en pas daarna gaat het scherm verder. Bewaren gaat via de winkel (één rij per batch).
 * Mislukt het, dan opnieuw na 2 s, 5 s en 15 s; daarna met de hand. Bij openen wordt een oude rij nagestuurd.
 */

export interface QueueData {
  lines: Record<string, number | null>;
  weigh?: WeighLabel;
}
export const queueKey = (batchId: string) => `scentlab:weigh-queue:${batchId}`;
export const RETRY_DELAYS = [2000, 5000, 15000];

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Leest de rij; kapotte JSON wordt veilig weggegooid. */
export function readQueue(batchId: string): QueueData {
  const raw = localStorage.getItem(queueKey(batchId));
  if (!raw) return { lines: {} };
  try {
    const data: unknown = JSON.parse(raw);
    if (!isObj(data) || !isObj(data.lines)) throw new Error('shape');
    const lines: Record<string, number | null> = {};
    for (const [id, value] of Object.entries(data.lines)) {
      if (value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0)) lines[id] = value;
    }
    return { lines, ...(isObj(data.weigh) ? { weigh: parseWeighLabel({ weigh: data.weigh }) } : {}) };
  } catch {
    localStorage.removeItem(queueKey(batchId));
    return { lines: {} };
  }
}

export function writeQueue(batchId: string, queue: QueueData) {
  if (!Object.keys(queue.lines).length && !queue.weigh) localStorage.removeItem(queueKey(batchId));
  else localStorage.setItem(queueKey(batchId), JSON.stringify(queue));
}

export const queueSize = (queue: QueueData) => Object.keys(queue.lines).length + (queue.weigh ? 1 : 0);

/** Haalt weg wat de server al heeft (en regels die niet meer bij de batch horen). */
export function pruneQueue(queue: QueueData, state: Pick<WeighStoreState, 'confirmed' | 'confirmedWeigh' | 'reopened'>): QueueData {
  const lines: Record<string, number | null> = {};
  for (const [id, value] of Object.entries(queue.lines)) {
    const conf = state.confirmed[id];
    /* Een leeg gemaakte regel die de server weigerde (al gewogen) hoeft niet meer verstuurd te worden. */
    const refused = value === null && state.reopened.ids.includes(id);
    if (conf && conf.actual !== value && !refused) lines[id] = value;
  }
  /* Beide kanten door parseWeighLabel: de rij is al zo gelezen, en de volgorde van sleutels mag niet tellen. */
  const keepWeigh = queue.weigh && JSON.stringify(queue.weigh) !== JSON.stringify(parseWeighLabel({ weigh: JSON.parse(state.confirmedWeigh) }));
  return { lines, ...(keepWeigh ? { weigh: queue.weigh } : {}) };
}

export type QueueView = 'idle' | 'saving' | 'saved' | 'queued' | 'error';

/**
 * De wachtrij voor de weegmodus. `enabled` uit: niets nasturen (de batch is vergrendeld of al afgevuld).
 * `onSynced(n)` meldt hoeveel oude metingen bij openen zijn nagestuurd.
 */
export function useWeighQueue(batchId: string, state: WeighStoreState, onSynced: (n: number) => void) {
  const [pending, setPending] = useState(0);

  /* Bij openen: een rij van een vorig bezoek opnieuw versturen. Draait na het zaaien van de winkel. */
  useEffect(() => {
    const store = weighStore(batchId);
    const queue = pruneQueue(readQueue(batchId), store.get());
    writeQueue(batchId, queue);
    const n = queueSize(queue);
    setPending(n);
    if (!n) return;
    for (const [id, value] of Object.entries(queue.lines)) store.setLine(id, { actual: value == null ? '' : String(value) });
    if (queue.weigh) store.setWeigh(queue.weigh);
    void store.flush().then((result) => {
      if (result?.ok) onSynced(Object.keys(queue.lines).length);
    });
  }, [batchId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Alles wat de server bevestigde gaat uit de rij. */
  useEffect(() => {
    const queue = readQueue(batchId);
    const pruned = pruneQueue(queue, state);
    if (queueSize(pruned) !== queueSize(queue)) writeQueue(batchId, pruned);
    setPending(queueSize(pruned));
  }, [batchId, state.confirmed, state.confirmedWeigh, state.reopened]); // eslint-disable-line react-hooks/exhaustive-deps

  const conflict = state.save === 'error' && state.detail === 'vergrendeld';
  const retrying = state.save === 'error' && !conflict && pending > 0 && state.failures <= RETRY_DELAYS.length;

  /* Opnieuw na 2 s, 5 s en 15 s; daarna met de hand. */
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => void weighStore(batchId).flush(), RETRY_DELAYS[state.failures - 1]);
    return () => clearTimeout(timer);
  }, [batchId, retrying, state.failures]);

  /** Zet metingen in de rij (eerst op dit apparaat) en bewaar meteen. */
  const enqueue = useCallback(
    (lines: Record<string, number | null>, weigh?: WeighLabel) => {
      const queue = readQueue(batchId);
      const store = weighStore(batchId);
      const next = pruneQueue({ lines: { ...queue.lines, ...lines }, ...(weigh ? { weigh } : queue.weigh ? { weigh: queue.weigh } : {}) }, store.get());
      writeQueue(batchId, next);
      setPending(queueSize(next));
      for (const [id, value] of Object.entries(lines)) store.setLine(id, { actual: value == null ? '' : String(value) });
      if (weigh) store.setWeigh(weigh);
      void store.flush();
    },
    [batchId],
  );

  const retry = useCallback(() => void weighStore(batchId).flush(), [batchId]);

  const view: QueueView =
    state.save === 'saving'
      ? 'saving'
      : state.save === 'error'
        ? retrying
          ? 'queued'
          : 'error'
        : pending > 0
          ? 'queued'
          : state.save === 'saved'
            ? 'saved'
            : 'idle';

  return { pending, view, conflict, enqueue, retry };
}
