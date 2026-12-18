import { useCallback, useSyncExternalStore } from 'react';
import type { SaveState } from '@/components/ui/Panel';

/*
 * Het aantal flessen en de inhoud per fles van een batch, gedeeld tussen het etiketpaneel (de bron, met de
 * bewaarlogica), de velden in het Nu-paneel (afgevuld) en het Meer-menu. Zo krijgt de etiketstudio altijd
 * de waarde die je net typte. Het paneel publiceert zijn staat en meldt zijn handlers aan.
 */

export interface PackState {
  bottles: string;
  ml: string;
  save: SaveState;
}
export interface PackHandlers {
  bottles: (value: string) => void;
  ml: (value: string) => void;
  /** Bewaar wat nog wacht (voor je de etiketpagina opent). */
  flush: () => Promise<void>;
}

interface Store {
  state: PackState | null;
  handlers: PackHandlers | null;
  listeners: Set<() => void>;
}

const stores = new Map<string, Store>();
const storeOf = (batchId: string) => {
  let store = stores.get(batchId);
  if (!store) {
    store = { state: null, handlers: null, listeners: new Set() };
    stores.set(batchId, store);
  }
  return store;
};

export function packStore(batchId: string) {
  const s = storeOf(batchId);
  return {
    get: () => s.state,
    publish(state: PackState) {
      if (s.state && s.state.bottles === state.bottles && s.state.ml === state.ml && s.state.save === state.save) return;
      s.state = state;
      for (const listener of s.listeners) listener();
    },
    /** Het paneel meldt zich aan; de terugkeerwaarde meldt het weer af (en wist de staat). */
    register(handlers: PackHandlers) {
      s.handlers = handlers;
      return () => {
        if (s.handlers !== handlers) return;
        s.handlers = null;
        s.state = null;
        for (const listener of s.listeners) listener();
      };
    },
    edit(field: 'bottles' | 'ml', value: string) {
      s.handlers?.[field](value);
    },
    flush: async () => {
      await s.handlers?.flush();
    },
  };
}

/** De gedeelde verpakking van een batch, of null als er geen etiketpaneel is. */
export function usePack(batchId: string): PackState | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      const s = storeOf(batchId);
      s.listeners.add(listener);
      return () => void s.listeners.delete(listener);
    },
    [batchId],
  );
  return useSyncExternalStore(subscribe, () => storeOf(batchId).state, () => null);
}
