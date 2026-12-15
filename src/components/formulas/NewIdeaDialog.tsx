'use client';

import { useEffect, useState, type ReactNode } from 'react';
import NewFormulaForm from '@/components/formulas/NewFormulaForm';
import { Dialog } from '@/components/ui';

const EVENT = 'scent:new-idea';

/** Opent de dialoog voor een nieuw idee, waar je ook bent in de app. */
export function openNewIdea() {
  window.dispatchEvent(new Event(EVENT));
}

/** Een link naar een nieuw idee: opent de dialoog, en werkt zonder JavaScript gewoon als link. */
export function NewIdeaLink({ className, children, onOpen }: { className?: string; children: ReactNode; onOpen?: () => void }) {
  return (
    <a
      href="/app/atelier/new"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onOpen?.();
        openNewIdea();
      }}
      className={className}
    >
      {children}
    </a>
  );
}

/** Eén keer in de app-layout: luistert naar openNewIdea(). */
export default function NewIdeaDialog({ L, locale }: { L: Record<string, string>; locale: string }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const nl = locale === 'nl';

  useEffect(() => {
    const show = () => {
      setRound((r) => r + 1);
      setOpen(true);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title={nl ? 'Nieuw idee' : 'New idea'} size="sm">
      {/* NewFormulaForm zet zijn knoppen in DrawerActions: Annuleren links, Idee maken rechts. */}
      <NewFormulaForm key={round} L={L} locale={locale} bare onCancel={() => setOpen(false)} />
    </Dialog>
  );
}
