'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  ExternalLink,
  Eye,
  EyeOff,
  GitCompare,
  Info,
  Layers,
  Loader2,
  MessageSquare,
  PanelBottom,
  PanelLeftOpen,
  Plus,
  Redo2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import type { MaterialRow, Tier } from '@/lib/types/materials';
import type { SavedAccord } from '@/lib/formulas/accords';
import { diffItems, pureGrams, round, scaleFormula } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import {
  computeEvaporationCurve,
  lookupKnowledge,
  maxSafeGrams,
  roleLabel,
  suggestPairings,
} from '@/lib/formulas/knowledge';
import { applyLabActions, type LabJarvisAction } from '@/lib/ai/labJarvis';
import type { IfraStatus } from '@/lib/ifra/check';
import type { AllergenRef } from '@/lib/formulas/allergens';
import type { IdeaPrefs } from '@/lib/batches/calc';
import {
  newVersion,
  patchMaterialMeta,
  saveUserAccords,
  saveVersion,
  type MaterialMetaSnapshot,
} from '@/app/actions/formulas';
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
import EvaporationTimeline from '@/components/formulas/EvaporationTimeline';
import AccordsDialog from '@/components/formulas/AccordsDialog';
import LabJarvisDrawer, { type JarvisUndoToken } from '@/components/formulas/LabJarvisDrawer';
import { Button, Dialog, Field, Input, Segmented, Select, chipClass, cx } from '@/components/ui';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
}

interface Snapshot {
  rows: Row[];
  category: string;
  targetInput: string;
}

type ScaleView = 'pyramid' | 'list';
type CockpitTab = 'balance' | 'curve' | 'safety';

const TARGET_PRESETS = [10, 30, 50, 100] as const;
const CONC_PRESETS = [
  { pct: 10, label: 'EDT 10%' },
  { pct: 18, label: 'EDP 18%' },
  { pct: 25, label: 'Extrait 25%' },
] as const;
const TIERS: Tier[] = ['top', 'heart', 'base'];
const MAX_HISTORY = 30;

let seq = 0;
const nextKey = () => `l${++seq}`;

let promptSeq = 0;

function niceCapacity(total: number): number {
  if (total <= 10) return 10;
  if (total <= 30) return 30;
  if (total <= 50) return 50;
  if (total <= 100) return 100;
  return Math.ceil(total / 50) * 50;
}

function JarvisWaveIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cx('size-4', className)} fill="none" aria-hidden="true">
      <path
        d="M4 13h2.5l2-5.5L11.5 18l3-12 2.5 7H20"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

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
      <svg viewBox="0 0 112 164" role="img" aria-label={label} className="block w-full max-w-[88px]">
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
      <span className="mt-0.5 font-mono text-[10.5px] text-muted tabular-nums">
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
      <div className="mb-3.5">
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

      {familyProfile.length > 0 && (
        <div className="mt-3.5 border-t border-line pt-3">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-[12px] font-semibold text-ink">
              {nl ? 'Geurprofiel' : 'Scent profile'}
            </h3>
            <span className="text-[10.5px] text-muted">
              {nl ? 'puur gewicht' : 'pure weight'}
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
  dropsPerMl = 20,
  aiEnabled = true,
  savedAccords: initialAccords = [],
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
  dropsPerMl?: number;
  aiEnabled?: boolean;
  savedAccords?: SavedAccord[];
  currency: string;
  locale: string;
  L: Record<string, string>;
}) {
  const nl = locale === 'nl';
  const locKey = nl ? 'nl' : 'en';
  const router = useRouter();
  const { flash, node } = useToast();

  // Lokale overrides zodat JARVIS-updates op grondstofmetadata meteen zichtbaar zijn
  const [materialOverrides, setMaterialOverrides] = useState<Record<string, MaterialMetaSnapshot>>({});
  const effectiveRawMaterials = useMemo(
    () =>
      materials.map((m) => {
        const ov = materialOverrides[m.id];
        return ov ? { ...m, ...ov } : m;
      }),
    [materials, materialOverrides],
  );
  const materialsById = useMemo(() => resolveMaterials(effectiveRawMaterials), [effectiveRawMaterials]);
  const by = useMemo(() => new Map(materialsById.map((material) => [material.id, material])), [materialsById]);
  const rawById = useMemo(() => new Map(effectiveRawMaterials.map((material) => [material.id, material])), [effectiveRawMaterials]);

  const [rows, setRows] = useState<Row[]>(() =>
    items.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag })),
  );
  const [mutedKeys, setMutedKeys] = useState<Set<string>>(() => new Set());
  const [category, setCategory] = useState(version.ifra_category);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pctDraft, setPctDraft] = useState<Record<string, string>>({});
  const [pctErrors, setPctErrors] = useState<Record<string, string>>({});
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [focusedRowKey, setFocusedRowKey] = useState<string | null>(null);

  // Undo / Redo geschiedenis
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);

  // Focused Studio layout state
  const [scaleView, setScaleView] = useState<ScaleView>('pyramid');
  const [cockpitTab, setCockpitTab] = useState<CockpitTab>('balance');
  const [organTier, setOrganTier] = useState<OrganTierFilter>('all');
  const [organOpen, setOrganOpen] = useState(false);
  const [ideaStripOpen, setIdeaStripOpen] = useState(false);
  const [jarvisOpen, setJarvisOpen] = useState(false);
  const [aiBarDocked, setAiBarDocked] = useState(false);
  const [jarvisQuickDraft, setJarvisQuickDraft] = useState('');
  const [queuedJarvisPrompt, setQueuedJarvisPrompt] = useState<{ id: number; text: string } | null>(null);
  const [accordsOpen, setAccordsOpen] = useState(false);
  const [accords, setAccords] = useState<SavedAccord[]>(initialAccords);
  const [accordsBusy, setAccordsBusy] = useState(false);
  const organSearchRef = useRef<HTMLInputElement>(null);

  // Scale target weight (g)
  const [targetInput, setTargetInput] = useState<string>(() => (items.length === 0 ? '10' : ''));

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

  const captureSnapshot = useCallback(
    (): Snapshot => ({
      rows: rows.map((r) => ({ ...r })),
      category,
      targetInput,
    }),
    [rows, category, targetInput],
  );

  const pushUndo = useCallback(() => {
    const snap = captureSnapshot();
    setUndoStack((cur) => [...cur.slice(-(MAX_HISTORY - 1)), snap]);
    setRedoStack([]);
  }, [captureSnapshot]);

  const undo = useCallback(() => {
    setUndoStack((cur) => {
      if (!cur.length) return cur;
      const prev = cur[cur.length - 1];
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), captureSnapshot()]);
      setRows(prev.rows);
      setCategory(prev.category);
      setTargetInput(prev.targetInput);
      setPctDraft({});
      setPctErrors({});
      setDirty(true);
      return cur.slice(0, -1);
    });
  }, [captureSnapshot]);

  const redo = useCallback(() => {
    setRedoStack((cur) => {
      if (!cur.length) return cur;
      const next = cur[cur.length - 1];
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), captureSnapshot()]);
      setRows(next.rows);
      setCategory(next.category);
      setTargetInput(next.targetInput);
      setPctDraft({});
      setPctErrors({});
      setDirty(true);
      return cur.slice(0, -1);
    });
  }, [captureSnapshot]);

  // Ctrl+Z / Cmd+Z buiten tekstvelden
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          if (redoStack.length) {
            e.preventDefault();
            redo();
          }
        } else if (undoStack.length) {
          e.preventDefault();
          undo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, undoStack.length, redoStack.length]);

  useEffect(() => {
    if (!organOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOrganOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [organOpen]);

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

  const toggleMute = (key: string) => {
    setMutedKeys((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Actieve (niet-gedempte) rijen voor alle live berekeningen, grafieken en IFRA-checks
  const activeRows = useMemo(() => rows.filter((r) => !mutedKeys.has(r.key)), [rows, mutedKeys]);
  const lines: Line[] = activeRows.flatMap((row) => {
    const material = by.get(row.material_id);
    const grams = num(row.grams);
    return material ? [{ key: row.key, material, grams: grams != null && grams >= 0 ? grams : 0, flag: row.flag }] : [];
  });
  const analysis = useMemo(() => analyse(lines, category, refs), [activeRows, category, refs, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = analysis.totals;
  const color = (key: string) => COLORS[Math.max(0, rows.findIndex((row) => row.key === key)) % COLORS.length];
  const ifra = useMemo(() => new Map(analysis.ifra.results.map((result) => [result.id, result])), [analysis.ifra.results]);

  const pureConcTotal = useMemo(
    () =>
      lines.reduce((s, l) => {
        if (l.material.isSolvent || l.grams <= 0) return s;
        return s + pureGrams({ id: l.key, grams: l.grams, dilutionPct: l.material.dilutionPct, isSolvent: false });
      }, 0),
    [lines],
  );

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

  // Verdampingsverloop (geurtijdlijn)
  const evaporation = useMemo(() => computeEvaporationCurve(lines, nl), [lines, nl]);

  const parsedTarget = num(targetInput);
  const activeTarget = parsedTarget != null && parsedTarget > 0 ? parsedTarget : null;
  const vesselCapacity = activeTarget ?? niceCapacity(totals.totalGrams);
  const pctDenominator = activeTarget != null ? Math.max(totals.totalGrams, activeTarget) : totals.totalGrams;
  const fillDestination = activeTarget ?? vesselCapacity;
  const remainingGrams = Math.max(0, fillDestination - totals.totalGrams);
  const hasAromaticWeight = pureConcTotal > 0;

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
    setFocusedRowKey(key);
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
    pushUndo();
    const key = nextKey();
    setRows((current) => [...current, { key, material_id: id, grams: '', flag: null }]);
    setPctDraft({});
    touch();
    focusRow(key);
  };

  const focusMaterialInFormula = (materialId: string) => {
    const match = rows.find((r) => r.material_id === materialId);
    if (match) {
      setOrganOpen(false);
      focusRow(match.key);
    }
  };

  const openOrganForTier = (tier: OrganTierFilter) => {
    setOrganTier(tier);
    setOrganOpen(true);
    setTimeout(() => {
      organSearchRef.current?.focus();
    }, 60);
  };

  const dispatchJarvisPrompt = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setQueuedJarvisPrompt({ id: ++promptSeq, text: clean });
    setJarvisQuickDraft('');
    setJarvisOpen(true);
  };

  const scaleToTarget = (targetG: number) => {
    if (totals.totalGrams <= 0 || targetG <= 0) return;
    pushUndo();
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

  const activeSolvent = solventOptions.find((m) => m.id === selectedSolventId) ?? solventOptions[0] ?? null;

  const applyConcentratePreset = (concPct: number) => {
    if (!hasAromaticWeight) return;
    pushUndo();
    const dest = activeTarget ?? (totals.totalGrams > 0 ? niceCapacity(totals.totalGrams) : 10);
    const desiredPure = (dest * concPct) / 100;
    const ratio = desiredPure / pureConcTotal;
    let scaledBottleSum = 0;

    const kept: Row[] = [];
    for (const row of rows) {
      const m = by.get(row.material_id);
      if (!m || mutedKeys.has(row.key)) {
        kept.push(row);
        continue;
      }
      if (m.isSolvent) continue;
      const g = num(row.grams) ?? 0;
      const ng = g > 0 ? round(g * ratio, decimals) : 0;
      scaledBottleSum += ng;
      kept.push({ ...row, grams: g > 0 ? String(ng) : row.grams });
    }

    const solventId =
      activeRows.find((r) => by.get(r.material_id)?.isSolvent)?.material_id ?? activeSolvent?.id ?? null;
    const solventNeeded = round(Math.max(0, dest - scaledBottleSum), decimals);
    if (solventId && solventNeeded > 0) {
      const prevSolvent = rows.find((r) => r.material_id === solventId && !mutedKeys.has(r.key));
      kept.push({
        key: prevSolvent?.key ?? nextKey(),
        material_id: solventId,
        grams: String(solventNeeded),
        flag: null,
      });
    }

    setTargetInput(String(dest));
    setRows(kept);
    setPctDraft({});
    touch();
    flash(
      nl
        ? `Concentraat ingesteld op ${concPct}% (${fmt(dest, Number.isInteger(dest) ? 0 : 1)} g)`
        : `Concentrate set to ${concPct}% (${fmt(dest, Number.isInteger(dest) ? 0 : 1)} g)`,
    );
  };

  const clampRowToIfra = (rowKey: string, safeMax: number) => {
    pushUndo();
    setRow(rowKey, { grams: String(round(Math.max(0, safeMax), decimals)) });
    setPctDraft({});
  };

  const clampAllIfra = () => {
    const fixedTotal = activeTarget != null && activeTarget >= totals.totalGrams ? activeTarget : totals.totalGrams;
    if (fixedTotal <= 0) return;
    let count = 0;
    const nextRows = rows.map((row) => {
      if (mutedKeys.has(row.key)) return row;
      const m = by.get(row.material_id);
      const g = num(row.grams) ?? 0;
      if (!m || m.isSolvent || g <= 0) return row;
      const info = maxSafeGrams(m, category, Math.max(0, totals.totalGrams - g), fixedTotal, decimals);
      if (info && g > info.maxGrams) {
        count += 1;
        return { ...row, grams: String(info.maxGrams) };
      }
      return row;
    });
    if (count === 0) return;
    pushUndo();
    setRows(nextRows);
    setPctDraft({});
    touch();
    flash(
      nl
        ? `${count} ${count === 1 ? 'grondstof' : 'grondstoffen'} begrensd op IFRA ${category}`
        : `Clamped ${count} ${count === 1 ? 'material' : 'materials'} to IFRA ${category}`,
    );
  };

  const nudgeRow = (row: Row, opts: { factor?: number; delta?: number }) => {
    const cur = Math.max(0, num(row.grams) ?? 0);
    const next = opts.factor != null ? cur * opts.factor : cur + (opts.delta ?? 0);
    pushUndo();
    setRow(row.key, { grams: String(round(Math.max(0, next), decimals)) });
    setPctDraft({});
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
    pushUndo();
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
    pushUndo();
    setRows((current) => current.filter((row) => row.key !== key));
    setMutedKeys((cur) => {
      if (!cur.has(key)) return cur;
      const next = new Set(cur);
      next.delete(key);
      return next;
    });
    if (editingRowKey === key) setEditingRowKey(null);
    if (focusedRowKey === key) setFocusedRowKey(null);
    setPctDraft({});
    setPctErrors((current) => {
      const copy = { ...current };
      delete copy[key];
      return copy;
    });
    touch();
  };

  const fillRestWithSolvent = () => {
    if (!activeSolvent) return;
    const needed = fillDestination - totals.totalGrams;
    if (needed <= 0.001) return;
    pushUndo();
    if (activeTarget == null) {
      setTargetInput(String(fillDestination));
    }
    const existingIdx = rows.findIndex((row) => row.material_id === activeSolvent.id && !mutedKeys.has(row.key));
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

  // Saved Accords handlers
  const activeAromaticRows = useMemo(
    () =>
      activeRows.filter((r) => {
        const m = by.get(r.material_id);
        return m && !m.isSolvent && (num(r.grams) ?? 0) > 0;
      }),
    [activeRows, by],
  );

  const handleSaveAccord = async (name: string): Promise<boolean> => {
    if (!activeAromaticRows.length) return false;
    const nextAccord: SavedAccord = {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `acc_${Date.now()}`,
      name,
      items: activeAromaticRows.map((r) => ({
        material_id: r.material_id,
        grams: round(num(r.grams) ?? 0, 4),
      })),
      created_at: new Date().toISOString(),
    };
    const nextList = [nextAccord, ...accords].slice(0, 40);
    setAccordsBusy(true);
    const res = await saveUserAccords(nextList);
    setAccordsBusy(false);
    if (!res.ok) {
      flash(nl ? 'Akkoord bewaren mislukt.' : 'Could not save accord.', undefined, 'bad');
      return false;
    }
    setAccords(nextList);
    flash(nl ? `Akkoord “${name}” bewaard` : `Accord “${name}” saved`);
    return true;
  };

  const handleInsertAccord = (accord: SavedAccord, targetG: number) => {
    const validLines = accord.items.filter((i) => by.has(i.material_id) && i.grams > 0);
    const sum = validLines.reduce((s, i) => s + i.grams, 0);
    if (!validLines.length || sum <= 0 || targetG <= 0) return;
    pushUndo();
    setRows((current) => {
      const next = current.map((r) => ({ ...r }));
      for (const item of validLines) {
        const addG = (item.grams / sum) * targetG;
        const idx = next.findIndex((r) => r.material_id === item.material_id);
        if (idx >= 0) {
          const prevG = Math.max(0, num(next[idx].grams) ?? 0);
          next[idx] = { ...next[idx], grams: String(round(prevG + addG, decimals)) };
        } else {
          next.push({ key: nextKey(), material_id: item.material_id, grams: String(round(addG, decimals)), flag: null });
        }
      }
      return next;
    });
    setPctDraft({});
    touch();
    flash(
      nl
        ? `Akkoord “${accord.name}” (+${fmt(targetG, decimals)}g) toegevoegd`
        : `Added accord “${accord.name}” (+${fmt(targetG, decimals)}g)`,
    );
  };

  const handleDeleteAccord = async (id: string) => {
    const nextList = accords.filter((a) => a.id !== id);
    setAccordsBusy(true);
    const res = await saveUserAccords(nextList);
    setAccordsBusy(false);
    if (res.ok) setAccords(nextList);
  };

  // JARVIS actions handler (volledig deterministisch + 1-klik undo, inclusief grondstofmetadata)
  const applyJarvisActions = async (actions: LabJarvisAction[]): Promise<JarvisUndoToken | undefined> => {
    if (!actions.length) return undefined;
    const beforeSnap = captureSnapshot();
    const formulaActions = actions.filter((a) => a.t !== 'update_material');
    const metaActions = actions.filter(
      (a): a is Extract<LabJarvisAction, { t: 'update_material' }> => a.t === 'update_material',
    );

    if (formulaActions.length > 0) {
      setUndoStack((cur) => [...cur.slice(-(MAX_HISTORY - 1)), beforeSnap]);
      setRedoStack([]);

      const currentSimple = rows.map((r) => ({
        material_id: r.material_id,
        grams: Math.max(0, num(r.grams) ?? 0),
        flag: r.flag,
      }));
      const res = applyLabActions(
        { lines: currentSimple, category, targetGrams: activeTarget },
        formulaActions,
        by,
        activeSolvent?.id ?? null,
        decimals,
      );

      // Behoud bestaande React-keys waar mogelijk voor rustige overgangen
      const keyPool = new Map<string, string[]>();
      for (const r of rows) {
        const list = keyPool.get(r.material_id);
        if (list) list.push(r.key);
        else keyPool.set(r.material_id, [r.key]);
      }

      const nextRows: Row[] = res.state.lines.map((l) => {
        const reused = keyPool.get(l.material_id)?.shift();
        return {
          key: reused ?? nextKey(),
          material_id: l.material_id,
          grams: String(round(l.grams, decimals)),
          flag: l.flag,
        };
      });

      setRows(nextRows);
      setCategory(res.state.category);
      if (res.state.targetGrams != null) {
        setTargetInput(String(res.state.targetGrams));
      }
      setMutedKeys(new Set());
      setPctDraft({});
      setPctErrors({});
      setDirty(true);
    }

    const revertedMeta: { id: string; before: MaterialMetaSnapshot }[] = [];
    for (const ma of metaActions) {
      const r = await patchMaterialMeta(ma.material_id, ma.patch);
      if (r.ok) {
        if (r.before) revertedMeta.push({ id: ma.material_id, before: r.before });
        setMaterialOverrides((cur) => ({
          ...cur,
          [ma.material_id]: { ...(cur[ma.material_id] ?? {}), ...ma.patch },
        }));
      }
    }

    return {
      restore: async () => {
        if (formulaActions.length > 0) {
          setRows(beforeSnap.rows);
          setCategory(beforeSnap.category);
          setTargetInput(beforeSnap.targetInput);
          setPctDraft({});
          setPctErrors({});
          setDirty(true);
        }
        for (const item of revertedMeta) {
          await patchMaterialMeta(item.id, item.before);
          setMaterialOverrides((cur) => ({ ...cur, [item.id]: item.before }));
        }
        flash(nl ? 'Lumen-aanpassing teruggedraaid' : 'Lumen change undone');
      },
    };
  };

  const shareOf = (row: Row) => {
    if (mutedKeys.has(row.key)) return 0;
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
    const others = activeRows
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

    pushUndo();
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
        const know = lookupKnowledge(raw?.cas, m.name);
        const roleHint = know
          ? `${roleLabel(know.role, nl)} · typ. ${know.typicalPct[0]}–${know.typicalPct[1]}% — ${nl ? know.tipNl : know.tipEn}`
          : null;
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
          roleHint,
        };
      }),
    [materialsById, rawById, stock, locKey, nl, usedMaterialIds, formulaGramsByMaterial, ideaNameSet],
  );

  // Slimme pairing-suggesties uit de eigen kast
  const pairings = useMemo(
    () =>
      suggestPairings(
        usedMaterialIds,
        materialsById.map((m) => ({
          id: m.id,
          name: m.name,
          position: m.notePosition,
          family: m.family ?? null,
          cas: rawById.get(m.id)?.cas ?? null,
          isSolvent: m.isSolvent,
          stock: stock[m.id] != null ? stock[m.id] : null,
          dilutionPct: m.dilutionPct,
          odorDesc: m.odorDesc ?? null,
        })),
        nl,
        4,
      ),
    [usedMaterialIds, materialsById, rawById, stock, nl],
  );

  const hasMissingMeta = useMemo(
    () =>
      rows.some((r) => {
        const m = by.get(r.material_id);
        return m && !m.isSolvent && (!m.notePosition || !m.odorDesc);
      }) || materialsById.some((m) => !m.isSolvent && (!m.notePosition || !m.odorDesc)),
    [rows, by, materialsById],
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
      if (!m) groups.unplaced.push(row);
      else if (m.isSolvent) groups.solvent.push(row);
      else if (m.notePosition === 'top' || m.notePosition === 'heart' || m.notePosition === 'base') {
        groups[m.notePosition].push(row);
      } else {
        groups.unplaced.push(row);
      }
    }
    return groups;
  }, [rows, by]);

  const totalTierPureWeight = useMemo(
    () =>
      analysis.pyramid.top.reduce((s, n) => s + n.weight, 0) +
      analysis.pyramid.heart.reduce((s, n) => s + n.weight, 0) +
      analysis.pyramid.base.reduce((s, n) => s + n.weight, 0),
    [analysis.pyramid],
  );

  const tracked = activeRows.filter((row) => stock[row.material_id] != null && (num(row.grams) ?? 0) > 0);
  const shortage = tracked.filter((row) => (num(row.grams) ?? 0) > (stock[row.material_id] ?? 0));

  const rowByKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const ifraIssues = analysis.ifra.results.filter((r) => r.status === 'over' || r.status === 'warn');
  const ifraOvers = analysis.ifra.results.filter((r) => r.status === 'over');
  const ifraUnknown = analysis.ifra.results.filter((r) => r.status === 'unknown');

  const cumulative = useMemo(() => {
    if (!constituents || !Object.keys(constituents).length) {
      return { rows: [], groups: [], unchecked: 0, worst: 'ok' as IfraStatus };
    }
    return cumulativeIfra(
      activeRows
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
  }, [activeRows, by, rawById, constituents, annexByMaterial, category]);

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
  const safetyAlertCount = totalIfraIssues + shortage.length;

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

  const nameOf = useCallback((id: string) => by.get(id)?.name ?? '–', [by]);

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
    const raw = rawById.get(row.material_id);
    const isMuted = mutedKeys.has(row.key);
    const result = isMuted ? undefined : ifra.get(row.key);
    const message = errors[row.key];
    const isHighlighted = highlightKey === row.key;
    const isEditing = editingRowKey === row.key || !row.material_id;
    const isFocused = focusedRowKey === row.key;
    const status = result?.status;
    const gramsNum = num(row.grams) ?? 0;
    const inStock = material ? stock[material.id] : undefined;
    const isShort = !isMuted && inStock != null && gramsNum > inStock;
    const famLabel = material ? scentLabel(material.family, locKey) : '';
    const strength = material?.strength;
    const odor = material?.odorDesc?.trim() || '';

    const refForMax =
      activeTarget != null
        ? Math.max(activeTarget, totals.totalGrams)
        : totals.totalGrams > 0
          ? totals.totalGrams
          : null;
    const safeInfo =
      material && !material.isSolvent && refForMax != null
        ? maxSafeGrams(material, category, Math.max(0, totals.totalGrams - (isMuted ? 0 : gramsNum)), refForMax, decimals)
        : null;

    const know = material && !material.isSolvent ? lookupKnowledge(raw?.cas, material.name) : null;
    const rowPure =
      material && !material.isSolvent && !isMuted && gramsNum > 0
        ? pureGrams({ id: row.key, grams: gramsNum, dilutionPct: material.dilutionPct, isSolvent: false })
        : 0;
    const concSharePct = pureConcTotal > 0 ? (rowPure / pureConcTotal) * 100 : 0;
    const highDoseHint =
      know && pureConcTotal > 0 && concSharePct > know.typicalPct[1] * 1.8 && activeRows.length > 1;

    const dropG = round((material?.density ?? FINISHED_DENSITY) / Math.max(1, dropsPerMl), decimals);

    // Compact 1-line subtitle: keep scanning effortless
    const compactSubParts: React.ReactNode[] = [];
    if (showInlineTier && material) {
      if (material.isSolvent) {
        compactSubParts.push(<span key="tier">{nl ? 'Oplosmiddel' : 'Solvent'}</span>);
      } else if (material.notePosition) {
        compactSubParts.push(
          <span key="tier" className={cx('font-medium', TIER_TEXT_CLS[material.notePosition])}>
            {tierShort(material.notePosition)}
          </span>,
        );
      }
    }
    if (famLabel) {
      compactSubParts.push(<span key="fam">{famLabel}</span>);
    }
    if (isShort && inStock != null) {
      compactSubParts.push(
        <span key="stock" className="font-mono font-medium text-danger tabular-nums">
          {nl ? 'tekort' : 'short'} ({fmt(inStock, inStock >= 10 ? 1 : 2)}g)
        </span>,
      );
    }
    if (status === 'over' && safeInfo) {
      compactSubParts.push(
        <button
          key="clamp"
          type="button"
          onClick={() => clampRowToIfra(row.key, safeInfo.maxGrams)}
          className="font-mono font-semibold text-danger tabular-nums hover:underline"
          title={nl ? `Verlaag naar IFRA ${category} limiet` : `Clamp to IFRA ${category} limit`}
        >
          {nl ? 'Begrens' : 'Clamp'} {fmt(safeInfo.maxGrams, decimals)}g
        </button>,
      );
    }

    return (
      <div
        key={row.key}
        className={cx(
          'group/row px-3.5 py-2 transition-colors sm:px-4',
          isHighlighted ? 'bg-tint/60' : isFocused ? 'bg-fill/35' : 'hover:bg-fill/25',
          isMuted && 'opacity-50',
        )}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_68px_54px_26px_54px] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_78px_58px_28px_60px] sm:gap-2">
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
                  pushUndo();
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
                    style={{ backgroundColor: !isMuted && gramsNum > 0 ? color(row.key) : 'var(--line)' }}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    onClick={() => setEditingRowKey(row.key)}
                    title={nl ? 'Klik om grondstof te wisselen' : 'Click to swap material'}
                    className="group/name inline-flex min-w-0 cursor-pointer items-center gap-1 bg-transparent p-0 text-left text-[13.5px] leading-snug font-medium text-ink transition-colors hover:text-accent-ink"
                  >
                    <span className={cx('truncate', isMuted && 'line-through')}>
                      {material?.name ?? L.pickMaterial}
                    </span>
                    <ArrowLeftRight
                      className="size-3 shrink-0 text-muted opacity-0 transition-opacity group-hover/name:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                  {material && material.dilutionPct < 100 && (
                    <span className="shrink-0 font-mono text-[10.5px] text-muted tabular-nums">
                      {material.dilutionPct}%
                    </span>
                  )}
                  {isMuted && (
                    <span className="shrink-0 text-[10.5px] text-muted">
                      · {nl ? 'gedempt' : 'muted'}
                    </span>
                  )}
                  {row.flag && (
                    <button
                      type="button"
                      onClick={() => {
                        pushUndo();
                        setRow(row.key, { flag: null });
                      }}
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

                {compactSubParts.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 pl-3.5 text-[11px] text-muted">
                    {compactSubParts.map((part, idx) => (
                      <span key={idx} className="inline-flex items-center gap-1.5">
                        {idx > 0 && <span aria-hidden="true">·</span>}
                        {part}
                      </span>
                    ))}
                  </div>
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
            className={cx('!h-8 !px-2 text-right font-mono text-[12.5px] tabular-nums', isMuted && 'line-through')}
            onFocus={() => setFocusedRowKey(row.key)}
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
            disabled={isMuted}
            aria-label={`${L.labPct}: ${material?.name ?? ''}`}
            aria-invalid={Boolean(pctErrors[row.key])}
            className="!h-8 !px-1.5 text-right font-mono text-[12.5px] tabular-nums"
            onFocus={() => setFocusedRowKey(row.key)}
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

          <div className="flex h-8 items-center justify-end gap-0.5">
            <button
              type="button"
              onClick={() => setFocusedRowKey((cur) => (cur === row.key ? null : row.key))}
              aria-expanded={isFocused}
              title={nl ? 'Geurinfo & micro-dosering' : 'Scent info & nudge'}
              aria-label={nl ? 'Details tonen' : 'Toggle details'}
              className={cx(
                'grid size-6 place-items-center rounded-control transition-colors',
                isFocused
                  ? 'bg-tint text-accent-ink'
                  : 'text-muted opacity-60 group-hover/row:opacity-100 hover:bg-fill hover:text-ink',
              )}
            >
              <Info className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => toggleMute(row.key)}
              aria-pressed={isMuted}
              title={isMuted ? (nl ? 'Weer meerekenen' : 'Unmute') : nl ? 'Tijdelijk dempen' : 'Mute temporarily'}
              aria-label={isMuted ? (nl ? 'Dempen opheffen' : 'Unmute') : nl ? 'Dempen' : 'Mute'}
              className={cx(
                'grid size-6 place-items-center rounded-control transition-colors',
                isMuted
                  ? 'bg-fill text-ink'
                  : 'text-muted opacity-60 group-hover/row:opacity-100 hover:bg-fill hover:text-ink',
              )}
            >
              {isMuted ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => removeRow(row.key)}
              aria-label={`${L.removeLine}: ${material?.name ?? ''}`}
              className="grid size-6 place-items-center rounded-control text-muted opacity-60 transition-colors group-hover/row:opacity-100 hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Focused Row Inspector: geurprofiel, IFRA max, voorraad & snelle micro-dosering */}
        {isFocused && !isEditing && (
          <div className="mt-2 ml-3.5 space-y-2 border-t border-line/70 pt-2 text-[11.5px]">
            {(odor ||
              (strength != null && strength >= 1 && strength <= 4) ||
              inStock != null ||
              (safeInfo && safeInfo.limitPct < 100) ||
              highDoseHint ||
              (material && !material.isSolvent && !material.notePosition)) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                {odor && <span className="text-ink/85">{odor}</span>}
                {strength != null && strength >= 1 && strength <= 4 && (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{L.strength}</span>
                    <StrengthBars level={strength} />
                  </span>
                )}
                {inStock != null && (
                  <span className={cx('font-mono tabular-nums', isShort && 'font-medium text-danger')}>
                    {nl ? 'Voorraad:' : 'Stock:'} {fmt(inStock, inStock >= 10 ? 1 : 2)}g
                  </span>
                )}
                {safeInfo && safeInfo.limitPct < 100 && !isMuted && (
                  <span className="font-mono tabular-nums">
                    IFRA max {fmt(safeInfo.maxGrams, safeInfo.maxGrams >= 10 ? 1 : decimals)}g ({fmt(safeInfo.limitPct, 2)}%)
                  </span>
                )}
                {highDoseHint && know && (
                  <span className="font-mono text-tier-top tabular-nums">
                    typ. {know.typicalPct[0]}–{know.typicalPct[1]}%
                  </span>
                )}
                {material && !material.isSolvent && !material.notePosition && (
                  <Link href={materialEditHref(row.material_id, '')} className="font-medium text-accent-ink hover:underline">
                    {nl ? 'Positie instellen' : 'Set position'}
                  </Link>
                )}
              </div>
            )}

            {!isMuted && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-muted">{nl ? 'Snelle bijsturing:' : 'Quick nudge:'}</span>
                <div className="flex flex-wrap items-center gap-1">
                  {gramsNum > 0 && (
                    <>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => nudgeRow(row, { factor: 0.9 })}
                        className="h-6 rounded border border-line bg-solid px-2 font-mono text-[11px] text-muted tabular-nums hover:border-ink/30 hover:text-ink"
                      >
                        −10%
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => nudgeRow(row, { factor: 1.1 })}
                        className="h-6 rounded border border-line bg-solid px-2 font-mono text-[11px] text-muted tabular-nums hover:border-ink/30 hover:text-ink"
                      >
                        +10%
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => nudgeRow(row, { delta: dropG })}
                    title={`+${fmt(dropG, decimals)} g (${dropsPerMl} ${nl ? 'dr/ml' : 'drops/ml'})`}
                    className="h-6 rounded border border-line bg-solid px-2 font-mono text-[11px] text-muted tabular-nums hover:border-ink/30 hover:text-ink"
                  >
                    +1 {nl ? 'dr' : 'drop'}
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => nudgeRow(row, { delta: 0.1 })}
                    className="h-6 rounded border border-line bg-solid px-2 font-mono text-[11px] text-muted tabular-nums hover:border-ink/30 hover:text-ink"
                  >
                    +0,1g
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => nudgeRow(row, { delta: 0.5 })}
                    className="h-6 rounded border border-line bg-solid px-2 font-mono text-[11px] text-muted tabular-nums hover:border-ink/30 hover:text-ink"
                  >
                    +0,5g
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Sleek single-row Studio Control Ribbon */}
      <div className="mb-5 rounded-card border border-line bg-solid px-3.5 py-2.5 shadow-soft sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openOrganForTier('all')}
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-fill/40 px-2.5 text-[12.5px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-fill"
            >
              <PanelLeftOpen className="size-3.5 text-muted" aria-hidden="true" />
              <span>{nl ? 'Geurenorgel' : 'Scent organ'}</span>
              <span className="font-mono text-[11px] text-muted tabular-nums">{materialsById.length}</span>
            </button>

            <span className="hidden h-4 w-px bg-line sm:inline-block" aria-hidden="true" />

            {versions.length > 1 ? (
              <div className="inline-flex items-center gap-1.5">
                <Select
                  aria-label={L.version}
                  value={version.version}
                  disabled={dirty || saving || navPending}
                  className="!h-8 !w-auto !px-2.5 text-[12.5px] font-semibold"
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

            <span className="hidden text-[12px] text-muted whitespace-nowrap md:inline">
              {new Date(version.created_at).toLocaleDateString(loc)}
            </span>

            <Button
              size="sm"
              variant="outline"
              className="!h-8 !px-2.5 text-[12px]"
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
                  className="!h-8 !w-auto !bg-transparent !px-1.5 text-[12px] text-muted"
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
                    'inline-flex h-8 items-center gap-1 rounded-control px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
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

          <div className="flex flex-wrap items-center gap-2">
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
                className="!h-8 !w-auto !px-2 text-[12px] font-medium text-ink"
                onChange={(event) => {
                  pushUndo();
                  setCategory(event.target.value);
                  touch();
                }}
              >
                {IFRA_CATS.map((cat) => (
                  <option key={cat}>{cat}</option>
                ))}
              </Select>
            </label>

            {ifraOvers.length > 0 && (
              <div
                className="inline-flex h-8 items-center gap-1.5 rounded-control border border-danger/35 bg-danger/10 pr-1 pl-2 text-[11.5px] font-medium text-danger"
                role="status"
              >
                <button
                  type="button"
                  onClick={() => setCockpitTab('safety')}
                  title={nl ? 'Bekijk IFRA-details in Veiligheid' : 'View IFRA details in Safety tab'}
                  className="inline-flex items-center gap-1 whitespace-nowrap hover:underline"
                >
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{ifraOvers.length}</span>
                  <span>IFRA</span>
                </button>
                <button
                  type="button"
                  onClick={clampAllIfra}
                  className="rounded-[5px] bg-danger px-2 py-0.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                >
                  {nl ? 'Begrens' : 'Clamp'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setJarvisOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-[#232b3a] bg-[#121620] px-3 text-[12px] font-semibold text-white whitespace-nowrap shadow-soft transition-colors hover:bg-[#1a2030]"
            >
              <JarvisWaveIcon className="size-3.5 text-[#7dd3fc]" />
              <span>Lumen</span>
            </button>
          </div>
        </div>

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

      {/* Focused 2-Column Perfumer Studio: [Formula Scale | Unified Studio Monitor] */}
      <div
        className={cx(
          'grid items-start gap-6 transition-opacity duration-150 lg:grid-cols-[minmax(0,1fr)_356px] xl:grid-cols-[minmax(0,1fr)_380px]',
          !aiBarDocked && 'pb-32',
          navPending && 'pointer-events-none opacity-55',
        )}
      >
        {/* LEFT: Formula Scale */}
        <div className="min-w-0 space-y-4">
          {/* Primary Formula Scale Card */}
          <section
            className="overflow-hidden rounded-card border border-line bg-solid shadow-soft"
            aria-labelledby="lab-scale"
          >
            {/* Card Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-3 sm:px-4">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 id="lab-scale" className="text-[15px] font-semibold text-ink">
                  {L.labBoardTitle}
                </h2>
                <span className="font-mono text-[12px] text-muted tabular-nums">{rows.length}</span>
                {mutedKeys.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setMutedKeys(new Set())}
                    className="text-[11px] font-medium text-accent-ink hover:underline"
                  >
                    · {mutedKeys.size} {nl ? 'gedempt' : 'muted'} ({nl ? 'alles aan' : 'unmute all'})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={!undoStack.length}
                    onClick={undo}
                    title={nl ? 'Ongedaan maken (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                    aria-label={nl ? 'Ongedaan maken' : 'Undo'}
                    className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink disabled:pointer-events-none disabled:opacity-30"
                  >
                    <Undo2 className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!redoStack.length}
                    onClick={redo}
                    title={nl ? 'Opnieuw (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}
                    aria-label={nl ? 'Opnieuw' : 'Redo'}
                    className="grid size-7 place-items-center rounded-control text-muted transition-colors hover:bg-fill hover:text-ink disabled:pointer-events-none disabled:opacity-30"
                  >
                    <Redo2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAccordsOpen(true)}
                  className="inline-flex h-7 items-center gap-1 rounded-control border border-line bg-solid px-2 text-[11.5px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-fill"
                >
                  <Layers className="size-3 text-muted" aria-hidden="true" />
                  <span>{nl ? 'Akkoorden' : 'Accords'}</span>
                  {accords.length > 0 && (
                    <span className="font-mono text-[10.5px] text-muted tabular-nums">{accords.length}</span>
                  )}
                </button>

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
                        'rounded-[6px] px-2 py-1 text-[11.5px] font-medium whitespace-nowrap transition-colors',
                        scaleView === key ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Target weight + Concentrate presets */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line bg-fill/20 px-3.5 py-2 sm:px-4">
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
                    className="!h-6 !w-13 !px-1.5 text-right font-mono text-[11px] tabular-nums"
                  />
                  <span className="text-[11px] text-muted">g</span>
                </div>
                {totals.totalGrams > 0 && activeTarget != null && Math.abs(activeTarget - totals.totalGrams) > 0.01 && (
                  <button
                    type="button"
                    onClick={() => scaleToTarget(activeTarget)}
                    className="h-6 rounded-control border border-accent/35 bg-tint px-2 text-[11px] font-medium text-accent-ink whitespace-nowrap transition-colors hover:brightness-95"
                  >
                    {L.labScaleTo.replace('{g}', fmt(activeTarget, Number.isInteger(activeTarget) ? 0 : decimals))}
                  </button>
                )}
              </div>

              {hasAromaticWeight && (
                <div className="flex flex-wrap items-center gap-1">
                  {CONC_PRESETS.map((preset) => {
                    const isClose = Math.abs(totals.concentratePct - preset.pct) < 0.35 && totals.totalGrams > 0;
                    return (
                      <button
                        key={preset.pct}
                        type="button"
                        onClick={() => applyConcentratePreset(preset.pct)}
                        title={
                          nl
                            ? `Schaal concentraat naar ${preset.pct}% en vul aan met oplosmiddel`
                            : `Scale concentrate to ${preset.pct}% and top up with solvent`
                        }
                        className={cx(
                          'h-6 rounded-control border px-2 font-mono text-[10.5px] whitespace-nowrap tabular-nums transition-colors',
                          isClose
                            ? 'border-accent bg-tint font-semibold text-accent-ink'
                            : 'border-line bg-solid text-muted hover:text-ink',
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compact collapsible Scent Ideas Quick-Load Bar */}
            {(pyramidMatches.ready.length > 0 || pyramidMatches.missing.length > 0) && (
              <div className="border-b border-line bg-tint/25 px-3.5 py-2 sm:px-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setIdeaStripOpen((v) => !v)}
                    aria-expanded={ideaStripOpen}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink hover:text-accent-ink"
                  >
                    <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
                    <span>{L.labPyramidTitle}</span>
                    {pyramidMatches.ready.length > 0 && (
                      <span className="font-mono text-[11px] text-accent-ink tabular-nums">
                        ({pyramidMatches.ready.length})
                      </span>
                    )}
                    {pyramidMatches.missing.length > 0 && (
                      <span className="text-[11px] font-normal text-muted">
                        · {L.labPyramidMissing.replace('{n}', String(pyramidMatches.missing.length))}
                      </span>
                    )}
                    {ideaStripOpen ? (
                      <ChevronUp className="size-3 text-muted" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-3 text-muted" aria-hidden="true" />
                    )}
                  </button>

                  {pyramidMatches.ready.length > 0 && (
                    <Button
                      size="sm"
                      variant="tinted"
                      className="!h-6 !px-2.5 text-[11px]"
                      onClick={() => loadPyramidItems(pyramidMatches.ready.map((x) => x.material))}
                    >
                      <Plus className="size-3" aria-hidden="true" />
                      {L.labPyramidLoadAll.replace('{n}', String(pyramidMatches.ready.length))}
                    </Button>
                  )}
                </div>

                {ideaStripOpen && (
                  <div className="mt-2 space-y-2 border-t border-line/60 pt-2">
                    {pyramidMatches.ready.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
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
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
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
              </div>
            )}

            {/* Table Column Header */}
            {rows.length > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)_68px_54px_26px_54px] items-center gap-1.5 border-b border-line bg-fill/35 px-3.5 py-1.5 text-[11px] font-medium text-muted sm:grid-cols-[minmax(0,1fr)_78px_58px_28px_60px] sm:gap-2 sm:px-4">
                <span>{nl ? 'Grondstof' : 'Material'}</span>
                <span className="text-right">{L.colGrams}</span>
                <span className="text-right">{L.labPct}</span>
                <span className="text-center">IFRA</span>
                <span />
              </div>
            )}

            {/* Formula Rows OR Friendly Empty State */}
            {rows.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="mx-auto mb-4 max-w-md text-[13.5px] text-muted">{L.emptyFormula}</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => openOrganForTier('all')}>
                    <PanelLeftOpen className="size-3.5" aria-hidden="true" />
                    {nl ? 'Open geurenorgel' : 'Open scent organ'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setJarvisOpen(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-control border border-[#232b3a] bg-[#121620] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#1a2030]"
                  >
                    <JarvisWaveIcon className="size-3.5 text-[#7dd3fc]" />
                    <span>{nl ? 'Laat Lumen opzetten' : 'Build with Lumen'}</span>
                  </button>
                </div>
              </div>
            ) : scaleView === 'pyramid' ? (
              <div>
                {TIERS.map((tier) => {
                  const tierRows = groupedScaleRows[tier];
                  const tierGrams = tierRows
                    .filter((r) => !mutedKeys.has(r.key))
                    .reduce((sum, r) => sum + Math.max(0, num(r.grams) ?? 0), 0);
                  const tierPure = analysis.pyramid[tier].reduce((sum, n) => sum + n.weight, 0);
                  const tierShare = totalTierPureWeight > 0 ? Math.round((tierPure / totalTierPureWeight) * 100) : 0;

                  return (
                    <div key={tier} className="border-b border-line last:border-b-0">
                      <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3.5 py-1.5 sm:px-4">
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
                        <div className="divide-y divide-line/65">
                          {tierRows.map((row) => renderScaleRow(row, false))}
                        </div>
                      ) : (
                        <div className="px-3.5 py-2 text-[11.5px] text-muted sm:px-4">
                          {nl ? 'Nog leeg — kies uit geurenorgel' : 'Empty — pick from scent organ'}
                        </div>
                      )}
                    </div>
                  );
                })}

                {groupedScaleRows.unplaced.length > 0 && (
                  <div className="border-b border-line last:border-b-0">
                    <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3.5 py-1.5 sm:px-4">
                      <div className="flex items-baseline gap-2 text-[11.5px]">
                        <span className="font-semibold text-muted">
                          {nl ? 'Zonder positie' : 'No position'}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {groupedScaleRows.unplaced.length}
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-line/65">
                      {groupedScaleRows.unplaced.map((row) => renderScaleRow(row, false))}
                    </div>
                  </div>
                )}

                {groupedScaleRows.solvent.length > 0 && (
                  <div className="border-b border-line last:border-b-0">
                    <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-fill/25 px-3.5 py-1.5 sm:px-4">
                      <div className="flex items-baseline gap-2 text-[11.5px]">
                        <span className="font-semibold text-muted">
                          {nl ? 'Oplosmiddel' : 'Solvent'}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {fmt(
                            groupedScaleRows.solvent
                              .filter((r) => !mutedKeys.has(r.key))
                              .reduce((s, r) => s + Math.max(0, num(r.grams) ?? 0), 0),
                            decimals,
                          )}
                          g
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-line/65">
                      {groupedScaleRows.solvent.map((row) => renderScaleRow(row, false))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-line">{rows.map((row) => renderScaleRow(row, true))}</div>
            )}

            {/* Quick-add + Solvent top-up footer */}
            <div className="space-y-2.5 border-t border-line bg-fill/20 p-3.5 sm:px-4">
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

          {/* Docked Lumen Bar (when docked inline under the formula scale) */}
          {aiBarDocked && (
            <section
              aria-label="Lumen"
              className="rounded-card border border-[#232b3a] bg-[#121620] p-3.5 text-white shadow-soft sm:px-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-white/15 bg-white/8 text-[#7dd3fc]">
                    <JarvisWaveIcon className="size-4" />
                  </span>
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-[13.5px] font-semibold tracking-tight text-white">Lumen</h2>
                    <span className="text-[11px] text-white/55">
                      {nl ? 'Enkel uit jouw collectie' : 'Collection-only'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(rows.length === 0
                    ? [
                        nl ? 'Bouw 10g EDP uit mijn idee' : 'Build 10g EDP from my idea',
                        nl ? 'Zet een frisse basis op' : 'Set up a fresh base',
                      ]
                    : [
                        ...(ifraOvers.length > 0
                          ? [nl ? 'Begrens alles op IFRA' : 'Clamp to IFRA']
                          : [nl ? 'Maak frisser' : 'Make fresher', nl ? 'Balanceer verhoudingen' : 'Balance ratios']),
                        nl ? 'Kritische check' : 'Critical check',
                      ]
                  ).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => dispatchJarvisPrompt(chip)}
                      className="rounded-control border border-white/15 bg-white/6 px-2.5 py-1 text-[11px] font-medium text-white/85 transition-colors hover:border-[#7dd3fc]/50 hover:bg-white/12 hover:text-white"
                    >
                      {chip}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setAiBarDocked(false)}
                    title={nl ? 'Zwevend onderaan het scherm' : 'Float at bottom of screen'}
                    className="inline-flex h-6 items-center gap-1 rounded-control border border-white/15 bg-white/6 px-2 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/12 hover:text-white"
                  >
                    <ArrowUpRight className="size-3" aria-hidden="true" />
                    <span>{nl ? 'Zwevend' : 'Float'}</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (jarvisQuickDraft.trim()) dispatchJarvisPrompt(jarvisQuickDraft);
                  else setJarvisOpen(true);
                }}
                className="mt-2.5 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={jarvisQuickDraft}
                  onChange={(e) => setJarvisQuickDraft(e.target.value)}
                  placeholder={
                    nl
                      ? 'Vraag Lumen alles (bv. “verwijder vanilline”, “verhoog bergamot met 20%”)…'
                      : 'Ask Lumen anything (e.g. “remove vanillin”, “increase bergamot by 20%”)…'
                  }
                  className="h-9 min-w-0 flex-1 rounded-control border border-white/15 bg-white/8 px-3 text-[13px] text-white placeholder:text-white/45 focus:border-[#7dd3fc]/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setJarvisOpen(true)}
                  title={nl ? 'Open volledig gesprek' : 'Open full chat'}
                  aria-label={nl ? 'Open volledig gesprek' : 'Open full chat'}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-control border border-white/15 bg-white/8 px-2.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <MessageSquare className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="submit"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-[#38bdf8] px-3.5 text-[12.5px] font-semibold text-[#0b1018] transition-colors hover:bg-[#7dd3fc]"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>{jarvisQuickDraft.trim() ? (nl ? 'Uitvoeren' : 'Run') : nl ? 'Openen' : 'Open'}</span>
                </button>
              </form>
            </section>
          )}
        </div>

        {/* RIGHT: 1 Unified Sticky Studio Monitor Card */}
        <aside className="min-w-0 lg:sticky lg:top-5">
          <section className="overflow-hidden rounded-card border border-line bg-solid shadow-soft">
            {/* Vitals Top Strip */}
            <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-3.5 p-4">
              <CompactTestTube
                layers={activeRows.flatMap((row) => {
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
                  <span className="font-mono text-[17px] font-bold text-ink tabular-nums">
                    {fmt(totals.totalGrams, decimals)} g
                  </span>
                </div>
                <div className="py-2">
                  <span className="block text-[11px] text-muted">{L.concentrate}</span>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[15px] font-bold text-ink tabular-nums">
                      {fmt(totals.concentratePct, 1)}%
                    </span>
                    {defaults?.targetConcentratePct != null && (
                      <span className="font-mono text-[10.5px] text-muted tabular-nums">
                        {L.labTargetConcRef} {fmt(defaults.targetConcentratePct, 1)}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="pt-2">
                  <span className="block text-[11px] text-muted">{L.costTitle}</span>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[14px] font-semibold text-ink tabular-nums">
                      {money(analysis.cost.total)}
                    </span>
                    {analysis.cost.perMl != null && analysis.cost.total > 0 && (
                      <span className="font-mono text-[10.5px] text-muted tabular-nums">
                        {money(analysis.cost.perMl, 3)} / ml
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 3-Tab Switcher */}
            <div className="border-y border-line bg-fill/25 px-3 py-2">
              <div
                className="grid grid-cols-3 gap-1 rounded-control bg-fill p-0.5"
                role="tablist"
                aria-label={nl ? 'Analyse' : 'Analysis'}
              >
                {(
                  [
                    { key: 'balance' as const, label: nl ? 'Balans' : 'Balance', count: 0 },
                    { key: 'curve' as const, label: nl ? 'Verloop' : 'Curve', count: 0 },
                    { key: 'safety' as const, label: nl ? 'Veiligheid' : 'Safety', count: safetyAlertCount },
                  ]
                ).map((tab) => {
                  const active = cockpitTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCockpitTab(tab.key)}
                      className={cx(
                        'inline-flex h-7 items-center justify-center gap-1 rounded-[6px] px-2 text-[12px] font-medium whitespace-nowrap transition-colors',
                        active ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                      )}
                    >
                      <span>{tab.label}</span>
                      {tab.count > 0 && (
                        <span
                          className={cx(
                            'font-mono text-[10.5px] font-semibold tabular-nums',
                            ifraOvers.length > 0 || shortage.length > 0 ? 'text-danger' : 'text-tier-top',
                          )}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Tab Body */}
            <div className="p-4">
              {cockpitTab === 'balance' && (
                <div>
                  <div className="mb-2.5 flex items-baseline justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink">{L.fNotesTitle}</h3>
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
                </div>
              )}

              {cockpitTab === 'curve' && (
                <div className="space-y-4">
                  {evaporation.hasData ? (
                    <div>
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <h3 className="text-[13px] font-semibold text-ink">
                          {nl ? 'Geurtijdlijn' : 'Evaporation timeline'}
                        </h3>
                        <span className="text-[10.5px] text-muted">{nl ? 'schatting' : 'estimate'}</span>
                      </div>
                      <EvaporationTimeline
                        points={evaporation.points}
                        milestones={evaporation.milestones}
                        onFocusRow={focusRow}
                        nl={nl}
                        L={L}
                      />
                    </div>
                  ) : null}

                  <div className={cx(evaporation.hasData && 'border-t border-line pt-3.5')}>
                    <h3 className="mb-2 text-[13px] font-semibold text-ink">{L.influenceTitle}</h3>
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
                          <div
                            className="space-y-0.5 pt-1"
                            title={
                              nl
                                ? 'Geschatte draagtijd op de huid, berekend uit je concentraat-% en de gewogen verdamping/houdbaarheid van de grondstoffen.'
                                : 'Estimated skin wear time derived from concentrate % and weighted material volatility.'
                            }
                          >
                            <div className="flex items-center justify-between text-[12px]">
                              <span className="text-muted">{L.longevityEst}</span>
                              <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                                ~{fmt(analysis.longevityHours, 1)} {L.hours}
                              </span>
                            </div>
                            <p className="m-0 text-[10.5px] text-muted">
                              {nl
                                ? 'Huidinschatting o.b.v. concentraat % & verdamping'
                                : 'Skin wear estimate from conc. % & volatility'}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {cockpitTab === 'safety' && (
                <div className="space-y-4">
                  {/* IFRA Summary */}
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-[13px] font-semibold text-ink">
                        {L.ifraTitle} {category}
                      </h3>
                      {ifraOvers.length > 0 && (
                        <Button size="sm" variant="danger" className="!h-6 !px-2 text-[11px]" onClick={clampAllIfra}>
                          {nl ? 'Begrens' : 'Clamp'}
                        </Button>
                      )}
                    </div>

                    {totalIfraIssues > 0 ? (
                      <ul className="m-0 list-none space-y-1.5 p-0 text-[12px]">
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
                              className="rounded-control border border-danger/25 bg-danger/5 px-2.5 py-2"
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="truncate font-semibold text-ink">{res.name}</span>
                                <span className="shrink-0 font-mono text-[11px] text-danger tabular-nums">{detail}</span>
                              </div>
                              <div className="mt-1 flex items-center gap-3 text-[11px]">
                                {row && (
                                  <button
                                    type="button"
                                    onClick={() => focusRow(row.key)}
                                    className="font-medium text-accent-ink hover:underline"
                                  >
                                    {L.labIfraFocus}
                                  </button>
                                )}
                                {matId && (
                                  <Link
                                    href={materialEditHref(matId)}
                                    className="inline-flex items-center gap-1 font-medium text-danger hover:underline"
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
                              className="rounded-control border border-line bg-fill/35 px-2.5 py-2"
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="truncate font-semibold text-ink">{issue.label}</span>
                                <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">{detail}</span>
                              </div>
                              {issue.note && <p className="m-0 mt-0.5 truncate text-[11px] text-muted">{issue.note}</p>}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div className="flex items-center gap-2 rounded-control bg-fill/40 px-2.5 py-2 text-[12px] text-muted">
                        <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                        <span>{totals.totalGrams > 0 ? L.ifraOk : L.ifraNone}</span>
                      </div>
                    )}

                    {ifraUnknown.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                        <span>{L.labIfraUnknown.replace('{n}', String(ifraUnknown.length))}:</span>
                        {ifraUnknown.slice(0, 3).map((res) => {
                          const row = rowByKey.get(res.id);
                          if (!row?.material_id) return null;
                          return (
                            <Link
                              key={res.id}
                              href={materialEditHref(row.material_id)}
                              className="inline-flex items-center gap-0.5 font-medium text-accent-ink hover:underline"
                            >
                              {res.name}
                              <ExternalLink className="size-2.5" aria-hidden="true" />
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Stock Summary */}
                  {tracked.length > 0 && (
                    <div className="border-t border-line pt-3">
                      <div
                        className={cx(
                          'flex items-center gap-2 rounded-control px-2.5 py-2 text-[12px]',
                          shortage.length ? 'bg-danger/8 text-danger' : 'bg-fill/40 text-muted',
                        )}
                        role="status"
                      >
                        {shortage.length ? (
                          <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
                        )}
                        <span>
                          {shortage.length ? L.stockMissing.replace('{n}', String(shortage.length)) : L.stockOk}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Cumulative Constituents */}
                  {totals.totalGrams > 0 && (cumulative.rows.length > 0 || cumulative.groups.length > 0) && (
                    <div className="border-t border-line pt-3">
                      <details open={cumulative.worst === 'over' || cumulative.worst === 'warn'}>
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                          <span>{L.cumTitle}</span>
                          <span className="flex items-center gap-1.5">
                            <span
                              className={cx(
                                'inline-flex h-5 min-w-5 items-center justify-center rounded-control px-1.5 text-[10px] font-semibold',
                                IFRA_STATUS_CLS[cumulative.worst],
                              )}
                            >
                              {IFRA_STATUS_ICON[cumulative.worst]}
                            </span>
                            <span className="font-mono text-[11px] font-normal text-muted tabular-nums">
                              {cumulative.rows.length}
                            </span>
                          </span>
                        </summary>
                        <p className="mt-1.5 mb-2 text-[11px] leading-snug text-muted">{L.cumHelp}</p>
                        <div className="divide-y divide-line">
                          {cumulative.groups.map((group) => (
                            <div key={`g:${group.label}`} className="flex items-start justify-between gap-2 py-1.5 text-[11.5px]">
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
                                <strong className="font-medium text-ink">{fmt(group.pct, 3)}%</strong> /{' '}
                                {fmt(group.limitPct, 2)}%
                              </span>
                            </div>
                          ))}
                          {cumulative.rows.map((result) => (
                            <div key={result.cas} className="flex items-start justify-between gap-2 py-1.5 text-[11.5px]">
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
                                <strong className="font-medium text-ink">{fmt(result.pct, 3)}%</strong> /{' '}
                                {fmt(result.limitPct, 2)}%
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
                    </div>
                  )}

                  {/* EU Allergens */}
                  <div className="border-t border-line pt-3">
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                      <h3 className="text-[13px] font-semibold text-ink">{L.allergenTitle}</h3>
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
                      <p className="mt-2 border-t border-line pt-2 text-[11px] text-muted">
                        {L.allergenMissing.replace('{names}', analysis.allergens.missing.join(', '))}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* Left Slide-Over Scent Organ Drawer */}
      {organOpen && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={nl ? 'Geurenorgel' : 'Scent organ'}>
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setOrganOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-full max-w-[380px] border-r border-line bg-solid shadow-2xl">
            <MaterialOrgan
              items={organItems}
              pairings={pairings}
              tierFilter={organTier}
              onTierFilterChange={setOrganTier}
              searchInputRef={organSearchRef}
              onAdd={addMaterial}
              onFocusExisting={focusMaterialInFormula}
              onCollapse={() => setOrganOpen(false)}
              locale={locale}
              L={L}
              decimals={decimals}
              fmt={fmt}
              className="!static !max-h-none h-full !rounded-none !border-0 !shadow-none"
            />
          </div>
        </div>
      )}

      {/* Floating Lumen Command Bar (dockable with 1 click) */}
      {!aiBarDocked && !jarvisOpen && !organOpen && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 mx-auto w-[calc(100%-1.5rem)] max-w-[680px]">
          <section
            aria-label="Lumen"
            className="pointer-events-auto rounded-[16px] border border-white/15 bg-[#121620]/95 p-3 text-white shadow-[0_20px_50px_-12px_rgba(0,0,0,0.5)] backdrop-blur-xl sm:px-3.5"
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-[7px] border border-white/15 bg-white/10 text-[#7dd3fc]">
                  <JarvisWaveIcon className="size-3.5" />
                </span>
                <span className="text-[12.5px] font-semibold tracking-tight text-white">Lumen</span>
                <div className="hidden items-center gap-1 sm:flex">
                  {(rows.length === 0
                    ? [
                        nl ? 'Bouw 10g EDP uit mijn idee' : 'Build 10g EDP from idea',
                        nl ? 'Zet frisse basis op' : 'Set fresh base',
                      ]
                    : [
                        ...(ifraOvers.length > 0
                          ? [nl ? 'Begrens op IFRA' : 'Clamp IFRA']
                          : [nl ? 'Maak frisser' : 'Make fresher', nl ? 'Balanceer' : 'Balance']),
                        nl ? 'Kritische check' : 'Critical check',
                      ]
                  ).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => dispatchJarvisPrompt(chip)}
                      className="rounded-control border border-white/12 bg-white/6 px-2 py-0.5 text-[10.5px] font-medium text-white/80 transition-colors hover:border-[#7dd3fc]/50 hover:bg-white/12 hover:text-white"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAiBarDocked(true)}
                title={nl ? 'Vastzetten onder de formule' : 'Dock below formula'}
                className="inline-flex h-6 items-center gap-1 rounded-control border border-white/15 bg-white/8 px-2 text-[10.5px] font-medium text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <PanelBottom className="size-3" aria-hidden="true" />
                <span>{nl ? 'Vastzetten' : 'Dock'}</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (jarvisQuickDraft.trim()) dispatchJarvisPrompt(jarvisQuickDraft);
                else setJarvisOpen(true);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={jarvisQuickDraft}
                onChange={(e) => setJarvisQuickDraft(e.target.value)}
                placeholder={
                  nl
                    ? 'Vraag Lumen alles (bv. “verwijder vanilline”, “maak frisser”)…'
                    : 'Ask Lumen anything (e.g. “remove vanillin”, “make fresher”)…'
                }
                className="h-9 min-w-0 flex-1 rounded-control border border-white/15 bg-white/8 px-3 text-[13px] text-white placeholder:text-white/45 focus:border-[#7dd3fc]/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setJarvisOpen(true)}
                title={nl ? 'Open volledig gesprek' : 'Open full chat'}
                aria-label={nl ? 'Open volledig gesprek' : 'Open full chat'}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-control border border-white/15 bg-white/8 px-2.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <MessageSquare className="size-4" aria-hidden="true" />
              </button>
              <button
                type="submit"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-[#38bdf8] px-3.5 text-[12.5px] font-semibold text-[#0b1018] transition-colors hover:bg-[#7dd3fc]"
              >
                <Send className="size-3.5" aria-hidden="true" />
                <span>{jarvisQuickDraft.trim() ? (nl ? 'Uitvoeren' : 'Run') : nl ? 'Openen' : 'Open'}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Atelier AI Slide-over Studio Copilot */}
      <LabJarvisDrawer
        open={jarvisOpen}
        onClose={() => setJarvisOpen(false)}
        queuedPrompt={queuedJarvisPrompt}
        onConsumeQueuedPrompt={() => setQueuedJarvisPrompt(null)}
        aiEnabled={aiEnabled}
        formulaId={formula.id}
        versionId={version.id}
        category={category}
        targetGrams={activeTarget}
        currentItems={rows
          .filter((r) => Boolean(r.material_id))
          .map((r) => ({
            material_id: r.material_id,
            grams: Math.max(0, num(r.grams) ?? 0),
            flag: r.flag,
            muted: mutedKeys.has(r.key) || undefined,
          }))}
        hasFormulaRows={rows.length > 0}
        hasIfraIssues={totalIfraIssues > 0}
        hasMissingMeta={hasMissingMeta}
        hasBriefOrIdeas={Boolean(version.notes?.trim() || (scentIdeas && scentIdeas.length > 0))}
        nameOf={nameOf}
        onApplyActions={applyJarvisActions}
        fmt={fmt}
        decimals={decimals}
        nl={nl}
      />

      {/* Saved Accords Modal */}
      <AccordsDialog
        open={accordsOpen}
        onClose={() => setAccordsOpen(false)}
        accords={accords}
        canSaveCurrent={activeAromaticRows.length > 0}
        currentAromaticCount={activeAromaticRows.length}
        nameOf={nameOf}
        onSaveCurrent={handleSaveAccord}
        onInsertAccord={handleInsertAccord}
        onDeleteAccord={handleDeleteAccord}
        busy={accordsBusy}
        nl={nl}
      />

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
