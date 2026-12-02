'use client';

import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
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
import { Button, Notice } from '@/components/ui';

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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return <>{node}</>;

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
      {createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wf-dialog-title"
        >
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
          <div className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-shell border border-line bg-solid shadow-lift">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div>
                <h2 id="wf-dialog-title" className="m-0 text-base font-semibold">
                  {L.wfTitle}
                </h2>
                <p className="m-0 mt-0.5 text-[12px] text-muted">{L.wfHelp}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
                aria-label="Close"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              {scope === 'batch' && (
                <Notice tone="ok" role="status">
                  {L.wfBatchScopeHelp}
                </Notice>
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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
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
            </div>
          </div>
        </div>,
        document.body,
      )}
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
