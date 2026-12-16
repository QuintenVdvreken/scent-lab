/*
 * Effectieve IFRA per grondstof: jouw waarde > IFRA 51 op CAS (moeder-CAS bij een verdunning) > op naam
 * > annex-schatting > geen standaard > niet gecontroleerd. Bij een directe standaard geldt per categorie de strengste
 * van jouw waarde en IFRA 51: jouw waarde maakt een IFRA-limiet nooit ruimer.
 *
 * ALLEEN OP DE SERVER: nooit importeren vanuit een 'use client'-bestand. Dit bestand trekt de IFRA-dataset
 * (src/lib/ifra/data.json, ~370 KB) mee. Naar de client gaan alleen de berekende `eff_ifra`-objecten.
 *
 * De referentie is de ingebouwde, geversioneerde IFRA 51-dataset (data.json). De tabellen public.ifra_standards en
 * public.eu_allergens blijven bewust leeg en ongebruikt: één bron, met de app mee geversioneerd.
 */
import type { MaterialRow } from '@/lib/types/materials';
import type { EffectiveIfra, IfraReason } from '@/lib/ifra/effectiveTypes';
import { findIfraContribution, mergeAnnexEuAllergens, resolveUnifiedIfra, type UnifiedIfraResolution } from '@/lib/ifra';
import { findEuAllergenByCas, isComplexNaturalOrSpecialty } from '@/lib/materials/catalog';
import { isValidCas } from '@/lib/materials/starter';

export type IfraInput = Pick<MaterialRow, 'name' | 'cas' | 'ifra' | 'is_solvent'> & { ifra_amendment?: string | null; family?: string | null };

const hasLimits = (l: Record<string, number> | null | undefined): l is Record<string, number> => !!l && Object.keys(l).length > 0;
const allZero = (l: Record<string, number> | null) => hasLimits(l) && Object.values(l).every((v) => v === 0);

function fromResolution(res: UnifiedIfraResolution, hadCas: boolean): EffectiveIfra {
  const base: EffectiveIfra = {
    basis: 'not_verified',
    limits: null,
    indicative: false,
    prohibited: false,
    specification: false,
    matchedName: res.matchedName,
    matchedCas: res.matchedCas,
    fcfHint: false,
    constituents: res.constituents,
    reason: null,
  };
  const notVerified = (reason: IfraReason, extra: Partial<EffectiveIfra> = {}): EffectiveIfra => ({ ...base, ...extra, basis: 'not_verified', reason });
  switch (res.source) {
    case 'direct_standard':
    case 'existing':
      return {
        ...base,
        basis: 'ifra51',
        limits: res.limits,
        prohibited: allZero(res.limits),
        specification: /SPECIFICATION/.test(res.standardType ?? ''),
      };
    case 'specification':
      return { ...base, basis: 'specification', specification: true };
    case 'annex_natural':
    case 'annex_schiff':
    case 'annex_fcr':
      return { ...base, basis: 'ifra51_annex', limits: res.limits, indicative: true, prohibited: allZero(res.limits), fcfHint: res.source === 'annex_fcr' };
    case 'no_restriction':
      return { ...base, basis: 'no_standard' };
    case 'check_fcr':
      return notVerified('no_match', { fcfHint: true });
    case 'check_schiff':
      return notVerified('schiff_base');
    case 'check_natural':
      return notVerified('natural_needs_constituents');
    case 'invalid_cas':
      return notVerified('invalid_cas');
    default:
      return notVerified(hadCas ? 'no_match' : 'no_cas');
  }
}

/** Per categorie de strengste waarde. Geeft ook terug of jouw waarde ergens strenger of ruimer was. */
function strictest(user: Record<string, number>, ifra: Record<string, number>) {
  const out: Record<string, number> = { ...ifra };
  let userStricter = false;
  let userLooser = false;
  for (const [cat, v] of Object.entries(user)) {
    const ref = ifra[cat];
    if (ref == null) { out[cat] = v; continue; }
    if (v < ref) { out[cat] = v; userStricter = true; }
    else if (v > ref) userLooser = true;
  }
  return { limits: out, userStricter, userLooser };
}

/**
 * Effectieve IFRA van één grondstof. Een verdunning zoekt op de CAS en naam van de moeder; de limieten gaan
 * altijd over de pure stof (werkelijk % = gram × verdunning%).
 */
export function effectiveIfra(m: IfraInput, parent?: IfraInput | null): EffectiveIfra {
  const ownCas = (m.cas ?? '').trim();
  const parentCas = (parent?.cas ?? '').trim();
  const cas = parent && parentCas && isValidCas(parentCas) ? parentCas : ownCas || parentCas;
  const id = parent ?? m;
  const res = resolveUnifiedIfra({ name: id.name, cas: cas || null, isSolvent: id.is_solvent });
  const ref = fromResolution(res, Boolean(cas));

  const userSrc = hasLimits(m.ifra) ? m : parent && hasLimits(parent.ifra) ? parent : null;
  if (!userSrc || !hasLimits(userSrc.ifra)) return ref;
  const user = userSrc.ifra;
  /* Een eerder opgeslagen annexschatting is geen eigen waarde: de verse annexschatting geldt. */
  const annexCopy = userSrc.ifra_amendment === '51-annex';

  if (ref.basis === 'ifra51' && hasLimits(ref.limits)) {
    const s = strictest(user, ref.limits);
    return {
      ...ref,
      basis: s.userStricter && !s.userLooser ? 'yours' : 'ifra51',
      limits: s.limits,
      prohibited: allZero(s.limits),
      userAboveIfra: s.userLooser,
    };
  }
  if (annexCopy) {
    return ref.basis === 'ifra51_annex' ? ref : { ...ref, basis: 'ifra51_annex', limits: user, indicative: true, prohibited: allZero(user), reason: null };
  }
  /* Jouw waarde (certificaat, SDS) vervangt een annexschatting, een specificatie zonder getal of "niet gecontroleerd". */
  return { ...ref, basis: 'yours', limits: user, indicative: false, prohibited: allZero(user), reason: null };
}

/** Voegt `eff_ifra` toe aan elke rij. Moeders worden opgezocht binnen de meegegeven rijen. */
export function withEffectiveIfra<T extends IfraInput & { id: string; parent_id?: string | null }>(rows: T[]): (T & { eff_ifra: EffectiveIfra })[] {
  const by = new Map(rows.map((r) => [r.id, r]));
  return rows.map((r) => ({ ...r, eff_ifra: effectiveIfra(r, r.parent_id ? by.get(r.parent_id) ?? null : null) }));
}

/**
 * Eén dekkingsgetal voor dashboard en grondstoffenpagina. Gecontroleerd = alles behalve "niet gecontroleerd";
 * annexschattingen tellen mee maar krijgen een eigen telling.
 */
export function ifraCoverage(rows: { eff_ifra: EffectiveIfra }[]): { total: number; verified: number; notVerified: number; estimated: number; pct: number } {
  const total = rows.length;
  const notVerified = rows.filter((r) => r.eff_ifra.basis === 'not_verified').length;
  const estimated = rows.filter((r) => r.eff_ifra.basis === 'ifra51_annex').length;
  const verified = total - notVerified;
  return { total, verified, notVerified, estimated, pct: total ? Math.round((verified / total) * 100) : 0 };
}

type CompInput = Pick<MaterialRow, 'name' | 'cas' | 'allergens'> & { is_solvent?: boolean };

/**
 * Samenstelling (EU-allergenen en constituenten) van de pure stof: eigen/SDS > moeder > IFRA-annex.
 * [] = bekend: geen allergenen. null = onbekend.
 */
export function effectiveComposition(m: CompInput, parent?: CompInput | null): { cas: string; name: string; pct: number }[] | null {
  if (m.allergens) return m.allergens;
  if (parent?.allergens) return parent.allergens;
  const id = parent ?? m;
  const cas = ((parent?.cas || m.cas) ?? '').trim();
  const valid = Boolean(cas) && isValidCas(cas);
  /* Een stof (of olie) die zelf op de EU-lijst staat, telt als zichzelf. */
  const eu = valid ? findEuAllergenByCas(cas) : null;
  const self = eu ? [{ cas, name: eu.name, pct: 100 }] : [];
  const contrib = findIfraContribution({ name: id.name, cas: cas || null });
  if (contrib?.constituents.length) return mergeAnnexEuAllergens(self, contrib.constituents) ?? [];
  if (!valid) return null;
  if (eu) return self;
  /* Een enkelvoudige synthetische stof die niet op de lijst staat: bekend zonder allergenen. Natuurlijke stoffen blijven onbekend. */
  if (id.is_solvent || !isComplexNaturalOrSpecialty(id.name, cas)) return [];
  return null;
}
