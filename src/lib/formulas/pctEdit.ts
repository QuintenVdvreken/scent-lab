import { num } from '@/lib/materials';

/**
 * Een percentage typen in de formuletabel. Het percentage is het deel van het concentraat: de andere regels blijven
 * staan, deze regel schuift mee. Geeft de nieuwe grammen, of de reden waarom het niet kan.
 *
 * Oorzaak van "99,01 geweigerd": de oude controle gaf voor elke weigering dezelfde melding "tussen 0 en 100",
 * ook als de waarde prima was maar de andere regels nog op 0 g stonden (dan is een regel altijd 100%).
 */
export type PctEditError = 'nan' | 'range' | 'full' | 'single' | 'zeroOthers';

export function pctEdit(
  raw: string,
  current: { grams: number; othersGrams: number; otherLines: number },
): { ok: true; grams: number; pct: number } | { ok: false; error: PctEditError } {
  const pct = num(raw);
  if (pct == null || !Number.isFinite(pct)) return { ok: false, error: 'nan' };
  if (pct < 0 || pct > 100) return { ok: false, error: 'range' };
  const others = Math.max(0, current.othersGrams);
  if (others > 0) {
    if (pct >= 100) return { ok: false, error: 'full' };
    return { ok: true, grams: (pct / (100 - pct)) * others, pct };
  }
  if (pct === 100) return { ok: true, grams: Math.max(current.grams, 1), pct };
  return { ok: false, error: current.otherLines > 0 ? 'zeroOthers' : 'single' };
}
