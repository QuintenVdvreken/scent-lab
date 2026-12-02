'use client';

import { useEffect, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Check, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { saveBatchWorkflow } from '@/app/actions/prefs';
import {
  BATCH_MODULES,
  STAGES,
  WORKFLOW_PRESETS,
  type BatchModule,
  type BoardStage,
  type Stage,
  type StageModules,
} from '@/lib/batches/calc';
import { useToast } from '@/components/common/useToast';
import { Button, Input, cx } from '@/components/ui';

const STAGE_LABEL_KEY: Record<Stage, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

const MODULE_LABEL_KEY: Record<BatchModule, string> = {
  weighTable: 'modWeighTable',
  composition: 'modComposition',
  scentProfile: 'modScentProfile',
  batchNotes: 'modBatchNotes',
  lotNumbers: 'modLotNumbers',
  packagingQr: 'modPackagingQr',
  evaluations: 'modEvaluations',
};

const PRESET_LABEL_KEY: Record<'standard' | 'fast' | 'pro', string> = {
  standard: 'wfPresetStandard',
  fast: 'wfPresetFast',
  pro: 'wfPresetPro',
};

function cloneModules(m: StageModules): StageModules {
  return {
    planned: [...m.planned],
    weighed: [...m.weighed],
    bottled: [...m.bottled],
    macerating: [...m.macerating],
    review: [...m.review],
    finished: [...m.finished],
  };
}

export function BatchWorkflowDialog({
  open,
  onClose,
  initialStages,
  initialModules,
  activeStage,
  L,
}: {
  open: boolean;
  onClose: () => void;
  initialStages: BoardStage[];
  initialModules: StageModules;
  activeStage?: Stage | null;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [pending, start] = useTransition();
  const [stages, setStages] = useState<BoardStage[]>(() => initialStages.map((s) => ({ ...s })));
  const [modules, setModules] = useState<StageModules>(() => cloneModules(initialModules));
  const [selectedStage, setSelectedStage] = useState<Stage>(() => activeStage ?? initialStages[0]?.key ?? 'planned');

  useEffect(() => {
    if (!open) return;
    setStages(initialStages.map((s) => ({ ...s })));
    setModules(cloneModules(initialModules));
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

  const visibleCount = stages.filter((s) => !s.hidden).length;

  const moveStage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= stages.length) return;
    setStages((prev) => {
      const next = prev.slice();
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const toggleStageVisible = (index: number, show: boolean) => {
    setStages((prev) => {
      if (!show && visibleCount <= 1) return prev;
      const next = prev.slice();
      next[index] = { ...next[index], hidden: !show };
      return next;
    });
  };

  const renameStage = (index: number, label: string) => {
    setStages((prev) => {
      const next = prev.slice();
      next[index] = { ...next[index], label };
      return next;
    });
  };

  const toggleModule = (mod: BatchModule) => {
    setModules((prev) => {
      const current = prev[selectedStage] ?? [];
      const exists = current.includes(mod);
      const nextList = exists ? current.filter((m) => m !== mod) : [...current, mod];
      return { ...prev, [selectedStage]: nextList };
    });
  };

  const applyPreset = (id: 'standard' | 'fast' | 'pro') => {
    const preset = WORKFLOW_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setStages(preset.stages.map((s) => ({ ...s })));
    setModules(cloneModules(preset.modules));
  };

  const save = () => {
    start(async () => {
      const res = await saveBatchWorkflow({
        stages: stages.map((s) => ({
          key: s.key,
          ...(s.label?.trim() ? { label: s.label.trim().slice(0, 24) } : {}),
          ...(s.hidden ? { hidden: true } : {}),
        })),
        modules: STAGES.reduce((acc, key) => {
          acc[key] = modules[key] ?? [];
          return acc;
        }, {} as StageModules),
      });
      if (!res.ok) {
        flash(L.errSave);
        return;
      }
      flash(L.wfSaved);
      router.refresh();
      onClose();
    });
  };

  const selectedMeta = stages.find((s) => s.key === selectedStage);
  const selectedName = selectedMeta?.label?.trim() || L[STAGE_LABEL_KEY[selectedStage]];
  const selectedModules = modules[selectedStage] ?? [];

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
          <div className="relative z-10 max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-shell border border-line bg-solid shadow-lift">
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

            <div className="space-y-5 p-5">
              {/* Snelkeuze presets */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[.08em] text-muted">
                  <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
                  {L.wfPresets}
                </div>
                <div className="flex flex-wrap gap-2">
                  {WORKFLOW_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      size="sm"
                      variant="outline"
                      onClick={() => applyPreset(preset.id)}
                    >
                      {L[PRESET_LABEL_KEY[preset.id]]}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {/* Linkerkolom: stappen, volgorde, eigen naam */}
                <div>
                  <h3 className="mb-2 text-[13px] font-semibold text-ink">{L.wfStepsTitle}</h3>
                  <div className="space-y-2">
                    {stages.map((stage, index) => {
                      const active = stage.key === selectedStage;
                      const defaultName = L[STAGE_LABEL_KEY[stage.key]];
                      return (
                        <div
                          key={stage.key}
                          onClick={() => setSelectedStage(stage.key)}
                          className={cx(
                            'cursor-pointer rounded-card border p-2.5 transition-colors',
                            active ? 'border-accent bg-tint/45' : 'border-line bg-fill/25 hover:bg-fill/45',
                            stage.hidden && 'opacity-65',
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={!stage.hidden}
                              disabled={!stage.hidden && visibleCount <= 1}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => toggleStageVisible(index, e.target.checked)}
                              aria-label={`${L.sBoardShow}: ${defaultName}`}
                              className="size-4 shrink-0 accent-[var(--blue)]"
                            />
                            <Input
                              type="text"
                              value={stage.label ?? ''}
                              placeholder={defaultName}
                              maxLength={24}
                              onClick={(e) => e.stopPropagation()}
                              onFocus={() => setSelectedStage(stage.key)}
                              onChange={(e) => renameStage(index, e.target.value)}
                              className="!h-8 min-w-0 flex-1 bg-solid/80 text-[13px]"
                            />
                            <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={index === 0}
                                onClick={() => moveStage(index, -1)}
                                aria-label={`${L.sBoardUp}: ${defaultName}`}
                                className="!h-7 !px-1.5"
                              >
                                <ArrowUp className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={index === stages.length - 1}
                                onClick={() => moveStage(index, 1)}
                                aria-label={`${L.sBoardDown}: ${defaultName}`}
                                className="!h-7 !px-1.5"
                              >
                                <ArrowDown className="size-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Rechterkolom: modules per geselecteerde stap */}
                <div className="rounded-card border border-line bg-fill/25 p-4">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h3 className="m-0 text-[13px] font-semibold text-ink">
                      {L.wfModulesTitle}
                    </h3>
                    <span className="rounded-full bg-tint px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink">
                      {selectedName}
                    </span>
                  </div>
                  <p className="m-0 mb-3 text-[12px] text-muted">{L.wfModulesHelp}</p>

                  <div className="space-y-2">
                    {BATCH_MODULES.map((mod) => {
                      const on = selectedModules.includes(mod);
                      return (
                        <label
                          key={mod}
                          className={cx(
                            'flex cursor-pointer items-center justify-between gap-3 rounded-control border px-3 py-2 text-[13px] transition-colors',
                            on ? 'border-accent/50 bg-solid text-ink' : 'border-line/70 bg-solid/50 text-muted hover:bg-solid',
                          )}
                        >
                          <span className="font-medium">{L[MODULE_LABEL_KEY[mod]]}</span>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => toggleModule(mod)}
                            className="size-4 shrink-0 accent-[var(--blue)]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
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
  L,
}: {
  stages: BoardStage[];
  modules: StageModules;
  activeStage?: Stage | null;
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
        L={L}
      />
    </>
  );
}
