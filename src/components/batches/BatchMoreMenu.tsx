'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, MoreHorizontal, Printer, QrCode, SlidersHorizontal, Undo2 } from 'lucide-react';
import { moveBatch, rejectBatch } from '@/app/actions/batches';
import type { BoardStage, Stage, StageModules } from '@/lib/batches/calc';
import { stageLabel } from '@/lib/batches/now';
import { num } from '@/lib/materials';
import { MenuButton, type MenuEntry } from '@/components/atelier/MenuButton';
import { confirmAction } from '@/components/ui/Confirm';
import { useToast } from '@/components/common/useToast';
import { BatchWorkflowDialog } from '@/components/batches/BatchWorkflowDialog';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';
import { usePack } from '@/components/batches/packStore';

/**
 * Het "Meer"-menu in de kop van een batch: werkblad afdrukken, etiket, proces aanpassen, een stap terug en afkeuren.
 * Zo blijft er per scherm één hoofdactie over (DESIGN.md), in het Nu-paneel.
 */
export default function BatchMoreMenu({
  printLabel,
  workflow,
  label,
  status = 'planned',
  locked = false,
  L,
}: {
  printLabel: string;
  workflow: { stages: BoardStage[]; modules: StageModules; activeStage: Stage | null; batchId: string; hasOverride: boolean };
  label?: { title: string; text: string; studio: Omit<BottleLabelStudioProps, 'embedded'> } | null;
  /** De status in de database (voor afgekeurd). */
  status?: string;
  locked?: boolean;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash } = useToast();
  const [wfOpen, setWfOpen] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  /* De etiketstudio krijgt de inhoud per fles die je net typte in het etiketpaneel of het Nu-paneel. */
  const pack = usePack(workflow.batchId);
  const stage = workflow.activeStage;
  const batchId = workflow.batchId;

  const stepBack = async () => {
    const res = await moveBatch(batchId, 'weighed');
    if (!res.ok) {
      flash(L.stepFail);
      return;
    }
    flash(L.hMoved.replace('{stage}', stageLabel('weighed', workflow.stages, L)));
    router.refresh();
  };

  const reject = async () => {
    const ok = await confirmAction({ title: L.hRejectTitle, body: L.hRejectBody, confirmLabel: L.toRejected, cancelLabel: L.cancel, danger: true });
    if (!ok) return;
    const res = await rejectBatch(batchId);
    if (!res.ok) {
      flash(L.stepFail);
      return;
    }
    flash(L.stepDone.replace('{s}', L.bsRejected));
    router.refresh();
  };

  const icon = (Icon: typeof Printer) => <Icon className="size-4 text-muted" aria-hidden="true" />;
  const items: MenuEntry[] = [{ key: 'print', label: printLabel, icon: icon(Printer), onSelect: () => window.print() }];
  if (label) items.push({ key: 'label', label: label.text, icon: icon(QrCode), onSelect: () => setLabelOpen(true) });
  items.push({ key: 'process', label: L.wfCustomize, icon: icon(SlidersHorizontal), onSelect: () => setWfOpen(true) });
  if (!locked && (stage === 'bottled' || stage === 'macerating'))
    items.push({ key: 'back', label: L.hStepBack.replace('{stage}', stageLabel('weighed', workflow.stages, L)), icon: icon(Undo2), onSelect: () => void stepBack() });
  if (!locked && status !== 'rejected' && stage !== 'finished')
    items.push({ key: 'reject', label: L.bRejectAsk, icon: <Ban className="size-4" aria-hidden="true" />, onSelect: () => void reject(), separator: true, danger: true });

  return (
    <div className="print:hidden">
      <MenuButton label={<span className="max-sm:sr-only">{L.bMore}</span>} icon={<MoreHorizontal className="size-4" aria-hidden="true" />} items={items} align="end" size="md" />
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
      {label && (
        <BottleLabelDialog
          open={labelOpen}
          onClose={() => setLabelOpen(false)}
          title={label.title}
          studio={{ ...label.studio, bottleMl: num(pack?.ml) ?? label.studio.bottleMl }}
        />
      )}
    </div>
  );
}
