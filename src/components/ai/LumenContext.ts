'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';

/**
 * De paginachat van Lumen, voor wie er niet zelf van kan importeren zonder kringetje (de Drawer uit components/ui).
 * null = geen Lumen: AI staat uit, of je bent buiten de app.
 */
export interface LumenContextValue {
  /** De chat als inhoud voor een open paneel, met een knop terug. */
  view: (props: { back: () => void; backLabel: ReactNode }) => ReactNode;
  setHidden: (hidden: boolean) => void;
}
export const LumenContext = createContext<LumenContextValue | null>(null);

/** Voor schermen met een eigen Lumen (lab, Mixlab): de zwevende paginachat gaat weg zolang dit er staat. */
export function HidePageLumen() {
  const setHidden = useContext(LumenContext)?.setHidden;
  useEffect(() => {
    setHidden?.(true);
    return () => setHidden?.(false);
  }, [setHidden]);
  return null;
}
