/** Rekenwerk voor een verdunning: hoeveel pure grondstof en hoeveel oplosmiddel weeg je af? */

export const DILUTION_PRESETS = [1, 5, 10, 20, 50] as const;

export interface DilutionPlan {
  pureG: number;
  solventG: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** `totalG` gram op `pct` %: zoveel pure grondstof, de rest oplosmiddel. */
export function planDilution(totalG: number, pct: number): DilutionPlan | null {
  if (!(totalG > 0) || !(pct > 0) || pct >= 100) return null;
  const pureG = r3((totalG * pct) / 100);
  return { pureG, solventG: r3(totalG - pureG) };
}

/** De naam van een verdunning, zoals in de rest van de app: “Ambroxan 10% in ethanol”. */
export function dilutionName(parent: string, pct: number, solvent: string): string {
  const p = Number.isInteger(pct) ? String(pct) : String(Math.round(pct * 100) / 100);
  return `${parent} ${p}% in ${solvent}`.slice(0, 160);
}

/** Hoeveel je per lot afneemt, oudste vervaldatum eerst; wat ontbreekt komt in `short`. */
export function takePlan(lots: { id: string; qty_g: number }[], grams: number): { updates: { id: string; qty_g: number }[]; short: number } {
  let need = grams;
  const updates: { id: string; qty_g: number }[] = [];
  for (const lot of lots) {
    if (need <= 0.0005) break;
    const have = Number(lot.qty_g ?? 0);
    if (have <= 0) continue;
    const take = Math.min(have, need);
    updates.push({ id: lot.id, qty_g: r3(have - take) });
    need -= take;
  }
  return { updates, short: need > 0.0005 ? r3(need) : 0 };
}
