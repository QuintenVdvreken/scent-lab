'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, FlaskConical, SlidersHorizontal, Tag } from 'lucide-react';
import { saveIdeaSettings } from '@/app/actions/formulas';
import {
  STAGES,
  type BoardStage,
  type IdeaConfig,
  type Stage,
  type StageModules,
} from '@/lib/batches/calc';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import WorkflowLayoutEditor, {
  STAGE_LABEL_KEY,
  cloneStageModules,
} from '@/components/batches/WorkflowLayoutEditor';
import { Button, Card, Field, Input, Notice, Pill, Select, chipClass } from '@/components/ui';

const TARGET_CHIPS = ['10', '30', '50', '100'] as const;
const CONC_CHIPS = ['10', '15', '20', '25'] as const;
const MAT_CHIPS = ['14', '28', '42', '60'] as const;
const BOTTLE_CHIPS = ['10', '30', '50'] as const;
const TOL_CHIPS = ['0.5', '1', '2'] as const;

export default function IdeaSettingsPanel({
  formula,
  initialConfig,
  accountStages,
  accountModules,
  L,
}: {
  formula: { id: string; code: string; name: string; status: string };
  initialConfig: IdeaConfig;
  accountStages: BoardStage[];
  accountModules: StageModules;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [pending, start] = useTransition();

  const [name, setName] = useState(formula.name);
  const [code, setCode] = useState(formula.code);
  const [status, setStatus] = useState(formula.status);

  const [defaultTargetG, setDefaultTargetG] = useState(() =>
    initialConfig.prefs.defaultTargetG != null ? String(initialConfig.prefs.defaultTargetG) : '',
  );
  const [targetConc, setTargetConc] = useState(() =>
    initialConfig.prefs.targetConcentratePct != null ? String(initialConfig.prefs.targetConcentratePct) : '',
  );
  const [defaultMatDays, setDefaultMatDays] = useState(() =>
    initialConfig.prefs.defaultMaturationDays != null ? String(initialConfig.prefs.defaultMaturationDays) : '',
  );
  const [defaultBottleMl, setDefaultBottleMl] = useState(() =>
    initialConfig.prefs.defaultBottleMl != null ? String(initialConfig.prefs.defaultBottleMl) : '',
  );
  const [tolerancePct, setTolerancePct] = useState(() =>
    initialConfig.prefs.tolerancePct != null ? String(initialConfig.prefs.tolerancePct) : '1',
  );

  const [inheritWorkflow, setInheritWorkflow] = useState(initialConfig.inheritWorkflow);
  const [stages, setStages] = useState<BoardStage[]>(() =>
    (initialConfig.stages ?? accountStages).map((s) => ({ ...s })),
  );
  const [modules, setModules] = useState<StageModules>(() =>
    cloneStageModules(initialConfig.modules ?? accountModules),
  );
  const [selectedStage, setSelectedStage] = useState<Stage>('planned');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const nextErrors: Record<string, string> = {};
    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanName) nextErrors.name = L.errFName;
    if (!/^[A-Z0-9]{2,8}$/.test(cleanCode)) nextErrors.code = L.errFCode;

    const parseOpt = (raw: string, key: string, min: number, max: number) => {
      const t = raw.trim();
      if (!t) return null;
      const v = num(t);
      if (v == null || v < min || v > max) {
        nextErrors[key] = L.errMatNum;
        return null;
      }
      return v;
    };

    const g = parseOpt(defaultTargetG, 'defaultTargetG', 0.5, 1_000_000);
    const conc = parseOpt(targetConc, 'targetConc', 0.5, 100);
    const matRaw = parseOpt(defaultMatDays, 'defaultMatDays', 1, 365);
    const bottle = parseOpt(defaultBottleMl, 'defaultBottleMl', 0.5, 10_000);
    const tol = parseOpt(tolerancePct, 'tolerancePct', 0.1, 25);

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    start(async () => {
      const res = await saveIdeaSettings(formula.id, {
        name: cleanName,
        code: cleanCode,
        status: status as 'draft' | 'testing' | 'approved' | 'archived',
        inheritWorkflow,
        stages: stages.map((s) => ({
          key: s.key,
          ...(s.label?.trim() ? { label: s.label.trim().slice(0, 24) } : {}),
          ...(s.hidden ? { hidden: true } : {}),
        })),
        modules: STAGES.reduce((acc, key) => {
          acc[key] = modules[key] ?? [];
          return acc;
        }, {} as StageModules),
        prefs: {
          defaultTargetG: g,
          targetConcentratePct: conc,
          defaultMaturationDays: matRaw == null ? null : Math.round(matRaw),
          defaultBottleMl: bottle,
          tolerancePct: tol,
        },
      });

      if (!res.ok) {
        if (res.reason === 'code_taken') {
          setErrors({ code: L.ideaCodeTaken });
          return;
        }
        flash(L.errSave);
        return;
      }

      flash(L.ideaSettingsSaved);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-lg font-semibold">{L.ideaSettingsTitle}</h2>
          <p className="m-0 mt-0.5 text-[13px] text-muted">{L.ideaSettingsHelp}</p>
        </div>
        <Button variant="primary" onClick={save} aria-busy={pending}>
          <Check className="size-4" aria-hidden="true" />
          {L.save}
        </Button>
      </div>

      {/* Kaart 1: Naam, code & status */}
      <Card
        title={
          <span className="inline-flex items-center gap-2 text-[15px] font-semibold">
            <Tag className="size-4 text-accent-ink" aria-hidden="true" />
            {L.ideaIdentityTitle}
          </span>
        }
      >
        <div className="grid gap-x-4 md:grid-cols-3">
          <Field label={L.ideaNameLabel} htmlFor="idea-name" error={errors.name} className="mb-0">
            <Input
              id="idea-name"
              type="text"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>

          <Field label={L.ideaCodeLabel} htmlFor="idea-code" error={errors.code} className="mb-0">
            <Input
              id="idea-code"
              type="text"
              value={code}
              maxLength={8}
              className="font-mono uppercase"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </Field>

          <Field label={L.ideaStatusLabel} htmlFor="idea-status" className="mb-0">
            <Select id="idea-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="draft">{L.stDraft}</option>
              <option value="testing">{L.stTesting}</option>
              <option value="approved">{L.stApproved}</option>
              <option value="archived">{L.stArchived}</option>
            </Select>
          </Field>
        </div>
      </Card>

      {/* Kaart 2: Standaardwaarden voor lab & nieuwe batches */}
      <Card
        title={
          <span className="inline-flex items-center gap-2 text-[15px] font-semibold">
            <FlaskConical className="size-4 text-accent-ink" aria-hidden="true" />
            {L.ideaDefaultsTitle}
          </span>
        }
      >
        <p className="mt-0 mb-4 text-[12px] text-muted">{L.ideaDefaultsHelp}</p>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Field label={L.ideaDefaultTargetG} htmlFor="def-target" error={errors.defaultTargetG} className="mb-0">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {TARGET_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDefaultTargetG(defaultTargetG === c ? '' : c)}
                  aria-pressed={defaultTargetG === c}
                  className={chipClass(defaultTargetG === c)}
                >
                  {c}g
                </button>
              ))}
            </div>
            <Input
              id="def-target"
              type="text"
              inputMode="decimal"
              placeholder="30"
              value={defaultTargetG}
              onChange={(e) => setDefaultTargetG(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>

          <Field label={L.ideaTargetConc} htmlFor="def-conc" error={errors.targetConc} className="mb-0">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {CONC_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setTargetConc(targetConc === c ? '' : c)}
                  aria-pressed={targetConc === c}
                  className={chipClass(targetConc === c)}
                >
                  {c}%
                </button>
              ))}
            </div>
            <Input
              id="def-conc"
              type="text"
              inputMode="decimal"
              placeholder="15"
              value={targetConc}
              onChange={(e) => setTargetConc(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>

          <Field label={L.ideaDefaultMatDays} htmlFor="def-mat" error={errors.defaultMatDays} className="mb-0">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {MAT_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDefaultMatDays(defaultMatDays === c ? '' : c)}
                  aria-pressed={defaultMatDays === c}
                  className={chipClass(defaultMatDays === c)}
                >
                  {c}d
                </button>
              ))}
            </div>
            <Input
              id="def-mat"
              type="text"
              inputMode="numeric"
              placeholder="28"
              value={defaultMatDays}
              onChange={(e) => setDefaultMatDays(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>

          <Field label={L.ideaDefaultBottleMl} htmlFor="def-bottle" error={errors.defaultBottleMl} className="mb-0">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {BOTTLE_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDefaultBottleMl(defaultBottleMl === c ? '' : c)}
                  aria-pressed={defaultBottleMl === c}
                  className={chipClass(defaultBottleMl === c)}
                >
                  {c} ml
                </button>
              ))}
            </div>
            <Input
              id="def-bottle"
              type="text"
              inputMode="decimal"
              placeholder="30"
              value={defaultBottleMl}
              onChange={(e) => setDefaultBottleMl(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>

          <Field label={L.ideaTolerancePct} htmlFor="def-tol" error={errors.tolerancePct} className="mb-0">
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {TOL_CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setTolerancePct(c)}
                  aria-pressed={tolerancePct === c}
                  className={chipClass(tolerancePct === c)}
                >
                  ±{c}%
                </button>
              ))}
            </div>
            <Input
              id="def-tol"
              type="text"
              inputMode="decimal"
              placeholder="1"
              value={tolerancePct}
              onChange={(e) => setTolerancePct(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
        </div>
      </Card>

      {/* Kaart 3: Batchproces & pagina-indeling voor dit idee */}
      <Card
        title={
          <span className="inline-flex items-center gap-2 text-[15px] font-semibold">
            <SlidersHorizontal className="size-4 text-accent-ink" aria-hidden="true" />
            {L.ideaWorkflowTitle}
          </span>
        }
      >
        <p className="mt-0 mb-3 text-[12px] text-muted">{L.ideaWorkflowHelp}</p>

        <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-control border border-line bg-fill/35 px-3.5 py-3">
          <input
            type="checkbox"
            checked={inheritWorkflow}
            onChange={(e) => setInheritWorkflow(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--blue)]"
          />
          <span>
            <span className="block text-[13px] font-semibold text-ink">{L.ideaInheritAccount}</span>
            <small className="block text-[12px] text-muted">{L.ideaInheritHint}</small>
          </span>
        </label>

        {inheritWorkflow ? (
          <Notice tone="ok" role="status">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px]">{L.boardInherited}</span>
              <div className="flex flex-wrap gap-1.5">
                {accountStages
                  .filter((s) => !s.hidden)
                  .map((s) => (
                    <Pill key={s.key}>{s.label?.trim() || L[STAGE_LABEL_KEY[s.key]]}</Pill>
                  ))}
              </div>
            </div>
          </Notice>
        ) : (
          <WorkflowLayoutEditor
            stages={stages}
            modules={modules}
            selectedStage={selectedStage}
            onStagesChange={setStages}
            onModulesChange={setModules}
            onSelectStage={setSelectedStage}
            L={L}
          />
        )}
      </Card>

      <div className="flex justify-end">
        <Button variant="primary" onClick={save} aria-busy={pending}>
          <Check className="size-4" aria-hidden="true" />
          {L.save}
        </Button>
      </div>

      {node}
    </div>
  );
}
