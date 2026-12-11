'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import BottleLabelStudio, { type BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';

/**
 * De etiketeditor als werkvenster over de batch heen. Escape sluit (de editor wist eerst een selectie);
 * de focus keert terug naar de knop waarmee je opende.
 */
export default function BottleLabelDialog({
  open,
  onClose,
  studio,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  studio: Omit<BottleLabelStudioProps, 'embedded' | 'onClose'>;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      back?.focus?.();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div data-label-dialog="1" className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="label-dialog-title">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        tabIndex={-1}
        className="absolute inset-0 overflow-hidden bg-solid outline-none sm:inset-4 sm:rounded-shell sm:border sm:border-line sm:shadow-lift lg:inset-6"
      >
        <BottleLabelStudio {...studio} embedded onClose={onClose} />
      </div>
    </div>,
    document.body,
  );
}
