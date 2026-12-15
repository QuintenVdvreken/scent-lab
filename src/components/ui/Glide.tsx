'use client';

import type { ReactElement } from 'react';
import { Highlight, HighlightItem } from '@animate-ui/react/primitives/effects/highlight';

/**
 * Het gekozen segment of de tabstreep glijdt naar de nieuwe keuze (Animate UI Highlight op Motion).
 * Puur beeld: de knoppen zelf blijven gewone knoppen met aria-pressed of aria-selected.
 * Bij "minder beweging" springt de markering meteen, dat regelt Animate UI.
 */
export function Glide({ value, kind, children }: { value: string; kind: 'segment' | 'tab'; children: ReactElement[] }) {
  return (
    <Highlight
      controlledItems
      value={value}
      click={false}
      className={kind === 'segment' ? 'inset-0 rounded-sm bg-seg-on shadow-soft' : 'inset-x-0 bottom-0 h-0.5 rounded-full bg-accent'}
    >
      {children}
    </Highlight>
  );
}

export function GlideItem({ value, children, className }: { value: string; children: ReactElement; className?: string }) {
  return (
    <HighlightItem value={value} role="presentation" className={className ?? 'flex shrink-0'}>
      {children}
    </HighlightItem>
  );
}
