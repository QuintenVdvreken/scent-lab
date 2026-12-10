'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { saveSettings, updatePassword, importLegacy, deleteAccount } from '@/app/actions/prefs';
import type { FormState } from '@/app/actions/auth';
import { DEFAULT_BOARD, parseBoard, type BoardStage, type Stage } from '@/lib/batches/calc';
import { LEVELS, LEVEL_LABEL } from '@/lib/experience';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { readPreferredAiModel } from '@/lib/ai/providers';
import AiModelPicker from '@/components/ai/AiModelPicker';
import { Notice, cx, describedBy, ButtonLink, Input, Button, Card, Field, Select, Textarea } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

type L = Record<string, string>;

const STAGE_LABEL: Record<Stage, string> = {
  planned: 'bsPlanned',
  weighed: 'bsWeighed',
  bottled: 'bsBottled',
  macerating: 'bsMacerating',
  review: 'bsReview',
  finished: 'bsFinished',
};

const CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'];

export interface ProfileData {
  display_name: string | null;
  locale: string;
  theme: string;
  weigh_mode: string;
  currency: string;
  ifra_category: string;
  solvent: string;
  drops_per_ml: number;
  ml_per_spray: number;
  low_stock_g: number;
  batch_format: string;
  ai_enabled: boolean;
  ai_voice: boolean;
  layout?: Record<string, unknown> | null;
}

function Feedback({ state }: { state: FormState }) {
  const lastInfo = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (state.info && state.info !== lastInfo.current) {
      lastInfo.current = state.info;
      pushToast({ message: state.info, tone: 'ok' });
    }
  }, [state.info]);

  if (!state.error) return null;
  return (
    <Notice tone="bad" role="alert">
      {state.error}
    </Notice>
  );
}

function formCard(className?: string) {
  return cx('mb-4 rounded-card border border-line bg-surface p-5 backdrop-blur-xl', className);
}

const checkboxLabel = 'mb-2 flex items-center gap-3';

export function SettingsForm({
  L,
  p,
  preview,
  level,
  calendarUrl,
}: {
  L: L;
  p: ProfileData;
  preview: string;
  level: string;
  calendarUrl: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveSettings, {});
  const [dirty, setDirty] = useState(false);
  const [format, setFormat] = useState(p.batch_format);
  const [formatError, setFormatError] = useState('');
  const [board, setBoard] = useState<BoardStage[]>(() => parseBoard(p.layout));

  useUnsavedChanges(dirty);
  useEffect(() => {
    if (state.info) setDirty(false);
  }, [state.info]);

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= board.length) return;
    const next = board.slice();
    [next[index], next[target]] = [next[target], next[index]];
    setBoard(next);
    setDirty(true);
  };

  const updateStage = (index: number, patch: Partial<BoardStage>) => {
    const next = board.slice();
    next[index] = { ...next[index], ...patch };
    setBoard(next);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    if (/\{(NN|NNN)\}/.test(format)) return;
    event.preventDefault();
    setFormatError(L.errBatch);
    document.getElementById('batch_format')?.focus();
  };

  return (
    <form action={action} onChange={() => setDirty(true)} onSubmit={submit} noValidate>
      <Feedback state={state} />

      <Card title={L.sProfile}>
        <div className="grid gap-x-4 md:grid-cols-2">
          <Field label={L.sName} htmlFor="display_name">
            <Input id="display_name" name="display_name" type="text" defaultValue={p.display_name ?? ''} maxLength={80} />
          </Field>
          <Field label={L.sLang} htmlFor="locale">
            <Select id="locale" name="locale" defaultValue={p.locale}>
              <option value="nl">Nederlands</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={L.sTheme} htmlFor="theme">
            <Select id="theme" name="theme" defaultValue={p.theme}>
              <option value="system">{L.themeSystem}</option>
              <option value="light">{L.themeLight}</option>
              <option value="dark">{L.themeDark}</option>
            </Select>
          </Field>
          <Field label={L.sLevel} htmlFor="experience" help={L.sLevelHelp}>
            <Select id="experience" name="experience" defaultValue={level}>
              {!level && <option value="">{L.sLevelNone}</option>}
              {LEVELS.map((item) => (
                <option key={item} value={item}>
                  {L[LEVEL_LABEL[item]]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card title={L.sWeigh}>
        <div className="grid gap-x-4 md:grid-cols-2">
          <Field label={L.sWeigh} htmlFor="weigh_mode">
            <Select id="weigh_mode" name="weigh_mode" defaultValue={p.weigh_mode}>
              <option value="g3">{L.weighG3}</option>
              <option value="g2">{L.weighG2}</option>
              <option value="drops">{L.weighDrops}</option>
            </Select>
          </Field>
          <Field label={L.sDrops} htmlFor="drops_per_ml">
            <Input id="drops_per_ml" name="drops_per_ml" type="number" step="0.5" defaultValue={p.drops_per_ml} />
          </Field>
          <Field label={L.sSpray} htmlFor="ml_per_spray">
            <Input id="ml_per_spray" name="ml_per_spray" type="number" step="0.01" defaultValue={p.ml_per_spray} />
          </Field>
          <Field label={L.sIfra} htmlFor="ifra_category" help={L.sIfraHelp}>
            <Select id="ifra_category" name="ifra_category" defaultValue={p.ifra_category}>
              {CATS.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </Select>
          </Field>
          <Field label={L.sSolvent} htmlFor="solvent">
            <Input id="solvent" name="solvent" type="text" defaultValue={p.solvent} />
          </Field>
          <Field label={L.sCurrency} htmlFor="currency">
            <Input id="currency" name="currency" type="text" maxLength={3} defaultValue={p.currency} />
          </Field>
        </div>
      </Card>

      <Card title={L.stockTitle}>
        <div className="grid gap-x-4 md:grid-cols-2">
          <Field label={L.sLowStock} htmlFor="low_stock_g" help={L.sLowStockHelp}>
            <Input id="low_stock_g" name="low_stock_g" type="number" min={0} step="0.5" defaultValue={p.low_stock_g ?? 5} />
          </Field>
        </div>
      </Card>

      <Card title={L.sBatchFmt}>
        <Field
          label={<span className="sr-only">{L.sBatchFmt}</span>}
          htmlFor="batch_format"
          help={L.sBatchHelp}
          error={formatError}
        >
          <Input
            id="batch_format"
            name="batch_format"
            type="text"
            value={format}
            aria-invalid={Boolean(formatError)}
            aria-describedby={describedBy('batch_format', L.sBatchHelp, formatError)}
            onChange={(event) => {
              setFormat(event.target.value);
              if (formatError && /\{(NN|NNN)\}/.test(event.target.value)) setFormatError('');
            }}
            onBlur={() => setFormatError(/\{(NN|NNN)\}/.test(format) ? '' : L.errBatch)}
          />
        </Field>
        <p>
          {L.sBatchPreview}: <span className="rounded-md bg-fill px-1.5 py-0.5 font-mono text-[13px]">{preview}</span>
        </p>
      </Card>

      <Card title={L.sAi}>
        <label className={checkboxLabel}>
          <input id="ai_enabled" name="ai_enabled" type="checkbox" defaultChecked={p.ai_enabled} className="size-[18px] accent-[var(--blue)]" />
          <span>{L.sAiOn}</span>
        </label>
        <label className={checkboxLabel}>
          <input id="ai_voice" name="ai_voice" type="checkbox" defaultChecked={p.ai_voice} className="size-[18px] accent-[var(--blue)]" />
          <span>{L.sAiVoice}</span>
        </label>
        <div className="mt-3 max-w-md border-t border-line pt-3">
          <Field
            label={p.locale === 'nl' ? 'Voorkeursmodel voor AI' : 'Preferred AI model'}
            htmlFor="ai_model"
            help={
              p.locale === 'nl'
                ? 'Bij Auto kiest JARVIS het beste beschikbare model en schakelt automatisch door bij limieten (Gemini, Groq, OpenRouter, OpenAI, Anthropic).'
                : 'Auto uses the best configured model and automatically fails over on limits (Gemini, Groq, OpenRouter, OpenAI, Anthropic).'
            }
            className="mb-0"
          >
            <AiModelPicker
              id="ai_model"
              name="ai_model"
              nl={p.locale === 'nl'}
              value={readPreferredAiModel(p.layout)}
            />
          </Field>
        </div>
      </Card>

      <Card title={L.sBoard}>
        <p className="mt-0 text-[12px] text-muted">{L.sBoardHelp}</p>
        <div className="my-3 flex flex-col gap-2">
          {board.map((stage, index) => (
            <div
              key={stage.key}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2.5 rounded-card bg-fill px-2.5 py-2 max-sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <input type="hidden" name={`board_${index}_key`} value={stage.key} />
              <Field label={L[STAGE_LABEL[stage.key]]} htmlFor={`board_${index}_label`} className="mb-0 min-w-0">
                <Input
                  id={`board_${index}_label`}
                  name={`board_${index}_label`}
                  type="text"
                  value={stage.label ?? ''}
                  placeholder={L[STAGE_LABEL[stage.key]]}
                  maxLength={24}
                  onChange={(event) => {
                    updateStage(index, { label: event.target.value });
                    setDirty(true);
                  }}
                />
              </Field>
              <label className={cx(checkboxLabel, 'mb-0')}>
                <input
                  type="checkbox"
                  name={`board_${index}_show`}
                  checked={!stage.hidden}
                  onChange={(event) => {
                    updateStage(index, { hidden: !event.target.checked });
                    setDirty(true);
                  }}
                  className="size-[18px] accent-[var(--blue)]"
                />
                {L.sBoardShow}
              </label>
              <div className="flex gap-1 max-sm:col-span-full max-sm:justify-end">
                <Button size="sm" disabled={index === 0} onClick={() => moveStage(index, -1)} aria-label={`${L.sBoardUp}: ${L[STAGE_LABEL[stage.key]]}`}>
                  ↑
                </Button>
                <Button
                  size="sm"
                  disabled={index === board.length - 1}
                  onClick={() => moveStage(index, 1)}
                  aria-label={`${L.sBoardDown}: ${L[STAGE_LABEL[stage.key]]}`}
                >
                  ↓
                </Button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              setBoard(DEFAULT_BOARD.map((stage) => ({ ...stage })));
              setDirty(true);
            }}
          >
            {L.sBoardReset}
          </Button>
        </div>
      </Card>

      <Card title={L.sModules}>
        <label className={checkboxLabel}>
          <input id="mixlab" name="mixlab" type="checkbox" defaultChecked={p.layout?.mixlab === true} className="size-[18px] accent-[var(--blue)]" />
          <span>{L.sMixlab}</span>
        </label>
      </Card>

      <Card title={L.sCalendar}>
        <p className="text-muted">{L.sCalendarHelp}</p>
        <p className="rounded-md bg-fill px-1.5 py-0.5 font-mono text-[13px] break-all">{calendarUrl}</p>
      </Card>

      <Button type="submit" variant="primary" className="mb-4" aria-busy={pending}>
        {pending ? L.loading : L.save}
      </Button>
    </form>
  );
}

export function PasswordForm({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updatePassword, {});
  return (
    <form action={action} className={formCard()}>
      <h2 className="mb-4">{L.sPassword}</h2>
      <Feedback state={state} />
      <Field label={L.sNewPassword} htmlFor="pw">
        <Input id="pw" name="password" type="password" minLength={8} autoComplete="new-password" required />
      </Field>
      <Button type="submit" disabled={pending}>
        {L.save}
      </Button>
    </form>
  );
}

export function ImportForm({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(importLegacy, {});
  return (
    <form action={action} className={formCard()}>
      <h2 className="mb-2">{L.sImport}</h2>
      <p className="text-muted">{L.sImportHelp}</p>
      <Feedback state={state} />
      <Field label={<span className="sr-only">{L.sImport}</span>} htmlFor="json">
        <Textarea id="json" name="json" spellCheck={false} />
      </Field>
      <Button type="submit" disabled={pending}>
        {L.importBtn}
      </Button>
    </form>
  );
}

export function DeleteForm({ L }: { L: L }) {
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccount, {});
  return (
    <form action={action} className={formCard()}>
      <h2 className="mb-2">{L.sExport}</h2>
      <p className="mb-2">
        <ButtonLink href="/api/export" size="sm">
          {L.exportBtn}
        </ButtonLink>
      </p>
      <h2 className="mt-7 mb-2">{L.sDelete}</h2>
      <p className="text-muted">{L.sDeleteHelp}</p>
      <Feedback state={state} />
      <Field label={<span className="sr-only">{L.sDelete}</span>} htmlFor="confirm">
        <Input id="confirm" name="confirm" type="text" autoComplete="off" />
      </Field>
      <Button type="submit" variant="danger" disabled={pending}>
        {L.deleteBtn}
      </Button>
    </form>
  );
}
