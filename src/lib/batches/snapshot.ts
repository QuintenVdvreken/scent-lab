/*
 * De snapshot van een batch is het enige wat etiket en publieke geurkaart lezen.
 * Hij wordt bij "batch maken" vastgelegd uit de grondstoffen van dat moment en verandert daarna niet meer
 * door wijzigingen aan je grondstoffen. Alleen de echte gewichten van de batch zelf (actual_g) tellen nog mee.
 * Mag in clientcode: rekent alleen, leest niets uit de databank.
 */
import type { AllergenRef } from '@/lib/formulas/allergens';
import type { IfraBasis } from '@/lib/ifra/effectiveTypes';
import { suggestLabel } from '@/lib/batches/calc';
import { buildBatchLabelSummary, concentrationFor, type BatchLabelPayload, type SnapProductKind } from '@/lib/batches/label';
import type { BatchAdd, SnapBase } from '@/lib/batches/add';
import type { BatchPurpose, PreflightCheck, PreflightCode } from '@/lib/batches/preflight';

export interface SnapIfra {
  /** Limiet voor de categorie van de batch, % pure stof in het eindproduct; null = geen getal. */
  limit: number | null;
  source: IfraBasis;
  indicative: boolean;
  prohibited: boolean;
  specification: boolean;
  matchedName: string | null;
}

export interface SnapItem {
  /** De regel van de batch (batch_items.id). Ontbreekt bij batches van voor eind 2026. */
  item_id?: string;
  /** Overgegoten uit een andere batch (splitsen). */
  from_base?: true;
  material_id: string;
  name: string;
  inci: string | null;
  cas: string | null;
  dilution_pct: number;
  is_solvent: boolean;
  /** Gram in de formule (het concentraat). */
  grams: number;
  /** Gram om af te wegen in deze batch. */
  planned_g: number;
  carrier?: boolean;
  note_position?: 'top' | 'heart' | 'base' | null;
  strength?: number | null;
  tenacity_hours?: number | null;
  /** Effectieve samenstelling (allergenen/constituenten): [] = bekend geen, null = onbekend. */
  allergens?: { cas: string; name?: string; pct: number }[] | null;
  ifra?: SnapIfra | null;
}

export interface SnapPreflight {
  purpose: BatchPurpose;
  /** Codes van de controles die open stonden toen je de batch maakte. */
  open: PreflightCode[];
  /** De open controles zelf, voor de melding op de batchpagina (privé: nooit op de publieke kaart). */
  checks?: PreflightCheck[];
  overridden: boolean;
  /** IFRA-specificaties die je bevestigde (materiaal-id's). */
  specConfirmed: string[];
  at: string;
}

/** Wat de anonieme QR-kaart mag zien. Nooit grammen of percentages per grondstof. */
export interface PublicCard {
  ingredients: string[];
  allergens: string[];
  kind: SnapProductKind | null;
  /** Parfumklasse (alleen spray), bv. "Eau de Parfum". */
  conc_class: string | null;
  /** Sterkte van het product in %, niet per grondstof. */
  concentrate_pct: number | null;
  pyramid: { top: string[]; heart: string[]; base: string[] };
  projection: number | null;
  longevity_hours: number | null;
  version: number | null;
  inspiration: string | null;
  created_on: string | null;
  /** De ingrediëntenlijst werd met de hand aangepast. */
  edited?: boolean;
  reconstructed?: boolean;
}

export interface BatchSnapshot {
  formula_code?: string;
  formula_name?: string;
  version?: number;
  ifra_category?: string;
  notes?: string | null;
  factor?: number;
  product?: { kind: 'spray' | 'oil' | 'home'; pct: number; carrier_id: string; carrier_inci?: string | null };
  trial?: boolean;
  round?: unknown;
  /** Afgesplitst van een andere batch. */
  base?: SnapBase;
  /** Wat er na het mengen bij kwam. */
  adds?: BatchAdd[];
  items?: SnapItem[];
  /** De allergenendrempels die golden bij het maken (alleen de CAS-nummers die voorkomen). */
  refs?: AllergenRef[];
  purpose?: BatchPurpose;
  preflight?: SnapPreflight;
  ifra_worst?: 'over' | 'unknown' | 'warn' | 'ok' | 'spec' | 'none';
  allergen_declaration?: { inci: string; cas: string; pct: number }[];
  inci_list?: string[];
  conc_label?: string | null;
  public?: PublicCard;
  /** Berekend achteraf uit de grondstoffen van toen; oudere batches hadden geen volledige snapshot. */
  reconstructed?: boolean;
}

export const asSnapshot = (raw: unknown): BatchSnapshot => (raw && typeof raw === 'object' ? (raw as BatchSnapshot) : {});

/** Is dit een volledige snapshot waaruit etiket en kaart te maken zijn? */
export const hasFullSnapshot = (s: BatchSnapshot) => Array.isArray(s.inci_list) && Boolean(s.public);

/**
 * Wat de batch is. Nieuwe batches hebben product of trial. Oudere batches zonder die gegevens hadden de alcohol
 * nog als regel in de formule: tellen de oplosmiddelen voor minstens 40% van het gewicht, dan is het een spray
 * op de berekende sterkte, anders een concentraat.
 */
export function productOf(s: BatchSnapshot, grams?: (item: SnapItem) => number): { kind: SnapProductKind | null; pct: number | null; cls: string | null; concentrate: boolean } {
  if (s.trial) return concentrationFor({ kind: 'trial' });
  if (s.product) return concentrationFor(s.product);
  const items = (s.items ?? []).filter((i) => (grams ? grams(i) : i.planned_g) > 0);
  const w = (i: SnapItem) => (grams ? grams(i) : i.planned_g);
  const total = items.reduce((a, i) => a + w(i), 0);
  const solvent = items.filter((i) => i.is_solvent).reduce((a, i) => a + w(i), 0);
  if (total > 0 && solvent / total >= 0.4) {
    const aroma = items.filter((i) => !i.is_solvent).reduce((a, i) => a + (w(i) * (i.dilution_pct ?? 100)) / 100, 0);
    return concentrationFor({ kind: 'spray', pct: Math.round((aroma / total) * 1000) / 10 });
  }
  return concentrationFor({ kind: 'trial' });
}

/**
 * Etiket en kaart uit de snapshot. `actual` geeft per materiaal-id de echt gewogen gram (som), als die er al is;
 * anders tellen de geplande grammen. Grondstofgegevens komen altijd uit de snapshot, nooit uit je huidige lijst.
 */
export function publicFromSnapshot(
  s: BatchSnapshot,
  opts?: { actual?: Map<string, number> | null; refs?: AllergenRef[]; createdOn?: string | null },
): { card: PublicCard; declaration: { inci: string; cas: string; pct: number }[]; missing: string[] } {
  const actual = opts?.actual ?? null;
  const items = s.items ?? [];
  /* Weegt een materiaal twee keer mee (zelfde id), dan verdelen we de gewogen gram naar verhouding van het plan. */
  const plannedById = new Map<string, number>();
  for (const i of items) plannedById.set(i.material_id, (plannedById.get(i.material_id) ?? 0) + i.planned_g);
  const gramsOf = (i: SnapItem) => {
    if (!actual?.has(i.material_id)) return i.planned_g;
    const total = plannedById.get(i.material_id)!; // every item is in the plan map
    const got = actual.get(i.material_id)!;
    return total > 0 ? (got * i.planned_g) / total : got;
  };
  const refs = opts?.refs ?? s.refs ?? [];
  const prod = productOf(s, gramsOf);
  const labelItems = items.map((i) => ({
    name: i.name,
    inci: i.inci,
    dilutionPct: Number(i.dilution_pct ?? 100),
    isSolvent: Boolean(i.is_solvent),
    grams: gramsOf(i),
    composition: i.allergens ? i.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null,
    carrier: Boolean(i.carrier),
    notePosition: i.note_position ?? null,
    strength: i.strength ?? null,
    tenacityHours: i.tenacity_hours ?? null,
  }));
  const inci = suggestLabel(labelItems, refs, { concentrate: prod.concentrate });
  const summary = buildBatchLabelSummary(
    labelItems.filter((i) => i.grams > 0).map((i) => ({ ...i, isSolvent: i.isSolvent || i.carrier })),
    refs,
    { version: s.version, inspiration: s.notes ?? null },
  );
  const lines = labelItems.filter((i) => i.grams > 0);
  const total = lines.reduce((a, i) => a + i.grams, 0);
  const declaration = refs
    .map((r) => {
      let sum = 0;
      for (const i of lines) {
        if (i.isSolvent || i.carrier || !i.composition) continue;
        const pure = (i.grams * i.dilutionPct) / 100;
        for (const c of i.composition) if (c.cas === r.cas) sum += (pure * c.pct) / 100;
      }
      return { inci: r.inci, cas: r.cas, pct: total ? (sum / total) * 100 : 0, threshold: r.thresholdLeaveOn };
    })
    .filter((a) => a.pct > a.threshold)
    .sort((a, b) => b.pct - a.pct)
    .map(({ inci: name, cas, pct }) => ({ inci: name, cas, pct: Math.round(pct * 10000) / 10000 }));
  const card: PublicCard = {
    ingredients: inci.ingredients,
    allergens: inci.allergens,
    kind: prod.kind,
    conc_class: prod.cls,
    concentrate_pct: prod.concentrate ? null : prod.pct,
    pyramid: summary.pyramid,
    projection: summary.projection,
    longevity_hours: summary.longevityHours,
    version: s.version ?? null,
    /* Nooit de versienotities: die bevatten reviews, AI- en drydown-notities. Het verhaal komt alleen uit de kaart zelf. */
    inspiration: null,
    created_on: opts?.createdOn ?? null,
    ...(s.reconstructed ? { reconstructed: true } : {}),
  };
  return { card, declaration, missing: inci.missing };
}

/**
 * Houdt een met de hand aangepaste ingrediëntenlijst vast als de kaart opnieuw berekend wordt (bij bottelen).
 */
export function mergePublic(next: PublicCard, prev: PublicCard | null | undefined): PublicCard {
  if (!prev?.edited) return next;
  return { ...next, ingredients: prev.ingredients, allergens: prev.allergens, edited: true };
}

/** Het etiket- en kaartobject zoals de schermen het gebruiken, alleen uit de snapshot. */
export function labelFromSnapshot(s: BatchSnapshot, extra?: { finished_at?: string | null }): BatchLabelPayload & { conc_class: string | null; kind: SnapProductKind | null; reconstructed?: boolean } {
  const p = s.public;
  return {
    ingredients: p?.ingredients ?? s.inci_list ?? [],
    allergens: p?.allergens ?? [],
    ...(p?.version != null || s.version != null ? { version: (p?.version ?? s.version) as number } : {}),
    ...(p?.concentrate_pct != null ? { concentrate_pct: p.concentrate_pct } : {}),
    inspiration: p?.inspiration ?? s.notes ?? null,
    pyramid: p?.pyramid ?? { top: [], heart: [], base: [] },
    projection: p?.projection ?? null,
    longevity_hours: p?.longevity_hours ?? null,
    ...(p?.created_on ? { created_on: p.created_on } : {}),
    ...(extra?.finished_at !== undefined ? { finished_at: extra.finished_at } : {}),
    conc_class: p?.conc_class ?? null,
    kind: p?.kind ?? null,
    ...(s.reconstructed || p?.reconstructed ? { reconstructed: true } : {}),
  };
}

/** Tekst voor de concentratie op etiket en kaart: klasse, of "concentraat, niet voor de huid". */
export function concText(card: { kind: SnapProductKind | null; conc_class: string | null } | null | undefined, nl: boolean): string | null {
  if (!card) return null;
  if (card.kind === 'trial') return nl ? 'Concentraat, niet voor de huid' : 'Concentrate, not for skin';
  return card.conc_class;
}

/** Som van de echt gewogen gram per materiaal-id; null als nog niets gewogen is. */
export function actualByMaterial(rows: { material_id: string; actual_g: number | null }[]): Map<string, number> | null {
  if (!rows.some((r) => r.actual_g != null)) return null;
  const out = new Map<string, number>();
  for (const r of rows) {
    if (r.actual_g == null) continue;
    out.set(String(r.material_id), (out.get(String(r.material_id)) ?? 0) + Number(r.actual_g));
  }
  return out;
}
