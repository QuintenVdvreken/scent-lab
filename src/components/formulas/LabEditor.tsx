'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  ExternalLink,
  GitCompare,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import type { MaterialRow, Tier } from '@/lib/types/materials';
import { diffItems, pureGrams, round, scaleFormula } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import type { IfraStatus } from '@/lib/ifra/check';
import type { AllergenRef } from '@/lib/formulas/allergens';
import type { IdeaPrefs } from '@/lib/batches/calc';
import { newVersion, saveVersion } from '@/app/actions/formulas';
import { createBatch } from '@/app/actions/batches';
import { IFRA_CATS, num } from '@/lib/materials';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { COLORS } from '@/lib/types';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { useToast } from '@/components/common/useToast';
import MaterialPicker from '@/components/materials/MaterialPicker';
import MaterialOrgan, {
  StrengthBars,
  TIER_BG_CLS,
  TIER_TEXT_CLS,
  type OrganItem,
  type OrganTierFilter,
} from '@/components/formulas/MaterialOrgan';
import { Button, Dialog, Field, Input, Segmented, Select, chipClass, cx } from '@/components/ui';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
}

type ScaleView = 'pyramid' | 'list';

const TARGET_PRESETS = [10, 30, 50, 100] as const;
const TIERS: Tier[] = ['top', 'heart', 'base'];

let seq = 0;
const nextKey = () => `l${++seq}`;

function niceCapacity(total: number): number {
  if (total <= 10) return 10;
  if (total <= 30) return 30;
  if (total <= 50) return 50;
  if (total <= 100) return 100;
  return Math.ceil(total / 50) * 50;
}

/**
 * Compacte gegradueerde proefbuis voor live vullingsgraad en lagen.
 * Buitenwand: x = 22..74 (breedte 52), bodemstraal 26 op y = 128..154.
 * Binnenvloeistof: 3px inset (x = 25..71, breedte 46, bodemstraal 23 op y = 128..151).
 */
function CompactTestTube({
  layers,
  capacity,
  totalGrams,
  label,
  fmt,
  decimals,
}: {
  layers: { key: string; name: string; color: string; grams: number }[];
  capacity: number;
  totalGrams: number;
  label: string;
  fmt: (v: number, d?: number) => string;
  decimals: number;
}) {
  const uid = useId().replace(/:/g, '');
  const topY = 24;
  const bottomY = 151;
  const usableHeight = bottomY - topY;
  const safeCap = Math.max(capacity, totalGrams, 1);

  let currentY = bottomY;
  const segments = [...layers].reverse().map((layer) => {
    const h = Math.max(0, (layer.grams / safeCap) * usableHeight);
    currentY -= h;
    return { ...layer, y: currentY, height: h };
  });
  const surfaceY = Math.max(topY, Math.min(bottomY, currentY));
  const fillPct = Math.min(100, Math.round((totalGrams / safeCap) * 100));
  const ticks = [0.25, 0.5, 0.75, 1];

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 112 164" role="img" aria-label={label} className="block w-full max-w-[96px]">
        <defs>
          <clipPath id={`tube-inner-${uid}`}>
            <path d="M 25 14 V 128 A 23 23 0 0 0 71 128 V 14 Z" />
          </clipPath>
          <linearGradient id={`tube-glass-${uid}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.34" />
            <stop offset="0.25" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="0.72" stopColor="#000000" stopOpacity="0.02" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.14" />
          </linearGradient>
        </defs>

        <ellipse cx="48" cy="159" rx="22" ry="3" fill="currentColor" opacity="0.1" />
        <path d="M 25 14 V 128 A 23 23 0 0 0 71 128 V 14 Z" fill="currentColor" opacity="0.035" />

        <g clipPath={`url(#tube-inner-${uid})`}>
          {segments.map((seg) => (
            <rect
              key={seg.key}
              x="25"
              width="46"
              y={seg.y}
              height={seg.height > 0 ? seg.height + 0.5 : 0}
              fill={seg.color}
              className="transition-all duration-200 ease-out"
            >
              <title>{`${seg.name}: ${fmt(seg.grams, decimals)} g`}</title>
            </rect>
          ))}
          {totalGrams > 0 && (
            <ellipse
              cx="48"
              cy={surfaceY}
              rx="23"
              ry="2.2"
              fill="#ffffff"
              opacity="0.4"
              className="transition-all duration-200 ease-out"
            />
          )}
          <rect x="25" y="14" width="46" height="140" fill={`url(#tube-glass-${uid})`} pointerEvents="none" />
          <rect x="29" y="18" width="3.5" height="114" rx="1.75" fill="#ffffff" opacity="0.28" pointerEvents="none" />
        </g>

        {ticks.map((ratio) => {
          const ty = bottomY - ratio * usableHeight;
          const val = safeCap * ratio;
          const valStr = Number.isInteger(val) ? String(val) : val.toFixed(1);
          return (
            <g key={ratio}>
              <line x1="66" x2="73" y1={ty} y2={ty} stroke="currentColor" strokeWidth="1" opacity="0.4" />
              {(ratio === 0.5 || ratio === 1) && (
                <text
                  x="77"
                  y={ty + 3}
                  fontSize="8.5"
                  fill="currentColor"
                  opacity="0.55"
                  className="font-mono tabular-nums"
                >
                  {valStr}g
                </text>
              )}
            </g>
          );
        })}

        <path
          d="M 18 12 H 78 M 22 12 V 128 A 26 26 0 0 0 74 128 V 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.65"
        />
      </svg>
      <span className="mt-1 font-mono text-[10.5px] text-muted tabular-nums">
        {totalGrams > 0 ? `${fillPct}% · ${fmt(safeCap, safeCap % 1 === 0 ? 0 : 1)}g` : `0% · ${fmt(safeCap, 0)}g`}
      </span>
    </div>
  );
}

function NotesPyramid({
  analysis,
  familyProfile,
  onFocusRow,
  nl,
  L,
}: {
  analysis: ReturnType<typeof analyse>;
  familyProfile: { key: string; label: string; share: number }[];
  onFocusRow: (key: string) => void;
  nl: boolean;
  L: Record<string, string>;
}) {
  const tiers = [
    ['top', 'noteTop'],
    ['heart', 'noteHeart'],
    ['base', 'noteBase'],
  ] as const;

  const weights = {
    top: analysis.pyramid.top.reduce((s, n) => s + n.weight, 0),
    heart: analysis.pyramid.heart.reduce((s, n) => s + n.weight, 0),
    base: analysis.pyramid.base.reduce((s, n) => s + n.weight, 0),
  };
  const totalNoteWeight = weights.top + weights.heart + weights.base;
  const shareOf = (tier: Tier) => (totalNoteWeight > 0 ? Math.round((weights[tier] / totalNoteWeight) * 100) : 0);

  return (
    <div>
      {/* Stacked 3-tier balance bar */}
      <div className="mb-3">
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-fill">
          {totalNoteWeight > 0 &&
            tiers.map(([tier]) => {
              const pct = (weights[tier] / totalNoteWeight) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={tier}
                  className={cx('h-full transition-all duration-200', TIER_BG_CLS[tier])}
                  style={{ width: `${pct}%` }}
                  title={`${L[tier === 'top' ? 'noteTop' : tier === 'heart' ? 'noteHeart' : 'noteBase']}: ${Math.round(pct)}%`}
                />
              );
            })}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
          {tiers.map(([tier, labelKey]) => (
            <span key={tier} className="inline-flex items-baseline gap-1 whitespace-nowrap">
              <span className={cx('font-medium', TIER_TEXT_CLS[tier])}>{L[labelKey]}</span>
              <span className="font-mono text-muted">
                {totalNoteWeight > 0 ? `${shareOf(tier)}%` : '–'}
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Unboxed per-tier interactive note lists */}
      <div className="divide-y divide-line">
        {tiers.map(([tier, labelKey]) => {
          const notes = analysis.pyramid[tier];
          const tierShare = shareOf(tier);
          return (
            <div key={tier} className="py-2.5 first:pt-0 last:pb-0">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className={cx('text-[12px] font-semibold', TIER_TEXT_CLS[tier])}>{L[labelKey]}</span>
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {notes.length ? `${tierShare}%` : '–'}
                </span>
              </div>
              {notes.length > 0 ? (
                <p className="m-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12px] leading-snug text-ink">
                  {notes.map((note, idx) => {
                    const pctOfNotes = totalNoteWeight > 0 ? Math.round((note.weight / totalNoteWeight) * 100) : 0;
                    return (
                      <span key={note.key} className="inline-flex items-baseline gap-1">
                        {idx > 0 && (
                          <span className="text-muted" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onFocusRow(note.key)}
                          className="cursor-pointer bg-transparent p-0 text-left font-medium text-ink transition-colors hover:text-accent-ink hover:underline"
                        >
                          {note.name}
                        </button>
                        {pctOfNotes > 0 && (
                          <span className="font-mono text-[10.5px] text-muted tabular-nums">{pctOfNotes}%</span>
                        )}
                      </span>
                    );
                  })}
                </p>
              ) : (
                <p className="m-0 text-[11.5px] text-muted">
                  {nl ? 'Nog geen noten' : 'No notes yet'}
                </p>
              )}
            </div>
          );
        })}

        {analysis.unplaced.length > 0 && (
          <div className="pt-2 text-[11px] text-muted">
            {L.unplaced.replace('{names}', analysis.unplaced.join(', '))}
          </div>
        )}
      </div>

      {/* Dominant scent families across the active concentrate */}
      {familyProfile.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-[12px] font-semibold text-ink">
              {nl ? 'Geurprofiel' : 'Scent profile'}
            </h3>
            <span className="text-[10.5px] text-muted">
              {nl ? 'o.b.v. puur gewicht' : 'by pure weight'}
            </span>
          </div>
          <div className="space-y-1.5">
            {familyProfile.slice(0, 5).map((fam) => (
              <div key={fam.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[11.5px]">
                <span className="truncate text-ink">{fam.label}</span>
                <span className="font-mono text-[10.5px] text-muted tabular-nums">
                  {Math.round(fam.share * 100)}%
                </span>
                <div className="col-span-2 mt-0.5 h-1 overflow-hidden rounded-full bg-fill">
                  <div
                    className="h-full rounded-full bg-ink/55 transition-all duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, fam.share * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TelemetryBar({
  label,
  share,
  suffix,
  color,
}: {
  label: string;
  share: number;
  suffix: string;
  color?: string;
}) {
  return (
    <div className="my-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[12px]">
      <span className="truncate font-medium text-ink">{label}</span>
      <span className="font-mono text-[11px] text-muted tabular-nums">{suffix}</span>
      <div className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-full bg-fill">
        <div
          className="h-full rounded-full transition-all duration-200"
          style={{ width: `${Math.min(100, Math.max(0, share))}%`, background: color ?? 'var(--blue)' }}
        />
      </div>
    </div>
  );
}

const IFRA_STATUS_ICON: Record<IfraStatus, string> = {
  ok: '✓',
  warn: '!',
  over: '✕',
  unknown: '?',
  none: '–',
};

const IFRA_STATUS_CLS: Record<IfraStatus, string> = {
  ok: 'bg-success/15 text-success',
  warn: 'bg-[#FF9F0A]/18 text-tier-top',
  over: 'bg-danger/15 text-danger',
  unknown: 'bg-fill text-muted',
  none: 'bg-fill text-muted',
};

export default function LabEditor({
  formula,
  version,
  versions,
  items,
  materials,
  scentIdeas,
  refs,
  stock,
  constituents,
  annexByMaterial,
  history,
  defaults,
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
  scentIdeas?: { id: string; name: string; position: 'top' | 'heart' | 'base'; family?: string | null }[];
  refs: AllergenRef[];
  stock: Record<string, number>;
  constituents?: Record<string, { label: string; limits: Record<string, number> }>;
  annexByMaterial?: Record<string, { cas: string; name?: string; pct: number }[]>;
  history: { version: number; items: { material_id: string; grams: number }[] }[];
  defaults?: IdeaPrefs;
  decimals: number;
  currency: string;
  locale: string;
  L: Record<string, string>;
}) {
  const nl = locale === 'nl';
  const locKey = nl ? 'nl' : 'en';
  const router = useRouter();
  const { flash, node } = useToast();
  const materialsById = useMemo(() => resolveMaterials(materials), [materials]);
  const by = useMemo(() => new Map(materialsById.map((material) => [material.id, material])), [materialsById]);
  const rawById = useMemo(() => new Map(materials.map((material) => [material.id, material])), [materials]);

  const [rows, setRows] = useState<Row[]>(() =>
    items.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag })),
  );
  const [category, setCategory] = useState(version.ifra_category);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pctDraft, setPctDraft] = useState<Record<string, string>>({});
  const [pctErrors, setPctErrors] = useState<Record<string, string>>({});
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);

  // Composer layout & browsing state
  const [scaleView, setScaleView] = useState<ScaleView>('pyramid');
  const [organTier, setOrganTier] = useState<OrganTierFilter>('all');
  const [desktopOrganOpen, setDesktopOrganOpen] = useState(true);
  const [mobileOrganOpen, setMobileOrganOpen] = useState(() => items.length === 0);
  const organSearchRef = useRef<HTMLInputElement>(null);

  // Scale target weight (g). Default to 10g for brand-new formulas so % and tube fill make immediate physical sense.
  const [targetInput, setTargetInput] = useState<string>(() => (items.length === 0 ? '10' : ''));

  // Solvent selection for "Fill rest with alcohol"
  const solventOptions = useMemo(
    () =>
      materialsById.filter(
        (m) => m.isSolvent || /\b(alcohol|alcool|ethanol|dpg|dipropylene)\b/i.test(m.name),
      ),
    [materialsById],
  );
  const [selectedSolventId, setSelectedSolventId] = useState<string>(() => solventOptions[0]?.id ?? '');

  // Version diff UI
  const older = useMemo(
    () => versions.filter((item) => item.version < version.version).sort((a, b) => b.version - a.version),
    [versions, version.version],
  );
  const [compareVersion, setCompareVersion] = useState<number | null>(
    older[0]?.version ?? versions.find((item) => item.version !== version.version)?.version ?? null,
  );
  const [diffOpen, setDiffOpen] = useState(false);

  // Batch creation dialog
  const [batchMode, setBatchMode] = useState<'g' | 'bottles'>('g');
  const [batchTarget, setBatchTarget] = useState(() =>
    defaults?.defaultTargetG != null ? String(defaults.defaultTargetG) : '',
  );
  const [bottles, setBottles] = useState('');
  const [bottleMl, setBottleMl] = useState(() =>
    defaults?.defaultBottleMl != null ? String(defaults.defaultBottleMl) : '',
  );
  const [batchError, setBatchError] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [navPending, startNav] = useTransition();

  useUnsavedChanges(dirty);

  // Open batch dialog from PageHeader button event or #make-batch URL hash
  useEffect(() => {
    const openBatch = () => setBatchDialogOpen(true);
    if (window.location.hash === '#make-batch') {
      setBatchDialogOpen(true);
    }
    const onHash = () => {
      if (window.location.hash === '#make-batch') setBatchDialogOpen(true);
    };
    window.addEventListener('scentlab:open-batch', openBatch);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('scentlab:open-batch', openBatch);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    if (!batchDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBatchDialogOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [batchDialogOpen]);

  useEffect(() => {
    if (!selectedSolventId && solventOptions[0]) {
      setSelectedSolventId(solventOptions[0].id);
    }
  }, [selectedSolventId, solventOptions]);

  const loc = nl ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = 2) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (value: number, digits = 2) => {
    try {
      return new Intl.NumberFormat(loc, {
        style: 'currency',
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value);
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

  // Dominant scent family distribution based on pure aromatic concentrate weight
  const familyProfile = useMemo(() => {
    const map = new Map<string, { label: string; pure: number }>();
    let sum = 0;
    for (const line of lines) {
      if (line.material.isSolvent || line.grams <= 0) continue;
      const key = scentKey(line.material.family);
      if (!key) continue;
      const pg = pureGrams({
        id: line.key,
        grams: line.grams,
        dilutionPct: line.material.dilutionPct,
        isSolvent: false,
      });
      if (pg <= 0) continue;
      sum += pg;
      const existing = map.get(key);
      if (existing) existing.pure += pg;
      else map.set(key, { label: scentLabel(line.material.family, locKey), pure: pg });
    }
    if (sum <= 0) return [];
    return [...map.entries()]
      .map(([key, v]) => ({ key, label: v.label, share: v.pure / sum }))
      .sort((a, b) => b.share - a.share);
  }, [lines, locKey]);

  const parsedTarget = num(targetInput);
  const activeTarget = parsedTarget != null && parsedTarget > 0 ? parsedTarget : null;
  const vesselCapacity = activeTarget ?? niceCapacity(totals.totalGrams);
  const pctDenominator = activeTarget != null ? Math.max(totals.totalGrams, activeTarget) : totals.totalGrams;
  const fillDestination = activeTarget ?? vesselCapacity;
  const remainingGrams = Math.max(0, fillDestination - totals.totalGrams);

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

  const focusRow = (key: string) => {
    setHighlightKey(key);
    setTimeout(() => {
      const input = document.getElementById(`lab-g-${key}`);
      if (input) {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
        input.focus();
      }
    }, 20);
    setTimeout(() => setHighlightKey((cur) => (cur === key ? null : cur)), 1800);
  };

  const addMaterial = (id: string) => {
    if (!id) return;
    const key = nextKey();
    setRows((current) => [...current, { key, material_id: id, grams: '', flag: null }]);
    setPctDraft({});
    touch();
    focusRow(key);
  };

  const focusMaterialInFormula = (materialId: string) => {
    const match = rows.find((r) => r.material_id === materialId);
    if (match) focusRow(match.key);
  };

  const openOrganForTier = (tier: OrganTierFilter) => {
    setOrganTier(tier);
    setDesktopOrganOpen(true);
    setMobileOrganOpen(true);
    setTimeout(() => {
      organSearchRef.current?.focus();
      organSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  const scaleToTarget = (targetG: number) => {
    if (totals.totalGrams <= 0 || targetG <= 0) return;
    const formulaLines = lines
      .filter((l) => l.grams > 0)
      .map((l) => ({
        id: l.key,
        grams: l.grams,
        dilutionPct: l.material.dilutionPct,
        isSolvent: l.material.isSolvent,
      }));
    if (!formulaLines.length) return;
    const scaled = scaleFormula(formulaLines, { totalGrams: targetG }, decimals);
    const scaledByKey = new Map(scaled.map((s) => [s.id, s.grams]));
    setRows((current) =>
      current.map((row) => {
        const next = scaledByKey.get(row.key);
        return next !== undefined ? { ...row, grams: String(next) } : row;
      }),
    );
    setPctDraft({});
    touch();
  };

  const materialByName = useMemo(() => {
    const map = new Map<string, (typeof materialsById)[number]>();
    for (const m of materialsById) map.set(m.name.trim().toLowerCase(), m);
    return map;
  }, [materialsById]);

  const ideaNameSet = useMemo(
    () => new Set((scentIdeas ?? []).map((idea) => idea.name.trim().toLowerCase())),
    [scentIdeas],
  );

  const usedMaterialIds = useMemo(() => new Set(rows.map((r) => r.material_id)), [rows]);

  const formulaGramsByMaterial = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) {
      if (!r.material_id) continue;
      map.set(r.material_id, (map.get(r.material_id) ?? 0) + Math.max(0, num(r.grams) ?? 0));
    }
    return map;
  }, [rows]);

  const pyramidMatches = useMemo(() => {
    const tierOrder = { top: 0, heart: 1, base: 2 } as const;
    const ready: { idea: NonNullable<typeof scentIdeas>[number]; material: (typeof materialsById)[number] }[] = [];
    const missing: NonNullable<typeof scentIdeas> = [];
    if (!scentIdeas?.length) return { ready, missing };
    const sorted = [...scentIdeas].sort((a, b) => tierOrder[a.position] - tierOrder[b.position]);
    for (const idea of sorted) {
      const m = materialByName.get(idea.name.trim().toLowerCase());
      if (m) {
        if (!usedMaterialIds.has(m.id)) ready.push({ idea, material: m });
      } else {
        missing.push(idea);
      }
    }
    return { ready, missing };
  }, [scentIdeas, materialByName, usedMaterialIds]);

  const loadPyramidItems = (list: (typeof materialsById)[number][]) => {
    if (!list.length) return;
    setRows((current) => {
      const existing = new Set(current.map((r) => r.material_id));
      const added = list
        .filter((m) => !existing.has(m.id))
        .map((m) => ({ key: nextKey(), material_id: m.id, grams: '', flag: null as 'strong' | 'weak' | null }));
      return added.length ? [...current, ...added] : current;
    });
    setPctDraft({});
    touch();
  };

  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
    if (editingRowKey === key) setEditingRowKey(null);
    setPctDraft({});
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[key];
      return copy;
    });
    touch();
  };

  const activeSolvent = solventOptions.find((m) => m.id === selectedSolventId) ?? solventOptions[0] ?? null;

  const fillRestWithSolvent = () => {
    if (!activeSolvent) return;
    const needed = fillDestination - totals.totalGrams;
    if (needed <= 0.001) return;
    if (activeTarget == null) {
      setTargetInput(String(fillDestination));
    }
    const existingIdx = rows.findIndex((row) => row.material_id === activeSolvent.id);
    if (existingIdx >= 0) {
      setRows((current) => {
        const copy = [...current];
        const nextGrams = round((num(copy[existingIdx].grams) ?? 0) + needed, decimals);
        copy[existingIdx] = { ...copy[existingIdx], grams: String(nextGrams) };
        return copy;
      });
    } else {
      setRows((current) => [
        ...current,
        { key: nextKey(), material_id: activeSolvent.id, grams: String(round(needed, decimals)), flag: null },
      ]);
    }
    setPctDraft({});
    touch();
  };

  const shareOf = (row: Row) => {
    const grams = num(row.grams) ?? 0;
    return pctDenominator > 0 ? (grams / pctDenominator) * 100 : 0;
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
    const others = rows
      .filter((item) => item.key !== row.key)
      .reduce((sum, item) => sum + (num(item.grams) ?? 0), 0);

    if (pct == null || pct < 0 || pct > 100 || (activeTarget == null && pct >= 100 && others > 0)) {
      setPctErrors((current) => ({ ...current, [row.key]: L.errMatPct }));
      return;
    }

    let grams: number;
    if (activeTarget != null) {
      grams = (pct / 100) * activeTarget;
    } else if (others === 0) {
      setTargetInput('10');
      grams = (pct / 100) * 10;
    } else {
      grams = (pct / (100 - pct)) * others;
    }

    setRows((current) =>
      current.map((item) => (item.key === row.key ? { ...item, grams: String(round(grams, decimals)) } : item)),
    );
    setPctDraft({});
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[row.key];
      return copy;
    });
    touch();
  };

  useEffect(() => {
    if (batchDialogOpen && !batchTarget.trim() && totals.totalGrams > 0) {
      setBatchTarget(String(round(totals.totalGrams, decimals)));
    }
  }, [batchDialogOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(silent = false): Promise<boolean> {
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
      flash(L.formulaSaveFailed, { label: L.retrySave, run: () => void save(false) }, 'bad');
      return false;
    }
    setDirty(false);
    if (!silent) {
      flash(L.formulaSaved.replace('{n}', String(version.version)));
      router.refresh();
    }
    return true;
  }

  // Smooth debounced auto-save when all rows are valid
  useEffect(() => {
    if (!dirty || saving || batchBusy) return;
    if (rows.some((row) => Boolean(rowError(row)))) return;
    const timer = setTimeout(() => {
      void save(true);
    }, 900);
    return () => clearTimeout(timer);
  }, [dirty, rows, category, saving, batchBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  async function more() {
    if (dirty && !(await save(false))) return;
    const result = await newVersion(version.id);
    if (!result.ok) {
      flash(L.formulaSaveFailed);
      return;
    }
    flash(L.versionCreated.replace('{n}', String(result.version ?? '')));
    startNav(() => {
      router.push(`/app/atelier/${formula.id}?tab=lab&v=${result.version}`);
    });
  }

  const batchTargetGrams = (): number | null => {
    if (batchMode === 'g') {
      const grams = num(batchTarget);
      return grams != null && grams > 0 ? grams : null;
    }
    const count = num(bottles);
    const ml = num(bottleMl);
    return count != null && count > 0 && Number.isInteger(count) && ml != null && ml > 0
      ? count * ml * FINISHED_DENSITY
      : null;
  };

  const makeBatch = async () => {
    const grams = batchTargetGrams();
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
        result.reason === 'empty'
          ? L.batchCreateFail
          : result.reason === 'schema'
            ? L.batchCreateSchema
            : L.batchCreateDb.replace('{detail}', result.detail ?? ''),
      );
      return;
    }
    router.push(`/app/batches/${result.id}`);
  };

  const organItems: OrganItem[] = useMemo(
    () =>
      materialsById.map((m) => {
        const raw = rawById.get(m.id);
        const qty = stock[m.id];
        const famKey = scentKey(m.family);
        const famLabel = scentLabel(m.family, locKey);
        return {
          id: m.id,
          name: m.name,
          dilutionPct: m.dilutionPct,
          isSolvent: m.isSolvent,
          position: m.notePosition,
          familyKey: famKey,
          familyLabel: famLabel,
          odorDesc: m.odorDesc ?? null,
          strength: m.strength,
          cas: raw?.cas ?? null,
          stock: qty != null ? qty : null,
          inFormula: usedMaterialIds.has(m.id),
          formulaGrams: formulaGramsByMaterial.get(m.id) ?? 0,
          isIdeaMatch: ideaNameSet.has(m.name.trim().toLowerCase()),
        };
      }),
    [materialsById, rawById, stock, locKey, usedMaterialIds, formulaGramsByMaterial, ideaNameSet],
  );

  const pickerOptions = useMemo(
    () =>
      materialsById.map((m) => {
        const raw = rawById.get(m.id);
        const qty = stock[m.id];
        return {
          id: m.id,
          name: m.name,
          dilutionPct: m.dilutionPct,
          odor: m.odorDesc ?? null,
          family: scentLabel(m.family, locKey) || null,
          position: m.notePosition,
          isSolvent: m.isSolvent,
          cas: raw?.cas ?? null,
          strength: m.strength,
          stockLabel: qty != null ? `${fmt(qty, qty >= 10 ? 1 : 2)}g` : null,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [materialsById, rawById, stock, locKey],
  );

  const pickerTierLabels = useMemo(
    () => ({
      all: nl ? 'Alle' : 'All',
      top: L.noteTop,
      heart: L.noteHeart,
      base: L.noteBase,
      solvent: nl ? 'Oplosmiddel' : 'Solvent',
      added: nl ? 'Op schaal' : 'Added',
    }),
    [nl, L.noteTop, L.noteHeart, L.noteBase],
  );

  // Pyramid-grouped rows for the scale
  const groupedScaleRows = useMemo(() => {
    const groups: {
      top: Row[];
      heart: Row[];
      base: Row[];
      unplaced: Row[];
      solvent: Row[];
    } = { top: [], heart: [], base: [], unplaced: [], solvent: [] };

    for (const row of rows) {
      const m = by.get(row.material_id);
      if (!m) {
        groups.unplaced.push(row);
      } else if (m.isSolvent) {
        groups.solvent.push(row);
      } else if (m.notePosition === 'top' || m.notePosition === 'heart' || m.notePosition === 'base') {
        groups[m.notePosition].push(row);
      } else {
        groups.unplaced.push(row);
      }
    }
    return groups;
  }, [rows, by]);

  const totalTierPureWeight = useMemo(() => {
    return (
      analysis.pyramid.top.reduce((s, n) => s + n.weight, 0) +
      analysis.pyramid.heart.reduce((s, n) => s + n.weight, 0) +
      analysis.pyramid.base.reduce((s, n) => s + n.weight, 0)
    );
  }, [analysis.pyramid]);

  const tracked = rows.filter((row) => stock[row.material_id] != null && (num(row.grams) ?? 0) > 0);
  const shortage = tracked.filter((row) => (num(row.grams) ?? 0) > (stock[row.material_id] ?? 0));

  // Actionable IFRA lists
  const rowByKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const ifraIssues = analysis.ifra.results.filter((r) => r.status === 'over' || r.status === 'warn');
  const ifraUnknown = analysis.ifra.results.filter((r) => r.status === 'unknown');

  const cumulative = useMemo(() => {
    if (!constituents || !Object.keys(constituents).length) {
      return { rows: [], groups: [], unchecked: 0, worst: 'ok' as IfraStatus };
    }
    return cumulativeIfra(
      rows
        .filter((row) => row.material_id)
        .map((row) => {
          const material = by.get(row.material_id);
          const raw = rawById.get(row.material_id);
          const annex =
            annexByMaterial?.[row.material_id] ??
            (raw?.parent_id ? annexByMaterial?.[raw.parent_id] : undefined);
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
    );
  }, [rows, by, rawById, constituents, annexByMaterial, category]);

  const cumulativeIssues = [
    ...cumulative.rows
      .filter((r) => r.status === 'over' || r.status === 'warn')
      .map((r) => ({
        key: `cas:${r.cas}`,
        label: r.label,
        pct: r.pct,
        limitPct: r.limitPct,
        status: r.status,
        note: r.from.map((s) => `${s.name} ${fmt(s.pct, 3)}%`).join(' + '),
      })),
    ...cumulative.groups
      .filter((g) => g.status === 'over' || g.status === 'warn')
      .map((g) => ({
        key: `grp:${g.label}`,
        label: g.label,
        pct: g.pct,
        limitPct: g.limitPct,
        status: g.status,
        note: L.cumGroup,
      })),
  ];
  const totalIfraIssues = ifraIssues.length + cumulativeIssues.length;

  const compareItems =
    compareVersion != null ? (history.find((entry) => entry.version === compareVersion)?.items ?? []) : [];
  const diff =
    compareVersion != null
      ? diffItems(
          compareItems.map((item) => ({ id: item.material_id, grams: item.grams })),
          rows.map((row) => ({ id: row.material_id, grams: num(row.grams) ?? 0 })),
        )
      : null;
  const changed =
    diff?.rows.filter((row) => Math.abs(row.delta) > 0.0005 || Math.abs(row.pctB - row.pctA) > 0.01) ?? [];

  const ifraTip = (status: IfraStatus, actualPct: number, limitPct: number | null) => {
    const amount = limitPct != null ? `${fmt(actualPct, 3)}% / ${fmt(limitPct, 2)}%` : `${fmt(actualPct, 3)}%`;
    const note =
      status === 'over'
        ? L.ifraOver
        : status === 'warn'
          ? L.ifraWarn
          : status === 'unknown'
            ? L.ifraUnknown
            : status === 'none'
              ? L.ifraNoStandard
              : L.ifraOk;
    return `IFRA ${category} · ${amount} — ${note}`;
  };

  const materialEditHref = (materialId: string, anchor = '#m-ifra') => {
    const raw = rawById.get(materialId);
    const ruleTargetId = anchor === '#m-ifra' && raw?.ifra == null && raw?.parent_id ? raw.parent_id : materialId;
    return `/app/materials/edit/${ruleTargetId}${anchor}`;
  };

  const tierTitle = (tier: Tier) => {
    if (tier === 'top') return nl ? 'Topnoten' : 'Top notes';
    if (tier === 'heart') return nl ? 'Hartnoten' : 'Heart notes';
    return nl ? 'Basisnoten' : 'Base notes';
  };

  const tierShort = (tier: Tier) => {
    if (tier === 'top') return L.noteTop;
    if (tier === 'heart') return L.noteHeart;
    return L.noteBase;
  };

  const renderScaleRow = (row: Row, showInlineTier: boolean) => {
    const material = by.get(row.material_id);
    const result = ifra.get(row.key);
    const message = errors[row.key];
    const isHighlighted = highlightKey === row.key;
    const isEditing = editingRowKey === row.key || !row.material_id;
    const status = result?.status;
    const gramsNum = num(row.grams) ?? 0;
    const inStock = material ? stock[material.id] : undefined;
    const isShort = inStock != null && gramsNum > inStock;
    const famLabel = material ? scentLabel(material.family, locKey) : '';
    const strength = material?.strength;
    const odor = material?.odorDesc?.trim() || '';

    const metaTokens: { key: string; node: React.ReactNode }[] = [];
    if (showInlineTier && material) {
      if (material.isSolvent) {
        metaTokens.push({
          key: 'tier',
          node: <span className="text-muted">{nl ? 'Oplosmiddel' : 'Solvent'}</span>,
        });
      } else if (material.notePosition) {
        metaTokens.push({
          key: 'tier',
          node: (
            <span className={cx('font-medium', TIER_TEXT_CLS[material.notePosition])}>
              {tierShort(material.notePosition)}
            </span>
          ),
        });
      }
    }
    if (famLabel) {
      metaTokens.push({
        key: 'fam',
        node: <span className="text-ink/75">{famLabel}</span>,
      });
    }
    if (strength != null && strength >= 1 && strength <= 4) {
      const sText = `${L.strength}: ${L[`strength${strength}`] ?? `${strength}/4`}`;
      metaTokens.push({
        key: 'str',
        node: <StrengthBars level={strength} title={sText} />,
      });
    }
    if (inStock != null) {
      metaTokens.push({
        key: 'stock',
        node: isShort ? (
          <span className="font-mono font-medium text-danger tabular-nums">
            {nl ? 'tekort' : 'short'} ({fmt(inStock, inStock >= 10 ? 1 : 2)}g)
          </span>
        ) : (
          <span className="font-mono tabular-nums" title={L.colStock}>
            {fmt(inStock, inStock >= 10 ? 1 : 2)}g
          </span>
        ),
      });
    }
    if (material && !material.isSolvent && !material.notePosition) {
      metaTokens.push({
        key: 'setpos',
        node: (
          <Link
            href={materialEditHref(row.material_id, '')}
            className="text-accent-ink hover:underline"
          >
            {nl ? 'Positie instellen' : 'Set position'}
          </Link>
        ),
      });
    }

    return (
      <div
        key={row.key}
        className={cx(
          'grid grid-cols-[minmax(0,1fr)_70px_56px_30px_28px] items-start gap-1.5 px-3 py-2.5 transition-colors sm:grid-cols-[minmax(0,1fr)_78px_60px_34px_28px] sm:gap-2 sm:px-3.5',
          isHighlighted ? 'bg-tint/60' : 'hover:bg-fill/30',
        )}
      >
        <div className="min-w-0">
          {isEditing ? (
            <MaterialPicker
              id={`lab-m-${row.key}`}
              value={row.material_id}
              options={pickerOptions}
              tierLabels={pickerTierLabels}
              inFormulaIds={usedMaterialIds}
              autoFocus={editingRowKey === row.key}
              onCancel={() => {
                if (row.material_id) setEditingRowKey(null);
              }}
              onChange={(id) => {
                setRow(row.key, { material_id: id });
                setPctDraft({});
                setEditingRowKey(null);
              }}
              placeholder={L.pickMaterial}
              empty={L.matNoResults.replace('{q}', '…')}
            />
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="size-2 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: gramsNum > 0 ? color(row.key) : 'var(--line)' }}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() => setEditingRowKey(row.key)}
                  title={nl ? 'Klik om grondstof te wisselen' : 'Click to swap material'}
                  className="group/name inline-flex min-w-0 cursor-pointer items-center gap-1 bg-transparent p-0 text-left text-[13.5px] leading-snug font-medium text-ink transition-colors hover:text-accent-ink"
                >
                  <span className="truncate">{material?.name ?? L.pickMaterial}</span>
                  <ArrowLeftRight
                    className="size-3 shrink-0 text-muted opacity-0 transition-opacity group-hover/name:opacity-100"
                    aria-hidden="true"
                  />
                </button>
                {material && material.dilutionPct < 100 && (
                  <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                    {material.dilutionPct}%
                  </span>
                )}
                {row.flag && (
                  <button
                    type="button"
                    onClick={() => setRow(row.key, { flag: null })}
                    title={nl ? 'Markering wissen' : 'Clear flag'}
                    className={cx(
                      'inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-semibold whitespace-nowrap transition-opacity hover:opacity-75',
                      row.flag === 'strong' ? 'text-tier-top' : 'text-accent-ink',
                    )}
                  >
                    <span>· {row.flag === 'strong' ? L.flagStrong : L.flagWeak}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </div>

              {metaTokens.length > 0 && (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-3.5 text-[11px] text-muted">
                  {metaTokens.map((tok, idx) => (
                    <span key={tok.key} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      {tok.node}
                    </span>
                  ))}
                </div>
              )}

              {odor && (
                <p
                  title={odor}
                  className="mt-0.5 mb-0 line-clamp-2 pl-3.5 text-[11.5px] leading-snug text-muted"
                >
                  {odor}
                </p>
              )}
            </>
          )}

          {(message || pctErrors[row.key]) && (
            <div className="mt-1 flex flex-wrap gap-x-2 pl-3.5 text-[11px] text-danger">
              {message && <span>{message}</span>}
              {pctErrors[row.key] && <span>{pctErrors[row.key]}</span>}
            </div>
          )}
        </div>

        <Input
          id={`lab-g-${row.key}`}
          type="text"
          inputMode="decimal"
          value={row.grams}
          placeholder="0"
          aria-label={`${L.colGrams}: ${material?.name ?? ''}`}
          aria-invalid={Boolean(message)}
          className="!h-8 !px-2 text-right font-mono text-[12.5px] tabular-nums"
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
          placeholder="0"
          aria-label={`${L.labPct}: ${material?.name ?? ''}`}
          aria-invalid={Boolean(pctErrors[row.key])}
          className="!h-8 !px-1.5 text-right font-mono text-[12.5px] tabular-nums"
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

        <div className="flex h-8 items-center justify-center">
          {result && status ? (
            status === 'over' || status === 'warn' || status === 'unknown' ? (
              <Link
                href={materialEditHref(row.material_id)}
                title={ifraTip(status, result.actualPct, result.limitPct)}
                aria-label={ifraTip(status, result.actualPct, result.limitPct)}
                className={cx(
                  'grid size-6 place-items-center rounded-control text-[11px] font-bold no-underline transition-transform hover:scale-105 hover:no-underline',
                  IFRA_STATUS_CLS[status],
                )}
              >
                {IFRA_STATUS_ICON[status]}
              </Link>
            ) : (
              <span
                title={ifraTip(status, result.actualPct, result.limitPct)}
                aria-label={ifraTip(status, result.actualPct, result.limitPct)}
                className={cx(
                  'grid size-6 place-items-center rounded-control text-[11px] font-bold',
                  IFRA_STATUS_CLS[status],
                )}
              >
                {IFRA_STATUS_ICON[status]}
              </span>
            )
          ) : (
            <span className="text-[11px] text-muted">–</span>
          )}
        </div>

        <div className="flex h-8 items-center justify-center">
          <button
            type="button"
            onClick={() => removeRow(row.key)}
            aria-label={`${L.removeLine}: ${material?.name ?? ''}`}
            className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Compact single-row control ribbon: version, inline diff toggle, IFRA category, organ toggle */}
      <div className="mb-4 rounded-card border border-line bg-surface px-3.5 py-2 backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Mobile/tablet organ toggle */}
            <button
              type="button"
              onClick={() => setMobileOrganOpen((v) => !v)}
              aria-expanded={mobileOrganOpen}
              className={cx(
                'inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors xl:hidden',
                mobileOrganOpen
                  ? 'border-accent bg-tint text-accent-ink'
                  : 'border-line bg-solid text-ink hover:bg-fill',
              )}
            >
              {mobileOrganOpen ? (
                <PanelLeftClose className="size-3.5" aria-hidden="true" />
              ) : (
                <PanelLeftOpen className="size-3.5" aria-hidden="true" />
              )}
              <span>{nl ? 'Geurenorgel' : 'Scent organ'}</span>
            </button>

            {/* Desktop organ toggle (shown cleanly when collapsed so reopening is effortless) */}
            {!desktopOrganOpen && (
              <button
                type="button"
                onClick={() => setDesktopOrganOpen(true)}
                className="hidden h-7 items-center gap-1.5 rounded-control border border-line bg-solid px-2.5 text-[12px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-fill xl:inline-flex"
              >
                <PanelLeftOpen className="size-3.5" aria-hidden="true" />
                <span>{nl ? 'Geurenorgel' : 'Scent organ'}</span>
              </button>
            )}

            {versions.length > 1 ? (
              <div className="inline-flex items-center gap-1.5">
                <Select
                  aria-label={L.version}
                  value={version.version}
                  disabled={dirty || saving || navPending}
                  className="!h-7 !w-auto !px-2 text-[12px] font-semibold"
                  onChange={(event) => {
                    const nextV = event.target.value;
                    startNav(() => {
                      router.push(`/app/atelier/${formula.id}?tab=lab&v=${nextV}`);
                    });
                  }}
                >
                  {versions.map((item) => (
                    <option key={item.id} value={item.version}>
                      {L.version} {item.version}
                    </option>
                  ))}
                </Select>
                {navPending && <Loader2 className="size-3.5 animate-spin text-accent-ink" aria-hidden="true" />}
              </div>
            ) : (
              <span className="text-[13px] font-semibold text-ink whitespace-nowrap">
                {L.version} {version.version}
              </span>
            )}

            <span className="text-[12px] text-muted whitespace-nowrap">
              {new Date(version.created_at).toLocaleDateString(loc)}
            </span>

            <Button
              size="sm"
              variant="outline"
              className="!h-7 !px-2.5 text-[12px]"
              onClick={more}
              disabled={saving || navPending}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {L.newVersion}
            </Button>

            {versions.length > 1 && (
              <div className="flex items-center gap-1 border-l border-line pl-2">
                <GitCompare className="size-3.5 text-muted" aria-hidden="true" />
                <Select
                  aria-label={L.diffPick}
                  value={compareVersion ?? ''}
                  className="!h-7 !w-auto !bg-transparent !px-1.5 text-[12px] text-muted"
                  onChange={(event) => setCompareVersion(Number(event.target.value))}
                >
                  {versions
                    .filter((item) => item.version !== version.version)
                    .map((item) => (
                      <option key={item.id} value={item.version}>
                        v{item.version}
                      </option>
                    ))}
                </Select>
                <button
                  type="button"
                  onClick={() => setDiffOpen((v) => !v)}
                  aria-expanded={diffOpen}
                  className={cx(
                    'inline-flex h-7 items-center gap-1 rounded-control px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
                    changed.length
                      ? 'bg-tint text-accent-ink hover:brightness-95'
                      : 'text-muted hover:bg-fill hover:text-ink',
                  )}
                >
                  <span className="tabular-nums">
                    {changed.length
                      ? L.labDiffRows.replace('{n}', String(changed.length))
                      : L.labDiffSame.replace('{n}', String(compareVersion ?? ''))}
                  </span>
                  {changed.length > 0 &&
                    (diffOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />)}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {saving && (
              <span className="inline-flex items-center gap-1 text-[11.5px] text-muted whitespace-nowrap">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                {nl ? 'Bewaren…' : 'Saving…'}
              </span>
            )}
            <label className="flex items-center gap-1.5 text-[12px] text-muted">
              <span className="whitespace-nowrap">{L.ifraCategory}</span>
              <Select
                value={category}
                aria-label={L.ifraCategory}
                className="!h-7 !w-auto !px-2 text-[12px] font-medium text-ink"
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
          </div>
        </div>

        {/* Collapsible compact version diff */}
        {diffOpen && diff && changed.length > 0 && (
          <div className="mt-2.5 overflow-x-auto border-t border-line pt-2.5">
            <table className="w-full border-collapse text-[12px]">
              <thead>
                <tr className="text-left text-[11px] font-medium text-muted">
                  <th className="py-1 pr-3 font-medium">{L.colMaterial}</th>
                  <th className="px-2 py-1 text-right font-medium">v{compareVersion}</th>
                  <th className="px-2 py-1 text-right font-medium">v{version.version}</th>
                  <th className="py-1 pl-2 text-right font-medium">{L.diffDelta}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60 font-mono tabular-nums">
                {changed.map((change) => (
                  <tr key={change.id}>
                    <td className="py-1 pr-3 font-sans text-ink">{by.get(change.id)?.name ?? '—'}</td>
                    <td className="px-2 py-1 text-right text-muted">
                      {fmt(change.gramsA, decimals)}g ({fmt(change.pctA, 1)}%)
                    </td>
                    <td className="px-2 py-1 text-right text-ink">
                      {fmt(change.gramsB, decimals)}g ({fmt(change.pctB, 1)}%)
                    </td>
                    <td className={cx('py-1 pl-2 text-right font-medium', change.delta > 0 ? 'text-tier-top' : 'text-success')}>
                      {change.delta > 0 ? '+' : ''}
                      {fmt(change.delta, decimals)}g
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line font-mono text-[11px] font-semibold tabular-nums">
                  <td className="pt-1.5 pr-3 font-sans">{L.diffTotal}</td>
                  <td className="px-2 pt-1.5 text-right text-muted">{fmt(diff.totalA, decimals)}g</td>
                  <td className="px-2 pt-1.5 text-right text-ink">{fmt(diff.totalB, decimals)}g</td>
                  <td className={cx('pt-1.5 pl-2 text-right', diff.totalB - diff.totalA > 0 ? 'text-tier-top' : 'text-success')}>
                    {diff.totalB - diff.totalA > 0 ? '+' : ''}
                    {fmt(diff.totalB - diff.totalA, decimals)}g
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* 3-Zone Perfumer Workbench: [Organ | Formula Scale | Live Overview] */}
      <div
        className={cx(
          'grid items-start gap-4 transition-opacity duration-150',
          desktopOrganOpen
            ? 'lg:grid-cols-[minmax(0,1fr)_272px] xl:grid-cols-[268px_minmax(0,1fr)_268px] 2xl:grid-cols-[296px_minmax(0,1fr)_288px]'
            : 'lg:grid-cols-[minmax(0,1fr)_272px] xl:grid-cols-[minmax(0,1fr)_288px]',
          navPending && 'pointer-events-none opacity-55',
        )}
      >
        {/* LEFT (sticky on xl, collapsible full-width shelf on < xl): Browseable Scent Organ */}
        <div
          className={cx(
            'min-w-0 lg:col-span-2 xl:col-span-1',
            mobileOrganOpen ? 'block' : 'hidden',
            desktopOrganOpen ? 'xl:block' : 'xl:hidden',
          )}
        >
          <MaterialOrgan
            items={organItems}
            tierFilter={organTier}
            onTierFilterChange={setOrganTier}
            searchInputRef={organSearchRef}
            onAdd={addMaterial}
            onFocusExisting={focusMaterialInFormula}
            onCollapse={() => {
              if (window.innerWidth >= 1280) setDesktopOrganOpen(false);
              else setMobileOrganOpen(false);
            }}
            locale={locale}
            L={L}
            decimals={decimals}
            fmt={fmt}
          />
        </div>

        {/* CENTER (dominant focal anchor): On the Scale */}
        <div className="min-w-0 space-y-3">
          <section
            className="overflow-hidden rounded-card border border-line bg-solid shadow-soft"
            aria-labelledby="lab-scale"
          >
            {/* Primary card header: title + Piramide / Lijst toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5 sm:px-4">
              <div className="flex items-baseline gap-2">
                <h2 id="lab-scale" className="text-[15px] font-semibold">
                  {L.labBoardTitle}
                </h2>
                <span className="font-mono text-[12px] text-muted tabular-nums">{rows.length}</span>
              </div>

              <div
                className="inline-flex items-center gap-0.5 rounded-control bg-fill p-0.5"
                role="group"
                aria-label={nl ? 'Weergave' : 'View'}
              >
                {(
                  [
                    ['pyramid', nl ? 'Piramide' : 'Pyramid'],
                    ['list', nl ? 'Lijst' : 'List'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={scaleView === key}
                    onClick={() => setScaleView(key)}
                    className={cx(
                      'rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors',
                      scaleView === key ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Target weight toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-fill/20 px-3.5 py-2 sm:px-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted">{L.labTarget}</span>
                {TARGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetInput(activeTarget === preset ? '' : String(preset))}
                    aria-pressed={activeTarget === preset}
                    className={cx(
                      'h-6 rounded-control border px-2 font-mono text-[11px] whitespace-nowrap tabular-nums transition-colors',
                      activeTarget === preset
                        ? 'border-accent bg-tint font-semibold text-accent-ink'
                        : 'border-line bg-solid text-muted hover:text-ink',
                    )}
                  >
                    {preset}g
                  </button>
                ))}
                <div className="flex items-center gap-1">
                  <Input
                    type="text"
                    inputMode="decimal"
                    aria-label={L.labTarget}
                    placeholder={L.labTargetAuto}
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    className="!h-6 !w-14 !px-1.5 text-right font-mono text-[11px] tabular-nums"
                  />
                  <span className="text-[11px] text-muted">g</span>
                </div>
              </div>
              {totals.totalGrams > 0 && activeTarget != null && Math.abs(activeTarget - totals.totalGrams) > 0.01 && (
                <button
                  type="button"
                  onClick={() => scaleToTarget(activeTarget)}
                  className="h-6 rounded-control border border-accent/35 bg-tint px-2.5 text-[11px] font-medium text-accent-ink whitespace-nowrap transition-colors hover:brightness-95"
                >
                  {L.labScaleTo.replace('{g}', fmt(activeTarget, Number.isInteger(activeTarget) ? 0 : decimals))}
                </button>
              )}
            </div>

            {/* Scent ideas quick-load strip from Inspiration tab */}
            {(pyramidMatches.ready.length > 0 || pyramidMatches.missing.length > 0) && (
              <div className="border-b border-line bg-tint/30 px-3.5 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] font-medium text-ink">
                    <span>{L.labPyramidTitle}</span>
                    {pyramidMatches.missing.length > 0 && (
                      <span className="ml-1.5 text-[11px] font-normal text-muted">
                        · {L.labPyramidMissing.replace('{n}', String(pyramidMatches.missing.length))}
                      </span>
                    )}
                  </div>
                  {pyramidMatches.ready.length > 0 && (
                    <Button
                      size="sm"
                      variant="tinted"
                      onClick={() => loadPyramidItems(pyramidMatches.ready.map((x) => x.material))}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      {L.labPyramidLoadAll.replace('{n}', String(pyramidMatches.ready.length))}
                    </Button>
                  )}
                </div>

                {pyramidMatches.ready.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {pyramidMatches.ready.map(({ idea, material }) => (
                      <button
                        key={idea.id}
                        type="button"
                        onClick={() => loadPyramidItems([material])}
                        className="inline-flex items-center gap-1 rounded-control border border-line bg-solid px-2 py-1 text-[11.5px] font-medium text-ink transition-colors hover:border-accent/50 hover:bg-fill"
                      >
                        <Plus className="size-3 text-accent-ink" aria-hidden="true" />
                        <span>{material.name}</span>
                        <span className={cx('text-[10.5px] font-normal', TIER_TEXT_CLS[idea.position])}>
                          · {tierShort(idea.position)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {pyramidMatches.missing.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    {pyramidMatches.missing.map((m) => {
                      const qp = new URLSearchParams({
                        name: m.name,
                        pos: m.position,
                        lookup: '1',
                        returnTo: `/app/atelier/${formula.id}?tab=lab&v=${version.version}`,
                      });
                      if (m.family) qp.set('family', m.family);
                      return (
                        <Link
                          key={m.id}
                          href={`/app/materials/edit/new?${qp.toString()}`}
                          className="inline-flex items-center gap-1 rounded-control border border-dashed border-line bg-solid/80 px-2 py-1 font-medium text-accent-ink transition-colors hover:border-accent/50 hover:bg-solid hover:no-underline"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                          <span>{m.name}</span>
                          <span className={cx('text-[10.5px] font-normal', TIER_TEXT_CLS[m.position])}>
                            · {tierShort(m.position)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Scale table header */}
            {rows.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)_70px_56px_30px_28px] items-center gap-1.5 border-b border-line bg-fill/40 px-3 py-1.5 text-[11px] font-medium text-muted sm:grid-cols-[minmax(0,1fr)_78px_60px_34px_28px] sm:gap-2 sm:px-3.5">
                <span>{nl ? 'Grondstof & geur' : 'Material & scent'}</span>
                <span className="text-right">{L.colGrams}</span>
                <span className="text-right">{L.labPct}</span>
                <span className="text-center">IFRA</span>
                <span />
              </div>
            )}

            {/* Formula rows: grouped by Pyramid (default) or flat List */}
            {scaleView === 'pyramid' ? (
              <div>
                {TIERS.map((tier) => {
                  const tierRows = groupedScaleRows[tier];
                  const tierGrams = tierRows.reduce((sum, r) => sum + Math.max(0, num(r.grams) ?? 0), 0);
                  const tierPure = analysis.pyramid[tier].reduce((sum, n) => sum + n.weight, 0);
                  const tierShare = totalTierPureWeight > 0 ? Math.round((tierPure / totalTierPureWeight) * 100) : 0;

                  return (
                    <div key={tier} className="border-b border-line last:border-b-0">
                      <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3 py-1.5 sm:px-3.5">
                        <div className="flex min-w-0 items-baseline gap-2 text-[11.5px]">
                          <span className={cx('font-semibold', TIER_TEXT_CLS[tier])}>{tierTitle(tier)}</span>
                          {tierRows.length > 0 && (
                            <span className="font-mono text-[11px] text-muted tabular-nums">
                              {tierShare > 0 ? `${tierShare}% · ` : ''}
                              {fmt(tierGrams, decimals)}g
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openOrganForTier(tier)}
                          className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-accent-ink whitespace-nowrap hover:underline"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                          <span>{tierShort(tier)}</span>
                        </button>
                      </div>

                      {tierRows.length > 0 ? (
                        <div className="divide-y divide-line/70">
                          {tierRows.map((row) => renderScaleRow(row, false))}
                        </div>
                      ) : (
                        <div className="px-3 py-2.5 text-[12px] text-muted sm:px-3.5">
                          {nl
                            ? `Nog geen ${tierTitle(tier).toLowerCase()} — klik op een grondstof in het geurenorgel.`
                            : `No ${tierTitle(tier).toLowerCase()} yet — pick one from the scent organ.`}
                        </div>
                      )}
                    </div>
                  );
                })}

                {groupedScaleRows.unplaced.length > 0 && (
                  <div className="border-b border-line last:border-b-0">
                    <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3 py-1.5 sm:px-3.5">
                      <div className="flex items-baseline gap-2 text-[11.5px]">
                        <span className="font-semibold text-muted">
                          {nl ? 'Zonder positie' : 'No position'}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {groupedScaleRows.unplaced.length}
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-line/70">
                      {groupedScaleRows.unplaced.map((row) => renderScaleRow(row, false))}
                    </div>
                  </div>
                )}

                {groupedScaleRows.solvent.length > 0 && (
                  <div className="border-b border-line last:border-b-0">
                    <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3 py-1.5 sm:px-3.5">
                      <div className="flex items-baseline gap-2 text-[11.5px]">
                        <span className="font-semibold text-muted">
                          {nl ? 'Oplosmiddel' : 'Solvent'}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {fmt(
                            groupedScaleRows.solvent.reduce((s, r) => s + Math.max(0, num(r.grams) ?? 0), 0),
                            decimals,
                          )}
                          g
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-line/70">
                      {groupedScaleRows.solvent.map((row) => renderScaleRow(row, false))}
                    </div>
                  </div>
                )}
              </div>
            ) : rows.length > 0 ? (
              <div className="divide-y divide-line">
                {rows.map((row) => renderScaleRow(row, true))}
              </div>
            ) : (
              <div className="px-4 py-8 text-center text-[13px] text-muted">{L.emptyFormula}</div>
            )}

            {/* Quick-add material + Alcohol top-up footer */}
            <div className="space-y-2.5 border-t border-line bg-fill/25 p-3 sm:px-3.5">
              <div>
                <label className="sr-only" htmlFor="lab-pick">
                  {L.pickMaterial}
                </label>
                <MaterialPicker
                  id="lab-pick"
                  value=""
                  options={pickerOptions}
                  tierLabels={pickerTierLabels}
                  inFormulaIds={usedMaterialIds}
                  onChange={addMaterial}
                  placeholder={
                    nl
                      ? '+ Snel toevoegen op naam, geur of familie…'
                      : '+ Quick add by name, scent or family…'
                  }
                  empty={L.matNoResults.replace('{q}', '…')}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                {solventOptions.length > 0 ? (
                  <>
                    <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
                      <Droplets className="size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                      {solventOptions.length > 1 ? (
                        <Select
                          aria-label={L.addSolvent}
                          value={activeSolvent?.id ?? ''}
                          onChange={(e) => setSelectedSolventId(e.target.value)}
                          className="!h-7 !w-auto max-w-[200px] !px-2 text-[12px]"
                        >
                          {solventOptions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="truncate font-medium text-ink">{activeSolvent?.name}</span>
                      )}
                    </div>

                    {remainingGrams > 0.001 ? (
                      <Button variant="tinted" size="sm" onClick={fillRestWithSolvent}>
                        {L.labFillRest.replace('{g}', fmt(remainingGrams, decimals))}
                      </Button>
                    ) : (
                      <Button
                        variant="quiet"
                        size="sm"
                        onClick={() => {
                          if (!activeSolvent) return;
                          addMaterial(activeSolvent.id);
                        }}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        {L.addSolvent}
                      </Button>
                    )}
                  </>
                ) : (
                  <div className="flex w-full items-center justify-between gap-2 text-[12px] text-muted">
                    <span>{L.labNoSolvent}</span>
                    <Link
                      href={`/app/materials/edit/new?kind=solvent&returnTo=${encodeURIComponent(`/app/atelier/${formula.id}?tab=lab&v=${version.version}`)}`}
                      className="inline-flex items-center gap-1 font-medium text-accent-ink"
                    >
                      {L.labAddSolventLink}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Actionable IFRA Alerts */}
          {totalIfraIssues > 0 && (
            <section
              className="rounded-card border border-danger/30 bg-danger/8 p-3.5 text-[12px]"
              role="status"
              aria-label={L.ifraTitle}
            >
              <div className="mb-2 flex items-center gap-2 font-semibold text-danger">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {L.ifraTitle} {category} · {L.labIfraAttention.replace('{n}', String(totalIfraIssues))}
                </span>
              </div>
              <ul className="m-0 list-none space-y-1.5 p-0">
                {ifraIssues.map((res) => {
                  const row = rowByKey.get(res.id);
                  const matId = row?.material_id ?? '';
                  const detail =
                    res.status === 'over' && res.limitPct != null
                      ? L.labIfraExceed
                          .replace('{actual}', fmt(res.actualPct, 3))
                          .replace('{limit}', fmt(res.limitPct, 2))
                      : res.limitPct != null
                        ? L.labIfraClose
                            .replace('{actual}', fmt(res.actualPct, 3))
                            .replace('{limit}', fmt(res.limitPct, 2))
                        : `${fmt(res.actualPct, 3)}%`;

                  return (
                    <li
                      key={res.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-solid/80 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">{res.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-muted tabular-nums">{detail}</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        {row && (
                          <button
                            type="button"
                            onClick={() => focusRow(row.key)}
                            className="text-[11px] font-medium text-accent-ink hover:underline"
                          >
                            {L.labIfraFocus}
                          </button>
                        )}
                        {matId && (
                          <Link
                            href={materialEditHref(matId)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-danger hover:underline"
                          >
                            {L.labIfraRuleLink}
                            <ExternalLink className="size-3" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
                {cumulativeIssues.map((issue) => {
                  const detail =
                    issue.status === 'over'
                      ? L.labIfraExceed
                          .replace('{actual}', fmt(issue.pct, 3))
                          .replace('{limit}', fmt(issue.limitPct, 2))
                      : L.labIfraClose
                          .replace('{actual}', fmt(issue.pct, 3))
                          .replace('{limit}', fmt(issue.limitPct, 2));
                  return (
                    <li
                      key={issue.key}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-solid/80 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-ink">{issue.label}</span>
                        <span className="ml-2 font-mono text-[11px] text-muted tabular-nums">{detail}</span>
                        {issue.note && (
                          <span className="block truncate text-[11px] text-muted">{issue.note}</span>
                        )}
                      </div>
                      <span
                        className={cx(
                          'inline-flex h-5 min-w-5 items-center justify-center rounded-control px-1.5 text-[10px] font-semibold',
                          IFRA_STATUS_CLS[issue.status],
                        )}
                      >
                        {IFRA_STATUS_ICON[issue.status]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Unknown IFRA limits notice */}
          {ifraUnknown.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface px-3.5 py-2 text-[12px] text-muted">
              <span>
                {L.ifraTitle} {category}: {L.labIfraUnknown.replace('{n}', String(ifraUnknown.length))}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {ifraUnknown.slice(0, 3).map((res) => {
                  const row = rowByKey.get(res.id);
                  if (!row?.material_id) return null;
                  return (
                    <Link
                      key={res.id}
                      href={materialEditHref(row.material_id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink"
                    >
                      {res.name}
                      <ExternalLink className="size-2.5" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stock alert */}
          {tracked.length > 0 && (
            <div
              className={cx(
                'flex items-center gap-2 rounded-card border px-3.5 py-2 text-[12px]',
                shortage.length
                  ? 'border-danger/30 bg-danger/8 text-danger'
                  : 'border-line bg-surface text-muted',
              )}
              role="status"
            >
              {shortage.length ? (
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
              )}
              <span>
                {shortage.length ? L.stockMissing.replace('{n}', String(shortage.length)) : L.stockOk}
              </span>
            </div>
          )}
        </div>

        {/* RIGHT: Compact Live Test Tube + Pyramid Balance & Scent Profile + Telemetry */}
        <aside className="min-w-0 space-y-3.5">
          <section className="rounded-card border border-line bg-surface p-3.5 backdrop-blur-xl">
            <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-3">
              <CompactTestTube
                layers={rows.flatMap((row) => {
                  const material = by.get(row.material_id);
                  const grams = num(row.grams) ?? 0;
                  return material && grams > 0
                    ? [{ key: row.key, name: material.name, color: color(row.key), grams }]
                    : [];
                })}
                capacity={vesselCapacity}
                totalGrams={totals.totalGrams}
                label={`${L.labBeaker}: ${fmt(totals.totalGrams, decimals)} g`}
                fmt={fmt}
                decimals={decimals}
              />

              <div className="min-w-0 divide-y divide-line">
                <div className="pb-2">
                  <span className="block text-[11px] text-muted">{L.totalGrams}</span>
                  <span className="font-mono text-[16px] font-bold text-ink tabular-nums">
                    {fmt(totals.totalGrams, decimals)} g
                  </span>
                </div>
                <div className="py-2">
                  <span className="block text-[11px] text-muted">{L.concentrate}</span>
                  <span className="font-mono text-[15px] font-bold text-ink tabular-nums">
                    {fmt(totals.concentratePct, 1)}%
                  </span>
                  {defaults?.targetConcentratePct != null && (
                    <span className="block font-mono text-[10.5px] text-muted tabular-nums">
                      {L.labTargetConcRef} {fmt(defaults.targetConcentratePct, 1)}%
                    </span>
                  )}
                </div>
                <div className="pt-2">
                  <span className="block text-[11px] text-muted">{L.costTitle}</span>
                  <span className="block font-mono text-[14px] font-semibold text-ink tabular-nums">
                    {money(analysis.cost.total)}
                  </span>
                  {analysis.cost.perMl != null && analysis.cost.total > 0 && (
                    <span className="block font-mono text-[10.5px] text-muted tabular-nums">
                      {money(analysis.cost.perMl, 3)} / ml
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <h2 className="text-[14px] font-semibold">{L.fNotesTitle}</h2>
              {totals.concentratePct > 0 && (
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {fmt(totals.concentratePct, 1)}%
                </span>
              )}
            </div>
            <NotesPyramid
              analysis={analysis}
              familyProfile={familyProfile}
              onFocusRow={focusRow}
              nl={nl}
              L={L}
            />
          </section>

          <section className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
            <h2 className="mb-2 text-[14px] font-semibold">{L.influenceTitle}</h2>
            {analysis.influence.length ? (
              <div>
                {analysis.influence.slice(0, 4).map((item) => (
                  <TelemetryBar
                    key={item.key}
                    label={item.name}
                    share={item.share * 100}
                    suffix={`${Math.round(item.share * 100)}%`}
                    color={color(item.key)}
                  />
                ))}
              </div>
            ) : (
              <p className="m-0 text-[12px] text-muted">{L.noNotes}</p>
            )}
            {(analysis.projection != null || analysis.longevityHours != null) && (
              <div className="mt-3 space-y-1 border-t border-line pt-2.5">
                {analysis.projection != null && (
                  <TelemetryBar
                    label={L.projectionEst}
                    share={(analysis.projection / 5) * 100}
                    suffix={`${fmt(analysis.projection, 1)} / 5`}
                  />
                )}
                {analysis.longevityHours != null && (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-muted">{L.longevityEst}</span>
                    <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                      ~{fmt(analysis.longevityHours, 1)} {L.hours}
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>

          {totals.totalGrams > 0 && (cumulative.rows.length > 0 || cumulative.groups.length > 0) && (
            <section className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
              <details open={cumulative.worst === 'over' || cumulative.worst === 'warn'}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="text-[14px] font-semibold text-ink">{L.cumTitle}</span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cx(
                        'inline-flex h-5 min-w-5 items-center justify-center rounded-control px-1.5 text-[10px] font-semibold',
                        IFRA_STATUS_CLS[cumulative.worst],
                      )}
                    >
                      {IFRA_STATUS_ICON[cumulative.worst]}
                    </span>
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      {cumulative.rows.length}
                    </span>
                  </span>
                </summary>
                <p className="mt-2 mb-2.5 text-[11px] leading-snug text-muted">{L.cumHelp}</p>
                <div className="divide-y divide-line">
                  {cumulative.groups.map((group) => (
                    <div key={`g:${group.label}`} className="flex items-start justify-between gap-2 py-1.5 text-[12px] first:pt-0">
                      <div className="min-w-0">
                        <span
                          className={cx(
                            'block truncate font-semibold',
                            group.status === 'over'
                              ? 'text-danger'
                              : group.status === 'warn'
                                ? 'text-tier-top'
                                : 'text-ink',
                          )}
                        >
                          {group.label}
                        </span>
                        <span className="block text-[10px] text-muted">{L.cumGroup}</span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                        <strong
                          className={cx(
                            'font-medium',
                            group.status === 'over'
                              ? 'text-danger'
                              : group.status === 'warn'
                                ? 'text-tier-top'
                                : 'text-ink',
                          )}
                        >
                          {fmt(group.pct, 3)}%
                        </strong>{' '}
                        / {fmt(group.limitPct, 2)}%
                      </span>
                    </div>
                  ))}
                  {cumulative.rows.map((result) => (
                    <div key={result.cas} className="flex items-start justify-between gap-2 py-1.5 text-[12px] first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <span
                          className={cx(
                            'block truncate font-medium',
                            result.status === 'over'
                              ? 'text-danger'
                              : result.status === 'warn'
                                ? 'text-tier-top'
                                : 'text-ink',
                          )}
                        >
                          {result.label}
                        </span>
                        <span className="block truncate text-[10px] text-muted">
                          {result.from.map((s) => `${s.name} ${fmt(s.pct, 3)}%`).join(' + ')}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                        <strong
                          className={cx(
                            'font-medium',
                            result.status === 'over'
                              ? 'text-danger'
                              : result.status === 'warn'
                                ? 'text-tier-top'
                                : 'text-ink',
                          )}
                        >
                          {fmt(result.pct, 3)}%
                        </strong>{' '}
                        / {fmt(result.limitPct, 2)}%
                      </span>
                    </div>
                  ))}
                </div>
                {cumulative.unchecked > 0 && (
                  <p className="mt-2 border-t border-line pt-2 text-[11px] text-muted">
                    {L.cumUnchecked.replace('{n}', String(cumulative.unchecked))}
                  </p>
                )}
              </details>
            </section>
          )}

          <section className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-[14px] font-semibold">{L.allergenTitle}</h2>
              {analysis.allergens.declared.length > 0 && (
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {analysis.allergens.declared.length}
                </span>
              )}
            </div>
            {totals.totalGrams > 0 ? (
              analysis.allergens.declared.length > 0 ? (
                <div className="divide-y divide-line">
                  {analysis.allergens.declared.map((a) => (
                    <div key={a.cas} className="flex items-center justify-between gap-2 py-1.5 text-[12px] first:pt-0 last:pb-0">
                      <span className="truncate font-medium text-ink">{a.inci}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">{fmt(a.pct, 3)}%</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-[12px] text-muted">{L.allergenNone}</p>
              )
            ) : (
              <p className="m-0 text-[12px] text-muted">{L.ifraNone}</p>
            )}
            {totals.totalGrams > 0 && analysis.allergens.missing.length > 0 && (
              <p className="mt-2.5 border-t border-line pt-2 text-[11px] text-muted">
                {L.allergenMissing.replace('{names}', analysis.allergens.missing.join(', '))}
              </p>
            )}
          </section>
        </aside>
      </div>

      {/* Make Batch Modal Dialog */}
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
                  className="!max-w-[160px] font-mono tabular-nums"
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
              <div className="grid grid-cols-2 gap-3">
                <Field label={L.bottles} htmlFor="lab-rb" className="mb-0">
                  <Input
                    id="lab-rb"
                    type="text"
                    inputMode="numeric"
                    placeholder="30"
                    value={bottles}
                    className="font-mono tabular-nums"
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
                    className="font-mono tabular-nums"
                    onChange={(event) => {
                      setBottleMl(event.target.value);
                      setBatchError('');
                    }}
                  />
                </Field>
              </div>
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
          {!rows.some((row) => (num(row.grams) ?? 0) > 0) && (
            <p className="m-0 text-[12px] text-muted">{L.labEmptyBatchHint}</p>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <Button
              variant="primary"
              onClick={makeBatch}
              aria-busy={batchBusy}
              disabled={batchBusy || !rows.some((row) => (num(row.grams) ?? 0) > 0)}
            >
              {batchBusy ? L.loading : L.batchCreate}
            </Button>
            {batchError && (
              <span className="text-[12px] text-danger" role="alert">
                {batchError}
              </span>
            )}
          </div>
        </div>
      </Dialog>

      {node}
    </>
  );
}
