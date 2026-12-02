import { type FormulaLine, totals } from '@/lib/formulas/calc';
export interface AllergenRef { cas: string; inci: string; thresholdLeaveOn: number; thresholdRinseOff: number }
export interface AllergenLine extends FormulaLine { name: string; composition: { cas: string; pct: number }[] | null }
/** Allergenen die op het etiket moeten (boven de drempel), berekend op het eindproduct. Ontbrekende samenstelling wordt gemeld. */
export function allergenDeclaration(lines: AllergenLine[], refs: AllergenRef[], mode: 'leave-on' | 'rinse-off' = 'leave-on') {
  const t = totals(lines);
  const sums = new Map<string, number>();
  const missing: string[] = [];
  for (const l of lines) {
    if (l.isSolvent) continue;
    if (!l.composition) { missing.push(l.name); continue; }
    const pure = t.perLine.find((p) => p.id === l.id)?.pureGrams ?? 0;
    for (const c of l.composition) sums.set(c.cas, (sums.get(c.cas) ?? 0) + (pure * c.pct) / 100);
  }
  const declared = refs.map((r) => ({ inci: r.inci, cas: r.cas, pct: t.totalGrams ? ((sums.get(r.cas) ?? 0) / t.totalGrams) * 100 : 0, threshold: mode === 'leave-on' ? r.thresholdLeaveOn : r.thresholdRinseOff }))
    .filter((a) => a.pct > a.threshold).sort((a, b) => b.pct - a.pct);
  return { declared, missing };
}
