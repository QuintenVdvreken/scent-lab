'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ChosenScent } from '@/lib/formulas/scentChoice';
import type { Tier } from '@/lib/types/materials';

/** Wat je met de gekozen geuren kunt doen. The Lab voert het uit: daar staat de formule, en daar werkt Ongedaan maken. */
export interface ScentChoiceActions {
  /** Opent "Kies geuren", eventueel voor één laag. */
  open: (tier?: Tier) => void;
  move: (key: string, tier: Tier) => void;
  remove: (key: string) => void;
  retry: () => void;
  continueInNewVersion: () => void;
}

export interface ScentChoiceState {
  chosen: ChosenScent[];
  /** Een vaste versie kun je alleen bekijken; de reden staat erbij. */
  locked: false | 'approved' | 'batch';
  /** Bewaren mislukte: wat je ziet staat nog niet op de server. */
  failed: boolean;
}

interface ScentChoiceValue extends ScentChoiceState {
  actions: ScentChoiceActions;
  publish: (state: ScentChoiceState, actions: ScentChoiceActions) => void;
}

const Context = createContext<ScentChoiceValue | null>(null);

/**
 * Eén lijst gekozen geuren voor Inspiratie en The Lab. The Lab is de bron en deelt zijn stand hier;
 * tot het zover is toont Inspiratie `initial`, zodat er bij het laden niets verspringt.
 */
export function ScentChoiceProvider({ initial, children }: { initial: ScentChoiceState; children: ReactNode }) {
  const [state, setState] = useState(initial);
  const latest = useRef<ScentChoiceActions | null>(null);
  const publish = useCallback((next: ScentChoiceState, actions: ScentChoiceActions) => {
    latest.current = actions;
    /* The Lab deelt bij elke render; alleen een echte wijziging mag iets hertekenen. */
    setState((now) => (now.chosen === next.chosen && now.locked === next.locked && now.failed === next.failed ? now : next));
  }, []);
  const actions = useMemo<ScentChoiceActions>(
    () => ({
      open: (tier) => latest.current?.open(tier),
      move: (key, tier) => latest.current?.move(key, tier),
      remove: (key) => latest.current?.remove(key),
      retry: () => latest.current?.retry(),
      continueInNewVersion: () => latest.current?.continueInNewVersion(),
    }),
    [],
  );
  const value = useMemo(() => ({ ...state, actions, publish }), [state, actions, publish]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useScentChoice = () => useContext(Context);
