'use client';

import { useCallback, useRef, useState } from 'react';

interface ToastAction {
  label: string;
  run: () => void;
}

/** Kleine melding onderaan met een optionele actie (bijvoorbeeld ongedaan maken). */
export function useToast() {
  const [toast, setToast] = useState<{ msg: string; action?: ToastAction } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flash = useCallback((msg: string, action?: ToastAction) => {
    setToast({ msg, action });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 6000);
  }, []);

  const node = toast ? (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 animate-rise items-center gap-6 rounded-full bg-[#1e1e20]/90 px-4 py-2 text-white shadow-lift backdrop-blur-md"
    >
      {toast.msg}
      {toast.action && (
        <button
          type="button"
          className="font-semibold text-[#6CB4FF]"
          onClick={() => {
            toast.action?.run();
            setToast(null);
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  ) : null;

  return { flash, node };
}
