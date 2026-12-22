'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Ban, Droplets, FlaskConical, GitFork, MoreHorizontal, Printer, QrCode, SlidersHorizontal, Undo2 } from 'lucide-react';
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
import { noteStage, pushChanged, pushMoveToast } from '@/components/batches/now/moveToast';
import { createFromActuals, type FromActualsInfo } from '@/components/batches/now/fromActuals';
import type { MixMenuItem } from '@/lib/batches/now';
import { openMix } from '@/components/batches/mix/mixInfo';
import { fill, kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';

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
  fromActuals = null,
  mix = [],
  left = 0,
  locale = 'en',
  L,
}: {
  printLabel: string;
  workflow: { stages: BoardStage[]; modules: StageModules; activeStage: Stage | null; batchId: string; hasOverride: boolean };
  label?: { title: string; text: string; studio: Omit<BottleLabelStudioProps, 'embedded'> } | null;
  /** De status in de database (voor afgekeurd). */
  status?: string;
  locked?: boolean;
  /** Met een keuze "uit alle gewogen gewichten" (B15): het plan met `all`. */
  fromActuals?: FromActualsInfo | null;
  /** Verder werken met het glas: wat het Nu-paneel niet al toont. */
  mix?: MixMenuItem[];
  /** Gram die er nog in het glas zit. */
  left?: number;
  locale?: string;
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

  /* Eén stap terug (B12): van rijpen naar afgevuld, van afgevuld naar gewogen. Met Ongedaan maken, zoals vooruit (B3). */
  const back: Stage | null = stage === 'macerating' ? 'bottled' : stage === 'bottled' ? 'weighed' : null;
  const failed = (res: { reason?: string }) => {
    if (res.reason === 'changed') {
      pushChanged(batchId, L.hAlreadyChanged);
      router.refresh();
    } else flash(L.stepFail);
  };
  const stepBack = async (from: Stage, to: Stage) => {
    /* `from`: de server weigert als de batch al ergens anders staat (R2-D9). */
    const res = await moveBatch(batchId, to, undefined, { from });
    if (!res.ok) {
      failed(res);
      return;
    }
    noteStage(batchId, to);
    pushMoveToast({
      batchId,
      message: L.hMoved.replace('{stage}', stageLabel(to, workflow.stages, L)),
      undo: {
        label: L.hUndo,
        expect: to,
        changed: L.hAlreadyChanged,
        run: () =>
          void (async () => {
            /* Terug naar rijpen houdt de oude einddatum (restore). */
            const undone = await moveBatch(batchId, from, undefined, { from: to, ...(from === 'macerating' ? { restore: true } : {}) });
            if (!undone.ok) {
              failed(undone);
              return;
            }
            noteStage(batchId, from);
            pushMoveToast({ batchId, message: L.hMoved.replace('{stage}', stageLabel(from, workflow.stages, L)) });
            router.refresh();
          })(),
      },
    });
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
    noteStage(batchId, 'rejected');
    pushMoveToast({ batchId, message: L.stepDone.replace('{s}', L.bsRejected) });
    router.refresh();
  };

  const icon = (Icon: typeof Printer) => <Icon className="size-4 text-muted" aria-hidden="true" />;
  const k = kText(locale === 'nl');
  const mixEntry: Record<MixMenuItem, Omit<MenuEntry, 'key'>> = {
    bottleAsIs: { label: k.kBottleAsIs, icon: icon(FlaskConical), onSelect: () => openMix({ panel: 'bottle' }) },
    bottleLast: { label: fill(k.kBottleLast, { g: makeFormat(locale === 'nl' ? 'nl' : 'en').g(left, { dp: 3 }) }), icon: icon(FlaskConical), onSelect: () => openMix({ panel: 'bottle' }) },
    addAlcohol: { label: k.kAddAlcohol, icon: icon(Droplets), onSelect: () => openMix({ panel: 'add', focus: 'alcohol' }) },
    split: { label: k.kSplitVariants, icon: icon(GitFork), onSelect: () => openMix({ panel: 'split' }) },
    addSomething: { label: k.kAddSomething, icon: icon(Droplets), onSelect: () => openMix({ panel: 'add', focus: 'material' }) },
  };
  const items: MenuEntry[] = [...mix.map((key) => ({ key, ...mixEntry[key] })), { key: 'print', label: printLabel, icon: icon(Printer), onSelect: () => window.print(), separator: mix.length > 0 }];
  if (label) items.push({ key: 'label', label: label.text, icon: icon(QrCode), onSelect: () => setLabelOpen(true) });
  items.push({ key: 'process', label: L.wfCustomize, icon: icon(SlidersHorizontal), onSelect: () => setWfOpen(true) });
  const all = fromActuals?.all;
  const run = (plan: NonNullable<typeof all>) =>
    void createFromActuals({ batchId, plan, info: fromActuals!, L, f: makeFormat(locale === 'nl' ? 'nl' : 'en'), router, onError: () => flash(L.errSave) });
  /* E1: is er al een versie uit deze batch, dan staat "nog een versie" hier (de Nu-knop opent de gemaakte versie). */
  if (fromActuals?.made)
    items.push({ key: 'fromAnother', label: L.r3FromActualAnother.replace('{n}', String(fromActuals.next)), icon: icon(ArrowUpRight), onSelect: () => run(fromActuals) });
  if (all)
    items.push({
      key: 'fromAll',
      label: L.hFromActualAll.replace('{n}', String(fromActuals!.next)),
      icon: icon(ArrowUpRight),
      onSelect: () => run(all),
    });
  if (!locked && back) items.push({ key: 'back', label: L.hStepBack.replace('{stage}', stageLabel(back, workflow.stages, L)), icon: icon(Undo2), onSelect: () => void stepBack(stage!, back) });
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
