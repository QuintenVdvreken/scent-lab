'use client';

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { FlaskConical } from 'lucide-react';
import { analyse, resolveMaterials, FINISHED_DENSITY, type Line } from '@/lib/formulas/atelier';
import { checkIfra, type IfraStatus } from '@/lib/ifra/check';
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
import type { Mat, MaterialRow, Tier } from '@/lib/types/materials';
import type { SavedAccord } from '@/lib/formulas/accords';
import { pureGrams, round, scaleFormula } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import { computeEvaporationCurve, lookupKnowledge, suggestPairings } from '@/lib/formulas/knowledge';
import { layerShares } from '@/lib/formulas/layers';
import {
  MAX_IDEAS,
  MAX_ROWS,
  chosenScents,
  ideasOf,
  layerOf,
  layerToKeep,
  nameKey,
  newIdeaId,
  photoFinder,
  splitIdeas,
  wallScents,
  type ChosenScent,
  type Idea,
  type WallScent,
} from '@/lib/formulas/scentChoice';
import { applyLabActions, type LabJarvisAction } from '@/lib/ai/labJarvis';
import type { AllergenRef } from '@/lib/formulas/allergens';
import type { IdeaPrefs } from '@/lib/batches/calc';
import { DEFAULT_CONCENTRATIONS, type ConcPreset } from '@/lib/prefs';
import { ensureAlcohol, newVersion, patchMaterialMeta, saveScentIdeas, saveUserAccords, saveVersion, type MaterialMetaSnapshot } from '@/app/actions/formulas';
import { pctEdit } from '@/lib/formulas/pctEdit';
import { makeFormat } from '@/lib/utils/format';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { num } from '@/lib/materials';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { useToast } from '@/components/common/useToast';
import MakeDilution from '@/components/materials/MakeDilution';
import { dilutionFor } from '@/lib/stock/dilutionFor';
import { fill, kText } from '@/lib/i18n/wp/k';
import { lText } from '@/lib/i18n/wp/m';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { requestAiNotice } from '@/components/ai/AiNotice';
import { useOffer } from '@/components/ai/useOffer';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { useScentChoice } from '@/components/atelier/ScentChoice';
import { newMaterialHref } from '@/components/atelier/scentIdeasModel';
import LabJarvisDrawer, { type JarvisUndoToken, type PromptOutcome, type QueuedPrompt } from '@/components/formulas/LabJarvisDrawer';
import BatchDialog, { type LastBatch } from '@/components/formulas/lab/BatchDialog';
import ChooseScents, { type LumenAnswer, type LumenPick } from '@/components/formulas/lab/ChooseScents';
import { LabBar } from '@/components/formulas/lab/LabBar';
import { LabBench } from '@/components/formulas/lab/LabBench';
import { LabCompare } from '@/components/formulas/lab/LabCompare';
import type { RowActions, RowView } from '@/components/formulas/lab/LabRow';
import LabStart from '@/components/formulas/lab/LabStart';
import LabWhole, { SafetyIcon, ShareStrip, safetyOf, safetyText, type WholeProps } from '@/components/formulas/lab/LabWhole';
import LumenStart, { type LumenStartProps } from '@/components/formulas/lab/LumenStart';
import { SaveAccord } from '@/components/formulas/lab/SaveAccord';
import RoundDialog from '@/components/rounds/RoundDialog';
import { parseVoice, type VoiceUnit } from '@/lib/lab/voice';
import { Button, Drawer, Notice, cx } from '@/components/ui';

interface Row {
  key: string;
  material_id: string;
  grams: string;
  flag: 'strong' | 'weak' | null;
  /** De laag die je zelf koos; leeg = die van de grondstof. */
  layer: Tier | null;
}

interface Snapshot {
  rows: Row[];
  wants: Idea[];
  category: string;
  product: ProductSpec;
}

const CARRIER_KEY = '__carrier';
const MAX_HISTORY = 30;

let seq = 0;
const nextKey = () => `l${++seq}`;

/** Effectieve IFRA van een grondstof; zonder serverwaarde afgeleid uit je eigen gegevens (nooit "goed" bij twijfel). */
function effOf(m: Mat): EffectiveIfra {
  if (m.eff) return m.eff;
  return {
    basis: m.ifra ? 'yours' : m.noStandard ? 'no_standard' : 'not_verified',
    limits: m.ifra,
    indicative: false,
    prohibited: Boolean(m.ifra && Object.values(m.ifra).length && Object.values(m.ifra).every((v) => v === 0)),
    specification: false,
    matchedName: null,
    matchedCas: null,
    fcfHint: false,
    constituents: [],
    reason: m.ifra || m.noStandard ? null : 'no_match',
  };
}

export default function LabEditor({
  formula,
  version,
  versions,
  items,
  materials,
  scentIdeas = [],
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
  lastBatch = null,
  lock = null,
}: {
  formula: { id: string; code: string; name: string };
  version: { id: string; version: number; notes: string | null; ifra_category: string; created_at: string; target_concentrate_pct?: number | null; product_kind?: string | null; solvent?: string | null };
  versions: { id: string; version: number }[];
  items: { material_id: string; grams: number; flag: 'strong' | 'weak' | null; layer?: Tier | null }[];
  materials: MaterialRow[];
  scentIdeas?: Idea[];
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
  /** Alcohol en sterkte van je nieuwste batch van dit idee, of null als daar nog geen alcohol in zat. */
  lastBatch?: LastBatch | null;
  /** Vergrendelde versie (goedgekeurd of gewogen batch): alleen kijken. */
  lock?: { lockedAt: string | null; reason: 'approved' | 'batch' | null } | null;
}) {
  const nl = locale === 'nl';
  const locKey = nl ? 'nl' : 'en';
  const router = useRouter();
  const { flash } = useToast();
  const l = lText(nl);
  const choice = useScentChoice();
  const inspiration = useInspirationContext();
  const locked = Boolean(lock?.lockedAt);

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
  /* Alleen de nieuwste versie volgt de wensen van het idee; een oude versie blijft zoals ze was. */
  const newest = versions.every((item) => item.version <= version.version);
  const [ideas] = useState(() => splitIdeas(scentIdeas, materialsById.filter((m) => !m.isSolvent)));
  const [rows, setRows] = useState<Row[]>(() => {
    const list: Row[] = split.concentrate.map((item, index) => ({ key: `i${index}`, material_id: item.material_id, grams: String(item.grams), flag: item.flag, layer: item.layer ?? null }));
    if (locked || !newest) return list;
    /* Een geur die je bij het idee koos en in huis hebt, staat klaar om een hoeveelheid te krijgen. */
    const there = new Set(list.map((row) => nameKey(by.get(row.material_id)?.name ?? '')));
    for (const { idea, material } of ideas.owned)
      if (list.length < MAX_ROWS && !there.has(nameKey(idea.name))) list.push({ key: nextKey(), material_id: material.id, grams: '', flag: null, layer: layerToKeep(idea.position, material.notePosition) });
    return list;
  });
  const [wants, setWants] = useState<Idea[]>(ideas.wants);
  const [mutedKeys, setMutedKeys] = useState<Set<string>>(() => new Set());
  const [category, setCategory] = useState(version.ifra_category);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pctDraft, setPctDraft] = useState<Record<string, string>>({});
  const [pctErrors, setPctErrors] = useState<Record<string, string>>({});
  const [lit, setLit] = useState<ReadonlySet<string>>(() => new Set());
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** Tijdens het slepen staat de schaal van de balken stil. */
  const [frozen, setFrozen] = useState<number | null>(null);

  // Undo / Redo geschiedenis
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);

  /* "Kies geuren": gewoon open, voor één laag, of om één geur te vervangen. */
  const [picker, setPicker] = useState<{ open: boolean; tier: Tier | null; swap: string | null }>({ open: false, tier: null, swap: null });
  const [message, setMessage] = useState<string | null>(null);
  /** De akkoorden van vlak voor je er een weggooide. */
  const [accordsBefore, setAccordsBefore] = useState<SavedAccord[] | null>(null);
  const added = useRef(new Set<string>());
  /* Regel waarvan je nu de grammen typt: één keer typen is één stap terug. */
  const typing = useRef<string | null>(null);
  const [wholeOpen, setWholeOpen] = useState(false);
  const [lumenForm, setLumenForm] = useState<'amounts' | 'over' | null>(null);
  const [jarvisOpen, setJarvisOpen] = useState(false);
  /* Het beginscherm van een lege formule. De tekst blijft hier, zodat hij er na Ongedaan maken nog staat. */
  const [startText, setStartText] = useState(version.notes ?? '');
  const [startBusy, setStartBusy] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [startAsk, setStartAsk] = useState<QueuedPrompt | null>(null);
  const startStop = useRef<AbortController | null>(null);
  const [dilute, setDilute] = useState<MaterialRow | null>(null);
  const [diluteOpen, setDiluteOpen] = useState(false);
  const [accordOpen, setAccordOpen] = useState(false);
  const [accords, setAccords] = useState<SavedAccord[]>(initialAccords);
  const [accordsBusy, setAccordsBusy] = useState(false);
  const [compare, setCompare] = useState<{ open: boolean; version: number | null }>({ open: false, version: null });

  // Batch creation dialog
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [roundOpen, setRoundOpen] = useState(false);
  const [navPending, startNav] = useTransition();

  useUnsavedChanges(dirty);

  /* Elke wijziging telt: zo weten we na het bewaren of er intussen nog iets bijkwam, en of iets al eens mislukte. */
  const revision = useRef(0);
  const [failed, setFailed] = useState<number | null>(null);
  const touch = useCallback(() => {
    revision.current += 1;
    setDirty(true);
  }, []);

  const captureSnapshot = (): Snapshot => ({ rows, wants, category, product });

  const pushUndo = () => {
    /* Wijzig je zelf iets, dan mag een laat antwoord van Lumen dat niet overschrijven. */
    startStop.current?.abort();
    typing.current = null;
    setUndoStack([...undoStack.slice(-(MAX_HISTORY - 1)), captureSnapshot()]);
    setRedoStack([]);
  };

  const restore = (snapshot: Snapshot) => {
    typing.current = null;
    setRows(snapshot.rows);
    setWants(snapshot.wants);
    setCategory(snapshot.category);
    setProductState(snapshot.product);
    setPctDraft({});
    setPctErrors({});
    touch();
  };

  const undo = () => {
    const last = undoStack.at(-1);
    if (!last) return;
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, captureSnapshot()]);
    restore(last);
  };

  /* De knop en de sneltoets werken alleen als er iets te herstellen valt. */
  const redo = () => {
    const next = redoStack.at(-1)!;
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([...undoStack, captureSnapshot()]);
    restore(next);
  };
  /* Een melding met "Ongedaan maken" blijft even staan; die moet de stand van dat moment terugdraaien. */
  const latestUndo = useRef(undo);
  latestUndo.current = undo;

  // Ctrl+Z / Cmd+Z buiten tekstvelden
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z' || locked) return;
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
      if (event.shiftKey ? !redoStack.length : !undoStack.length) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const openBatch = () => setBatchDialogOpen(true);
    if (window.location.hash === '#make-batch') {
      setBatchDialogOpen(true);
    }
    const onHash = () => {
      if (window.location.hash === '#make-batch') setBatchDialogOpen(true);
    };
    const openRound = () => setRoundOpen(true);
    window.addEventListener('scentlab:open-batch', openBatch);
    window.addEventListener('scentlab:open-round', openRound);
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('scentlab:open-round', openRound);
      window.removeEventListener('scentlab:open-batch', openBatch);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useOffer('make_batch', (offer) => {
    if (offer.formulaId !== formula.id) return false;
    window.dispatchEvent(new CustomEvent('scentlab:atelier-tab', { detail: 'lab' }));
    setBatchDialogOpen(true);
    return true;
  });

  useEffect(() => {
    if (!batchDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBatchDialogOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [batchDialogOpen]);


  const loc = nl ? 'nl-BE' : 'en-GB';
  const F = makeFormat(nl ? 'nl' : 'en');
  /** Vast aantal decimalen, zonder eenheid. */
  const fmt = (value: number, digits = 2) => F.g(value, { dp: digits, fixed: true }).replace(/\s*g$/, '');
  /** Zonder overbodige nullen: voor subtotalen en knoppen, waar 1,8 g leesbaarder is dan 1,800g. */
  const fmtT = (value: number, digits = decimals) => F.num(value, digits);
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
    return material ? [{ key: row.key, material, grams: grams != null && grams >= 0 ? grams : 0, flag: row.flag, layer: row.layer }] : [];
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

  /** Laat even oplichten wat er net veranderde. */
  const light = (keys: Iterable<string>) => {
    const next = new Set(keys);
    setLit(next);
    setTimeout(() => setLit((current) => (current === next ? new Set() : current)), 1800);
  };

  const focusRow = (key: string) => {
    light([key]);
    setTimeout(() => {
      const input = document.getElementById(`lab-g-${key}`);
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input?.focus({ preventScroll: true });
    }, 20);
  };

  /** Schaalt je concentraat naar een ander gewicht; de verhoudingen blijven gelijk. */
  /* Alleen bereikbaar met een concentraat (de knoppen staan er pas dan) en een doel boven 0 g; dus is er altijd een regel om te schalen. */
  const scaleToTarget = (targetG: number) => {
    pushUndo();
    const formulaLines = lines
      .filter((l) => l.grams > 0)
      .map((l) => ({
        id: l.key,
        grams: l.grams,
        dilutionPct: l.material.dilutionPct,
        isSolvent: l.material.isSolvent,
      }));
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
  /* Alleen de sterktekeuze roept dit aan, en die vuurt pas bij een andere waarde. */
  const setProduct = (next: ProductSpec) => {
    pushUndo();
    setProductState(next);
    touch();
  };

  /** Zet parfumalcohol bij je grondstoffen als je die nog niet had; geeft het id terug. */
  const addAlcohol = async (): Promise<string | null> => {
    const res = await ensureAlcohol();
    const id = res.id;
    if (!res.ok || !id) {
      flash(nl ? 'Parfumalcohol toevoegen lukte niet. Probeer opnieuw.' : 'Couldn’t add perfumer’s alcohol. Try again.', undefined, 'bad');
      return null;
    }
    setProductState((current) => ({ ...current, carrierId: id }));
    touch();
    router.refresh();
    return id;
  };

  const clampRowToIfra = (rowKey: string, safeMax: number) => {
    pushUndo();
    setRow(rowKey, { grams: String(round(Math.max(0, safeMax), decimals)) });
    setPctDraft({});
  };

  /* Alleen bereikbaar als er een IFRA-overschrijding is, dus met een concentraat boven 0 g. */
  const clampAllIfra = () => {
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
    // Elke knop geeft een factor of een delta mee.
    const next = opts.factor != null ? cur * opts.factor : cur + opts.delta!;
    pushUndo();
    setRow(row.key, { grams: String(round(Math.max(0, next), decimals)) });
    setPctDraft({});
  };

  const photoOf = useMemo(() => photoFinder(effectiveRawMaterials), [effectiveRawMaterials]);
  const usedMaterialIds = useMemo(() => new Set(rows.map((row) => row.material_id)), [rows]);
  const ideaHref = (want: Idea) => newMaterialHref(want, `/app/atelier/${formula.id}?tab=lab&v=${version.version}`);
  const chosen = useMemo(() => chosenScents(rows, wants, by, photoOf, ideaHref), [rows, wants, by, photoOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const wall = useMemo(() => wallScents(materialsById, effectiveRawMaterials, stock, wants, nl), [materialsById, effectiveRawMaterials, stock, wants, nl]);

  /* Een lege formule begint met twee wegen in plaats van een lege weegschaal. */
  const starting = !rows.length && !wants.length && !locked;
  useEffect(() => () => startStop.current?.abort(), []);

  const k = kText(nl);
  const startWithLumen = (text: string, targetGrams: number) => {
    const stop = new AbortController();
    startStop.current = stop;
    setStartError(null);
    setStartBusy(true);
    const onDone = (outcome: PromptOutcome) => {
      setStartBusy(false);
      if (outcome.kind === 'failed') setStartError(outcome.message);
      if (outcome.kind === 'applied' || outcome.kind === 'answered') setLumenForm(null);
      /* Een antwoord zonder regels is een vraag of uitleg: die lees je in het gesprek. */
      if (outcome.kind === 'answered') setJarvisOpen(true);
      if (outcome.kind === 'applied')
        flash(outcome.count === 1 ? k.kStartDone1 : fill(k.kStartDone, { n: outcome.count }), { label: k.kStartWhy, run: () => setJarvisOpen(true) });
    };
    setStartAsk((last) => ({ id: (last?.id ?? 0) + 1, text, run: { targetGrams, signal: stop.signal, onDone } }));
  };

  /* ---------- Kies geuren: dezelfde acties voor de dialoog, het lab en Inspiratie ---------- */

  const nameOf = useCallback((id: string) => by.get(id)?.name ?? '–', [by]);
  const layerNames: Record<Tier, string> = { top: L.noteTop, heart: L.noteHeart, base: L.noteBase };

  /** Zegt wat er gebeurde: in de dialoog op de vaste regel, daarbuiten als melding die je kunt terugdraaien. */
  const say = (text: string) => {
    if (picker.open) setMessage(text);
    else flash(text, { label: l.lUndo, run: () => latestUndo.current() });
  };

  const putAll = (picks: { scent: WallScent; tier: Tier | null }[]) => {
    const nextRows = [...rows];
    const nextWants = [...wants];
    let last: { scent: WallScent; tier: Tier | null } | null = null;
    for (const { scent, tier } of picks) {
      if (scent.id) {
        if (nextRows.some((row) => row.material_id === scent.id)) continue;
        if (nextRows.length >= MAX_ROWS) {
          setMessage(fill(l.lFull, { n: MAX_ROWS }));
          break;
        }
        const key = nextKey();
        added.current.add(key);
        nextRows.push({ key, material_id: scent.id, grams: '', flag: null, layer: layerToKeep(tier, scent.tier) });
      } else {
        if (nextWants.some((want) => nameKey(want.name) === nameKey(scent.name))) continue;
        if (nextWants.length >= MAX_IDEAS) {
          setMessage(fill(l.lFull, { n: MAX_IDEAS }));
          break;
        }
        nextWants.push({ id: newIdeaId(), name: scent.name, position: tier ?? 'heart', family: scent.family });
      }
      last = { scent, tier: tier ?? (scent.id ? null : 'heart') };
    }
    if (!last) return;
    pushUndo();
    setAccordsBefore(null);
    setRows(nextRows);
    setWants(nextWants);
    setPctDraft({});
    touch();
    const count = nextRows.length + nextWants.length - rows.length - wants.length;
    setMessage(count > 1 ? fill(l.lAddedPlain, { name: fill(l.lCount, { n: count }) }) : last.tier ? fill(l.lAdded, { name: last.scent.name, layer: layerNames[last.tier] }) : fill(l.lAddedPlain, { name: last.scent.name }));
  };

  const moveScent = (key: string, tier: Tier) => {
    const scent = chosen.find((item) => item.key === key);
    if (!scent || scent.tier === tier || scent.solvent) return;
    pushUndo();
    setAccordsBefore(null);
    if (scent.owned) setRows(rows.map((row) => (row.key === key ? { ...row, layer: layerToKeep(tier, by.get(row.material_id)!.notePosition) } : row)));
    else setWants(wants.map((want) => (`w:${want.id}` === key ? { ...want, position: tier } : want)));
    touch();
    say(fill(l.lMoved, { name: scent.name, layer: layerNames[tier] }));
  };

  const removeScent = (key: string) => {
    const scent = chosen.find((item) => item.key === key);
    if (!scent) return;
    pushUndo();
    setAccordsBefore(null);
    setRows(rows.filter((row) => row.key !== key));
    setWants(wants.filter((want) => `w:${want.id}` !== key));
    setMutedKeys((current) => new Set([...current].filter((item) => item !== key)));
    setPctDraft({});
    setPctErrors({});
    touch();
    say(fill(l.lRemoved, { name: scent.name }));
  };

  const openPicker = (tier: Tier | null = null, swap: string | null = null) => {
    if (locked) return;
    added.current = new Set();
    setMessage(null);
    setAccordsBefore(null);
    setPicker({ open: true, tier, swap });
  };

  const closePicker = () => {
    setPicker((current) => ({ ...current, open: false }));
    if (added.current.size) light(added.current);
  };

  const swapScent = (scent: WallScent) => {
    const row = rows.find((item) => item.key === picker.swap)!;
    const old = by.get(row.material_id)!;
    pushUndo();
    /* Dezelfde plek en hoeveelheid; wat je over de oude geur noteerde geldt niet voor de nieuwe. */
    setRows(rows.map((item) => (item === row ? { ...row, material_id: scent.id!, flag: null, layer: layerToKeep(layerOf(row, old), scent.tier) } : item)));
    setPctDraft({});
    touch();
    setPicker({ ...picker, open: false });
    light([row.key]);
    flash(fill(l.lSwapped, { old: old.name, name: scent.name }), { label: l.lUndo, run: () => latestUndo.current() });
  };

  /** Lumen zoekt geuren in je eigen collectie bij een paar woorden. */
  const askScents = async (text: string): Promise<LumenAnswer> => {
    if (!(await requestAiNotice())) return null;
    try {
      const res = await fetch('/api/ai/atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: 'scent_tree',
          mode: 'suggest',
          formulaId: formula.id,
          formulaName: formula.name,
          brief: inspiration?.brief ?? version.notes ?? '',
          moodboardNotes: inspiration?.boardContext ?? [],
          currentTree: chosen.flatMap((scent) => (scent.tier ? [{ name: scent.name, position: scent.tier, family: scent.family?.slice(0, 40) ?? null }] : [])).slice(0, MAX_IDEAS),
          instruction: text.slice(0, 400),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { say?: string; reasoning?: string; contextUsed?: string[]; notes?: LumenPick[]; model?: string; error?: string };
      if (!res.ok) return { error: formatAiErrorMessage(res.status, body, nl) };
      if (!body.notes?.length) return { error: l.lAiNone };
      return { picks: body.notes, note: { say: body.say ?? '', reasoning: body.reasoning, contextUsed: body.contextUsed, model: body.model ?? null } };
    } catch {
      return { error: l.lAiOff };
    }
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
        grams: round(num(r.grams)!, 4), // alleen regels met een geldig gewicht boven 0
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
    /* De knop staat alleen aan bij een akkoord met regels die je nog hebt en een gewicht boven 0. */
    const lines = accord.items.filter((item) => by.has(item.material_id) && item.grams > 0);
    const sum = lines.reduce((total, item) => total + item.grams, 0);
    const next = [...rows];
    for (const item of lines) {
      const grams = (item.grams / sum) * targetG;
      const at = next.findIndex((row) => row.material_id === item.material_id);
      if (at >= 0) next[at] = { ...next[at], grams: String(round(Math.max(0, num(next[at].grams) ?? 0) + grams, decimals)) };
      else {
        const key = nextKey();
        added.current.add(key);
        next.push({ key, material_id: item.material_id, grams: String(round(grams, decimals)), flag: null, layer: null });
      }
    }
    if (next.length > MAX_ROWS) return setMessage(fill(l.lFull, { n: MAX_ROWS }));
    pushUndo();
    setAccordsBefore(null);
    setRows(next);
    setPctDraft({});
    touch();
    setMessage(fill(l.lAddedPlain, { name: `${accord.name} (${F.num(targetG, 2)} g)` }));
  };

  const writeAccords = async (next: SavedAccord[]): Promise<boolean> => {
    setAccordsBusy(true);
    const res = await saveUserAccords(next);
    setAccordsBusy(false);
    if (res.ok) setAccords(next);
    else setMessage(l.lAccFail);
    return res.ok;
  };

  const handleDeleteAccord = async (id: string) => {
    if (!(await writeAccords(accords.filter((item) => item.id !== id)))) return;
    setAccordsBefore(accords);
    setMessage(fill(l.lAccDeleted, { name: accords.find((item) => item.id === id)!.name }));
  };

  /** Terug in de dialoog: het weggegooide akkoord, of anders je laatste stap. */
  const undoInPicker = async () => {
    if (accordsBefore) {
      if (!(await writeAccords(accordsBefore))) return;
      setAccordsBefore(null);
    } else undo();
    setMessage(l.lUndone);
  };

  // JARVIS actions handler (volledig deterministisch + 1-klik undo, inclusief grondstofmetadata)
  const applyJarvisActions = async (actions: LabJarvisAction[], source: 'lumen' | 'voice' = 'lumen'): Promise<JarvisUndoToken | undefined> => {
    if (!actions.length) return undefined;
    if (locked) {
      flash(L.bLockedErr);
      return undefined;
    }
    const beforeSnap = captureSnapshot();
    /* De drager rekent de app zelf: "concentratie" zet je productkeuze, aanvullen met oplosmiddel bestaat niet meer. */
    const concentrateAction = [...actions].reverse().find((a): a is Extract<LabJarvisAction, { t: 'set_concentrate' }> => a.t === 'set_concentrate');
    const formulaActions = actions.filter((a) => a.t !== 'update_material' && a.t !== 'set_concentrate' && a.t !== 'fill_solvent');
    if (concentrateAction && concentrateAction.concentrate_pct >= 0.5 && concentrateAction.concentrate_pct <= 60) {
      setProductState((current) => ({ ...current, pct: Math.round(concentrateAction.concentrate_pct * 10) / 10 }));
      touch();
    }
    const metaActions = actions.filter(
      (a): a is Extract<LabJarvisAction, { t: 'update_material' }> => a.t === 'update_material',
    );

    if (formulaActions.length > 0 || concentrateAction) {
      setUndoStack((cur) => [...cur.slice(-(MAX_HISTORY - 1)), beforeSnap]);
      setRedoStack([]);
    }
    if (formulaActions.length > 0) {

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

      /* Lumen kent de laag niet die je zelf koos: die blijft bij de geur. */
      const layers = new Map(rows.map((row) => [row.material_id, row.layer]));
      const nextRows: Row[] = res.state.lines.map((line) => ({
        key: keyPool.get(line.material_id)?.shift() ?? nextKey(),
        material_id: line.material_id,
        grams: String(round(line.grams, decimals)),
        flag: line.flag,
        layer: layers.get(line.material_id) ?? null,
      }));

      setRows(nextRows);
      setCategory(res.state.category);
      setMutedKeys(new Set());
      setPctDraft({});
      setPctErrors({});
      touch();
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
        if (formulaActions.length > 0 || concentrateAction) restore(beforeSnap);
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

  /** Een ingesproken zin: wat zeker is, komt meteen op de weegschaal; de rest geeft Lumen een antwoord. */
  const handleVoice = async (text: string): Promise<{ applied: string[]; unknown: string[]; undo?: JarvisUndoToken }> => {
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

    const undo = actions.length ? await applyJarvisActions(actions, 'voice') : undefined;
    return { applied, unknown: parsed.unknown, undo };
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
    const otherRows = activeRows.filter((item) => item.key !== row.key);
    const others = otherRows.reduce((sum, item) => sum + Math.max(0, num(item.grams) ?? 0), 0);
    // Deel van het concentraat: de andere stoffen blijven staan, deze schuift mee.
    const result = pctEdit(raw, { grams: Math.max(0, num(row.grams) ?? 0), othersGrams: others, otherLines: otherRows.length });
    if (!result.ok) {
      const message = { nan: L.bPctNan, range: L.bPctRange, full: L.bPctFull, single: L.bPctSingle, zeroOthers: L.bPctZeroOthers }[result.error];
      setPctErrors((current) => ({ ...current, [row.key]: message }));
      return;
    }
    const grams = result.grams;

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

  /* Wat het idee al weet, om niets te bewaren dat gelijk bleef. */
  const savedIdeas = useRef<Idea[]>(scentIdeas);
  const ideasToSave = (): Idea[] => (newest ? ideasOf(chosen, savedIdeas.current) : [...ideas.owned.map(({ idea }) => idea), ...wants].slice(0, MAX_IDEAS));

  async function save(): Promise<boolean> {
    if (locked) return false;
    const next: Record<string, string> = {};
    rows.forEach((row) => {
      const text = rowError(row);
      if (text) next[row.key] = text;
    });
    setErrors(next);
    if (Object.keys(next).length) return false;

    const mine = revision.current;
    const list = ideasToSave();
    setSaving(true);
    let ok = await saveVersion(version.id, {
      notes: (inspiration?.brief ?? version.notes ?? '').slice(0, 2000),
      ifra_category: category,
      items: rows.map((row) => ({ material_id: row.material_id, grams: num(row.grams) ?? 0, flag: row.flag, layer: row.layer })),
      product,
    }).then(
      (result) => result.ok,
      () => false,
    );
    if (ok && JSON.stringify(list) !== JSON.stringify(savedIdeas.current)) {
      ok = await saveScentIdeas(formula.id, { items: list }).then(
        (result) => result.ok,
        () => false,
      );
      if (ok) {
        savedIdeas.current = list;
        router.refresh();
      }
    }
    setSaving(false);
    setFailed(ok ? null : mine);
    /* Wijzigde je iets tijdens het bewaren, dan volgt er nog een ronde. */
    if (ok && revision.current === mine) setDirty(false);
    return ok;
  }

  useEffect(() => {
    /* Na een mislukte poging proberen we het pas opnieuw bij een volgende wijziging, of als je erom vraagt. */
    if (!dirty || saving || batchDialogOpen || failed === revision.current) return;
    if (rows.some((row) => Boolean(rowError(row)))) return;
    const timer = setTimeout(() => void save(), 900);
    return () => clearTimeout(timer);
  }, [dirty, rows, wants, category, product, saving, batchDialogOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const goToVersion = (to: number) => startNav(() => router.push(`/app/atelier/${formula.id}?tab=lab&v=${to}`));

  async function more() {
    if (dirty && !(await save())) return;
    const result = await newVersion(version.id);
    if (!result.ok) {
      flash(L.formulaSaveFailed, 'bad');
      return;
    }
    flash(L.versionCreated.replace('{n}', String(result.version)));
    goToVersion(result.version!);
  }

  async function openVersion(to: number) {
    if (dirty && !(await save())) return;
    goToVersion(to);
  }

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

  const shares = layerShares(analysis.pyramid);
  const weighed = activeRows.filter((row) => (num(row.grams) ?? 0) > 0);
  const shortage = weighed.filter((row) => stock[row.material_id] != null && num(row.grams)! > stock[row.material_id]);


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
        eff: line.material.eff,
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

  /* Waarop IFRA toetst: je eigen sterktes, plus wat bij deze versie bewaard staat. */
  const strengthOptions = useMemo(() => {
    const list = concentrations.map((c) => ({ pct: c.pct, label: `${c.label} ${fmt(c.pct, c.pct % 1 ? 1 : 0)}%` }));
    if (!list.some((o) => Math.abs(o.pct - product.pct) < 0.05)) list.push({ pct: product.pct, label: `${fmt(product.pct, product.pct % 1 ? 1 : 0)}%` });
    return list.sort((a, b) => a.pct - b.pct);
  }, [concentrations, product.pct]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Wat er in een batch komt: alle regels zoals ze bewaard worden, per grondstof samengeteld. */
  const batchLines = useMemo(() => {
    const byMat = new Map<string, { id: string; name: string; grams: number; pricePerG: number | null; stock: number | null; dilutionPct: number; isSolvent: boolean; eff: EffectiveIfra; composition: { cas: string; pct: number; name?: string }[] | null }>();
    for (const row of rows) {
      const grams = num(row.grams) ?? 0;
      const material = by.get(row.material_id);
      /* Regels met 0 g gaan niet mee: niet in de kosten, de voorraad of de weeglijst. */
      if (!material || grams <= 0) continue;
      const cur = byMat.get(material.id);
      if (cur) cur.grams += grams;
      else {
        const raw = rawById.get(material.id);
        const annex = annexByMaterial?.[material.id] ?? (raw?.parent_id ? annexByMaterial?.[raw.parent_id] : undefined);
        byMat.set(material.id, {
          id: material.id,
          name: material.name,
          grams,
          pricePerG: material.pricePerG,
          stock: stock[material.id] ?? null,
          dilutionPct: material.dilutionPct,
          isSolvent: material.isSolvent,
          eff: effOf(material),
          composition: material.allergens == null && !annex?.length ? null : (mergeComposition(material.allergens, annex) ?? []),
        });
      }
    }
    return [...byMat.values()];
  }, [rows, by, stock, rawById, annexByMaterial]);
  const zeroLines = useMemo(() => rows.filter((row) => row.material_id && (num(row.grams) ?? 0) <= 0).length, [rows]);

  /* Voor een proefronde: de grondstoffen met hun plek in de piramide, en wat je nog zou kunnen toevoegen. */
  const roundLines = useMemo(
    () =>
      batchLines.map((line) => {
        const row = rows.find((item) => item.material_id === line.id)!;
        return { material_id: line.id, name: line.name, grams: line.grams, tier: layerOf(row, by.get(line.id)) };
      }),
    [batchLines, by, rows],
  );
  const roundLibrary = useMemo(
    () => materialsById.filter((m) => !m.isSolvent).map((m) => ({ id: m.id, name: m.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [materialsById],
  );

  const safety = safetyOf(concTotal > 0, analysis.ifra.results, cumulative);

  const materialEditHref = (materialId: string, anchor = '#m-ifra') => {
    const raw = rawById.get(materialId);
    const ruleTargetId = anchor === '#m-ifra' && raw?.ifra == null && raw?.parent_id ? raw.parent_id : materialId;
    return `/app/materials/edit/${ruleTargetId}${anchor}`;
  };

  /* ---------- Wat de regels en het hele parfum tonen ---------- */

  const materialOfRow = (key: string) => by.get(rows.find((row) => row.key === key)!.material_id)!;
  const views: RowView[] = rows.flatMap((row): RowView[] => {
    const material = by.get(row.material_id);
    if (!material) return [];
    const grams = Math.max(0, num(row.grams) ?? 0);
    const off = mutedKeys.has(row.key);
    const result = ifra.get(row.key);
    const raw = rawById.get(row.material_id)!;
    return [
      {
        key: row.key,
        name: material.name,
        photo: photoOf(row.material_id),
        odor: material.odorDesc?.trim() || null,
        tier: layerOf(row, material),
        ownTier: material.notePosition,
        solvent: material.isSolvent,
        dilution: material.dilutionPct,
        text: row.grams,
        grams,
        share: shareOf(row),
        shareText: pctText(row),
        pure: (grams * material.dilutionPct) / 100,
        off,
        flag: row.flag,
        stock: stock[row.material_id] ?? null,
        ifra: result && !material.isSolvent ? { status: result.status, now: result.actualPct, limit: result.limitPct } : null,
        maxGrams: maxSafeInConcentrate(material, category, Math.max(0, concTotal - (off ? 0 : grams)), product.pct, decimals)?.maxGrams ?? null,
        typical: lookupKnowledge(raw.cas, material.name)?.typicalPct ?? null,
        strength: material.strength,
        /* Een druppel weegt wat deze grondstof weegt. */
        dropG: (material.density ?? FINISHED_DENSITY) / Math.max(1, dropsPerMl),
        href: materialEditHref(material.id, ''),
        limitHref: materialEditHref(material.id),
        canDilute: !material.isSolvent && material.dilutionPct >= 100,
        error: errors[row.key] && rowError(row) ? errors[row.key] : rowError(row) || null,
        pctError: pctErrors[row.key] ?? null,
      },
    ];
  });
  /* Ruimte boven de zwaarste, zodat je hem ook nog groter kunt slepen. */
  const scale = frozen ?? Math.max(1, ...views.map((view) => view.grams)) * 1.3;
  const scents = views.filter((view) => !view.solvent);

  const start = (key: string) => {
    if (typing.current === key) return;
    pushUndo();
    typing.current = key;
  };
  const setGrams = (key: string, text: string) => {
    setRow(key, { grams: text });
    setPctDraft({});
  };
  const rowActions: RowActions = {
    onType: setGrams,
    onStart: (key, slide) => {
      start(key);
      if (slide && frozen === null) setFrozen(scale);
    },
    onSlide: (key, grams) => setGrams(key, String(grams)),
    onSlideEnd: () => {
      typing.current = null;
      setFrozen(null);
    },
    onBlur: () => {
      typing.current = null;
    },
    onPct: (key, text) => editPct(rows.find((row) => row.key === key)!, text),
    onPctDone: (key) => applyPct(rows.find((row) => row.key === key)!),
    onNudge: (key, change) => nudgeRow(rows.find((row) => row.key === key)!, change),
    onLayer: moveScent,
    onFlag: (key, flag) => {
      pushUndo();
      setRow(key, { flag });
    },
    onLower: (key) => clampRowToIfra(key, views.find((view) => view.key === key)!.maxGrams!),
    onSwap: (key) => openPicker(null, key),
    onOff: toggleMute,
    onDilute: (key) => {
      setDilute(rawById.get(materialOfRow(key).id)!);
      setDiluteOpen(true);
    },
    onRemove: removeScent,
    onOpen: (key) => setOpenKey(openKey === key ? null : key),
  };

  const whole: WholeProps = {
    shares,
    total: concTotal,
    safety,
    analysis,
    cumulative,
    category,
    pct: product.pct,
    strengths: strengthOptions,
    safeMax: safeMaxPct,
    shortage: shortage.map((row) => ({ key: row.key, name: nameOf(row.material_id), need: num(row.grams)!, left: stock[row.material_id] })),
    untracked: weighed.filter((row) => stock[row.material_id] == null).map((row) => nameOf(row.material_id)),
    evaporation,
    families: familyProfile,
    locked,
    onCategory: (next) => {
      pushUndo();
      setCategory(next);
      touch();
    },
    onStrength: (pct) => setProduct({ ...product, pct }),
    onLowerAll: clampAllIfra,
    onFocusRow: (key) => {
      setWholeOpen(false);
      focusRow(key);
    },
    hrefOf: (key) => materialEditHref(materialOfRow(key).id),
    l,
    L,
    F,
    nl,
  };

  const lumenProps: LumenStartProps = {
    nl,
    text: startText,
    onText: setStartText,
    hasStock: Object.values(stock).some((grams) => grams > 0),
    busy: startBusy,
    error: startError,
    onStart: startWithLumen,
    onStop: () => startStop.current?.abort(),
  };
  const canLumen = aiEnabled && materialsById.some((m) => !m.isSolvent);
  const openLumen = (form: 'amounts' | 'over') => {
    setStartError(null);
    setLumenForm(form);
  };

  /* Inspiratie toont dezelfde geuren en bedient ze via het lab. */
  const isFailed = failed !== null;
  const publish = choice?.publish;
  useLayoutEffect(() => {
    publish?.({ chosen, locked: locked && (lock?.reason ?? 'batch'), failed: isFailed }, { open: (tier) => openPicker(tier ?? null), move: moveScent, remove: removeScent, retry: () => void save(), continueInNewVersion: () => void more() });
  });

  return (
    <>
      {locked && (
        <div role="status" className="card mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card px-4 py-3 text-sm">
          <span>{lock?.reason === 'approved' ? l.lLockedDone : l.lLockedBatch}</span>
          <Button variant="primary" onClick={() => void more()} aria-busy={navPending || undefined} disabled={navPending} className="pointer-coarse:h-11">
            {l.lContinue}
          </Button>
        </div>
      )}
      {isFailed && (
        <div className="card popover sticky top-2 z-30 mb-4 rounded-card [&>div]:mb-0">
          <Notice tone="bad" role="alert">
            <span className="flex flex-wrap items-center justify-between gap-3">
              <span>{l.lSaveFailed}</span>
              <Button onClick={() => void save()} disabled={saving} className="pointer-coarse:h-11">
                {l.lTryAgain}
              </Button>
            </span>
          </Notice>
        </div>
      )}
      {convertNote && (
        <div role="status" className="card mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card px-4 py-3 text-sm">
          <span>{fill(l.lOldCarrier, { name: convertNote.name, pct: F.num(product.pct, 1) })}</span>
          <Button size="sm" variant="quiet" onClick={() => setConvertNote(null)}>
            {l.lGotIt}
          </Button>
        </div>
      )}

      {starting ? (
        <LabStart nl={nl} photos={[...new Set(wall.flatMap((scent) => (scent.photo && scent.tier ? [scent.photo] : [])))].slice(0, 4)} onChoose={() => openPicker()} lumen={canLumen ? lumenProps : null} onUndo={undoStack.length ? undo : undefined} />
      ) : (
        <div className={cx('grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18.5rem] xl:grid-cols-[minmax(0,1fr)_22rem]', 'transition-opacity max-lg:pb-16', navPending && 'pointer-events-none opacity-55')}>
          <section className="card min-w-0 rounded-card" aria-label={l.lFormula}>
            <LabBar
              total={concTotal}
              pure={pureConcTotal}
              count={scents.length}
              without={scents.filter((view) => !view.grams).length}
              muted={mutedKeys.size}
              locked={locked}
              busy={saving || navPending}
              version={version.version}
              versions={versions.map((item) => item.version)}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              canSaveAccord={activeAromaticRows.length > 0}
              onTotal={scaleToTarget}
              onUndo={undo}
              onRedo={redo}
              onPutBack={() => setMutedKeys(new Set())}
              onVersion={(to) => void openVersion(to)}
              onNewVersion={() => void more()}
              onCompare={(against) => setCompare({ open: true, version: against })}
              onSaveAccord={() => setAccordOpen(true)}
              onAsk={aiEnabled ? () => setJarvisOpen(true) : undefined}
              onStartOver={canLumen ? () => openLumen('over') : undefined}
              onAdd={() => openPicker()}
              l={l}
              F={F}
            />
            {!locked && canLumen && scents.length > 0 && concTotal === 0 && (
              <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-control bg-tint px-3.5 py-2.5 text-sm text-ink sm:mx-5">
                <span className="min-w-0 flex-1 basis-60">{l.lAmountsNudge}</span>
                <Button onClick={() => openLumen('amounts')} className="pointer-coarse:h-11">
                  {l.lAmountsGo}
                </Button>
              </div>
            )}
            {!rows.length && locked ? (
              <p className="m-0 border-t border-line px-5 py-10 text-center text-sm text-muted">{l.lEmptyLocked}</p>
            ) : (
              <LabBench
                rows={views}
                missing={chosen.filter((scent) => !scent.owned)}
                scale={scale}
                openKey={openKey}
                lit={lit}
                locked={locked}
                act={rowActions}
                onMove={moveScent}
                onRemoveMissing={removeScent}
                onAdd={openPicker}
                l={l}
                L={L}
                F={F}
                decimals={decimals}
              />
            )}
          </section>

          <aside aria-label={l.lWhole} className="card hidden rounded-card lg:sticky lg:top-5 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
            <h2 className="m-0 px-4 pt-4 pb-3 text-md font-semibold text-ink">{l.lWhole}</h2>
            <LabWhole {...whole} />
          </aside>

          {/* Op een telefoon blijft het hele parfum in beeld als balk; tikken opent de uitleg. */}
          <div data-lab-bar="" className="glass-thick fixed inset-x-0 bottom-[var(--dock)] z-40 flex h-16 items-center gap-3 border-t border-line px-4 lg:hidden">
            <button type="button" onClick={() => setWholeOpen(true)} aria-haspopup="dialog" aria-label={`${l.lWhole}: ${safetyText(safety, l)}`} className="flex h-12 min-w-0 flex-1 items-center gap-2.5 text-left">
              <SafetyIcon state={safety.state} className="size-5" />
              <span className="min-w-0 flex-1">
                <ShareStrip shares={shares} L={L} />
              </span>
            </button>
            <Button className="h-11" onClick={() => setBatchDialogOpen(true)} disabled={!concTotal}>
              <FlaskConical className="size-4 max-sm:hidden" aria-hidden="true" />
              {l.lMakeBatch}
            </Button>
          </div>
        </div>
      )}

      <Drawer open={wholeOpen} onClose={() => setWholeOpen(false)} title={l.lWhole} ask={false} bodyClassName="px-0 pt-4">
        <LabWhole {...whole} />
      </Drawer>

      <Drawer
        open={lumenForm !== null}
        onClose={() => {
          startStop.current?.abort();
          setLumenForm(null);
        }}
        title={lumenForm === 'over' ? l.lStartOverTitle : l.lAmountsTitle}
        ask={false}
      >
        <p className="mt-0 mb-4 text-sm text-muted">{lumenForm === 'over' ? l.lStartOverHelp : l.lAmountsHelp}</p>
        <LumenStart {...lumenProps} extra={lumenForm === 'amounts' ? l.lAmountsPrompt : undefined} />
      </Drawer>

      <ChooseScents
        open={picker.open}
        onClose={closePicker}
        tier={picker.tier}
        swap={picker.swap ? (chosen.find((scent) => scent.key === picker.swap) ?? null) : null}
        wall={wall}
        chosen={chosen}
        goesWith={pairings}
        onPut={(scent, tier) => putAll([{ scent, tier }])}
        onPutAll={putAll}
        onSwap={swapScent}
        onMove={moveScent}
        onRemove={removeScent}
        onUndo={() => void undoInPicker()}
        canUndo={undoStack.length > 0 || accordsBefore !== null}
        message={message}
        accords={accords}
        accordsBusy={accordsBusy}
        onInsertAccord={handleInsertAccord}
        onDeleteAccord={(id) => void handleDeleteAccord(id)}
        onAsk={canLumen ? askScents : undefined}
        nl={nl}
        L={L}
      />

      <LabCompare open={compare.open} onClose={() => setCompare({ ...compare, open: false })} version={version.version} rows={rows.map((row) => ({ material_id: row.material_id, grams: num(row.grams) ?? 0 }))} history={history} against={compare.version} onAgainst={(against) => setCompare({ open: true, version: against })} nameOf={nameOf} decimals={decimals} l={l} L={L} F={F} />

      {/* Lumen van het lab past de formule aan; op dit tabblad maakt de paginachat er plaats voor. */}
      <LabJarvisDrawer
        open={jarvisOpen}
        launcher={starting && aiEnabled}
        onOpenChange={setJarvisOpen}
        queuedPrompt={startAsk}
        aiEnabled={aiEnabled}
        initiative={lumenInitiative}
        formulaId={formula.id}
        versionId={version.id}
        category={category}
        targetGrams={null}
        productPct={product.pct}
        onVoice={handleVoice}
        currentItems={rows.map((row) => ({ material_id: row.material_id, grams: Math.max(0, num(row.grams) ?? 0), flag: row.flag, muted: mutedKeys.has(row.key) || undefined }))}
        hasFormulaRows={rows.length > 0}
        hasIfraIssues={safety.state === 'over' || safety.state === 'warn'}
        hasMissingMeta={hasMissingMeta}
        hasBriefOrIdeas={Boolean(version.notes?.trim() || chosen.length)}
        nameOf={nameOf}
        onApplyActions={applyJarvisActions}
        fmt={fmt}
        decimals={decimals}
        nl={nl}
      />

      <SaveAccord open={accordOpen} onClose={() => setAccordOpen(false)} onSave={handleSaveAccord} busy={accordsBusy} l={l} />

      <RoundDialog
        open={roundOpen}
        onClose={() => setRoundOpen(false)}
        versionId={version.id}
        versionNumber={version.version}
        lines={roundLines}
        library={roundLibrary}
        beforeCreate={async () => (locked ? true : dirty || convertNote ? save() : true)}
        nl={nl}
      />

      <BatchDialog
        open={batchDialogOpen}
        onClose={() => setBatchDialogOpen(false)}
        versionId={version.id}
        formulaName={formula.name}
        versionNumber={version.version}
        initial={product}
        solvents={solventMats.map((m) => ({ id: m.id, name: m.name, pricePerG: m.pricePerG, stock: stock[m.id] ?? null, inci: rawById.get(m.id)?.inci ?? null }))}
        presets={concentrations}
        lines={batchLines}
        maxPct={safeMaxPct != null && safeMaxPct < 40 ? safeMaxPct : null}
        category={category}
        defaultBottleMl={defaults?.defaultBottleMl ?? 30}
        density={FINISHED_DENSITY}
        beforeCreate={async () => (locked ? true : dirty || convertNote ? save() : true)}
        onAddAlcohol={addAlcohol}
        lastBatch={lastBatch}
        money={money}
        nl={nl}
        L={L}
        zeroLines={zeroLines}
        byCas={constituents ?? {}}
        readOnly={locked}
      />

      {dilute && (
        <MakeDilution
          key={dilute.id}
          open={diluteOpen}
          onClose={() => setDiluteOpen(false)}
          {...dilutionFor(dilute, effectiveRawMaterials, stock, version.solvent || 'ethanol')}
          start={{ pct: 10 }}
          nl={nl}
        />
      )}

    </>
  );
}
