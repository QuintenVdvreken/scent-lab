'use client';

import {
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  FlaskConical,
  LayoutGrid,
  QrCode,
  Sparkles,
  StickyNote,
} from 'lucide-react';
import {
  BATCH_MODULES,
  WORKFLOW_PRESETS,
  type BatchModule,
  type BoardStage,
  type Stage,
  type StageModules,
} from '@/lib/batches/calc';
import { Button, Input, cx } from '@/components/ui';

export const STAGE_LABEL_KEY: Record<Stage, string> = {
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
  batchReview: 'modBatchReview',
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

export function cloneStageModules(m: StageModules): StageModules {
  return {
    planned: [...m.planned],
    weighed: [...m.weighed],
    bottled: [...m.bottled],
    macerating: [...m.macerating],
    review: [...m.review],
    finished: [...m.finished],
  };
}

export default function WorkflowLayoutEditor({
  stages,
  modules,
  selectedStage,
  onStagesChange,
  onModulesChange,
  onSelectStage,
  L,
}: {
  stages: BoardStage[];
  modules: StageModules;
  selectedStage: Stage;
  onStagesChange: (next: BoardStage[]) => void;
  onModulesChange: (next: StageModules) => void;
  onSelectStage: (stage: Stage) => void;
  L: Record<string, string>;
}) {
  const visibleStages = stages.filter((s) => !s.hidden);
  const visibleCount = visibleStages.length;

  /* De pijlen staan uit aan het begin en het einde van de lijst: het doel ligt altijd binnen de lijst. */
  const moveStage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    const next = stages.slice();
    [next[index], next[target]] = [next[target], next[index]];
    onStagesChange(next);
  };

  /* De laatste zichtbare stap kan niet uit: dat vinkje staat dan uit. */
  const toggleStageVisible = (index: number, show: boolean) => {
    const next = stages.slice();
    next[index] = { ...next[index], hidden: !show };
    onStagesChange(next);
  };

  const renameStage = (index: number, label: string) => {
    const next = stages.slice();
    next[index] = { ...next[index], label };
    onStagesChange(next);
  };

  const toggleModule = (mod: BatchModule) => {
    const current = modules[selectedStage] ?? [];
    const exists = current.includes(mod);
    const nextList = exists ? current.filter((m) => m !== mod) : [...current, mod];
    onModulesChange({ ...modules, [selectedStage]: nextList });
  };

  /* De knoppen komen uit WORKFLOW_PRESETS zelf, dus de preset bestaat altijd. */
  const applyPreset = (id: 'standard' | 'fast' | 'pro') => {
    const preset = WORKFLOW_PRESETS.find((p) => p.id === id)!;
    onStagesChange(preset.stages.map((s) => ({ ...s })));
    onModulesChange(cloneStageModules(preset.modules));
  };

  const selectedMeta = stages.find((s) => s.key === selectedStage);
  const selectedName = selectedMeta?.label?.trim() || L[STAGE_LABEL_KEY[selectedStage]];
  const selectedModules = modules[selectedStage] ?? [];

  const hasWeigh = selectedModules.includes('weighTable');
  const hasComp = selectedModules.includes('composition');
  const hasScent = selectedModules.includes('scentProfile');
  const hasReview = selectedModules.includes('batchReview');
  const hasNotes = selectedModules.includes('batchNotes');
  const hasLots = selectedModules.includes('lotNumbers');
  const hasPack = selectedModules.includes('packagingQr');
  const hasEvals = selectedModules.includes('evaluations');
  const hasMainContent = hasWeigh || hasComp || hasScent || hasReview || hasNotes || hasLots;

  const activeVisIdx = Math.max(
    0,
    visibleStages.findIndex((s) => s.key === selectedStage),
  );

  return (
    <div className="space-y-5">
      {/* Snelkeuze presets */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-medium text-muted">
          <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
          {L.wfPresets}
        </div>
        <div className="flex flex-wrap gap-2">
          {WORKFLOW_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              size="sm"
              variant="secondary"
              onClick={() => applyPreset(preset.id)}
            >
              {L[PRESET_LABEL_KEY[preset.id]]}
            </Button>
          ))}
        </div>
      </div>

      {/* Stappen & Modules */}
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
                  onClick={() => onSelectStage(stage.key)}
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
                      onFocus={() => onSelectStage(stage.key)}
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
            <h3 className="m-0 text-[13px] font-semibold text-ink">{L.wfModulesTitle}</h3>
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

      {/* Live Mini Layout Preview */}
      <div className="rounded-card border border-line bg-fill/20 p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted">
            <Eye className="size-3.5 text-accent-ink" aria-hidden="true" />
            {L.wfPreviewTitle}
          </span>
          <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-accent-ink">
            {selectedName}
          </span>
        </div>

        <div className="card rounded-card p-3">
          {/* Mini Stepper */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-control border border-line/70 bg-fill/35 px-2.5 py-1.5">
            {visibleStages.map((step, idx) => {
              const isSelected = step.key === selectedStage;
              const isDone = idx < activeVisIdx;
              const labelText = step.label?.trim() || L[STAGE_LABEL_KEY[step.key]];
              return (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => onSelectStage(step.key)}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] transition-colors',
                    isSelected
                      ? 'bg-accent font-semibold text-on-accent'
                      : isDone
                        ? 'bg-success/15 font-medium text-success-ink'
                        : 'text-muted hover:bg-fill',
                  )}
                >
                  {isDone ? (
                    <Check className="size-2.5" aria-hidden="true" />
                  ) : (
                    <span className="font-mono">{idx + 1}</span>
                  )}
                  <span>{labelText}</span>
                </button>
              );
            })}
          </div>

          {/* Mini 2-column batch page wireframe */}
          <div className="grid items-start gap-2.5 sm:grid-cols-[minmax(0,1.55fr)_190px]">
            {/* Left main zone */}
            <div className="min-w-0 space-y-2">
              {!hasMainContent && (
                <div className="rounded-control border border-dashed border-line px-3 py-5 text-center text-[11px] text-muted">
                  {L.wfPreviewEmpty}
                </div>
              )}

              {hasReview && (
                <div className="rounded-control border border-line/80 bg-fill/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink">
                    <span>{L.revTitle}</span>
                    <span className="rounded bg-tint px-1.5 py-px text-[8px] font-semibold text-accent-ink">
                      {L.revVerdictAdjust}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {[L.revTooStrong, L.revBalanced].map((tag, i) => (
                      <div key={tag} className="flex items-center justify-between rounded bg-solid px-1.5 py-1">
                        <span className="h-1.5 w-16 rounded-full bg-fill" />
                        <span
                          className={cx(
                            'rounded px-1.5 py-px text-[8px] font-medium',
                            i === 0 ? 'bg-warn/15 text-warn-ink' : 'bg-success/15 text-success-ink',
                          )}
                        >
                          {tag}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasWeigh && (
                <div className="rounded-control border border-line/80 bg-fill/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink">
                    <span>{L.bWeighTitle}</span>
                    <span className="font-mono text-muted">2/4</span>
                  </div>
                  <div className="space-y-1">
                    {[0, 1, 2].map((r) => (
                      <div key={r} className="flex items-center gap-1.5 rounded bg-solid px-1.5 py-1">
                        <span className="h-1.5 w-16 rounded-full bg-fill" />
                        <span className="ml-auto h-3 w-8 rounded border border-line/70 bg-fill/40" />
                        {hasLots && (
                          <span className="rounded bg-tint px-1 py-px font-mono text-[8px] font-semibold text-accent-ink">
                            LOT
                          </span>
                        )}
                        <span
                          className={cx(
                            'size-3 rounded-sm border',
                            r < 2 ? 'border-accent bg-accent/20' : 'border-line',
                          )}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasComp && (
                <div className="rounded-control border border-line/80 bg-fill/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink">
                    <span className="inline-flex items-center gap-1">
                      <FlaskConical className="size-3 text-accent-ink" aria-hidden="true" />
                      {L.compTitle}
                    </span>
                    <span className="font-mono text-[9px] text-accent-ink">18%</span>
                  </div>
                  <div className="space-y-1.5">
                    {['w-4/5', 'w-3/5', 'w-2/5'].map((w, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="h-1.5 w-14 rounded-full bg-fill" />
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill">
                          <div className={cx('h-full rounded-full bg-accent/50', w)} />
                        </div>
                        {hasLots && (
                          <span className="rounded bg-fill px-1 font-mono text-[8px] text-muted">
                            LOT
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {hasScent && (
                <div className="rounded-control border border-line/80 bg-fill/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="size-3 text-accent-ink" aria-hidden="true" />
                      {L.pubPyramid}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="rounded bg-warn/12 px-1.5 py-1 text-[9px] font-medium text-warn-ink">
                      {L.fTop}
                    </div>
                    <div className="rounded bg-[#FF2D55]/12 px-1.5 py-1 text-[9px] font-medium text-[#B81D3D] dark:text-[#FF6482]">
                      {L.fHeart}
                    </div>
                    <div className="rounded bg-accent/12 px-1.5 py-1 text-[9px] font-medium text-accent-ink">
                      {L.fBase}
                    </div>
                  </div>
                </div>
              )}

              {hasNotes && (
                <div className="rounded-control border border-line/80 bg-fill/20 p-2">
                  <div className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold text-ink">
                    <StickyNote className="size-3 text-accent-ink" aria-hidden="true" />
                    {L.bNotes}
                  </div>
                  <div className="space-y-1 rounded border border-line/60 bg-solid p-1.5">
                    <div className="h-1.5 w-3/4 rounded-full bg-fill" />
                    <div className="h-1.5 w-1/2 rounded-full bg-fill" />
                  </div>
                </div>
              )}

              {hasLots && !hasWeigh && !hasComp && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-fill px-2.5 py-1 text-[10px] font-medium text-muted">
                  <LayoutGrid className="size-3 text-accent-ink" aria-hidden="true" />
                  {L.modLotNumbers}
                </div>
              )}
            </div>

            {/* Right sidebar zone */}
            <div className="space-y-2">
              <div className="rounded-control border border-line/80 bg-fill/25 p-2">
                <div className="mb-1.5 flex items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold text-ink">{L.wfPreviewAction}</span>
                  <span className="rounded-full bg-tint px-1.5 py-px text-[9px] font-semibold text-accent-ink">
                    {selectedName}
                  </span>
                </div>
                <div className="h-5 rounded bg-accent/85" />
              </div>

              {hasPack && (
                <div className="rounded-control border border-line/80 bg-fill/25 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-ink">
                    <span className="inline-flex items-center gap-1">
                      <QrCode className="size-3 text-accent-ink" aria-hidden="true" />
                      {L.labelTitle}
                    </span>
                    <span className="font-mono text-[9px] text-muted">1 × 30 ml</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded border border-line/60 bg-solid p-1.5">
                    <QrCode className="size-4 shrink-0 text-ink" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-fill" />
                      <div className="h-1.5 w-2/3 rounded-full bg-fill" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom full-width Evaluations strip */}
          {hasEvals && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-control border border-line/80 bg-fill/20 px-2.5 py-1.5">
              <span className="text-[10px] font-semibold text-ink">{L.evalTitle}</span>
              <div className="flex items-center gap-1">
                {['1u', '4u', '8u', '24u'].map((tp) => (
                  <span key={tp} className="rounded bg-solid px-1.5 py-0.5 font-mono text-[9px] text-muted">
                    {tp}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
