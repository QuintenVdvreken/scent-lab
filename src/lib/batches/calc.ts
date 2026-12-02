import { allergenDeclaration, type AllergenRef } from '@/lib/formulas/allergens';

/**
 * De fasen zoals een parfum echt gemaakt wordt: recept, potje, flesje,
 * macereren, review. De databank kent nog de oude kolomwaarden; die mappen
 * we hiernaartoe zodat bestaande batches gewoon op het bord blijven staan.
 */
export const STAGES = ['planned', 'weighed', 'bottled', 'macerating', 'review'] as const;
export type Stage = (typeof STAGES)[number];

export const DB_STATUS: Record<Stage, string> = {
  planned: 'planned',
  weighed: 'weighed',
  bottled: 'bottled',
  macerating: 'maturing',
  review: 'released',
};

export const isStage = (value: unknown): value is Stage =>
  typeof value === 'string' && (STAGES as readonly string[]).includes(value);

export const stageOf = (status: string): Stage | null => {
  switch (status) {
    case 'planned': return 'planned';
    case 'weighed': return 'weighed';
    case 'bottled': return 'bottled';
    case 'filtered': return 'bottled'; // oude batches die al gefilterd waren, wachten op bottelen
    case 'maturing': return 'macerating';
    case 'released': return 'review';
    default: return null; // afgekeurd of onbekend
  }
};

export const stageIndex = (status: string) => {
  const stage = stageOf(status);
  return stage ? STAGES.indexOf(stage) : -1;
};

export const nextStage = (status: string): Stage | null => {
  const i = stageIndex(status);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null;
};

/* Het bord is per gebruiker instelbaar: volgorde, eigen labels en tonen/verbergen. */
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
