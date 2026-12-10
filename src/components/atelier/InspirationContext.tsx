'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { ScentIdea } from '@/components/atelier/ScentIdeas';
import type { IdeaNote } from '@/components/atelier/IdeaBoard';

interface InspirationContextValue {
  formulaName: string;
  brief: string;
  setBrief: (v: string) => void;
  tree: ScentIdea[];
  setTree: (v: ScentIdea[]) => void;
  notes: IdeaNote[];
  setNotes: (v: IdeaNote[]) => void;
  aiEnabled: boolean;
}

const InspirationContext = createContext<InspirationContextValue | null>(null);

export function InspirationProvider({
  formulaName,
  initialBrief,
  initialTree,
  initialNotes,
  aiEnabled,
  children,
}: {
  formulaName: string;
  initialBrief: string;
  initialTree: ScentIdea[];
  initialNotes: IdeaNote[];
  aiEnabled: boolean;
  children: ReactNode;
}) {
  const [brief, setBrief] = useState(initialBrief);
  const [tree, setTree] = useState<ScentIdea[]>(initialTree);
  const [notes, setNotes] = useState<IdeaNote[]>(initialNotes);

  return (
    <InspirationContext.Provider
      value={{
        formulaName,
        brief,
        setBrief,
        tree,
        setTree,
        notes,
        setNotes,
        aiEnabled,
      }}
    >
      {children}
    </InspirationContext.Provider>
  );
}

export function useInspirationContext() {
  return useContext(InspirationContext);
}
