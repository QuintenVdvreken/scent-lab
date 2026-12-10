'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import type { MaterialRow } from '@/lib/types/materials';
import { scaleFormula, diffItems, type FormulaLine } from '@/lib/formulas/calc';
import { ifraMatrix, type IfraLine } from '@/lib/ifra/check';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import type { AllergenRef } from '@/lib/formulas/allergens';
import { IFRA_CATS, num } from '@/lib/materials';
import { COLORS } from '@/lib/types';
import { saveVersion, newVersion, setFormulaStatus } from '@/app/actions/formulas';
import { createBatch } from '@/app/actions/batches';
import { useToast } from '@/components/common/useToast';
import MaterialPicker from '@/components/materials/MaterialPicker';
import IfraLoadButton from '@/components/materials/IfraLoadButton';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import {
  Button,
  ButtonLink,
  Empty,
  ErrorSummary,
  Field,
  Input,
  PageHeader,
  Pill,
  Segmented,
  Select,
  Textarea,
  chipClass,
  cx,
  listCard,
  table,
  td,
  th,
} from '@/components/ui';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
}

const HIDE_SM = 'max-sm:hidden';
const panel = 'mb-4 rounded-card border border-line bg-surface p-5 backdrop-blur-xl';
const panelTight = 'mb-4 rounded-card border border-line bg-surface p-4 backdrop-blur-xl';

/** Klein lijntje met de intensiteit per tijdstip, zodat je versies in één oogopslag vergelijkt. */
function Spark({ pts }: { pts: { t: number; i: number }[] }) {
  const maxT = Math.max(24, ...pts.map((point) => point.t));
  const x = (time: number) => 4 + (time / maxT) * 72;
  const y = (intensity: number) => 20 - (intensity / 5) * 16;
  return (
    <svg viewBox="0 0 80 24" width="80" height="24" aria-hidden="true" className="mt-1 block">
      <polyline
        points={pts.map((point) => `${x(point.t)},${y(point.i)}`).join(' ')}
        className="fill-none stroke-accent [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6]"
      />
      {pts.map((point, index) => (
        <circle key={index} cx={x(point.t)} cy={y(point.i)} r="1.7" className="fill-accent" />
      ))}
    </svg>
  );
}

function Meter({ label, value, max = 5, color, suffix }: { label: string; value: number; max?: number; color?: string; suffix?: string }) {
  return (
    <div className="my-2 grid grid-cols-[96px_minmax(90px,1fr)] items-center gap-3 text-[13px] xl:grid-cols-[96px_minmax(90px,150px)_3.4ch]">
      <span className="truncate">{label}</span>
      <i className="relative block h-1.5 overflow-hidden rounded-[3px] bg-fill">
        <b
          className="absolute inset-y-0 left-0 rounded-[3px] bg-[linear-gradient(90deg,var(--blue),#5E5CE6)]"
          style={{ width: `${Math.min(100, (value / max) * 100)}%`, background: color }}
        />
      </i>
      {suffix != null && <em className="text-right text-[12px] font-normal text-muted not-italic">{suffix}</em>}
    </div>
  );
}

const BADGE = {
  ok: { icon: '✓', tone: 'ok' as const },
  warn: { icon: '!', tone: 'warn' as const },
  over: { icon: '✕', tone: 'bad' as const },
  unknown: { icon: '?', tone: 'neutral' as const },
  none: { icon: '–', tone: 'neutral' as const },
};

const STATUS_INK: Record<string, string> = {
  over: 'text-danger',
  warn: 'text-[#B25E00]',
  unknown: 'text-muted',
  none: 'text-muted',
  ok: 'text-ink',
};

export interface EditorProps {
  formula: { id: string; code: string; name: string; status: string };
  versions: { id: string; version: number }[];
  version: { id: string; version: number; notes: string | null; ifra_category: string };
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[];
  materials: MaterialRow[];
  refs: AllergenRef[];
  stock: Record<string, number>;
  evals: { version: number; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];
  history: { version: number; items: { material_id: string; grams: number }[] }[];
  dropsPerMl: number;
  weighMode: string;
  ifraLoaded: boolean;
  constituents: Record<string, { label: string; limits: Record<string, number> }>;
  annexByMaterial?: Record<string, { cas: string; name?: string; pct: number }[]>;
  decimals: number;
  currency: string;
  locale: string;
  L: Record<string, string>;
}

let seq = 0;
const nextKey = () => `n${++seq}`;

export default function FormulaEditor({
  formula,
  versions,
  version,
  items,
  materials,
  refs,
  stock,
  evals,
  history,
  dropsPerMl,
  weighMode,
  ifraLoaded,
  constituents,
  annexByMaterial,
  decimals,
  currency,
  locale,
  L,
}: EditorProps) {
  const router = useRouter();
  const { flash, node } = useToast();
  const materialsById = useMemo(() => resolveMaterials(materials), [materials]);
  const by = useMemo(() => new Map(materialsById.map((material) => [material.id, material])), [materialsById]);
  const rawById = useMemo(() => new Map(materials.map((material) => [material.id, material])), [materials]);

  const [rows, setRows] = useState<Row[]>(() =>
    items.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag })),
  );
  const [notes, setNotes] = useState(version.notes ?? '');
  const [category, setCategory] = useState(version.ifra_category);
  const [status, setStatus] = useState(formula.status);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summary = useRef<HTMLDivElement>(null);
  const [scaleMode, setScaleMode] = useState<'factor' | 'total' | 'conc'>('factor');
  const [scaleValue, setScaleValue] = useState('');
  const [scaleError, setScaleError] = useState('');
  const [compareVersion, setCompareVersion] = useState<number | null>(null);
  const [batchTarget, setBatchTarget] = useState('');
  const [batchError, setBatchError] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  /* Denk je in flessen, dan vragen we dat hier meteen: de batchpagina vraagt het niet opnieuw. */
  const [batchMode, setBatchMode] = useState<'g' | 'flessen'>('flessen');
  const [bottles, setBottles] = useState('');
  const [bottleMl, setBottleMl] = useState('');

  useUnsavedChanges(dirty);

  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = 2) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (value: number, digits = 2) => {
    try {
      return new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
    } catch {
      return fmt(value, digits);
    }
  };

  const touch = () => setDirty(true);

  /* Je denkt in flessen, de weegschaal in grammen: beide mogen, de rest schaalt mee. */
  const targetGrams = (): number | null => {
    if (batchMode === 'g') {
      const grams = num(batchTarget);
      return grams != null && grams > 0 ? grams : null;
    }
    const count = num(bottles);
    const ml = num(bottleMl);
    return count != null && count > 0 && ml != null && ml > 0 ? count * ml * FINISHED_DENSITY : null;
  };

  const makeBatch = async () => {
    const grams = targetGrams();
    if (grams == null) {
      setBatchError(L.errBatchTarget);
      return;
    }
    setBatchError('');
    setBatchBusy(true);
    if (dirty && !(await save())) {
      setBatchBusy(false);
      return;
    }
    /* Koos je flessen, dan gaan aantal en inhoud mee naar de batch. */
    const count = num(bottles);
    const ml = num(bottleMl);
    const pack =
      batchMode === 'flessen' && count != null && Number.isInteger(count) && count >= 1 && ml != null && ml > 0
        ? { bottles: count, bottle_ml: ml }
        : undefined;
    const result = await createBatch(version.id, grams, pack);
    setBatchBusy(false);
    if (!result.ok) {
      setBatchError(
        result.reason === 'empty' ? L.batchCreateFail : result.reason === 'schema' ? L.batchCreateSchema : L.batchCreateDb.replace('{detail}', result.detail ?? ''),
      );
      return;
    }
    router.push(`/app/batches/${result.id}`);
  };

  const lines: Line[] = rows.flatMap((row) => {
    const material = by.get(row.material_id);
    const grams = num(row.grams);
    return material ? [{ key: row.key, material, grams: grams != null && grams >= 0 ? grams : 0, flag: row.flag }] : [];
  });
  const analysis = useMemo(() => analyse(lines, category, refs), [rows, category, refs, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const color = (key: string) => COLORS[Math.max(0, rows.findIndex((row) => row.key === key)) % COLORS.length];
  const setRow = (key: string, patch: Partial<Row>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    touch();
  };
  const rowError = (row: Row) =>
    !row.material_id
      ? L.pickMaterial
      : row.grams.trim() !== '' && (num(row.grams) == null || (num(row.grams) as number) < 0)
        ? L.errMatNum
        : '';
  const validate = () => {
    const next: Record<string, string> = {};
    rows.forEach((row) => {
      const message = rowError(row);
      if (message) next[row.key] = message;
    });
    setErrors(next);
    return next;
  };

  async function save(): Promise<boolean> {
    const next = validate();
    if (Object.keys(next).length) {
      setTimeout(() => summary.current?.focus(), 0);
      return false;
    }
    setSaving(true);
    const result = await saveVersion(version.id, {
      notes,
      ifra_category: category,
      items: rows.map((row) => ({ material_id: row.material_id, grams: num(row.grams) ?? 0, flag: row.flag })),
    });
    setSaving(false);
    if (!result.ok) {
      flash(L.formulaSaveFailed);
      return false;
    }
    setDirty(false);
    flash(L.formulaSaved.replace('{n}', String(version.version)));
    router.refresh();
    return true;
  }

  async function more() {
    if (dirty && !(await save())) return;
    const result = await newVersion(version.id);
    if (!result.ok) {
      flash(L.formulaSaveFailed);
      return;
    }
    flash(L.versionCreated.replace('{n}', String(result.version ?? '')));
    router.push(`/app/atelier/${formula.id}/edit?v=${result.version}`);
  }

  const addRow = (solvent = false) => {
    const material = solvent ? materialsById.find((item) => item.isSolvent) : undefined;
    setRows((current) => [...current, { key: nextKey(), material_id: material?.id ?? '', grams: '', flag: null }]);
    touch();
  };

  const applyScale = () => {
    const value = num(scaleValue);
    if (value == null || value <= 0) {
      setScaleError(L.errMatNum);
      return;
    }
    const formulaLines: FormulaLine[] = lines.map((line) => ({
      id: line.key,
      grams: line.grams,
      dilutionPct: line.material.dilutionPct,
      isSolvent: line.material.isSolvent,
    }));
    try {
      const output = scaleFormula(
        formulaLines,
        scaleMode === 'factor' ? { factor: value } : scaleMode === 'total' ? { totalGrams: value } : { concentratePct: value },
        decimals,
      );
      setRows((current) =>
        current.map((row) => {
          const scaled = output.find((line) => line.id === row.key);
          return scaled ? { ...row, grams: String(scaled.grams) } : row;
        }),
      );
      setScaleError('');
      touch();
    } catch (error) {
      setScaleError(L.scaleErr.replace('{msg}', error instanceof Error ? error.message : ''));
    }
  };

  const totals = analysis.totals;
  const tiers = [
    ['top', 'noteTop'],
    ['heart', 'noteHeart'],
    ['base', 'noteBase'],
  ] as const;

  /* Alleen regels waarvan de voorraad bijgehouden wordt, kunnen te kort zijn. */
  const tracked = rows.filter((row) => stock[row.material_id] != null && (num(row.grams) ?? 0) > 0);
  const shortage = tracked.filter((row) => (num(row.grams) ?? 0) > (stock[row.material_id] ?? 0));
  const targetG = targetGrams();
  const gramsRatio = targetG != null && totals.totalGrams > 0 ? targetG / totals.totalGrams : null;
  const scaled = gramsRatio == null
    ? []
    : lines.filter((line) => line.grams > 0).map((line) => ({ key: line.key, name: line.material.name, grams: line.grams * gramsRatio, stock: stock[line.material.id] ?? null }));
  const shortCount = scaled.filter((line) => line.stock != null && line.grams > line.stock).length;
  const previewCost = gramsRatio == null ? null : analysis.cost.total * gramsRatio;
  const volumeMl = targetG == null ? null : targetG / FINISHED_DENSITY;

  const evalsByVersion = new Map<number, typeof evals>();
  for (const evaluation of evals) {
    evalsByVersion.set(evaluation.version, [...(evalsByVersion.get(evaluation.version) ?? []), evaluation]);
  }

  /* Alle categorieën in een keer, zodat je ziet welk producttype kan. */
  const matrix = useMemo(
    () =>
      ifraMatrix(
        lines.map(
          (line): IfraLine => ({
            id: line.key,
            grams: line.grams,
            dilutionPct: line.material.dilutionPct,
            isSolvent: line.material.isSolvent,
            name: line.material.name,
            limits: line.material.ifra,
            noStandard: line.material.noStandard,
          }),
        ),
        IFRA_CATS,
      ),
    [rows, by], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* Ook de geur gaat mee, zodat je een grondstof op haar geur kan zoeken. */
  const pickerOptions = useMemo(
    () => materials.map((material) => ({ id: material.id, name: material.name, dilutionPct: material.dilution_pct, odor: material.odor_desc, family: material.family })),
    [materials],
  );

  const previousVersions = versions.filter((item) => item.version < version.version).sort((a, b) => b.version - a.version);
  const compare = compareVersion ?? previousVersions[0]?.version ?? null;
  const diff =
    compare != null
      ? diffItems(
          (history.find((entry) => entry.version === compare)?.items ?? []).map((item) => ({ id: item.material_id, grams: item.grams })),
          rows.map((row) => ({ id: row.material_id, grams: num(row.grams) ?? 0 })),
        )
      : null;
  const changed = diff?.rows.filter((row) => Math.abs(row.delta) > 0.0005 || Math.abs(row.pctB - row.pctA) > 0.01) ?? [];

  const overCount = analysis.ifra.results.filter((result) => result.status === 'over').length;
  const warnCount = analysis.ifra.results.filter((result) => result.status === 'warn').length;
  const unknownCount = analysis.ifra.results.filter((result) => result.status === 'unknown').length;
  const bad = overCount + warnCount;
  const rank: Record<string, number> = { over: 0, warn: 1, unknown: 2, ok: 3, none: 4 };
  const ifraShown = analysis.ifra.results.slice().sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
  const ifraSummary = bad
    ? L.ifraSummaryBad.replace('{n}', String(overCount + warnCount + unknownCount)).replace('{cat}', category)
    : unknownCount
      ? L.ifraUnknownSummary.replace('{n}', String(unknownCount)).replace('{cat}', category)
      : L.ifraSummaryOk.replace('{cat}', category);

  const cumulative = useMemo(
    () =>
      cumulativeIfra(
        rows
          .filter((row) => row.material_id)
          .map((row) => {
            const material = by.get(row.material_id);
            const raw = rawById.get(row.material_id);
            const annex = annexByMaterial?.[row.material_id] ?? (raw?.parent_id ? annexByMaterial?.[raw.parent_id] : undefined);
            return {
              id: row.key,
              grams: num(row.grams) ?? 0,
              dilutionPct: material?.dilutionPct ?? 100,
              isSolvent: material?.isSolvent ?? false,
              name: material?.name ?? '',
              composition: mergeComposition(material?.allergens, annex),
            };
          }),
        constituents,
        category,
      ),
    [rows, by, rawById, annexByMaterial, category, constituents],
  );

  const ifraRow = (result: (typeof analysis.ifra.results)[number], extra?: React.ReactNode) => (
    <li key={result.id} className={cx('grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 border-b border-line py-1.5 text-[13px] last:border-0', STATUS_INK[result.status])}>
      <span className="flex min-w-0 flex-col">
        {result.name}
        {extra}
      </span>
      <span className="text-right whitespace-nowrap tabular-nums">
        {fmt(result.actualPct, 3)}%{result.limitPct != null && <small className="text-muted"> / {result.limitPct}%</small>}
      </span>
      <span className="col-start-2 justify-self-end pt-0.5">
        <Pill tone={BADGE[result.status as keyof typeof BADGE]?.tone ?? 'neutral'}>{BADGE[result.status as keyof typeof BADGE]?.icon ?? '?'}</Pill>
      </span>
    </li>
  );

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <PageHeader
          title={<>{formula.name} <Pill>{formula.code}</Pill></>}
          children={
            <p className="text-[13px] text-muted">
              <Link href="/app/atelier">{L.atTitle}</Link> / <Link href={`/app/atelier/${formula.id}`}>{L.factsTitle}</Link>
            </p>
          }
          actions={
            <>
              <Select
                aria-label={L.stDraft}
                value={status}
                className="w-auto"
                onChange={async (event) => {
                  setStatus(event.target.value);
                  const result = await setFormulaStatus(formula.id, event.target.value);
                  if (!result.ok) flash(L.errSave);
                }}
              >
                <option value="draft">{L.stDraft}</option>
                <option value="testing">{L.stTesting}</option>
                <option value="approved">{L.stApproved}</option>
                <option value="archived">{L.stArchived}</option>
              </Select>
              <Select
                aria-label={L.version}
                value={version.version}
                disabled={dirty}
                title={dirty ? L.unsavedFormula : undefined}
                className="w-auto"
                onChange={(event) => router.push(`/app/atelier/${formula.id}/edit?v=${event.target.value}`)}
              >
                {versions.map((item) => (
                  <option key={item.id} value={item.version}>
                    {L.version} {item.version}
                  </option>
                ))}
              </Select>
              <Button onClick={more}>{L.newVersion}</Button>
              <ButtonLink href="#make-batch" variant="primary">
                {L.batchNew}
              </ButtonLink>
            </>
          }
        />

        <ErrorSummary ref={summary} title={L.summaryTitle} errors={errors} prefix="g-" />

        <div className="my-4 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-5" role="group" aria-label={L.totalGrams}>
          <div>
            <b className="block text-[1.6rem] font-bold tracking-tight">{fmt(totals.totalGrams, decimals)} g</b>
            <span className="text-[13px] text-muted">{L.totalGrams}</span>
          </div>
          <div>
            <b className="block text-[1.6rem] font-bold tracking-tight">{fmt(totals.concentratePct, 1)}%</b>
            <span className="text-[13px] text-muted">{L.concentrate}</span>
          </div>
          <div>
            <b className="block text-[1.6rem] font-bold tracking-tight">{money(analysis.cost.total)}</b>
            <span className="text-[13px] text-muted">{L.costTitle}</span>
          </div>
        </div>

        {tracked.length > 0 && (
          <p className={shortage.length ? 'mb-3 text-[12px] text-danger' : 'mb-3 text-[12px] text-muted'} role="status">
            {shortage.length ? L.stockMissing.replace('{n}', String(shortage.length)) : L.stockOk}
          </p>
        )}

        {rows.length ? (
          <div className={listCard}>
            <table className={table}>
              <thead>
                <tr>
                  <th scope="col" className={th}>{L.colMaterial}</th>
                  <th scope="col" className={th}>{L.colGrams}</th>
                  <th scope="col" className={cx(th, HIDE_SM)}>{L.colPure}</th>
                  <th scope="col" className={cx(th, HIDE_SM)}>{L.colStock}</th>
                  <th scope="col" className={th}><span className="sr-only">{L.removeLine}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const material = by.get(row.material_id);
                  const pure = totals.perLine.find((line) => line.id === row.key)?.purePct;
                  const grams = num(row.grams) ?? 0;
                  const inStock = material ? stock[material.id] : null;
                  return (
                    <tr key={row.key}>
                      <td className={td}>
                        <label className="sr-only" htmlFor={`m-${row.key}`}>{L.colMaterial}</label>
                        <MaterialPicker
                          id={`m-${row.key}`}
                          value={row.material_id}
                          options={pickerOptions}
                          onChange={(id) => setRow(row.key, { material_id: id })}
                          placeholder={L.pickMaterial}
                          empty={L.matNoResults.replace('{q}', '…')}
                          nameLabel={L.pickByName}
                          scentLabel={L.pickByScent}
                        />
                        {material && material.dilutionPct < 100 && <small className="block text-[12px] text-muted">{material.dilutionPct}%</small>}
                      </td>
                      <td className={td}>
                        <label className="sr-only" htmlFor={`g-${row.key}`}>{L.colGrams}</label>
                        <Input
                          id={`g-${row.key}`}
                          type="text"
                          inputMode="decimal"
                          value={row.grams}
                          className="!w-[110px]"
                          aria-invalid={Boolean(errors[row.key]) && Boolean(row.material_id)}
                          onChange={(event) => {
                            setRow(row.key, { grams: event.target.value });
                            if (errors[row.key]) {
                              setErrors((current) => {
                                const copy = { ...current };
                                delete copy[row.key];
                                return copy;
                              });
                            }
                          }}
                          onBlur={() => {
                            const message = rowError(row);
                            setErrors((current) => {
                              const copy = { ...current };
                              if (message && row.material_id) copy[row.key] = message;
                              else delete copy[row.key];
                              return copy;
                            });
                          }}
                        />
                        {weighMode === 'drops' && material && grams > 0 && (
                          <small className="mt-0.5 block text-[12px] text-muted">
                            ≈ {Math.round((grams / (material.density ?? 1)) * dropsPerMl)} {L.dropsUnit}
                          </small>
                        )}
                        {errors[row.key] && row.material_id && <p className="mt-1 text-[12px] text-danger">{errors[row.key]}</p>}
                      </td>
                      <td className={cx(td, HIDE_SM)}>
                        {pure != null && material && !material.isSolvent ? `${fmt(pure, 3)}%` : <span className="text-muted">-</span>}
                      </td>
                      <td className={cx(td, HIDE_SM)}>
                        {!material ? null : inStock == null ? (
                          <span className="text-muted">{L.stockNotTracked}</span>
                        ) : grams > inStock ? (
                          <span className="font-medium text-danger">
                            {fmt(inStock, decimals)} g
                            <small className="block">{L.stockShort.replace('{n}', fmt(grams - inStock, decimals))}</small>
                          </span>
                        ) : (
                          `${fmt(inStock, decimals)} g`
                        )}
                      </td>
                      <td className={cx(td, 'whitespace-nowrap text-right')}>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setRows((current) => current.filter((item) => item.key !== row.key));
                            touch();
                          }}
                          aria-label={`${L.removeLine}: ${material?.name ?? ''}`}
                        >
                          {L.del}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>
            <p>{L.emptyFormula}</p>
          </Empty>
        )}

        <div className="my-3 flex gap-2">
          <Button onClick={() => addRow()}>{L.addLine}</Button>
          <Button onClick={() => addRow(true)}>{L.addSolvent}</Button>
        </div>

        {previousVersions.length > 0 && (
          <details className={panelTight}>
            <summary className="font-semibold">{L.diffTitle}</summary>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="sr-only" htmlFor="cmp">{L.diffPick}</label>
              <Select id="cmp" value={compare ?? ''} onChange={(event) => setCompareVersion(Number(event.target.value))} className="w-auto">
                {previousVersions.map((item) => (
                  <option key={item.id} value={item.version}>
                    {L.version} {item.version}
                  </option>
                ))}
              </Select>
            </div>
            {diff && changed.length ? (
              <table className={cx(table, 'mt-3 text-[13px]')}>
                <thead>
                  <tr>
                    <th className={th}>{L.colMaterial}</th>
                    <th className={th}>{L.version} {compare}</th>
                    <th className={th}>{L.version} {version.version}</th>
                    <th className={th}>{L.diffDelta}</th>
                  </tr>
                </thead>
                <tbody>
                  {changed.map((change) => (
                    <tr key={change.id}>
                      <td className={td}>{by.get(change.id)?.name ?? '—'}</td>
                      <td className={td}>{fmt(change.gramsA, decimals)} g <span className="text-muted">({fmt(change.pctA, 1)}%)</span></td>
                      <td className={td}>{fmt(change.gramsB, decimals)} g <span className="text-muted">({fmt(change.pctB, 1)}%)</span></td>
                      <td className={cx(td, change.delta > 0 ? 'text-[#B25E00]' : 'text-success')}>
                        {change.delta > 0 ? '+' : ''}{fmt(change.delta, decimals)} g
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className={td}>{L.diffTotal}</td>
                    <td className={td}>{fmt(diff.totalA, decimals)} g</td>
                    <td className={td}>{fmt(diff.totalB, decimals)} g</td>
                    <td className={cx(td, diff.totalB - diff.totalA > 0 ? 'text-[#B25E00]' : 'text-success')}>
                      {diff.totalB - diff.totalA > 0 ? '+' : ''}{fmt(diff.totalB - diff.totalA, decimals)} g
                    </td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <p className="mt-2 text-muted">{L.diffNone}</p>
            )}
            <p className="mt-2 text-[12px] text-muted">{L.diffHelp}</p>
          </details>
        )}

        <Field label={L.vNotes} htmlFor="vn">
          <Textarea
            id="vn"
            value={notes}
            rows={3}
            className="font-sans text-sm"
            onChange={(event) => {
              setNotes(event.target.value);
              touch();
            }}
          />
        </Field>

        <details className={panelTight}>
          <summary className="font-semibold">{L.scaleTitle}</summary>
          <div className="my-3">
            <Segmented
              value={scaleMode}
              label={L.scaleTitle}
              onChange={setScaleMode}
              options={[
                { value: 'factor', label: L.scaleFactor },
                { value: 'total', label: L.scaleTotal },
                { value: 'conc', label: L.scaleConc },
              ]}
            />
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="sv">{L.scaleTitle}</label>
            <Input
              id="sv"
              type="text"
              inputMode="decimal"
              value={scaleValue}
              onChange={(event) => setScaleValue(event.target.value)}
              aria-invalid={Boolean(scaleError)}
              className="!w-[140px]"
            />
            <Button onClick={applyScale}>{L.scaleApply}</Button>
          </div>
          {scaleError && (
            <p className="mt-1 text-[12px] text-danger" role="alert">
              {scaleError}
            </p>
          )}
        </details>

        <section className={panel} id="make-batch" aria-labelledby="mb">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="mb">{L.batchNew}</h2>
              <p className="mt-1 text-[12px] text-muted">{L.composerHelp}</p>
            </div>
            <Pill>{targetG != null ? `${fmt(targetG, 0)} g` : '—'}</Pill>
          </div>

          <div className="mb-3">
            <Segmented
              value={batchMode}
              label={L.batchNew}
              onChange={setBatchMode}
              options={[
                { value: 'g', label: L.modeG },
                { value: 'flessen', label: L.modeBottles },
              ]}
            />
          </div>

          {batchMode === 'g' ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label={L.batchTarget} htmlFor="bt" className="mb-0">
                <Input
                  id="bt"
                  type="text"
                  inputMode="decimal"
                  placeholder={fmt(totals.totalGrams, decimals)}
                  value={batchTarget}
                  aria-invalid={Boolean(batchError)}
                  className="!max-w-[150px]"
                  onChange={(event) => {
                    setBatchTarget(event.target.value);
                    setBatchError('');
                  }}
                />
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {[10, 30, 50, 100].map((grams) => (
                  <button
                    key={grams}
                    type="button"
                    className={chipClass(num(batchTarget) === grams)}
                    aria-pressed={num(batchTarget) === grams}
                    onClick={() => {
                      setBatchTarget(String(grams));
                      setBatchError('');
                    }}
                  >
                    {grams} g
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <Field label={L.bottles} htmlFor="rb" className="mb-0">
                <Input
                  id="rb"
                  type="text"
                  inputMode="numeric"
                  placeholder="30"
                  value={bottles}
                  className="!max-w-[150px]"
                  onChange={(event) => {
                    setBottles(event.target.value);
                    setBatchError('');
                  }}
                />
              </Field>
              <Field label={L.bottleMl} htmlFor="rm" className="mb-0">
                <Input
                  id="rm"
                  type="text"
                  inputMode="decimal"
                  placeholder="50"
                  value={bottleMl}
                  className="!max-w-[150px]"
                  onChange={(event) => {
                    setBottleMl(event.target.value);
                    setBatchError('');
                  }}
                />
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {([['6', '50'], ['12', '30'], ['4', '100'], ['24', '30']] as const).map(([count, ml]) => (
                  <button
                    key={`${count}x${ml}`}
                    type="button"
                    className={chipClass(bottles === count && bottleMl === ml)}
                    aria-pressed={bottles === count && bottleMl === ml}
                    onClick={() => {
                      setBottles(count);
                      setBottleMl(ml);
                      setBatchError('');
                    }}
                  >
                    {count} × {ml} ml
                  </button>
                ))}
              </div>
              {volumeMl != null && <p className="m-0 text-[12px] text-muted">{L.volume.replace('{n}', fmt(volumeMl, 0))}</p>}
              <p className="m-0 basis-full text-[12px] text-muted">{L.composerPack}</p>
            </div>
          )}

          {batchError && (
            <p className="mt-2 text-[12px] text-danger" role="alert">
              {batchError}
            </p>
          )}

          {scaled.length > 0 && (
            <div className="mt-3">
              <p className="mt-3 mb-1.5 text-muted">{L.previewTitle}</p>
              <table className={cx(table, 'text-[13px]')}>
                <thead>
                  <tr>
                    <th className={th}>{L.colMaterial}</th>
                    <th className={th}>{L.previewG}</th>
                    <th className={th}>{L.previewStock}</th>
                  </tr>
                </thead>
                <tbody>
                  {scaled.slice(0, 6).map((item) => (
                    <tr key={item.key}>
                      <td className={td}>{item.name}</td>
                      <td className={td}>{fmt(item.grams, decimals)}</td>
                      <td className={td}>
                        {item.stock == null ? (
                          <span className="text-muted">—</span>
                        ) : item.grams > item.stock ? (
                          <span className="text-danger">{fmt(item.stock, decimals)}</span>
                        ) : (
                          `${fmt(item.stock, 0)} g`
                        )}
                      </td>
                    </tr>
                  ))}
                  {scaled.length > 6 && (
                    <tr>
                      <td className={cx(td, 'text-muted')} colSpan={3}>+{scaled.length - 6}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4 text-[13px] text-muted">
              {shortCount > 0 && <span className="text-danger">{L.previewShort.replace('{n}', String(shortCount))}</span>}
              {previewCost != null && <span>{L.previewCost.replace('{amount}', money(previewCost))}</span>}
            </div>
            <Button variant="primary" onClick={makeBatch} aria-busy={batchBusy} disabled={!rows.length || targetG == null || batchBusy}>
              {dirty ? L.saveAndMake : L.batchCreate}
            </Button>
          </div>
        </section>

        <div className="sticky bottom-3 z-20 flex items-center justify-between gap-4 rounded-card border border-line bg-surface px-3 py-2 shadow-soft backdrop-blur-xl">
          <span className="text-[13px] text-muted" role="status">{dirty ? L.unsavedFormula : ''}</span>
          <Button variant="primary" onClick={save} aria-busy={saving} disabled={!dirty && !saving}>
            {saving ? L.loading : L.saveFormula}
          </Button>
        </div>
      </div>

      <aside className="grid gap-4" aria-label={L.notesTitle}>
        <section className={cx(panel, 'mb-0')}>
          <h2 className="mb-3">{L.fNotesTitle}</h2>
          {tiers.map(([tier, label], index) => (
            <div key={tier} className={cx('mx-auto mb-2 rounded-card bg-fill px-3 py-2', index === 0 && 'w-2/3', index === 1 && 'w-5/6')}>
              <small className="block text-[12px] font-medium text-muted">{L[label]}</small>
              {analysis.pyramid[tier].length ? (
                analysis.pyramid[tier].map((note) => (
                  <span
                    key={note.key}
                    className="mr-1 inline-block rounded-full border-[1.5px] bg-solid px-3 leading-[1.7]"
                    style={{ borderColor: color(note.key), fontSize: `${0.88 + Math.min(note.weight / 10, 1) * 0.3}rem` }}
                  >
                    {note.name}
                  </span>
                ))
              ) : (
                <span className="text-[12px] text-muted">{L.noNotes}</span>
              )}
            </div>
          ))}
          {analysis.unplaced.length > 0 && <p className="text-[12px] text-muted">{L.unplaced.replace('{names}', analysis.unplaced.join(', '))}</p>}
        </section>

        <section className={cx(panel, 'mb-0')}>
          <h2 className="mb-3">{L.influenceTitle}</h2>
          {analysis.influence.length ? (
            analysis.influence.map((item) => (
              <Meter key={item.key} label={item.name} value={item.share * 100} max={100} color={color(item.key)} suffix={`${Math.round(item.share * 100)}%`} />
            ))
          ) : (
            <p className="text-muted">{L.noNotes}</p>
          )}
          {analysis.projection != null && <Meter label={L.projectionEst} value={analysis.projection} suffix={fmt(analysis.projection, 1)} />}
          {analysis.longevityHours != null && (
            <p className="mt-2">
              {L.longevityEst}: <strong>{fmt(analysis.longevityHours, 1)} {L.hours}</strong>
            </p>
          )}
          {analysis.missingStrength.length > 0 && <p className="text-[12px] text-muted">{L.noStrength.replace('{names}', analysis.missingStrength.join(', '))}</p>}
          <p className="text-[12px] text-muted">{L.influenceNote}</p>
        </section>

        <section className={cx(panel, 'mb-0')}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2>{L.ifraTitle}</h2>
            {analysis.ifra.results.length > 0 && (
              <Pill tone={overCount ? 'bad' : unknownCount ? 'warn' : 'ok'}>
                {overCount ? `${overCount} ${L.ifraOver.toLowerCase()}` : unknownCount ? `${unknownCount} ?` : '✓'}
              </Pill>
            )}
          </div>

          <Field label={L.ifraCategory} htmlFor="cat" help={L.ifraCatHint} className="mb-2.5">
            <Select
              id="cat"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                touch();
              }}
            >
              {IFRA_CATS.map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
            </Select>
          </Field>

          {!ifraLoaded && (
            <div className="mb-3 rounded-control border border-[#FF9F0A]/40 bg-[#FF9F0A]/10 px-3 py-2.5">
              <p className="mb-2 text-[13px]">{L.ifraNotLoaded}</p>
              <IfraLoadButton L={L} />
            </div>
          )}

          {analysis.ifra.results.length ? (
            <>
              <p role="status" className={cx('text-[13px] text-muted', bad > 0 && 'text-danger')}>{ifraSummary}</p>
              <ul className="m-0 list-none p-0">{ifraShown.slice(0, 3).map((result) => ifraRow(result))}</ul>
              {ifraShown.length > 3 && (
                <details className="mt-1">
                  <summary className="py-1.5 text-[13px] font-semibold text-muted">{L.ifraAll.replace('{n}', String(ifraShown.length))}</summary>
                  <ul className="m-0 list-none p-0">{ifraShown.map((result) => ifraRow(result))}</ul>
                </details>
              )}
            </>
          ) : (
            <p className="text-muted">{L.ifraNone}</p>
          )}

          <details className="mt-1">
            <summary className="py-1.5 text-[13px] font-semibold text-muted">{L.matrixTitle}</summary>
            <p className="mt-2 text-[12px] text-muted">{L.matrixHelp}</p>
            <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
              {matrix.map((entry) => (
                <button
                  key={entry.category}
                  type="button"
                  aria-pressed={category === entry.category}
                  title={`${L.ifraTitle} ${entry.category}`}
                  onClick={() => {
                    setCategory(entry.category);
                    touch();
                  }}
                  className={cx(
                    'flex flex-col items-center gap-px rounded-[9px] border border-line px-1 py-1.5 text-[12px]',
                    category === entry.category && 'border-accent-ink shadow-[inset_0_0_0_1px_var(--blue-ink)]',
                  )}
                >
                  <b className="font-semibold">{entry.category}</b>
                  <small className={cx('text-[11px]', entry.over ? 'text-[#a3231b]' : entry.warn ? 'text-[#8a5a00]' : 'text-muted')}>
                    {entry.over ? `${entry.over} ✕` : entry.warn ? `${entry.warn} !` : entry.unknown ? `${entry.unknown} ?` : '✓'}
                  </small>
                </button>
              ))}
            </div>
          </details>

          {cumulative.rows.length > 0 && (
            <details className="mt-1" open={cumulative.worst === 'over'}>
              <summary className="py-1.5 text-[13px] font-semibold text-muted">{L.cumTitle}</summary>
              <p className="mt-2 text-[12px] text-muted">{L.cumHelp}</p>
              <ul className="m-0 list-none p-0">
                {cumulative.rows.map((result) => (
                  <li key={result.cas} className={cx('grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 border-b border-line py-1.5 text-[13px] last:border-0', STATUS_INK[result.status])}>
                    <span className="flex min-w-0 flex-col">
                      {result.label}
                      <small className="text-[12px] text-muted">
                        {result.from.map((source, index) => `${index ? ' + ' : ' '}${source.name} ${fmt(source.pct, 3)}%`).join('')}
                      </small>
                    </span>
                    <span className="text-right whitespace-nowrap tabular-nums">
                      {fmt(result.pct, 3)}%<small className="text-muted"> / {result.limitPct}%</small>
                    </span>
                    <span className="col-start-2 justify-self-end pt-0.5">
                      <Pill tone={BADGE[result.status as keyof typeof BADGE]?.tone ?? 'neutral'}>{BADGE[result.status as keyof typeof BADGE]?.icon ?? '?'}</Pill>
                    </span>
                  </li>
                ))}
              </ul>
              {cumulative.groups.length > 0 && (
                <ul className="m-0 list-none p-0">
                  {cumulative.groups.map((group) => (
                    <li key={group.label} className={cx('grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 border-b border-line py-1.5 text-[13px] last:border-0', STATUS_INK[group.status])}>
                      <span className="flex min-w-0 flex-col">
                        {group.label}
                        <small className="text-[12px] text-muted"> {L.cumGroup}</small>
                      </span>
                      <span className="text-right whitespace-nowrap tabular-nums">
                        {fmt(group.pct, 3)}%<small className="text-muted"> / {group.limitPct}%</small>
                      </span>
                      <span className="col-start-2 justify-self-end pt-0.5">
                        <Pill tone={BADGE[group.status as keyof typeof BADGE]?.tone ?? 'neutral'}>{BADGE[group.status as keyof typeof BADGE]?.icon ?? '?'}</Pill>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {cumulative.unchecked > 0 && <p className="text-[12px] text-muted">{L.cumUnchecked.replace('{n}', String(cumulative.unchecked))}</p>}
            </details>
          )}
          <p className="text-[12px] text-muted">{L.ifraNote}</p>
        </section>

        <section className={cx(panel, 'mb-0')}>
          <h2 className="mb-3">{L.allergenTitle}</h2>
          {!refs.length ? (
            <p className="text-muted">{L.allergenNoRefs}</p>
          ) : analysis.allergens.declared.length ? (
            <p>
              {analysis.allergens.declared.map((declared, index) => (
                <span key={declared.cas}>
                  {index ? ', ' : ''}
                  <strong>{declared.inci}</strong> <span className="text-muted">({fmt(declared.pct, 4)}%)</span>
                </span>
              ))}
            </p>
          ) : (
            <p className="text-muted">{L.allergenNone}</p>
          )}
          {analysis.allergens.missing.length > 0 && (
            <p className="text-[12px] text-muted">{L.allergenMissing.replace('{names}', analysis.allergens.missing.join(', '))}</p>
          )}
        </section>

        <section className={cx(panel, 'mb-0')}>
          <h2 className="mb-3">{L.evalTitle}</h2>
          {evalsByVersion.size ? (
            <>
              {[...evalsByVersion.entries()]
                .sort((a, b) => b[0] - a[0])
                .map(([number, list]) => {
                  const rated = list.filter((evaluation) => evaluation.intensity != null);
                  const average = rated.length ? rated.reduce((sum, evaluation) => sum + (evaluation.intensity ?? 0), 0) / rated.length : null;
                  return (
                    <div key={number} className="mb-3">
                      <p>
                        <strong>{L.version} {number}</strong>{' '}
                        <span className="text-muted">
                          · {L.evalCount.replace('{n}', String(list.length))}
                          {average != null ? ` · ${L.evalAvg.replace('{n}', fmt(average, 1))}` : ''}
                        </span>
                      </p>
                      {rated.length >= 2 && (
                        <Spark
                          pts={rated
                            .slice()
                            .sort((a, b) => a.timepoint_min - b.timepoint_min)
                            .map((evaluation) => ({ t: evaluation.timepoint_min / 60, i: evaluation.intensity ?? 0 }))}
                        />
                      )}
                      {list.slice(0, 3).map((evaluation, index) => (
                        <p key={index} className="flex flex-wrap items-baseline gap-2 border-t border-line py-1 text-[13px]">
                          <span className="text-muted">{L.evalAt.replace('{h}', String(Math.round((evaluation.timepoint_min / 60) * 10) / 10))}</span>
                          {evaluation.intensity != null ? <strong>{evaluation.intensity}/5</strong> : null}
                          {evaluation.notes ? <span>{evaluation.notes}</span> : null}
                        </p>
                      ))}
                    </div>
                  );
                })}
              <p className="text-[12px] text-muted">{L.evalHelp}</p>
            </>
          ) : (
            <p className="text-muted">{L.evalEmpty}</p>
          )}
        </section>

        <section className={cx(panel, 'mb-0')}>
          <h2 className="mb-3">{L.costTitle}</h2>
          <p>
            {L.costTotal}: <strong>{money(analysis.cost.total)}</strong>
            {analysis.cost.perMl != null && (
              <>
                , {L.costPerMl}: <strong>{money(analysis.cost.perMl, 3)}</strong>
              </>
            )}
          </p>
          {analysis.cost.missingPrice.length > 0 && (
            <p className="text-[12px] text-muted">{L.missingPrice.replace('{names}', analysis.cost.missingPrice.join(', '))}</p>
          )}
        </section>
      </aside>
      {node}
    </div>
  );
}
