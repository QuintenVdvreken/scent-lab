'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Printer, QrCode, SlidersHorizontal } from 'lucide-react';
import type { BoardStage, Stage, StageModules } from '@/lib/batches/calc';
import { Button, cx } from '@/components/ui';
import { BatchWorkflowDialog } from '@/components/batches/BatchWorkflowDialog';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';

const item =
  'flex min-h-9 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm text-ink transition-colors hover:bg-fill focus-visible:bg-fill focus-visible:outline-none';

/**
 * Het "Meer"-menu in de kop van een batch: werkblad afdrukken, proces aanpassen en het etiket.
 * Zo blijft er per fase één hoofdactie over (DESIGN.md).
 */
export default function BatchMoreMenu({
  printLabel,
  workflow,
  label,
  L,
}: {
  printLabel: string;
  workflow: { stages: BoardStage[]; modules: StageModules; activeStage: Stage | null; batchId: string; hasOverride: boolean };
  label?: { title: string; text: string; studio: Omit<BottleLabelStudioProps, 'embedded'> } | null;
  L: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [wfOpen, setWfOpen] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <div ref={box} className="relative print:hidden">
      <Button ref={trigger} variant="secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal className="size-4" aria-hidden="true" />
        {L.bMore}
      </Button>
      {open && (
        <div role="menu" aria-label={L.bMore} className={cx('card popover absolute right-0 z-[60] mt-1.5 grid min-w-[220px] gap-0.5 rounded-card p-1.5 shadow-lift')}>
          <button type="button" role="menuitem" className={item} onClick={pick(() => window.print())}>
            <Printer className="size-4 text-muted" aria-hidden="true" />
            {printLabel}
          </button>
          <button type="button" role="menuitem" className={item} onClick={pick(() => setWfOpen(true))}>
            <SlidersHorizontal className="size-4 text-muted" aria-hidden="true" />
            {L.wfCustomize}
          </button>
          {label && (
            <button type="button" role="menuitem" className={item} onClick={pick(() => setLabelOpen(true))}>
              <QrCode className="size-4 text-muted" aria-hidden="true" />
              {label.text}
            </button>
          )}
        </div>
      )}
      <BatchWorkflowDialog
        open={wfOpen}
        onClose={() => setWfOpen(false)}
        initialStages={workflow.stages}
        initialModules={workflow.modules}
        activeStage={workflow.activeStage}
        scope="batch"
        batchId={workflow.batchId}
        hasOverride={workflow.hasOverride}
        L={L}
      />
      {label && <BottleLabelDialog open={labelOpen} onClose={() => setLabelOpen(false)} title={label.title} studio={label.studio} />}
    </div>
  );
}
