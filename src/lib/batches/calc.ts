import { allergenDeclaration, type AllergenRef } from '@/lib/formulas/allergens';

/**
 * De fasen die een batch doorloopt: gepland, gewogen, gebotteld,
 * macererend, review en afgerond. De databank bewaart "afgerond" via
 * status='released' + label.finished_at zodat elke omgeving zonder extra
 * SQL-migratie werkt en batches altijd heropend kunnen worden.
 */
export const STAGES = ['planned', 'weighed', 'bottled', 'macerating', 'review', 'finished'] as const;
export type Stage = (typeof STAGES)[number];

export const DB_STATUS: Record<Stage, string> = {
  planned: 'planned',
  weighed: 'weighed',
  bottled: 'bottled',
  macerating: 'maturing',
  review: 'released',
  finished: 'released',
};

export interface BatchStageLabelHint {
  finished_at?: string | null;
}

export const isStage = (value: unknown): value is Stage =>
  typeof value === 'string' && (STAGES as readonly string[]).includes(value);

export const stageOf = (status: string, label?: BatchStageLabelHint | null): Stage | null => {
  switch (status) {
    case 'planned': return 'planned';
    case 'weighed': return 'weighed';
    case 'bottled': return 'bottled';
    case 'filtered': return 'bottled'; // oude batches die al gefilterd waren, wachten op bottelen
    case 'maturing': return 'macerating';
    case 'released': return label?.finished_at ? 'finished' : 'review';
    case 'finished': return 'finished';
    default: return null; // afgekeurd of onbekend
  }
};

export const stageIndex = (status: string, label?: BatchStageLabelHint | null) => {
  const stage = stageOf(status, label);
  return stage ? STAGES.indexOf(stage) : -1;
};

export const nextStage = (status: string, label?: BatchStageLabelHint | null): Stage | null => {
  const i = stageIndex(status, label);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null;
};

export const nextActiveStage = (current: Stage, board: BoardStage[]): Stage | null => {
  const idx = board.findIndex((s) => s.key === current);
  if (idx < 0) return nextStage(DB_STATUS[current], current === 'finished' ? { finished_at: '1' } : null);
  for (let i = idx + 1; i < board.length; i++) {
    if (!board[i].hidden) return board[i].key;
  }
  return null;
};

/* Het bord en batchproces zijn per gebruiker instelbaar: volgorde, eigen labels en tonen/verbergen. */
export interface BoardStage { key: Stage; label?: string; hidden?: boolean }
export const DEFAULT_BOARD: BoardStage[] = STAGES.map((key) => ({ key }));

/** Leest een bordconfiguratie: eigen labels, verborgen fasen en volgorde. Ontbrekende fasen vullen we aan. */
export function parseStages(raw: unknown): BoardStage[] {
  const out: BoardStage[] = [];
  const seen = new Set<Stage>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const key = (item as { key?: unknown }).key;
      if (!isStage(key) || seen.has(key)) continue;
      seen.add(key);
      const label = (item as { label?: unknown }).label;
      const clean = typeof label === 'string' ? label.trim().slice(0, 24) : '';
      out.push({
        key,
        ...(clean ? { label: clean } : {}),
        ...((item as { hidden?: unknown }).hidden === true ? { hidden: true } : {}),
      });
    }
  }
  for (const key of STAGES) if (!seen.has(key)) out.push({ key });
  if (out.every((s) => s.hidden)) {
    out.find((s) => s.key === 'planned')!.hidden = false; // every stage is in the list by now
  }
  return out;
}

export function parseBoard(layout: unknown): BoardStage[] {
  const raw = layout && typeof layout === 'object' ? (layout as { board?: unknown }).board : null;
  return parseStages(raw);
}

/* Modules die de gebruiker per fase aan/uit kan zetten op de batchpagina. */
export const BATCH_MODULES = [
  'weighTable',
  'composition',
  'scentProfile',
  'batchReview',
  'batchNotes',
  'lotNumbers',
  'packagingQr',
  'evaluations',
] as const;
export type BatchModule = (typeof BATCH_MODULES)[number];
export type StageModules = Record<Stage, BatchModule[]>;

export const isBatchModule = (value: unknown): value is BatchModule =>
  typeof value === 'string' && (BATCH_MODULES as readonly string[]).includes(value);

export const DEFAULT_STAGE_MODULES: StageModules = {
  planned: ['weighTable', 'batchNotes'],
  weighed: ['weighTable', 'batchNotes'],
  bottled: ['composition', 'scentProfile', 'packagingQr', 'batchNotes'],
  macerating: ['composition', 'scentProfile', 'packagingQr', 'batchNotes'],
  review: ['batchReview', 'evaluations', 'batchNotes', 'scentProfile', 'packagingQr'],
  finished: ['batchReview', 'composition', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
};

export function parseStageModules(layout: unknown): StageModules {
  const raw =
    layout && typeof layout === 'object'
      ? (layout as { batch_modules?: unknown }).batch_modules
      : null;

  const out = {} as StageModules;
  for (const stage of STAGES) {
    const entry = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[stage] : undefined;
    if (Array.isArray(entry)) {
      const seen = new Set<BatchModule>();
      const valid: BatchModule[] = [];
      for (const item of entry) {
        if (isBatchModule(item) && !seen.has(item)) {
          seen.add(item);
          valid.push(item);
        }
      }
      out[stage] = valid;
    } else {
      out[stage] = [...DEFAULT_STAGE_MODULES[stage]];
    }
  }
  return out;
}

export const WORKFLOW_PRESETS: {
  id: 'standard' | 'fast' | 'pro';
  stages: BoardStage[];
  modules: StageModules;
}[] = [
  {
    id: 'standard',
    stages: DEFAULT_BOARD.map((s) => ({ ...s })),
    modules: {
      planned: [...DEFAULT_STAGE_MODULES.planned],
      weighed: [...DEFAULT_STAGE_MODULES.weighed],
      bottled: [...DEFAULT_STAGE_MODULES.bottled],
      macerating: [...DEFAULT_STAGE_MODULES.macerating],
      review: [...DEFAULT_STAGE_MODULES.review],
      finished: [...DEFAULT_STAGE_MODULES.finished],
    },
  },
  {
    id: 'fast',
    stages: STAGES.map((key) => ({
      key,
      ...(key === 'weighed' || key === 'macerating' ? { hidden: true } : {}),
    })),
    modules: {
      planned: ['weighTable', 'batchNotes'],
      weighed: ['weighTable', 'batchNotes'],
      bottled: ['composition', 'packagingQr'],
      macerating: ['composition', 'packagingQr'],
      review: ['batchReview', 'evaluations', 'batchNotes', 'scentProfile', 'packagingQr'],
      finished: ['batchReview', 'composition', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
    },
  },
  {
    id: 'pro',
    stages: DEFAULT_BOARD.map((s) => ({ ...s })),
    modules: {
      planned: ['weighTable', 'lotNumbers', 'batchNotes'],
      weighed: ['weighTable', 'lotNumbers', 'batchNotes'],
      bottled: ['composition', 'lotNumbers', 'scentProfile', 'packagingQr', 'batchNotes'],
      macerating: ['composition', 'scentProfile', 'packagingQr', 'batchNotes'],
      review: ['batchReview', 'evaluations', 'composition', 'batchNotes', 'scentProfile', 'packagingQr'],
      finished: ['batchReview', 'composition', 'lotNumbers', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
    },
  },
];

export interface IdeaPrefs {
  defaultTargetG?: number | null;
  targetConcentratePct?: number | null;
  defaultMaturationDays?: number | null;
  defaultBottleMl?: number | null;
  tolerancePct?: number | null;
}

export interface BatchWorkflowConfig {
  stages: BoardStage[];
  modules: StageModules;
}

export interface IdeaConfig {
  inheritWorkflow: boolean;
  stages: BoardStage[] | null;
  modules: StageModules | null;
  prefs: IdeaPrefs;
}

const optNum = (v: unknown, min: number, max: number): number | null => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (v < min || v > max) return null;
  return Math.round(v * 100) / 100;
};

/** Leest idee-instellingen uit formulas.board_stages (compatibel met zowel de oude array als het nieuwe object). */
export function parseIdeaConfig(raw: unknown): IdeaConfig {
  if (Array.isArray(raw)) {
    return {
      inheritWorkflow: false,
      stages: parseStages(raw),
      modules: null,
      prefs: {},
    };
  }
  if (!raw || typeof raw !== 'object') {
    return {
      inheritWorkflow: true,
      stages: null,
      modules: null,
      prefs: {},
    };
  }
  const obj = raw as Record<string, unknown>;
  const inheritWorkflow = obj.inheritWorkflow !== false;
  const stages = Array.isArray(obj.stages) ? parseStages(obj.stages) : null;
  const modules = obj.modules && typeof obj.modules === 'object' ? parseStageModules({ batch_modules: obj.modules }) : null;
  const p = obj.prefs && typeof obj.prefs === 'object' ? (obj.prefs as Record<string, unknown>) : {};
  return {
    inheritWorkflow,
    stages,
    modules,
    prefs: {
      defaultTargetG: optNum(p.defaultTargetG, 0.5, 1000000),
      targetConcentratePct: optNum(p.targetConcentratePct, 0.5, 100),
      defaultMaturationDays: optNum(p.defaultMaturationDays, 1, 365),
      defaultBottleMl: optNum(p.defaultBottleMl, 0.5, 10000),
      tolerancePct: optNum(p.tolerancePct, 0.1, 25),
    },
  };
}

/** Leest een optionele workflow-override op één specifieke batch (batches.label.workflow). */
export function parseBatchWorkflow(label: unknown): BatchWorkflowConfig | null {
  if (!label || typeof label !== 'object') return null;
  const wf = (label as { workflow?: unknown }).workflow;
  if (!wf || typeof wf !== 'object') return null;
  const obj = wf as Record<string, unknown>;
  if (!Array.isArray(obj.stages) && !(obj.modules && typeof obj.modules === 'object')) return null;
  return {
    stages: Array.isArray(obj.stages) ? parseStages(obj.stages) : parseStages(null),
    modules: obj.modules && typeof obj.modules === 'object'
      ? parseStageModules({ batch_modules: obj.modules })
      : parseStageModules(null),
  };
}

/** Bepaalt het actieve proces volgens de keten: batch > idee > accountstandaard. */
export function resolveBatchWorkflow({
  profileLayout,
  formulaBoardStages,
  batchLabel,
}: {
  profileLayout?: unknown;
  formulaBoardStages?: unknown;
  batchLabel?: unknown;
}): {
  stages: BoardStage[];
  modules: StageModules;
  source: 'account' | 'idea' | 'batch';
} {
  const accountStages = parseBoard(profileLayout);
  const accountModules = parseStageModules(profileLayout);
  const idea = parseIdeaConfig(formulaBoardStages);
  const batchOverride = parseBatchWorkflow(batchLabel);

  if (batchOverride) {
    return {
      stages: batchOverride.stages,
      modules: batchOverride.modules,
      source: 'batch',
    };
  }
  if (!idea.inheritWorkflow && (idea.stages || idea.modules)) {
    return {
      stages: idea.stages ?? accountStages,
      modules: idea.modules ?? accountModules,
      source: 'idea',
    };
  }
  return {
    stages: accountStages,
    modules: accountModules,
    source: 'account',
  };
}

/** Afwijking in procent tegenover het plan. */
export const deviationPct = (planned: number, actual: number | null) => (actual == null || planned <= 0 ? null : ((actual - planned) / planned) * 100);
export type DevLevel = 'ok' | 'warn' | 'over';
/** @deprecated Alleen procent: te streng voor kleine hoeveelheden. Gebruik devBand. */
export const devLevel = (pct: number, tol = 1): DevLevel => (Math.abs(pct) <= tol ? 'ok' : Math.abs(pct) <= tol * 3 ? 'warn' : 'over');

export type WeighMode = 'g3' | 'g2' | 'drops';
/**
 * Resolutie van je weegschaal in gram: 0,001 g of 0,01 g. In druppelmodus is de kleinste stap één druppel,
 * dat is dichtheid / druppels per ml (een druppel van 1/20 ml bij dichtheid 0,9 weegt 0,045 g).
 */
export function weighRes(mode: string | null | undefined, density?: number | null, dropsPerMl?: number | null): number {
  if (mode === 'drops') {
    const d = density != null && density > 0 ? density : 0.9;
    const per = dropsPerMl != null && dropsPerMl > 0 ? dropsPerMl : 20;
    return d / per;
  }
  return mode === 'g2' ? 0.01 : 0.001;
}
/** Toegestane afwijking in gram: het percentage van het plan, maar nooit minder dan twee stappen van je weegschaal. */
export const tolG = (planned: number, pct: number, res: number) => Math.max((Math.max(0, planned) * Math.max(0, pct)) / 100, 2 * res);
/** Band van een weging: ok binnen de tolerantie, warn tot drie keer, daarboven over. */
export function devBand(planned: number, actual: number, pct: number, res: number): DevLevel {
  const tol = tolG(planned, pct, res);
  const d = Math.abs(actual - planned);
  const eps = 1e-9;
  return d <= tol + eps ? 'ok' : d <= 3 * tol + eps ? 'warn' : 'over';
}

export interface LabelItem {
  name: string;
  inci: string | null;
  dilutionPct: number;
  isSolvent: boolean;
  grams: number;
  composition: { cas: string; pct: number }[] | null;
  /** De drager van de batch (alcohol, olie): de enige stof die apart op het etiket staat. */
  carrier?: boolean;
}

/**
 * INCI-lijst voor het etiket, op dalend gewicht. Alle geurstoffen samen (ook het oplosmiddel van verdunningen)
 * vormen één PARFUM-regel op hun totale gewicht; alleen de drager van de batch staat apart. Daarna de allergenen
 * boven de drempel. Oudere batches zonder dragervlag: oplosmiddelen staan apart, zoals vroeger.
 * Een concentraat (proefje) is PARFUM plus allergenen. Regels met 0 g tellen niet mee.
 */
export function suggestLabel(items: LabelItem[], refs: AllergenRef[], opts?: { concentrate?: boolean }) {
  const real = items.filter((i) => i.grams > 0);
  const lines = real.map((i, n) => ({ id: String(n), grams: i.grams, dilutionPct: i.dilutionPct, isSolvent: i.isSolvent || Boolean(i.carrier), name: i.name, composition: i.composition }));
  const { declared, missing } = allergenDeclaration(lines, refs);
  const flagged = real.some((i) => i.carrier);
  const apart = (i: LabelItem) => !opts?.concentrate && (flagged ? Boolean(i.carrier) : i.isSolvent);
  const parts = new Map<string, number>();
  let parfum = 0;
  for (const i of real) {
    if (apart(i)) {
      const key = (i.inci ?? i.name).trim();
      parts.set(key, (parts.get(key) ?? 0) + i.grams);
    } else parfum += i.grams;
  }
  const entries = [...parts.entries()].map(([name, w]) => ({ name, w })).sort((a, b) => b.w - a.w);
  /* Bij gelijk gewicht komt PARFUM eerst: het is de reden van het product. */
  if (parfum > 0) {
    const at = entries.findIndex((e) => e.w <= parfum);
    entries.splice(at < 0 ? entries.length : at, 0, { name: 'PARFUM', w: parfum });
  }
  const allergens = declared.map((d) => d.inci);
  return { ingredients: [...entries.map((e) => e.name), ...allergens.filter((a) => !parts.has(a))], allergens, missing };
}
