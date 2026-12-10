'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveBoard } from '@/app/actions/formulas';
import type { ScentIdea } from '@/components/atelier/scentIdeasModel';
import type { SaveState } from '@/components/ui';
import { boardLines, type IdeaBoardData } from '@/lib/formulas/ideaBoard';

/** Gedeelde stand van het idee, zodat Lumen in elk onderdeel de rest van het idee kent. */
interface InspirationContextValue {
  formulaName: string;
  brief: string;
  setBrief: (value: string) => void;
  tree: ScentIdea[];
  setTree: (value: ScentIdea[]) => void;
  board: IdeaBoardData;
  /** Past het vragenbord aan en bewaart het kort daarna. */
  updateBoard: (recipe: (current: IdeaBoardData) => IdeaBoardData) => void;
  boardStatus: SaveState;
  flushBoard: () => void;
  /** Het vragenbord als korte regels, klaar om als context mee te sturen. */
  boardContext: string[];
  aiEnabled: boolean;
}

const InspirationContext = createContext<InspirationContextValue | null>(null);

export function InspirationProvider({
  formulaId,
  formulaName,
  initialBrief,
  initialTree,
  initialBoard,
  aiEnabled,
  locale = 'nl',
  children,
}: {
  formulaId: string;
  formulaName: string;
  initialBrief: string;
  initialTree: ScentIdea[];
  initialBoard: IdeaBoardData;
  aiEnabled: boolean;
  locale?: string;
  children: ReactNode;
}) {
  const [brief, setBrief] = useState(initialBrief);
  const [tree, setTree] = useState<ScentIdea[]>(initialTree);
  const [board, setBoard] = useState<IdeaBoardData>(() => ({
    notes: Array.isArray(initialBoard?.notes) ? initialBoard.notes : [],
    answers: initialBoard?.answers ?? {},
    why: initialBoard?.why ?? {},
  }));
  const [boardStatus, setBoardStatus] = useState<SaveState>('idle');
  const latest = useRef(board);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const mine = ++seq.current;
    setBoardStatus('saving');
    const result = await saveBoard(formulaId, latest.current).catch(() => ({ ok: false }));
    if (mine === seq.current) setBoardStatus(result.ok ? 'saved' : 'error');
  }, [formulaId]);

  const updateBoard = useCallback(
    (recipe: (current: IdeaBoardData) => IdeaBoardData) => {
      const next = recipe(latest.current);
      latest.current = next;
      setBoard(next);
      setBoardStatus('pending');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 650);
    },
    [flush],
  );

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void saveBoard(formulaId, latest.current);
      }
    },
    [formulaId],
  );

  const boardContext = useMemo(() => boardLines(board, locale === 'nl'), [board, locale]);

  return (
    <InspirationContext.Provider
      value={{
        formulaName,
        brief,
        setBrief,
        tree,
        setTree,
        board,
        updateBoard,
        boardStatus,
        flushBoard: () => void flush(),
        boardContext,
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
