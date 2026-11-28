import { allergenDeclaration, type AllergenRef } from './calc/allergens';
export const FLOW = ['planned', 'weighed', 'maturing', 'filtered', 'bottled', 'released'] as const;
export const NEXT: Record<string, string[]> = { planned: ['rejected'], weighed: ['maturing', 'rejected'], maturing: ['filtered', 'rejected'], filtered: ['bottled', 'rejected'], bottled: ['released', 'rejected'], released: [], rejected: [] };
export const canMove = (from: string, to: string) => (NEXT[from] ?? []).includes(to);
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
