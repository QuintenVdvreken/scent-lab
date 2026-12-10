'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import BottleLabelStudio, { type BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';

export default function BottleLabelDialog({
  open,
  onClose,
  title,
  studio,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  studio: Omit<BottleLabelStudioProps, 'embedded'>;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-label-dialog="1"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 print:static print:block print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="label-dialog-title"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm print:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-shell border border-line bg-solid shadow-lift print:max-h-none print:overflow-visible print:border-0 print:shadow-none">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5 print:hidden">
          <h2 id="label-dialog-title" className="m-0 text-base font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
            aria-label="Close"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 print:p-0">
          <BottleLabelStudio {...studio} embedded />
        </div>
      </div>
    </div>,
    document.body,
  );
}
