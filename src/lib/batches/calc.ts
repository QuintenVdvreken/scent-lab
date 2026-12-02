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
    const first = out.find((s) => s.key === 'planned') ?? out[0];
    if (first) first.hidden = false;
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
  review: ['batchNotes', 'evaluations', 'scentProfile', 'packagingQr'],
  finished: ['composition', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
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
      review: ['batchNotes', 'evaluations', 'scentProfile', 'packagingQr'],
      finished: ['composition', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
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
      review: ['batchNotes', 'evaluations', 'composition', 'scentProfile', 'packagingQr'],
      finished: ['composition', 'lotNumbers', 'scentProfile', 'evaluations', 'batchNotes', 'packagingQr'],
    },
  },
];

/** Afwijking in procent tegenover het plan. */
export const deviationPct = (planned: number, actual: number | null) => (actual == null || planned <= 0 ? null : ((actual - planned) / planned) * 100);
export type DevLevel = 'ok' | 'warn' | 'over';
export const devLevel = (pct: number, tol = 1): DevLevel => (Math.abs(pct) <= tol ? 'ok' : Math.abs(pct) <= tol * 3 ? 'warn' : 'over');
export interface LabelItem { name: string; inci: string | null; dilutionPct: number; isSolvent: boolean; grams: number; composition: { cas: string; pct: number }[] | null }
/** Voorstel voor de etiketlijst: oplosmiddelen op gewicht, dan PARFUM, dan de allergenen boven de drempel. De gebruiker controleert en past aan. */
export function suggestLabel(items: LabelItem[], refs: AllergenRef[]) {
  const lines = items.map((i, n) => ({ id: String(n), grams: i.grams, dilutionPct: i.dilutionPct, isSolvent: i.isSolvent, name: i.name, composition: i.composition }));
  const { declared, missing } = allergenDeclaration(lines, refs);
  const solvents = items.filter((i) => i.isSolvent).sort((a, b) => b.grams - a.grams).map((i) => i.inci ?? i.name);
  const allergens = declared.map((d) => d.inci);
  return { ingredients: [...solvents, 'PARFUM', ...allergens], allergens, missing };
}
