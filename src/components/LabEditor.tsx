'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { analyse, resolveMaterials, type Line, type MaterialRow } from '@/lib/calc/atelier';
import type { AllergenRef } from '@/lib/calc/allergens';
import { saveVersion } from '@/app/actions/atelier';
import { setLabMode } from '@/app/actions/prefs';
import { num } from '@/lib/materials';
import { COLORS } from '@/lib/types';
import { useUnsavedChanges } from '@/lib/hooks';
import { useToast } from './useToast';
import MaterialPicker from './MaterialPicker';
import {
  Button,
  ButtonLink,
  Empty,
  Input,
  Pill,
  Segmented,
  Select,
  cx,
  listCard,
  table,
  td,
  th,
} from './ui';

export type LabMode = 'board' | 'table';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
}

const panel = 'rounded-card border border-line bg-surface p-4 backdrop-blur-xl';

let seq = 0;
const nextKey = () => `l${++seq}`;

/** De beker vult zich met de verhoudingen van je formule: elk laagje is een grondstof. */
function FillBeaker({ layers, emptyLabel, label }: { layers: { key: string; color: string; grams: number }[]; emptyLabel: string; label: string }) {
  const uid = useId().replace(/:/g, '');
  const total = layers.reduce((sum, layer) => sum + layer.grams, 0);
  const top = 30;
  const bottom = 274;
  const height = bottom - top;
  let y = bottom;

  return (
    <>
      <svg viewBox="0 0 220 300" role="img" aria-label={label} className="mx-auto block w-full max-w-[210px]">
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
            const layerHeight = total > 0 ? (layer.grams / total) * height : 0;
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

export default function LabEditor({
  formula,
  version,
  versions,
  items,
  materials,
  refs,
  stock,
  initialMode,
  decimals,
  currency,
  locale,
  L,
}: {
  formula: { id: string; code: string; name: string };
  version: { id: string; version: number; notes: string | null; ifra_category: string };
  versions: { id: string; version: number }[];
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null }[];
  materials: MaterialRow[];
  refs: AllergenRef[];
  stock: Record<string, number>;
  initialMode: LabMode;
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
  const [mode, setMode] = useState<LabMode>(initialMode);
  const [pick, setPick] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useUnsavedChanges(dirty);

  /* De keuze staat ook lokaal, zodat hij meteen klopt bij het heen en weer klikken tussen tabs. */
  useEffect(() => {
    try {
      const saved = localStorage.getItem('scent.lab.mode');
      if (saved === 'board' || saved === 'table') setMode(saved);
    } catch {
      /* geen opslag */
    }
  }, []);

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
  const analysis = useMemo(() => analyse(lines, version.ifra_category, refs), [rows, version.ifra_category, refs, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = analysis.totals;
  const color = (key: string) => COLORS[Math.max(0, rows.findIndex((row) => row.key === key)) % COLORS.length];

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
    touch();
  };

  const addPicked = () => {
    if (!pick) return;
    setRows((current) => [...current, { key: nextKey(), material_id: pick, grams: '', flag: null }]);
    setPick('');
    touch();
  };

  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
    touch();
  };

  async function save() {
    const next: Record<string, string> = {};
    rows.forEach((row) => {
      const message = rowError(row);
      if (message) next[row.key] = message;
    });
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    const result = await saveVersion(version.id, {
      notes: version.notes ?? '',
      ifra_category: version.ifra_category,
      items: rows.map((row) => ({ material_id: row.material_id, grams: num(row.grams) ?? 0, flag: row.flag })),
    });
    setSaving(false);
    if (!result.ok) {
      flash(L.formulaSaveFailed);
      return;
    }
    setDirty(false);
    flash(L.formulaSaved.replace('{n}', String(version.version)));
    router.refresh();
  }

  const chooseMode = (next: LabMode) => {
    setMode(next);
    try {
      localStorage.setItem('scent.lab.mode', next);
    } catch {
      /* geen opslag */
    }
    void setLabMode(next);
  };

  const pickerOptions = useMemo(
    () => materials.map((material) => ({ id: material.id, name: material.name, dilutionPct: material.dilution_pct, odor: material.odor_desc, family: material.family })),
    [materials],
  );

  const tracked = rows.filter((row) => stock[row.material_id] != null && (num(row.grams) ?? 0) > 0);
  const shortage = tracked.filter((row) => (num(row.grams) ?? 0) > (stock[row.material_id] ?? 0));
  const over = analysis.ifra.results.filter((result) => result.status === 'over').length;
  const warn = analysis.ifra.results.filter((result) => result.status === 'warn').length;
  const unknown = analysis.ifra.results.filter((result) => result.status === 'unknown').length;

  const ifra = over
    ? { text: `${over} ✕`, tone: 'text-danger' }
    : warn
      ? { text: `${warn} !`, tone: 'text-[#B25E00]' }
      : unknown
        ? { text: `${unknown} ?`, tone: 'text-muted' }
        : { text: '✓', tone: 'text-success' };
  const ifraLabel = over ? L.labIfraAttention.replace('{n}', String(over)) : warn ? L.labIfraAttention.replace('{n}', String(warn)) : unknown ? L.labIfraUnknown.replace('{n}', String(unknown)) : L.labIfraOk;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            value={mode}
            onChange={chooseMode}
            label={L.labView}
            options={[
              { value: 'board', label: L.labBoard },
              { value: 'table', label: L.labTable },
            ]}
          />
          <span className="hidden text-[12px] text-muted md:inline">{L.labModeHelp}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {versions.length > 1 && (
            <Select
              aria-label={L.version}
              value={version.version}
              disabled={dirty}
              title={dirty ? L.unsavedFormula : undefined}
              className="w-auto"
              onChange={(event) => router.push(`/app/atelier/${formula.id}?tab=lab&v=${event.target.value}`)}
            >
              {versions.map((item) => (
                <option key={item.id} value={item.version}>
                  {L.version} {item.version}
                </option>
              ))}
            </Select>
          )}
          <ButtonLink href={`/app/atelier/${formula.id}/edit?v=${version.version}`} size="sm">
            {L.labFullEditor}
          </ButtonLink>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <div>
          <b className="block text-[1.55rem] font-bold tracking-tight tabular-nums">{fmt(totals.totalGrams, decimals)} g</b>
          <span className="text-[12px] text-muted">{L.totalGrams}</span>
        </div>
        <div>
          <b className="block text-[1.55rem] font-bold tracking-tight tabular-nums">{fmt(totals.concentratePct, 1)}%</b>
          <span className="text-[12px] text-muted">{L.concentrate}</span>
        </div>
        <div>
          <b className="block text-[1.55rem] font-bold tracking-tight tabular-nums">{money(analysis.cost.total)}</b>
          <span className="text-[12px] text-muted">{L.costTitle}</span>
        </div>
        <div>
          <b className={cx('block text-[1.55rem] font-bold tracking-tight', ifra.tone)}>{ifra.text}</b>
          <span className="text-[12px] text-muted">{L.ifraTitle} · {version.ifra_category}</span>
        </div>
      </div>

      <p className={cx('mb-3 text-[12px]', over || warn ? 'text-danger' : 'text-muted')} role="status">
        {ifraLabel}
        {tracked.length > 0 && ` · ${shortage.length ? L.stockMissing.replace('{n}', String(shortage.length)) : L.stockOk}`}
      </p>

      {mode === 'board' ? (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className={listCard} aria-labelledby="lab-scale">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 id="lab-scale" className="m-0">{L.labBoardTitle}</h2>
              <Pill>{rows.length}</Pill>
            </div>

            {rows.length ? (
              <div>
                {rows.map((row) => {
                  const material = by.get(row.material_id);
                  const grams = num(row.grams) ?? 0;
                  const share = totals.totalGrams > 0 ? (grams / totals.totalGrams) * 100 : 0;
                  const message = errors[row.key];
                  return (
                    <div
                      key={row.key}
                      className="grid grid-cols-[minmax(0,1fr)_96px_52px_30px] items-center gap-2 border-b border-line px-3 py-2.5 last:border-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color(row.key) }} aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px]">{material?.name ?? '—'}</span>
                          <small className="block text-[11px] text-muted">
                            {material && material.dilutionPct < 100 ? `${material.dilutionPct}%` : material?.notePosition ? L[material.notePosition === 'top' ? 'noteTop' : material.notePosition === 'heart' ? 'noteHeart' : 'noteBase'] : ''}
                          </small>
                          {message && <small className="block text-[11px] text-danger">{message}</small>}
                        </span>
                      </div>
                      <Input
                        id={`lab-g-${row.key}`}
                        type="text"
                        inputMode="decimal"
                        value={row.grams}
                        aria-label={`${L.colGrams}: ${material?.name ?? ''}`}
                        aria-invalid={Boolean(message)}
                        className="!h-8 !px-2 text-right"
                        onChange={(event) => setRow(row.key, { grams: event.target.value })}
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
                      <span className="text-right text-[12px] tabular-nums text-muted">{share ? `${fmt(share, 1)}%` : '—'}</span>
                      <Button variant="quiet" size="sm" className="!px-1.5" aria-label={`${L.removeLine}: ${material?.name ?? ''}`} onClick={() => removeRow(row.key)}>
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
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[200px] flex-1">
                  <label className="sr-only" htmlFor="lab-pick">{L.pickMaterial}</label>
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
                <Button onClick={addPicked} disabled={!pick}>
                  {L.labAdd}
                </Button>
                <Button variant="quiet" onClick={() => addRow(true)}>
                  {L.addSolvent}
                </Button>
              </div>
              <p className="mt-2 mb-0 text-[12px] text-muted">{L.labBoardHelp}</p>
            </div>
          </section>

          <aside className="grid gap-4">
            <section className={panel}>
              <h2 className="mb-1">{L.labBeaker}</h2>
              <FillBeaker
                layers={rows.flatMap((row) => {
                  const material = by.get(row.material_id);
                  const grams = num(row.grams) ?? 0;
                  return material && grams > 0 ? [{ key: row.key, color: color(row.key), grams }] : [];
                })}
                emptyLabel={L.labBeakerEmpty}
                label={`${L.labBeaker}: ${fmt(totals.totalGrams, decimals)} g`}
              />
              <div className="mt-2 flex items-center justify-between gap-2 text-[13px]">
                <span className="text-muted">{L.totalGrams}</span>
                <strong className="tabular-nums">{fmt(totals.totalGrams, decimals)} g</strong>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[13px]">
                <span className="text-muted">{L.concentrate}</span>
                <strong className="tabular-nums">{fmt(totals.concentratePct, 1)}%</strong>
              </div>
            </section>

            <section className={panel}>
              <h2 className="mb-3">{L.fNotesTitle}</h2>
              <Pyramid analysis={analysis} color={color} L={L} />
            </section>
          </aside>
        </div>
      ) : (
        <>
          {rows.length ? (
            <div className={listCard}>
              <table className={table}>
                <thead>
                  <tr>
                    <th scope="col" className={th}>{L.colMaterial}</th>
                    <th scope="col" className={th}>{L.colGrams}</th>
                    <th scope="col" className={cx(th, 'max-sm:hidden')}>{L.colPure}</th>
                    <th scope="col" className={cx(th, 'max-sm:hidden')}>{L.colStock}</th>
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
                          <label className="sr-only" htmlFor={`lab-m-${row.key}`}>{L.colMaterial}</label>
                          <MaterialPicker
                            id={`lab-m-${row.key}`}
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
                          <label className="sr-only" htmlFor={`lab-g-${row.key}`}>{L.colGrams}</label>
                          <Input
                            id={`lab-g-${row.key}`}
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
                          {errors[row.key] && row.material_id && <p className="mt-1 text-[12px] text-danger">{errors[row.key]}</p>}
                        </td>
                        <td className={cx(td, 'max-sm:hidden')}>
                          {pure != null && material && !material.isSolvent ? `${fmt(pure, 3)}%` : <span className="text-muted">-</span>}
                        </td>
                        <td className={cx(td, 'max-sm:hidden')}>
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
                            onClick={() => removeRow(row.key)}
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

          <section className={panel}>
            <h2 className="mb-3">{L.fNotesTitle}</h2>
            <Pyramid analysis={analysis} color={color} L={L} />
          </section>
        </>
      )}

      <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-between gap-4 rounded-card border border-line bg-surface px-3 py-2 shadow-soft backdrop-blur-xl">
        <span className="text-[13px] text-muted" role="status">
          {dirty ? L.unsavedFormula : ''}
        </span>
        <div className="flex items-center gap-3">
          {analysis.cost.perMl != null && <span className="text-[12px] text-muted max-sm:hidden">{L.costPerMl} {money(analysis.cost.perMl, 3)}</span>}
          <Button variant="primary" onClick={save} aria-busy={saving} disabled={!dirty || saving}>
            {saving ? L.loading : L.saveFormula}
          </Button>
        </div>
      </div>
      {node}
    </>
  );
}
