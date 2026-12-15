/*
 * Effectieve IFRA per grondstof: jouw waarde > IFRA 51 op CAS > op naam > annex-schatting > geen standaard > niet gecontroleerd.
 * Alleen op de server gebruiken: nooit importeren vanuit een 'use client'-bestand (de IFRA-dataset is groot).
 * De referentie is de ingebouwde, geversioneerde IFRA 51-dataset (src/lib/ifra/data.json). De lege tabellen
 * public.ifra_standards en public.eu_allergens worden bewust niet gebruikt.
 * STUB (WP-0): WP-A vervangt de bodies.
 */
import type { MaterialRow } from '@/lib/types/materials';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';

export type IfraInput = Pick<MaterialRow, 'name' | 'cas' | 'ifra' | 'ifra_amendment' | 'is_solvent'> & { family?: string | null };

export function effectiveIfra(m: IfraInput, parent?: IfraInput | null): EffectiveIfra {
  const limits = m.ifra ?? parent?.ifra ?? null;
  const has = limits != null && Object.keys(limits).length > 0;
  return {
    basis: has ? 'yours' : (m.ifra_amendment ?? parent?.ifra_amendment) === 'none' ? 'no_standard' : 'not_verified',
    limits: has ? limits : null,
    indicative: false,
    prohibited: false,
    specification: false,
    matchedName: null,
    matchedCas: m.cas ?? parent?.cas ?? null,
    fcfHint: false,
    constituents: [],
    reason: has ? null : 'no_match',
  };
}

export function withEffectiveIfra<T extends MaterialRow>(rows: T[]): (T & { eff_ifra: EffectiveIfra })[] {
  const by = new Map(rows.map((r) => [r.id, r]));
  return rows.map((r) => ({ ...r, eff_ifra: effectiveIfra(r, r.parent_id ? by.get(r.parent_id) : null) }));
}

/** Eén dekkingsgetal voor dashboard en grondstoffenpagina: alles behalve "niet gecontroleerd" telt als gecontroleerd. */
export function ifraCoverage(rows: { eff_ifra: EffectiveIfra }[]): { total: number; verified: number; notVerified: number; pct: number } {
  const total = rows.length;
  const notVerified = rows.filter((r) => r.eff_ifra.basis === 'not_verified').length;
  const verified = total - notVerified;
  return { total, verified, notVerified, pct: total ? Math.round((verified / total) * 100) : 0 };
}

/** Samenstelling (allergenen/constituenten): eigen/SDS > moeder > annex. [] = bekend geen, null = onbekend. */
export function effectiveComposition(m: MaterialRow, parent?: MaterialRow | null): { cas: string; name: string; pct: number }[] | null {
  return m.allergens ?? parent?.allergens ?? null;
}
