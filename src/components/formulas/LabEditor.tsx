'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  GitCompare,
  Info,
  Layers,
  Loader2,
  PanelLeftOpen,
  Plus,
  Redo2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import { checkIfra } from '@/lib/ifra/check';
import {
  DEFAULT_PCT,
  PCT_RANGE,
  carrierGrams,
  carrierOptions,
  maxSafeInConcentrate,
  maxSafePct,
  round1,
  splitFormula,
  type ProductKind,
  type ProductSpec,
} from '@/lib/formulas/product';
import type { Mat } from '@/lib/types/materials';
import type { MaterialRow, Tier } from '@/lib/types/materials';
import type { SavedAccord } from '@/lib/formulas/accords';
import { diffItems, pureGrams, round, scaleFormula } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import {
  computeEvaporationCurve,
  lookupKnowledge,
  roleLabel,
  suggestPairings,
} from '@/lib/formulas/knowledge';
import { applyLabActions, type LabJarvisAction } from '@/lib/ai/labJarvis';
import type { IfraStatus } from '@/lib/ifra/check';
import type { AllergenRef } from '@/lib/formulas/allergens';
import type { IdeaPrefs } from '@/lib/batches/calc';
import { DEFAULT_CONCENTRATIONS, type ConcPreset } from '@/lib/prefs';
import {
  ensureAlcohol,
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
  TIER_TEXT_CLS,
  type OrganItem,
  type OrganTierFilter,
} from '@/components/formulas/MaterialOrgan';
import EvaporationTimeline from '@/components/formulas/EvaporationTimeline';
import AccordsDialog from '@/components/formulas/AccordsDialog';
import LabJarvisDrawer, { LumenEmblem, type JarvisUndoToken } from '@/components/formulas/LabJarvisDrawer';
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
  product: ProductSpec;
}

type ScaleView = 'pyramid' | 'list';
type CockpitTab = 'balance' | 'curve' | 'safety';

/** Schaal je concentraat naar een proefje of een grotere voorraad. */
const TARGET_PRESETS = [2, 5, 10, 20] as const;
const CARRIER_KEY = '__carrier';
const CARRIER_COLOR = '#dfe6ef';
const TIERS: Tier[] = ['top', 'heart', 'base'];
const MAX_HISTORY = 30;

let seq = 0;
const nextKey = () => `l${++seq}`;

import NotesPyramid from '@/components/formulas/lab/NotesPyramid';
import TelemetryBar, { IFRA_STATUS_CLS, IFRA_STATUS_ICON } from '@/components/formulas/lab/TelemetryBar';
import ProductPanel from '@/components/formulas/lab/ProductPanel';
import { MicButton, VoiceStrip, useVoice, type VoiceFeedback } from '@/components/formulas/lab/VoiceBar';
import { parseVoice, type VoiceUnit } from '@/lib/lab/voice';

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
  lumenInitiative = 'normal',
  concentrations = DEFAULT_CONCENTRATIONS,
  savedAccords: initialAccords = [],
  currency,
  locale,
  L,
}: {
  formula: { id: string; code: string; name: string };
  version: { id: string; version: number; notes: string | null; ifra_category: string; created_at: string; target_concentrate_pct?: number | null; product_kind?: string | null; solvent?: string | null };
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
  lumenInitiative?: 'quiet' | 'normal' | 'active';
  /** Eigen concentratieknoppen uit je instellingen. */
  concentrations?: readonly ConcPreset[];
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

  /* Een formule is het concentraat. Oudere versies hadden de drager als regel: die wordt de keuze "wat wordt het". */
  const [split] = useState(() =>
    splitFormula(
      items,
      new Map(materialsById.map((m) => [m.id, { id: m.id, name: m.name, isSolvent: m.isSolvent }])),
      { pct: version.target_concentrate_pct ?? null, kind: version.product_kind ?? null, carrier: version.solvent ?? null },
      defaults?.targetConcentratePct ?? concentrations.find((c) => /edp/i.test(c.label))?.pct ?? 18,
    ),
  );
  const [product, setProductState] = useState<ProductSpec>(split.product);
  const [convertNote, setConvertNote] = useState(split.converted);
  const [addingAlcohol, setAddingAlcohol] = useState(false);
  const [rows, setRows] = useState<Row[]>(() =>
    split.concentrate.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag })),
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
  /* Spraak: het laatste ingesproken resultaat, en wat Lumen nog moet oppakken. */
  const [voiceFeedback, setVoiceFeedback] = useState<VoiceFeedback | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<{ id: number; text: string } | null>(null);
  const [aiBarDocked, setAiBarDocked] = useState(false);
  const [lumenDockEl, setLumenDockEl] = useState<HTMLDivElement | null>(null);
  const [accordsOpen, setAccordsOpen] = useState(false);
  const [accords, setAccords] = useState<SavedAccord[]>(initialAccords);
  const [accordsBusy, setAccordsBusy] = useState(false);
  const organSearchRef = useRef<HTMLInputElement>(null);

  // Scale target weight (g)
  const [targetInput, setTargetInput] = useState<string>('');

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
      product,
    }),
    [rows, category, targetInput, product],
  );

  const pushUndo = useCallback(() => {
    const snap = captureSnapshot();
    setUndoStack((cur) => [...cur.slice(-(MAX_HISTORY - 1)), snap]);
    setRedoStack([]);
  }, [captureSnapshot]);

  const undo = useCallback(() => {
    setVoiceFeedback(null);
    setUndoStack((cur) => {
      if (!cur.length) return cur;
      const prev = cur[cur.length - 1];
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), captureSnapshot()]);
      setRows(prev.rows);
      setCategory(prev.category);
      setTargetInput(prev.targetInput);
      setProductState(prev.product);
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
      setProductState(next.product);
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


  const loc = nl ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = 2) =>
    value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  /** Zonder overbodige nullen: voor subtotalen en knoppen, waar 1,8 g leesbaarder is dan 1,800g. */
  const fmtT = (value: number, digits = decimals) =>
    value.toLocaleString(loc, { minimumFractionDigits: 0, maximumFractionDigits: digits });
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
  /** Gewicht van het concentraat zoals je het weegt (zonder drager). */
  const concTotal = lines.reduce((sum, line) => sum + line.grams, 0);
  const solventMats = useMemo(() => materialsById.filter((m) => m.isSolvent), [materialsById]);
  const carrierMat: Mat = useMemo(
    () =>
      (product.carrierId ? by.get(product.carrierId) : undefined) ?? {
        id: CARRIER_KEY,
        name: product.kind === 'spray' ? (nl ? 'Parfumalcohol' : 'Perfumer’s alcohol') : nl ? 'Drager' : 'Carrier',
        dilutionPct: 100,
        isSolvent: true,
        pricePerG: null,
        density: null,
        notePosition: null,
        strength: null,
        tenacityHours: null,
        ifra: null,
        noStandard: false,
        allergens: null,
      },
    [product.carrierId, product.kind, by, nl],
  );
  /** Het eindproduct: je concentraat plus de drager op de gekozen concentratie. Daarop rekent IFRA. */
  const productLines: Line[] = useMemo(
    () => (concTotal > 0 ? [...lines, { key: CARRIER_KEY, material: carrierMat, grams: carrierGrams(concTotal, product.pct), flag: null }] : lines),
    [activeRows, by, carrierMat, product.pct], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const analysis = useMemo(() => analyse(productLines, category, refs), [productLines, category, refs]);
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
  /** Hoeveel van je concentraat zuivere geurstof is: verdunningen tellen voor hun echte sterkte. */
  const purePct = concTotal > 0 ? (pureConcTotal / concTotal) * 100 : 0;
  /** Zuivere geurstof in het eindproduct. */
  const concPct = (product.pct * purePct) / 100;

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

  /** Percentages in de tabel zijn deel van je concentraat: samen 100%. */
  const pctDenominator = concTotal;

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

  /** Schaalt je concentraat naar een ander gewicht; de verhoudingen blijven gelijk. */
  const scaleToTarget = (targetG: number) => {
    if (concTotal <= 0 || targetG <= 0) return;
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

  /** Kies wat het wordt. Zit mee in ongedaan maken, net als je formule. */
  const setProduct = (next: ProductSpec) => {
    if (next.kind === product.kind && next.pct === product.pct && next.carrierId === product.carrierId) return;
    pushUndo();
    setProductState(next);
    touch();
  };

  const addAlcohol = async () => {
    setAddingAlcohol(true);
    const res = await ensureAlcohol();
    setAddingAlcohol(false);
    if (!res.ok || !res.id) {
      flash(nl ? 'Parfumalcohol toevoegen lukte niet. Probeer opnieuw.' : 'Couldn’t add perfumer’s alcohol. Try again.', undefined, 'bad');
      return;
    }
    setProductState((current) => ({ ...current, carrierId: res.id ?? null }));
    touch();
    router.refresh();
  };

  const clampRowToIfra = (rowKey: string, safeMax: number) => {
    pushUndo();
    setRow(rowKey, { grams: String(round(Math.max(0, safeMax), decimals)) });
    setPctDraft({});
  };

  const clampAllIfra = () => {
    if (concTotal <= 0) return;
    let count = 0;
    const nextRows = rows.map((row) => {
      if (mutedKeys.has(row.key)) return row;
      const m = by.get(row.material_id);
      const g = num(row.grams) ?? 0;
      if (!m || m.isSolvent || g <= 0) return row;
      const info = maxSafeInConcentrate(m, category, Math.max(0, concTotal - g), product.pct, decimals);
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
  const applyJarvisActions = async (actions: LabJarvisAction[], source: 'lumen' | 'voice' = 'lumen'): Promise<JarvisUndoToken | undefined> => {
    if (!actions.length) return undefined;
    const beforeSnap = captureSnapshot();
    /* De drager rekent de app zelf: "concentratie" zet je productkeuze, aanvullen met oplosmiddel bestaat niet meer. */
    const concentrateAction = [...actions].reverse().find((a): a is Extract<LabJarvisAction, { t: 'set_concentrate' }> => a.t === 'set_concentrate');
    const formulaActions = actions.filter((a) => a.t !== 'update_material' && a.t !== 'set_concentrate' && a.t !== 'fill_solvent');
    if (concentrateAction && concentrateAction.concentrate_pct >= 0.5 && concentrateAction.concentrate_pct <= 60) {
      setProductState((current) => ({ ...current, pct: Math.round(concentrateAction.concentrate_pct * 10) / 10 }));
      setDirty(true);
    }
    const metaActions = actions.filter(
      (a): a is Extract<LabJarvisAction, { t: 'update_material' }> => a.t === 'update_material',
    );

    if (formulaActions.length > 0 || concentrateAction) {
      setUndoStack((cur) => [...cur.slice(-(MAX_HISTORY - 1)), beforeSnap]);
      setRedoStack([]);
    }
    if (formulaActions.length > 0) {
      setRedoStack([]);

      const currentSimple = rows.map((r) => ({
        material_id: r.material_id,
        grams: Math.max(0, num(r.grams) ?? 0),
        flag: r.flag,
      }));
      const res = applyLabActions(
        { lines: currentSimple, category, targetGrams: null },
        formulaActions,
        by,
        null,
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
        if (formulaActions.length > 0 || concentrateAction) {
          setRows(beforeSnap.rows);
          setCategory(beforeSnap.category);
          setTargetInput(beforeSnap.targetInput);
          setProductState(beforeSnap.product);
          setPctDraft({});
          setPctErrors({});
          setDirty(true);
        }
        for (const item of revertedMeta) {
          await patchMaterialMeta(item.id, item.before);
          setMaterialOverrides((cur) => ({ ...cur, [item.id]: item.before }));
        }
        flash(
          source === 'voice'
            ? nl
              ? 'Ingesproken aanpassing teruggedraaid'
              : 'Spoken change undone'
            : nl
              ? 'Lumen-aanpassing teruggedraaid'
              : 'Lumen change undone',
        );
      },
    };
  };

  /* Spraak: wat de herkenner zeker begrijpt komt meteen op de weegschaal, de rest gaat naar Lumen. */

  const handleVoice = async (text: string) => {
    const voiceMats = materialsById.filter((m) => !m.isSolvent).map((m) => ({ id: m.id, name: m.name }));
    const inFormula = new Set(rows.map((r) => r.material_id).filter(Boolean));
    const parsed = parseVoice(text, voiceMats, inFormula);

    const grams = new Map<string, number>();
    for (const r of rows) if (r.material_id) grams.set(r.material_id, (grams.get(r.material_id) ?? 0) + Math.max(0, num(r.grams) ?? 0));
    const toGrams = (amount: number, unit: VoiceUnit, id: string) => {
      if (unit === 'mg') return amount / 1000;
      if (unit === 'drop') return amount * ((by.get(id)?.density ?? FINISHED_DENSITY) / Math.max(1, dropsPerMl));
      return amount;
    };
    const unitText = (amount: number, unit: VoiceUnit) =>
      unit === 'drop' ? `${fmt(amount, 0)} ${nl ? (amount === 1 ? 'druppel' : 'druppels') : amount === 1 ? 'drop' : 'drops'}` : unit === 'mg' ? `${fmt(amount, 0)} mg` : `${fmtT(amount)} g`;
    const shortName = (id: string) => nameOf(id).replace(/\s*\([^)]*\)\s*/g, ' ').trim();

    const actions: LabJarvisAction[] = [];
    const applied: string[] = [];
    let nextProduct: ProductSpec | null = null;
    for (const cmd of parsed.commands) {
      if (cmd.t === 'add' || cmd.t === 'set') {
        const delta = toGrams(cmd.amount, cmd.unit, cmd.id);
        const value = round(cmd.t === 'add' ? (grams.get(cmd.id) ?? 0) + delta : delta, decimals);
        grams.set(cmd.id, value);
        actions.push(value > 0 ? { t: 'upsert_line', material_id: cmd.id, grams: value } : { t: 'remove_line', material_id: cmd.id });
        applied.push(cmd.t === 'add' ? `+${unitText(cmd.amount, cmd.unit)} ${shortName(cmd.id)}` : `${shortName(cmd.id)} ${nl ? 'op' : 'at'} ${unitText(cmd.amount, cmd.unit)}`);
      } else if (cmd.t === 'remove') {
        grams.delete(cmd.id);
        actions.push({ t: 'remove_line', material_id: cmd.id });
        applied.push(`${shortName(cmd.id)} ${nl ? 'weg' : 'removed'}`);
      } else if (cmd.t === 'scale') {
        actions.push({ t: 'scale_target', target_g: cmd.grams });
        applied.push(nl ? `Geschaald naar ${fmtT(cmd.grams)} g` : `Scaled to ${fmtT(cmd.grams)} g`);
      } else {
        const base: ProductSpec = nextProduct ?? product;
        const kind: ProductKind = cmd.kind ?? base.kind;
        const preset = cmd.preset ? concentrations.find((c) => c.label.toLowerCase().replace(/[^a-z]/g, '').startsWith(cmd.preset!)) : undefined;
        const presetPct = cmd.preset ? (preset?.pct ?? { edc: 5, edt: 10, edp: 18, extrait: 25 }[cmd.preset]) : undefined;
        const pct = cmd.pct ?? presetPct ?? (kind !== base.kind ? DEFAULT_PCT[kind] : base.pct);
        if (pct == null || pct < PCT_RANGE[0] || pct > PCT_RANGE[1]) continue;
        const options = carrierOptions(kind, solventMats);
        const carrierId = options.some((s) => s.id === base.carrierId) ? base.carrierId : (options[0]?.id ?? null);
        nextProduct = { kind, pct: round1(pct), carrierId };
        const label = preset?.label ?? (cmd.preset ? cmd.preset.toUpperCase() : kind === 'oil' ? (nl ? 'Olie' : 'Oil') : null);
        applied.push(label ? `${label} ${fmtT(round1(pct), 1)}%` : `${nl ? 'Concentratie' : 'Concentration'} ${fmtT(round1(pct), 1)}%`);
      }
    }
    if (nextProduct) {
      setProductState(nextProduct);
      actions.push({ t: 'set_concentrate', concentrate_pct: nextProduct.pct });
    }

    const token = actions.length ? await applyJarvisActions(actions, 'voice') : undefined;
    const sendToLumen = aiEnabled && parsed.unknown.length > 0;
    if (sendToLumen) setQueuedPrompt({ id: Date.now(), text: parsed.commands.length ? parsed.unknown.join(', ') : text });
    setVoiceFeedback({
      heard: text,
      applied,
      unknown: parsed.unknown,
      sentToLumen: sendToLumen,
      undo: token
        ? () => {
            void token.restore();
            setVoiceFeedback(null);
          }
        : undefined,
    });
  };
  const voice = useVoice(nl, (text) => void handleVoice(text));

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

    if (pct == null || pct < 0 || pct > 100 || (pct >= 100 && others > 0) || (others === 0 && pct < 100)) {
      setPctErrors((current) => ({ ...current, [row.key]: L.errMatPct }));
      return;
    }

    // Deel van het concentraat: de andere stoffen blijven staan, deze schuift mee.
    const grams = others === 0 ? Math.max(num(row.grams) ?? 0, 1) : (pct / (100 - pct)) * others;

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
    if (batchDialogOpen && !batchTarget.trim() && concTotal > 0) {
      setBatchTarget('30');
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
      product,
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
  }, [dirty, rows, category, product, saving, batchBusy]); // eslint-disable-line react-hooks/exhaustive-deps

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
    // Een omgezette oudere versie bewaar je eerst, zodat de batch de nieuwe drager gebruikt.
    if ((dirty || convertNote) && !(await save())) {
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
        result.reason === 'carrier'
          ? nl
            ? 'Kies eerst een drager bij "Wat wordt het?".'
            : 'Pick a carrier under "What will it be?" first.'
          : result.reason === 'empty'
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

  /** Bestanddelen per regel van het concentraat, voor de cumulatieve IFRA-check. */
  const constituentLines = useMemo(
    () =>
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
    [activeRows, by, rawById, annexByMaterial],
  );
  const carrierConstituent = (pct: number) => ({
    id: CARRIER_KEY,
    grams: carrierGrams(concTotal, pct),
    dilutionPct: 100,
    isSolvent: true,
    name: carrierMat.name,
    composition: null,
  });

  const cumulative = useMemo(() => {
    if (!constituents || !Object.keys(constituents).length) {
      return { rows: [], groups: [], unchecked: 0, worst: 'ok' as IfraStatus };
    }
    return cumulativeIfra(concTotal > 0 ? [...constituentLines, carrierConstituent(product.pct)] : constituentLines, constituents, category);
  }, [constituentLines, constituents, category, concTotal, product.pct]); // eslint-disable-line react-hooks/exhaustive-deps

  /** De hoogste concentratie waarop je formule nog binnen IFRA blijft. */
  const safeMaxPct = useMemo(() => {
    if (concTotal <= 0) return null;
    const base = productLines
      .filter((line) => line.key !== CARRIER_KEY)
      .map((line) => ({
        id: line.key,
        grams: line.grams,
        dilutionPct: line.material.dilutionPct,
        isSolvent: line.material.isSolvent,
        name: line.material.name,
        limits: line.material.ifra,
        noStandard: line.material.noStandard,
      }));
    const hasConstituents = Boolean(constituents && Object.keys(constituents).length);
    const isSafe = (pct: number) => {
      const carrierLine = { id: CARRIER_KEY, grams: carrierGrams(concTotal, pct), dilutionPct: 100, isSolvent: true, name: '', limits: null };
      if (checkIfra([...base, carrierLine], category).results.some((r) => r.status === 'over')) return false;
      if (!hasConstituents) return true;
      const cum = cumulativeIfra([...constituentLines, carrierConstituent(pct)], constituents!, category);
      return !cum.rows.some((r) => r.status === 'over') && !cum.groups.some((g) => g.status === 'over');
    };
    return maxSafePct(isSafe);
  }, [productLines, constituentLines, constituents, category, concTotal]); // eslint-disable-line react-hooks/exhaustive-deps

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

    const safeInfo =
      material && !material.isSolvent && concTotal > 0
        ? maxSafeInConcentrate(material, category, Math.max(0, concTotal - (isMuted ? 0 : gramsNum)), product.pct, decimals)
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
    if (row.flag) {
      compactSubParts.push(
        <button
          key="flag"
          type="button"
          onClick={() => {
            pushUndo();
            setRow(row.key, { flag: null });
          }}
          title={nl ? 'Markering wissen' : 'Clear flag'}
          className={cx(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10.5px] font-semibold whitespace-nowrap transition-opacity hover:opacity-75',
            row.flag === 'strong' ? 'bg-warn/15 text-warn-ink' : 'bg-tint text-accent-ink',
          )}
        >
          {row.flag === 'strong' ? L.flagStrong : L.flagWeak}
          <span aria-hidden="true">×</span>
        </button>,
      );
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
        <div className="grid grid-cols-[minmax(0,1fr)_72px_60px_26px_78px] items-center gap-x-1.5 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_78px_62px_28px_78px] sm:gap-x-2">
          <div className="col-span-5 min-w-0 sm:col-span-1">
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
            className={cx('col-start-2 !h-8 !px-2 text-right font-mono text-[12.5px] tabular-nums sm:col-start-auto', isMuted && 'line-through')}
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

              <div className="flex flex-wrap items-center gap-1.5">
                {voice.supported && (
                  <MicButton
                    nl={nl}
                    listening={voice.listening}
                    onClick={() => {
                      if (voice.listening) voice.stop();
                      else {
                        setVoiceFeedback(null);
                        voice.start();
                      }
                    }}
                  />
                )}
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

            <VoiceStrip
              nl={nl}
              listening={voice.listening}
              interim={voice.interim}
              error={voice.error}
              feedback={voiceFeedback}
              aiEnabled={aiEnabled}
              onStop={voice.stop}
              onClose={() => {
                setVoiceFeedback(null);
                voice.clearError();
              }}
            />

            {/* Het concentraat: wat je componeert. Schalen houdt je verhoudingen gelijk. */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line bg-fill/20 px-3.5 py-2 sm:px-4">
              <p className="m-0 text-[12px] text-muted">
                {concTotal > 0 ? (
                  <>
                    {nl ? 'Concentraat' : 'Concentrate'}{' '}
                    <span className="font-mono font-semibold text-ink tabular-nums">{fmtT(concTotal)} g</span>
                    {purePct > 0 && purePct < 99.5 && (
                      <span>{nl ? `, ${fmtT(pureConcTotal)} g zuivere geurstof` : `, ${fmtT(pureConcTotal)} g pure aroma`}</span>
                    )}
                  </>
                ) : nl ? (
                  'Alleen geurstoffen. De drager kies je rechts bij "Wat wordt het?".'
                ) : (
                  'Aroma materials only. Pick the carrier on the right under "What will it be?".'
                )}
              </p>
              {concTotal > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={nl ? 'Schaal je concentraat' : 'Scale your concentrate'}>
                  <span className="text-[11px] font-medium text-muted">{nl ? 'Schaal naar' : 'Scale to'}</span>
                  {TARGET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => scaleToTarget(preset)}
                      aria-pressed={Math.abs(concTotal - preset) < 0.001}
                      className={cx(
                        'h-6 rounded-control border px-2 font-mono text-[11px] whitespace-nowrap tabular-nums transition-colors',
                        Math.abs(concTotal - preset) < 0.001
                          ? 'border-accent bg-tint font-semibold text-accent-ink'
                          : 'border-line bg-solid text-muted hover:text-ink',
                      )}
                    >
                      {preset} g
                    </button>
                  ))}
                  <form
                    className="flex items-center gap-1"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const target = num(targetInput);
                      if (target != null && target > 0) {
                        scaleToTarget(target);
                        setTargetInput('');
                      }
                    }}
                  >
                    <span className="w-14">
                      <Input
                        type="text"
                        inputMode="decimal"
                        aria-label={nl ? 'Schaal naar eigen gewicht in gram' : 'Scale to custom weight in grams'}
                        placeholder={nl ? 'eigen' : 'custom'}
                        value={targetInput}
                        onChange={(e) => setTargetInput(e.target.value)}
                        className="!h-6 !px-1.5 text-right font-mono text-[11px] tabular-nums"
                      />
                    </span>
                    <span className="text-[11px] text-muted">g</span>
                  </form>
                </div>
              )}
            </div>

            {convertNote && (
              <div className="flex items-start gap-2 border-b border-line bg-tint/40 px-3.5 py-2.5 text-[12.5px] text-ink sm:px-4" role="status">
                <Info className="mt-0.5 size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                <p className="m-0 flex-1">
                  {convertNote.swapped
                    ? nl
                      ? `Je vulde deze versie aan met ${convertNote.name}. Voor een parfum is parfumalcohol de drager, dus ${convertNote.name} staat niet meer tussen je geurstoffen. De concentratie bleef ${fmt(product.pct, 1)}%.`
                      : `This version was topped up with ${convertNote.name}. For a perfume the carrier is perfumer’s alcohol, so ${convertNote.name} is no longer among your materials. The concentration stayed at ${fmt(product.pct, 1)}%.`
                    : nl
                      ? `${convertNote.name} staat niet meer tussen je geurstoffen: het is nu de drager bij "Wat wordt het?", op ${fmt(product.pct, 1)}%.`
                      : `${convertNote.name} is no longer among your materials: it is now the carrier under "What will it be?", at ${fmt(product.pct, 1)}%.`}{' '}
                  <span className="text-muted">{nl ? 'Dit wordt bewaard bij je volgende aanpassing.' : 'This is saved with your next change.'}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setConvertNote(null)}
                  className="text-[12px] font-medium text-accent-ink hover:underline"
                >
                  {nl ? 'Begrepen' : 'Got it'}
                </button>
              </div>
            )}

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
              <div className="grid grid-cols-[minmax(0,1fr)_72px_60px_26px_78px] items-center gap-1.5 border-b border-line bg-fill/35 px-3.5 py-1.5 text-[11px] font-medium text-muted sm:grid-cols-[minmax(0,1fr)_78px_62px_28px_78px] sm:gap-2 sm:px-4">
                <span className="invisible sm:visible">{nl ? 'Grondstof' : 'Material'}</span>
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-control border border-accent/30 bg-tint px-3 text-[12px] font-semibold text-accent-ink transition-colors hover:brightness-95"
                  >
                    <LumenEmblem size="sm" />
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
                              {fmtT(tierGrams)} g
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
                          {fmtT(
                            groupedScaleRows.solvent
                              .filter((r) => !mutedKeys.has(r.key))
                              .reduce((s, r) => s + Math.max(0, num(r.grams) ?? 0), 0),
                          )}{' '}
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

            {/* Snel toevoegen */}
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

            </div>
          </section>

          {/* Inline Lumen Portal Slot (when docked below the formula scale) */}
          {aiBarDocked && <div ref={setLumenDockEl} />}
        </div>

        {/* RIGHT: 1 Unified Sticky Studio Monitor Card */}
        <aside className="min-w-0 lg:sticky lg:top-5">
          <section
            className={cx(
              'overflow-hidden rounded-card border border-line bg-solid shadow-soft lg:overflow-y-auto lg:overscroll-contain',
              aiBarDocked ? 'lg:max-h-[calc(100dvh-2.5rem)]' : 'lg:max-h-[calc(100dvh-7.5rem)]',
            )}
          >
            <ProductPanel
              product={product}
              onChange={setProduct}
              solvents={solventMats.map((m) => ({ id: m.id, name: m.name }))}
              presets={concentrations}
              concentrateG={concTotal}
              purePct={purePct}
              layers={activeRows.flatMap((row) => {
                const material = by.get(row.material_id);
                const grams = num(row.grams) ?? 0;
                return material && grams > 0 ? [{ key: row.key, name: material.name, color: color(row.key), grams }] : [];
              })}
              bottleMl={defaults?.defaultBottleMl ?? 30}
              density={FINISHED_DENSITY}
              overs={ifraOvers.length + cumulative.rows.filter((r) => r.status === 'over').length + cumulative.groups.filter((g) => g.status === 'over').length}
              maxPct={safeMaxPct}
              costPerMl={analysis.cost.perMl}
              category={category}
              onAddAlcohol={addAlcohol}
              addingAlcohol={addingAlcohol}
              fmt={fmt}
              money={money}
              nl={nl}
            />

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
                    {concPct > 0 && (
                      <span className="font-mono text-[11px] text-muted tabular-nums">
                        {fmt(concPct, 1)}%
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
      {organOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex" role="dialog" aria-modal="true" aria-label={nl ? 'Geurenorgel' : 'Scent organ'}>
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
          </div>,
          document.body,
        )}

      {/* Unified On-Screen Apple Glass Lumen Chat (Floats bottom-center or docks inline) */}
      <LabJarvisDrawer
        open={jarvisOpen}
        onOpenChange={setJarvisOpen}
        docked={aiBarDocked}
        onDockedChange={setAiBarDocked}
        dockContainer={lumenDockEl}
        hidden={organOpen}
        aiEnabled={aiEnabled}
        initiative={lumenInitiative}
        formulaId={formula.id}
        versionId={version.id}
        category={category}
        targetGrams={null}
        productPct={product.pct}
        queuedPrompt={queuedPrompt}
        onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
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
                  placeholder="30"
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
          {batchTargetGrams() != null && concTotal > 0 && (
            <p className="m-0 rounded-control bg-fill/60 px-3 py-2 text-[12.5px] text-ink">
              {nl ? 'Je weegt ' : 'You weigh '}
              <span className="font-mono tabular-nums">{fmt(((batchTargetGrams() ?? 0) * product.pct) / 100, 1)} g</span>
              {nl ? ' concentraat en ' : ' of concentrate and '}
              <span className="font-mono tabular-nums">{fmt(((batchTargetGrams() ?? 0) * (100 - product.pct)) / 100, 1)} g</span>{' '}
              {carrierMat.id === CARRIER_KEY ? (nl ? 'drager' : 'carrier') : carrierMat.name}
              {nl ? ` (${fmt(product.pct, 1)}%).` : ` (${fmt(product.pct, 1)}%).`}
            </p>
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
