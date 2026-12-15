'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { saveBatchWorkflow } from '@/app/actions/prefs';
import { saveBatchWorkflowOverride } from '@/app/actions/batches';
import {
  STAGES,
  type BoardStage,
  type Stage,
  type StageModules,
} from '@/lib/batches/calc';
import { useToast } from '@/components/common/useToast';
import WorkflowLayoutEditor, { cloneStageModules } from '@/components/batches/WorkflowLayoutEditor';
import { Button, Drawer } from '@/components/ui';

export function BatchWorkflowDialog({
  open,
  onClose,
  initialStages,
  initialModules,
  activeStage,
  scope = 'account',
  batchId,
  hasOverride = false,
  L,
}: {
  open: boolean;
  onClose: () => void;
  initialStages: BoardStage[];
  initialModules: StageModules;
  activeStage?: Stage | null;
  scope?: 'account' | 'batch';
  batchId?: string;
  hasOverride?: boolean;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [pending, start] = useTransition();
  const [stages, setStages] = useState<BoardStage[]>(() => initialStages.map((s) => ({ ...s })));
  const [modules, setModules] = useState<StageModules>(() => cloneStageModules(initialModules));
  const [selectedStage, setSelectedStage] = useState<Stage>(() => activeStage ?? initialStages[0]?.key ?? 'planned');

  useEffect(() => {
    if (!open) return;
    setStages(initialStages.map((s) => ({ ...s })));
    setModules(cloneStageModules(initialModules));
    setSelectedStage(activeStage ?? initialStages[0]?.key ?? 'planned');
  }, [open, initialStages, initialModules, activeStage]);


  const save = () => {
    start(async () => {
      const payload = {
        stages: stages.map((s) => ({
          key: s.key,
          ...(s.label?.trim() ? { label: s.label.trim().slice(0, 24) } : {}),
          ...(s.hidden ? { hidden: true } : {}),
        })),
        modules: STAGES.reduce((acc, key) => {
          acc[key] = modules[key] ?? [];
          return acc;
        }, {} as StageModules),
      };

      const res =
        scope === 'batch' && batchId
          ? await saveBatchWorkflowOverride(batchId, payload)
          : await saveBatchWorkflow(payload);

      if (!res.ok) {
        flash(L.errSave);
        return;
      }
      flash(L.wfSaved);
      router.refresh();
      onClose();
    });
  };

  const resetBatchOverride = () => {
    if (scope !== 'batch' || !batchId) return;
    start(async () => {
      const res = await saveBatchWorkflowOverride(batchId, null);
      if (!res.ok) {
        flash(L.errSave);
        return;
      }
      flash(L.wfSaved);
      router.refresh();
      onClose();
    });
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={L.wfTitle}
        description={L.wfHelp}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div>
              {scope === 'batch' && hasOverride && (
                <Button variant="quiet" onClick={resetBatchOverride} disabled={pending}>
                  <RotateCcw className="size-4" aria-hidden="true" />
                  {L.wfResetToInherited}
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="quiet" onClick={onClose} disabled={pending}>
                {L.cancel}
              </Button>
              <Button variant="primary" onClick={save} aria-busy={pending}>
                <Check className="size-4" aria-hidden="true" />
                {L.save}
              </Button>
            </div>
          </div>
        }
      >
            <div className="space-y-4">
              {scope === 'batch' && (
                <p className="m-0 text-[12px] text-muted">{L.wfBatchScopeHelp}</p>
              )}

              <WorkflowLayoutEditor
                stages={stages}
                modules={modules}
                selectedStage={selectedStage}
                onStagesChange={setStages}
                onModulesChange={setModules}
                onSelectStage={setSelectedStage}
                L={L}
              />

            </div>
      </Drawer>
      {node}
    </>
  );
}

export function BatchWorkflowButton({
  stages,
  modules,
  activeStage,
  scope = 'account',
  batchId,
  hasOverride = false,
  L,
}: {
  stages: BoardStage[];
  modules: StageModules;
  activeStage?: Stage | null;
  scope?: 'account' | 'batch';
  batchId?: string;
  hasOverride?: boolean;
  L: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        {L.wfCustomize}
      </Button>
      <BatchWorkflowDialog
        open={open}
        onClose={() => setOpen(false)}
        initialStages={stages}
        initialModules={modules}
        activeStage={activeStage}
        scope={scope}
        batchId={batchId}
        hasOverride={hasOverride}
        L={L}
      />
    </>
  );
}
