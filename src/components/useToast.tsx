'use client';
import { useCallback, useRef, useState } from 'react';
export function useToast() {
  const [t, setT] = useState<{ msg: string; action?: { label: string; run: () => void } } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const flash = useCallback((msg: string, action?: { label: string; run: () => void }) => {
    setT({ msg, action }); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setT(null), 6000);
  }, []);
  const node = t ? <div className="toast" role="status">{t.msg}{t.action && <button onClick={() => { t.action!.run(); setT(null); }}>{t.action.label}</button>}</div> : null;
  return { flash, node };
}
