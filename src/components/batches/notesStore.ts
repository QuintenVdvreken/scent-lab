import { useCallback, useSyncExternalStore } from 'react';
import { saveBatchNotes } from '@/app/actions/batches';
import type { SaveState } from '@/components/ui/Panel';

/*
 * De notities van een batch, gedeeld tussen het tabblad Notities, de snelle notitie in het Nu-paneel en de
 * notitie in de weegmodus (F10). Een snelle notitie komt achter de nieuwste tekst, ook als je in het tabblad
 * nog aan het typen was: één bewaring bevat beide. Een notitie die over de grens zou gaan, wordt geweigerd.
 */

/** Zoveel tekens bewaart saveBatchNotes (meer wordt daar afgeknipt). */
export const NOTES_MAX = 2000;
/** Vanaf zoveel tekens tonen we de teller. */
export const NOTES_WARN = 1800;
const DEBOUNCE_MS = 600;

export interface NotesState {
  text: string;
  save: SaveState;
}

interface Store {
  state: NotesState;
  /** De laatste waarde van de server; alleen een nieuwe waarde zaait opnieuw. */
  server: string | null;
  dirty: boolean;
  saving: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  listeners: Set<() => void>;
}

const stores = new Map<string, Store>();
const storeOf = (batchId: string) => {
  let store = stores.get(batchId);
  if (!store) {
    store = { state: { text: '', save: 'idle' }, server: null, dirty: false, saving: false, timer: null, listeners: new Set() };
    stores.set(batchId, store);
  }
  return store;
};

/** Alleen voor tests: alle winkels vergeten. */
export function resetNotesStores() {
  for (const s of stores.values()) clearTimeout(s.timer as ReturnType<typeof setTimeout>);
  stores.clear();
}

/** "[17 dec 14:32] tekst": datum en tijd zoals de gebruiker ze leest. */
export function stampNote(text: string, at: Date, locale: string) {
  const stamp = new Intl.DateTimeFormat(locale === 'nl' ? 'nl-BE' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at);
  return `[${stamp}] ${text.trim()}`;
}

export function notesStore(batchId: string) {
  const s = storeOf(batchId);
  const set = (next: Partial<NotesState>) => {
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
    const res = await saveBatchNotes(batchId, s.state.text);
    s.saving = false;
    if (!res.ok) {
      s.dirty = true;
      set({ save: 'error' });
      return false;
    }
    /* Tijdens het bewaren verder getypt: dat ook nog bewaren. */
    if (s.dirty) return flush();
    set({ save: 'saved' });
    return true;
  };

  return {
    get: () => s.state,
    /**
     * Een (nieuwe) waarde van de server; overschrijft niets dat nog niet bewaard is. Loopt tijdens het renderen,
     * dus zonder luisteraars te wekken: wie dezelfde pagina leest, zaait dezelfde waarde.
     */
    seed(text: string) {
      if (s.server === text) return;
      s.server = text;
      if (s.dirty || s.saving) return;
      s.state = { ...s.state, text };
    },
    /** Typen in het tabblad: bewaart na een korte pauze. */
    edit(text: string) {
      s.dirty = true;
      set({ text, save: 'pending' });
      if (s.timer) clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        s.timer = null;
        void flush();
      }, DEBOUNCE_MS);
    },
    /** Zet een regel achter de nieuwste tekst en bewaart meteen. Geeft false als het niet meer past. */
    async append(line: string): Promise<'ok' | 'full' | 'error'> {
      const next = s.state.text ? `${s.state.text}\n${line}` : line;
      if (next.length > NOTES_MAX) return 'full';
      s.dirty = true;
      set({ text: next });
      return (await flush()) ? 'ok' : 'error';
    },
    /** Bewaar wat nog wacht (verlaten van het veld, opnieuw proberen). */
    flush: () => (s.dirty ? flush() : Promise.resolve(true)),
  };
}

/** De notities van een batch; `server` zaait de winkel met de waarde van de pagina. */
export function useNotes(batchId: string, server: string): NotesState {
  notesStore(batchId).seed(server);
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
