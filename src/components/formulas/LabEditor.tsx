'use client';

import { useId, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import type { MaterialRow } from '@/lib/types/materials';
import { diffItems, round } from '@/lib/formulas/calc';
import type { IfraStatus } from '@/lib/ifra/check';
import type { AllergenRef } from '@/lib/formulas/allergens';
import { newVersion, saveVersion } from '@/app/actions/formulas';
import { createBatch } from '@/app/actions/batches';
import { IFRA_CATS, num } from '@/lib/materials';
import { COLORS } from '@/lib/types';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { useToast } from '@/components/common/useToast';
import MaterialPicker from '@/components/materials/MaterialPicker';
import { Button, ButtonLink, Field, Input, Pill, Segmented, Select, chipClass, cx, listCard, table, td, th, Dialog } from '@/components/ui';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
}

const panel = 'rounded-card border border-line bg-surface p-4 backdrop-blur-xl';

let seq = 0;
const nextKey = () => `l${++seq}`;

const IFRA_BADGE: Record<IfraStatus, { icon: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' }> = {
  ok: { icon: '✓', tone: 'ok' },
  warn: { icon: '!', tone: 'warn' },
  over: { icon: '✕', tone: 'bad' },
  unknown: { icon: '?', tone: 'neutral' },
  none: { icon: '–', tone: 'neutral' },
};

/** De beker vult zich met de verhoudingen van je formule: elk laagje is een grondstof. */
function FillBeaker({ layers, emptyLabel, label, referenceGrams }: { layers: { key: string; color: string; grams: number }[]; emptyLabel: string; label: string; referenceGrams?: number }) {
  const uid = useId().replace(/:/g, '');
  const total = layers.reduce((sum, layer) => sum + layer.grams, 0);
  // Gebruik doelgewicht als referentie voor schaling, anders formule-totaal, met minimum 10g
  const scaleRef = referenceGrams ?? Math.max(total, 10);
  const top = 30;
  const bottom = 274;
  const height = bottom - top;
  let y = bottom;

  return (
    <>
      <svg viewBox="0 0 220 300" role="img" aria-label={label} className="mx-auto block w-full max-w-[250px]">
        <defs>
          <clipPath id={`cp${uid}`}>
            <path d="M54 22V274Q54 296 82 296H138Q166 296 166 274V22Z" />
          </clipPath>
          <linearGradient id={`gl${uid}`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".32" />
            <stop offset=".4" stopColor="#fff" stopOpacity=".04" />
            <stop offset="1" stopColor="#000" stopOpacity=".12" />
          </linearGradient>
        </defs>
        <g clipPath={`url(#cp${uid})`}>
          {[...layers].reverse().map((layer) => {
            // Schaal relatief aan referentie (doelgewicht of min 10g), niet aan formule-totaal
            const layerHeight = scaleRef > 0 ? (layer.grams / scaleRef) * height : 0;
            y -= layerHeight;
            return (
              <rect
                key={layer.key}
                x="46"
                width="128"
                fill={layer.color}
                className="[transition:y_300ms_var(--ease),height_300ms_var(--ease)]"
                style={{ y: `${y}px`, height: `${layerHeight + 0.6}px` }}
              />
            );
          })}
          <rect x="46" y="22" width="128" height="274" fill={`url(#gl${uid})`} />
        </g>
        <path d="M54 12H166M58 12V274Q58 298 82 298H138Q162 298 162 274V12" className="fill-none stroke-current stroke-[1.6] opacity-60" />
      </svg>
      {!total && <p className="mt-1 mb-0 text-center text-[12px] text-muted">{emptyLabel}</p>}
    </>
  );
}

function Pyramid({ analysis, color, L }: { analysis: ReturnType<typeof analyse>; color: (key: string) => string; L: Record<string, string> }) {
  const tiers = [
    ['top', 'noteTop'],
    ['heart', 'noteHeart'],
    ['base', 'noteBase'],
  ] as const;

  return (
    <>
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
    </>
  );
}

function Bar({ label, share, value, suffix, color }: { label: string; share: number; value: number; suffix: string; color?: string }) {
  return (
    <div className="my-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[12px]">
      <span className="truncate">{label}</span>
      <em className="text-[11px] font-normal text-muted not-italic tabular-nums">{suffix}</em>
      <i className="col-span-2 mt-1 block h-1 overflow-hidden rounded-[2px] bg-fill">
        <b className="block h-full rounded-[2px] transition-[width] duration-300" style={{ width: `${share}%`, background: color ?? 'var(--blue)' }} />
      </i>
      <span className="sr-only">{value}</span>
    </div>
  );
}

export default function LabEditor({
  formula,
  version,
  versions,
  items,
  materials,
  refs,
  stock,
  history,
  decimals,
  currency,
  locale,
  L,
}: {
  formula: { id: string; code: string; name: string };
  version: { id: string; version: number; notes: string | null; ifra_category: string; created_at: string };
  versions: { id: string; version: number }[];
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[];
  materials: MaterialRow[];
  refs: AllergenRef[];
  stock: Record<string, number>;
  history: { version: number; items: { material_id: string; grams: number }[] }[];
  decimals: number;
  currency: string;
  locale: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const materialsById = useMemo(() => resolveMaterials(materials), [materials]);
  const by = useMemo(() => new Map(materialsById.map((material) => [material.id, material])), [materialsById]);

  const [rows, setRows] = useState<Row[]>(() =>
    items.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag })),
  );
  const [category, setCategory] = useState(version.ifra_category);
  const [pick, setPick] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pctDraft, setPctDraft] = useState<Record<string, string>>({});
  const [pctErrors, setPctErrors] = useState<Record<string, string>>({});

  const [batchMode, setBatchMode] = useState<'g' | 'bottles'>('g');
  const [batchTarget, setBatchTarget] = useState('');
  const [bottles, setBottles] = useState('');
  const [bottleMl, setBottleMl] = useState('');
  const [batchError, setBatchError] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);

  const older = useMemo(() => versions.filter((item) => item.version < version.version).sort((a, b) => b.version - a.version), [versions, version.version]);
  const [compareVersion, setCompareVersion] = useState<number | null>(older[0]?.version ?? versions.find((item) => item.version !== version.version)?.version ?? null);

  useUnsavedChanges(dirty);

  const loc = locale === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = 2) => value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (value: number, digits = 2) => {
    try {
      return new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
    } catch {
      return fmt(value, digits);
    }
  };

  const touch = () => setDirty(true);

  const lines: Line[] = rows.flatMap((row) => {
    const material = by.get(row.material_id);
    const grams = num(row.grams);
    return material ? [{ key: row.key, material, grams: grams != null && grams >= 0 ? grams : 0, flag: row.flag }] : [];
  });
  const analysis = useMemo(() => analyse(lines, category, refs), [rows, category, refs, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = analysis.totals;
  const color = (key: string) => COLORS[Math.max(0, rows.findIndex((row) => row.key === key)) % COLORS.length];
  const ifra = useMemo(() => new Map(analysis.ifra.results.map((result) => [result.id, result])), [analysis.ifra.results]);

  const setRow = (key: string, patch: Partial<Row>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    touch();
  };

  const rowError = (row: Row) =>
    !row.material_id ? L.pickMaterial : row.grams.trim() !== '' && (num(row.grams) == null || (num(row.grams) as number) < 0) ? L.errMatNum : '';

  const addRow = (solvent = false) => {
    const material = solvent ? materialsById.find((item) => item.isSolvent) : undefined;
    setRows((current) => [...current, { key: nextKey(), material_id: material?.id ?? '', grams: '', flag: null }]);
    setPick('');
    setPctDraft({});
    touch();
  };

  const addPicked = () => {
    if (!pick) return;
    setRows((current) => [...current, { key: nextKey(), material_id: pick, grams: '', flag: null }]);
    setPick('');
    setPctDraft({});
    touch();
  };

  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
    setPctDraft({});
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[key];
      return copy;
    });
    touch();
  };

  /** Zoekt het eerste oplosmiddel (solvent) in de materialen. */
  const solventMaterial = useMemo(
    () => materialsById.find((m) => m.isSolvent),
    [materialsById]
  );

  /** Vult de rest van het doelgewicht aan met het geselecteerde oplosmiddel. */
  const fillRestWithSolvent = () => {
    const target = targetGrams();
    if (target == null || !solventMaterial) return;
    const currentTotal = rows.reduce((sum, row) => sum + (num(row.grams) ?? 0), 0);
    const needed = target - currentTotal;
    if (needed <= 0.001) return;
    // Zoek bestaande solvent rij of maak nieuwe
    const existingIdx = rows.findIndex((row) => by.get(row.material_id)?.isSolvent);
    const solventGrams = round(needed, decimals);
    if (existingIdx >= 0) {
      setRows((current) => {
        const copy = [...current];
        copy[existingIdx] = { ...copy[existingIdx], grams: String(round((num(copy[existingIdx].grams) ?? 0) + solventGrams, decimals)) };
        return copy;
      });
    } else {
      setRows((current) => [...current, { key: nextKey(), material_id: solventMaterial.id, grams: String(solventGrams), flag: null }]);
    }
    touch();
  };

  /* Grammen zijn de waarheid; een aandeel intypen rekent de grammen om en laat de andere regels staan. */
  const shareOf = (row: Row) => {
    const grams = num(row.grams) ?? 0;
    return totals.totalGrams > 0 ? (grams / totals.totalGrams) * 100 : 0;
  };
  const pctText = (row: Row) => pctDraft[row.key] ?? (row.grams.trim() !== '' ? String(round(shareOf(row), 2)) : '');
  const editPct = (row: Row, value: string) => {
    setPctDraft((current) => ({ ...current, [row.key]: value }));
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[row.key];
      return copy;
    });
  };
  const applyPct = (row: Row) => {
    const raw = pctDraft[row.key];
    if (raw === undefined) return;
    const pct = num(raw);
    const others = rows.filter((item) => item.key !== row.key).reduce((sum, item) => sum + (num(item.grams) ?? 0), 0);
    if (pct == null || pct < 0 || pct > 100 || (pct >= 100 && others > 0)) {
      setPctErrors((current) => ({ ...current, [row.key]: L.errMatPct }));
      return;
    }
    const grams = others > 0 ? (pct / (100 - pct)) * others : pct;
    setRows((current) => current.map((item) => (item.key === row.key ? { ...item, grams: String(round(grams, decimals)) } : item)));
    setPctDraft({});
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[row.key];
      return copy;
    });
    touch();
  };

  async function save(): Promise<boolean> {
    const next: Record<string, string> = {};
    rows.forEach((row) => {
      const message = rowError(row);
      if (message) next[row.key] = message;
    });
    setErrors(next);
    if (Object.keys(next).length) return false;

    setSaving(true);
    const result = await saveVersion(version.id, {
      notes: version.notes ?? '',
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
    router.push(`/app/atelier/${formula.id}?tab=lab&v=${result.version}`);
  }

  const targetGrams = (): number | null => {
    if (batchMode === 'g') {
      const grams = num(batchTarget);
      return grams != null && grams > 0 ? grams : null;
    }
    const count = num(bottles);
    const ml = num(bottleMl);
    return count != null && count > 0 && Number.isInteger(count) && ml != null && ml > 0 ? count * ml * FINISHED_DENSITY : null;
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
    const count = num(bottles);
    const ml = num(bottleMl);
    const pack =
      batchMode === 'bottles' && count != null && Number.isInteger(count) && count >= 1 && ml != null && ml > 0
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

  const pickerOptions = useMemo(
    () => materials.map((material) => ({ id: material.id, name: material.name, dilutionPct: material.dilution_pct, odor: material.odor_desc, family: material.family })),
    [materials],
  );

  const tracked = rows.filter((row) => stock[row.material_id] != null && (num(row.grams) ?? 0) > 0);
  const shortage = tracked.filter((row) => (num(row.grams) ?? 0) > (stock[row.material_id] ?? 0));
  const over = analysis.ifra.results.filter((result) => result.status === 'over').length;

  const compareItems = compareVersion != null ? (history.find((entry) => entry.version === compareVersion)?.items ?? []) : [];
  const diff =
    compareVersion != null
      ? diffItems(
          compareItems.map((item) => ({ id: item.material_id, grams: item.grams })),
          rows.map((row) => ({ id: row.material_id, grams: num(row.grams) ?? 0 })),
        )
      : null;
  const changed = diff?.rows.filter((row) => Math.abs(row.delta) > 0.0005 || Math.abs(row.pctB - row.pctA) > 0.01) ?? [];

  const ifraTip = (status: IfraStatus, actualPct: number, limitPct: number | null) => {
    const amount = limitPct != null ? `${fmt(actualPct, 3)}% / ${fmt(limitPct, 2)}%` : `${fmt(actualPct, 3)}%`;
    const note =
      status === 'over' ? L.ifraOver : status === 'warn' ? L.ifraWarn : status === 'unknown' ? L.ifraUnknown : status === 'none' ? L.ifraNoStandard : L.ifraOk;
    return `${L.ifraTitle} ${category} · ${amount} — ${note}`;
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="accent">
            {L.version} {version.version}
          </Pill>
          <span className="text-[12px] text-muted">{new Date(version.created_at).toLocaleDateString(loc)}</span>
          {versions.length > 1 && (
            <Select
              aria-label={L.version}
              value={version.version}
              disabled={dirty}
              title={dirty ? L.unsavedFormula : undefined}
              className="!h-7 !w-auto !px-2 text-[12px]"
              onChange={(event) => router.push(`/app/atelier/${formula.id}?tab=lab&v=${event.target.value}`)}
            >
              {versions.map((item) => (
                <option key={item.id} value={item.version}>
                  {L.version} {item.version}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" onClick={more} disabled={saving}>
            {L.newVersion}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-muted">
            {L.ifraCategory}
            <Select
              value={category}
              aria-label={L.ifraCategory}
              className="!h-7 !w-auto !px-2 text-[12px]"
              onChange={(event) => {
                setCategory(event.target.value);
                touch();
              }}
            >
              {IFRA_CATS.map((cat) => (
                <option key={cat}>{cat}</option>
              ))}
            </Select>
          </label>
          <Button size="sm" onClick={() => setBatchDialogOpen(true)} disabled={saving} aria-busy={batchBusy}>
            {L.batchNew}
          </Button>
        </div>
      </div>

      {versions.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-3 py-2 text-[12px] backdrop-blur-xl">
          <span className="font-medium">{L.diffPick}</span>
          <Select
            aria-label={L.diffPick}
            value={compareVersion ?? ''}
            className="!h-7 !w-auto !px-2 text-[12px]"
            onChange={(event) => setCompareVersion(Number(event.target.value))}
          >
            {versions
              .filter((item) => item.version !== version.version)
              .map((item) => (
                <option key={item.id} value={item.version}>
                  {L.version} {item.version}
                </option>
              ))}
          </Select>
          <details className="w-full">
            <summary className={cx('cursor-pointer', changed.length ? 'text-ink' : 'text-muted')}>
              {changed.length ? L.labDiffRows.replace('{n}', String(changed.length)) : L.labDiffSame.replace('{n}', String(compareVersion ?? ''))}
            </summary>
            {diff && changed.length > 0 && (
              <div className="mt-2 overflow-x-auto">
                <table className={cx(table, 'text-[12px]')}>
                  <thead>
                    <tr>
                      <th className={th}>{L.colMaterial}</th>
                      <th className={th}>
                        {L.version} {compareVersion}
                      </th>
                      <th className={th}>
                        {L.version} {version.version}
                      </th>
                      <th className={th}>{L.diffDelta}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changed.map((change) => (
                      <tr key={change.id}>
                        <td className={td}>{by.get(change.id)?.name ?? '—'}</td>
                        <td className={td}>
                          {fmt(change.gramsA, decimals)} g <span className="text-muted">({fmt(change.pctA, 1)}%)</span>
                        </td>
                        <td className={td}>
                          {fmt(change.gramsB, decimals)} g <span className="text-muted">({fmt(change.pctB, 1)}%)</span>
                        </td>
                        <td className={cx(td, change.delta > 0 ? 'text-[#B25E00]' : 'text-success')}>
                          {change.delta > 0 ? '+' : ''}
                          {fmt(change.delta, decimals)} g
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
                        {diff.totalB - diff.totalA > 0 ? '+' : ''}
                        {fmt(diff.totalB - diff.totalA, decimals)} g
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </details>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(270px,330px)_minmax(190px,1fr)_minmax(240px,300px)] max-[1060px]:grid-cols-1">
        <section className={cx(listCard, 'bg-solid')} aria-labelledby="lab-scale">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 id="lab-scale" className="m-0">
              {L.labBoardTitle}
            </h2>
            <Pill>{rows.length}</Pill>
          </div>

          {rows.length ? (
            <div>
              <div className="grid grid-cols-[minmax(0,1fr)_58px_54px_24px] items-center gap-1.5 border-b border-line px-3 py-1.5 text-[11px] font-medium text-muted">
                <span>{L.colMaterial}</span>
                <span className="text-right">{L.colGrams}</span>
                <span className="text-right">{L.labPct}</span>
                <span />
              </div>
              {rows.map((row) => {
                const material = by.get(row.material_id);
                const result = ifra.get(row.key);
                const message = errors[row.key];
                const badge = result ? IFRA_BADGE[result.status] : null;
                const tip = result ? ifraTip(result.status, result.actualPct, result.limitPct) : '';
                return (
                  <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_58px_54px_24px] items-start gap-1.5 border-b border-line px-2 py-2 last:border-0">
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: color(row.key) }} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <MaterialPicker
                            id={`lab-m-${row.key}`}
                            value={row.material_id}
                            options={pickerOptions}
                            onChange={(id) => {
                              setRow(row.key, { material_id: id });
                              setPctDraft({});
                            }}
                            placeholder={L.pickMaterial}
                            empty={L.matNoResults.replace('{q}', '…')}
                            nameLabel={L.pickByName}
                            scentLabel={L.pickByScent}
                          />
                        </div>
                      </div>
                      <small className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted">
                        {badge && result && (
                          <span title={tip} aria-label={tip} className="inline-flex cursor-help">
                            <Pill tone={badge.tone}>{badge.icon}</Pill>
                          </span>
                        )}
                        {material && material.dilutionPct < 100 && <span>{material.dilutionPct}%</span>}
                        {message && <span className="text-danger">{message}</span>}
                        {pctErrors[row.key] && <span className="text-danger">{pctErrors[row.key]}</span>}
                      </small>
                    </div>
                    <Input
                      id={`lab-g-${row.key}`}
                      type="text"
                      inputMode="decimal"
                      value={row.grams}
                      aria-label={`${L.colGrams}: ${material?.name ?? ''}`}
                      aria-invalid={Boolean(message)}
                      className="!h-8 !px-1.5 text-right"
                      onChange={(event) => {
                        setRow(row.key, { grams: event.target.value });
                        setPctDraft({});
                        if (message) {
                          setErrors((current) => {
                            const copy = { ...current };
                            delete copy[row.key];
                            return copy;
                          });
                        }
                      }}
                      onBlur={() => {
                        const next = rowError(row);
                        setErrors((current) => {
                          const copy = { ...current };
                          if (next) copy[row.key] = next;
                          else delete copy[row.key];
                          return copy;
                        });
                      }}
                    />
                    <Input
                      id={`lab-p-${row.key}`}
                      type="text"
                      inputMode="decimal"
                      value={pctText(row)}
                      aria-label={`${L.labPct}: ${material?.name ?? ''}`}
                      aria-invalid={Boolean(pctErrors[row.key])}
                      className="!h-8 !px-1.5 text-right"
                      onChange={(event) => editPct(row, event.target.value)}
                      onBlur={() => applyPct(row)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          applyPct(row);
                          event.currentTarget.blur();
                        }
                      }}
                    />
                    <Button
                      variant="quiet"
                      size="sm"
                      className="!h-8 !px-1"
                      aria-label={`${L.removeLine}: ${material?.name ?? ''}`}
                      onClick={() => removeRow(row.key)}
                    >
                      ×
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="px-4 py-6 text-muted">{L.emptyFormula}</p>
          )}

          <div className="border-t border-line p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <label className="sr-only" htmlFor="lab-pick">
                  {L.pickMaterial}
                </label>
                <MaterialPicker
                  id="lab-pick"
                  value={pick}
                  options={pickerOptions}
                  onChange={setPick}
                  placeholder={L.pickMaterial}
                  empty={L.matNoResults.replace('{q}', '…')}
                  nameLabel={L.pickByName}
                  scentLabel={L.pickByScent}
                />
              </div>
              <Button size="sm" onClick={addPicked} disabled={!pick}>
                {L.labAdd}
              </Button>
            </div>
            <div className="mt-2 flex items-start justify-between gap-2">
              <Button variant="quiet" size="sm" onClick={() => addRow(true)}>
                {L.addSolvent}
              </Button>
              {solventMaterial && targetGrams() != null && (
                <Button variant="quiet" size="sm" onClick={fillRestWithSolvent} className="text-[11px]">
                  {L.fillRestWithSolvent}
                </Button>
              )}
            </div>
            {tracked.length > 0 && (
              <p className={cx('mt-2 mb-0 text-[11px]', shortage.length ? 'text-danger' : 'text-muted')} role="status">
                {shortage.length ? L.stockMissing.replace('{n}', String(shortage.length)) : L.stockOk}
              </p>
            )}
            {over > 0 && (
              <p className="mt-1 mb-0 text-[11px] text-danger" role="status">
                {L.ifraSummaryBad.replace('{n}', String(over)).replace('{cat}', category)}
                {' '}
                <span className="underline cursor-pointer" onClick={() => document.getElementById('lab-scale')?.scrollIntoView({ behavior: 'smooth' })}>
                  {L.ifraViewRows}
                </span>
              </p>
            )}
          </div>
        </section>

        <div className="pt-1">
          <FillBeaker
            layers={rows.flatMap((row) => {
              const material = by.get(row.material_id);
              const grams = num(row.grams) ?? 0;
              return material && grams > 0 ? [{ key: row.key, color: color(row.key), grams }] : [];
            })}
            emptyLabel={L.labBeakerEmpty}
            label={`${L.labBeaker}: ${fmt(totals.totalGrams, decimals)} g`}
            referenceGrams={targetGrams() ?? undefined}
          />
          <div className="mx-auto mt-3 grid max-w-[250px] grid-cols-2 gap-2 text-center">
            <div>
              <b className="block text-[1.25rem] leading-tight font-bold tabular-nums">{fmt(totals.totalGrams, decimals)} g</b>
              <span className="text-[12px] text-muted">{L.totalGrams}</span>
            </div>
            <div>
              <b className="block text-[1.25rem] leading-tight font-bold tabular-nums">{fmt(totals.concentratePct, 1)}%</b>
              <span className="text-[12px] text-muted">{L.concentrate}</span>
            </div>
          </div>
          <div className="mx-auto mt-3 flex max-w-[250px] items-center justify-between gap-2 text-[12px] text-muted">
            <span>{L.costTitle}</span>
            <span className="tabular-nums">{money(analysis.cost.total)}</span>
          </div>
        </div>

        <aside className="grid gap-4">
          <section className={panel}>
            <h2 className="mb-3">{L.fNotesTitle}</h2>
            <Pyramid analysis={analysis} color={color} L={L} />
          </section>

          <section className={panel}>
            <h2 className="mb-3">{L.influenceTitle}</h2>
            {analysis.influence.length ? (
              analysis.influence.slice(0, 4).map((item) => (
                <Bar
                  key={item.key}
                  label={item.name}
                  share={item.share * 100}
                  value={item.share * 100}
                  suffix={`${Math.round(item.share * 100)}%`}
                  color={color(item.key)}
                />
              ))
            ) : (
              <p className="text-[12px] text-muted">{L.noNotes}</p>
            )}
            {analysis.projection != null && (
              <Bar
                label={L.projectionEst}
                share={(analysis.projection / 5) * 100}
                value={analysis.projection}
                suffix={`${fmt(analysis.projection, 1)} / 5`}
              />
            )}
            <p className="mt-2 mb-0 text-[11px] leading-snug text-muted">{L.influenceNote}</p>
          </section>
        </aside>
      </div>

      <Dialog open={batchDialogOpen} onClose={() => setBatchDialogOpen(false)} title={L.batchNew}>
        <div className="space-y-4">
          <Segmented
            value={batchMode}
            onChange={setBatchMode}
            label={L.batchNew}
            options={[
              { value: 'g', label: L.modeG },
              { value: 'bottles', label: L.modeBottles },
            ]}
          />
          {batchMode === 'g' ? (
            <div className="space-y-3">
              <Field label={L.batchTarget} htmlFor="lab-bt" className="mb-0">
                <Input
                  id="lab-bt"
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
            <div className="space-y-3">
              <Field label={L.bottles} htmlFor="lab-rb" className="mb-0">
                <Input
                  id="lab-rb"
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
              <Field label={L.bottleMl} htmlFor="lab-rm" className="mb-0">
                <Input
                  id="lab-rm"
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
                {([
                  ['6', '50'],
                  ['12', '30'],
                  ['4', '100'],
                  ['24', '30'],
                ] as const).map(([count, ml]) => (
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
            </div>
          )}
          <div className="pt-2 flex items-center justify-between">
            <Button variant="primary" onClick={makeBatch} aria-busy={batchBusy} disabled={batchBusy || !rows.some((row) => (num(row.grams) ?? 0) > 0)}>
              {batchBusy ? L.loading : L.batchCreate}
            </Button>
            {batchError && <span className="text-[12px] text-danger" role="alert">{batchError}</span>}
          </div>
        </div>
      </Dialog>

      <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-4 rounded-card border border-line bg-surface px-3 py-2 shadow-soft backdrop-blur-xl">
        <span className="text-[13px] text-muted" role="status">
          {dirty ? L.unsavedFormula : ''}
        </span>
        <div className="flex items-center gap-3">
          {analysis.cost.perMl != null && (
            <span className="text-[12px] text-muted max-sm:hidden">
              {L.costPerMl} {money(analysis.cost.perMl, 3)}
            </span>
          )}
          <Button variant="primary" onClick={save} aria-busy={saving} disabled={!dirty || saving}>
            {saving ? L.loading : L.saveFormula}
          </Button>
        </div>
      </div>
      {node}
    </>
  );
}
