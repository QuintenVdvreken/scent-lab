'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import NewFormulaForm from '@/components/formulas/NewFormulaForm';
import { Dialog } from '@/components/ui';

const EVENT = 'scent:new-idea';

/** Vooraf ingevulde velden, bv. uit een voorstel van Lumen. */
export interface IdeaStart {
  name: string;
  notes: string;
}

/** Opent de dialoog voor een nieuw idee, waar je ook bent in de app. */
export function openNewIdea(start?: IdeaStart) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: start }));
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
export default function NewIdeaDialog({ L, nl = false }: { L: Record<string, string>; nl?: boolean }) {
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [start, setStart] = useState<IdeaStart>();

  useEffect(() => {
    const show = (e: Event) => {
      setStart((e as CustomEvent<IdeaStart | undefined>).detail);
      setRound((r) => r + 1);
      setOpen(true);
    };
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  /* Het venster blijft staan tot de nieuwe pagina er is, en gaat dan dicht. */
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title={L.newIdeaTitle} size="md">
      {/* NewFormulaForm zet zijn knoppen in DrawerActions: Annuleren links, Idee maken rechts. */}
      <NewFormulaForm key={round} L={L} nl={nl} start={start} bare onCancel={() => setOpen(false)} />
    </Dialog>
  );
}
