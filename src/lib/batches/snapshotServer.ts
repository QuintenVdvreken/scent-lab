/*
 * Server-kant van de batchsnapshot: haalt de grondstoffen van dit moment op, bepaalt de effectieve IFRA en
 * samenstelling en legt alles vast. Alleen op de server gebruiken (de IFRA-dataset is groot).
 */
import type { createClient } from '@/lib/db/server';
import { MATERIAL_COLS, type MaterialRow, type Tier } from '@/lib/types/materials';
import { resolveMaterials } from '@/lib/formulas/atelier';
import { mergeComposition } from '@/lib/formulas/constituents';
import type { AllergenRef } from '@/lib/formulas/allergens';
import { effectiveComposition, withEffectiveIfra } from '@/lib/ifra/effective';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { buildFormulaIfraMaps } from '@/lib/ifra';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { buildPreflight, type BatchPurpose, type PreflightCheck, type PreflightInput, type PreflightLine } from '@/lib/batches/preflight';
import { actualByMaterial, asSnapshot, mergePublic, publicFromSnapshot, type BatchSnapshot, type SnapItem } from '@/lib/batches/snapshot';

type Db = Awaited<ReturnType<typeof createClient>>;

export interface MaterialContext {
  rows: Map<string, MaterialRow & { eff_ifra: EffectiveIfra }>;
  mats: Map<string, ReturnType<typeof resolveMaterials>[number]>;
  composition: Map<string, { cas: string; name?: string; pct: number }[] | null>;
  /** Samenstelling plus indicatieve annex-bestanddelen, voor de cumulatieve IFRA-som. */
  cumulative: Map<string, { cas: string; name?: string; pct: number }[] | null>;
  byCas: Record<string, { label: string; limits: Record<string, number> }>;
  stock: Map<string, number>;
  refs: AllergenRef[];
}

/** Grondstoffen (en hun moeders; `null` = al je grondstoffen) met effectieve IFRA, samenstelling, voorraad en allergenendrempels. */
export async function loadMaterialContext(s: Db, ids: string[] | null, opts?: { userId?: string }): Promise<MaterialContext> {
  const unique = [...new Set(ids ?? [])];
  /* Zonder lijst: geen filter. Een lege lijst: niets. */
  const only = <Q,>(q: Q, col: string): Q => (ids ? (q as unknown as { in: (col: string, v: string[]) => Q }).in(col, unique.length ? unique : ['00000000-0000-0000-0000-000000000000']) : q);
  /* Met de service-rol (eenmalige backfill) altijd binnen de eigenaar blijven. */
  const own = <Q,>(q: Q): Q => (opts?.userId ? (q as unknown as { eq: (col: string, v: string) => Q }).eq('user_id', opts.userId) : q);
  const { data: first } = await only(own(s.from('materials').select(MATERIAL_COLS)), 'id');
  const rows = (first ?? []) as unknown as MaterialRow[];
  const parentIds = ids === null ? [] : [...new Set(rows.map((r) => r.parent_id).filter((p): p is string => Boolean(p) && !unique.includes(p as string)))];
  if (parentIds.length) {
    const { data: parents } = await own(s.from('materials').select(MATERIAL_COLS).in('id', parentIds));
    rows.push(...((parents ?? []) as unknown as MaterialRow[]));
  }
  const withEff = withEffectiveIfra(rows);
  const byId = new Map(withEff.map((r) => [r.id, r]));
  const mats = new Map(resolveMaterials(withEff).map((m) => [m.id, m]));
  const { constituents, annexByMaterial } = buildFormulaIfraMaps(withEff);
  const composition = new Map<string, { cas: string; name?: string; pct: number }[] | null>();
  const cumulative = new Map<string, { cas: string; name?: string; pct: number }[] | null>();
  for (const r of withEff) {
    const parent = r.parent_id ? byId.get(r.parent_id) ?? null : null;
    const comp = effectiveComposition(r, parent);
    composition.set(r.id, comp);
    cumulative.set(r.id, comp == null && !annexByMaterial[r.id]?.length ? null : mergeComposition(comp, annexByMaterial[r.id] ?? null) ?? []);
  }
  const [{ data: lots }, { data: refRows }] = await Promise.all([
    only(own(s.from('material_lots').select('material_id,qty_g')), 'material_id'),
    own(s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off')),
  ]);
  const stock = new Map<string, number>();
  for (const lot of lots ?? []) stock.set(String(lot.material_id), (stock.get(String(lot.material_id)) ?? 0) + Number(lot.qty_g ?? 0));
  const refs = withDefaultAllergenRefs(refRows).map((r) => ({
    cas: String(r.cas),
    inci: String(r.inci),
    thresholdLeaveOn: Number(r.threshold_leave_on),
    thresholdRinseOff: Number(r.threshold_rinse_off),
  }));
  return { rows: byId, mats, composition, cumulative, byCas: constituents, stock, refs };
}

export interface SnapLineInput {
  item_id?: string;
  material_id: string;
  grams: number;
  planned_g: number;
  carrier: boolean;
  /** De laag die je in de formule koos; leeg = die van de grondstof. */
  layer?: Tier | null;
}

/** Eén snapshotregel uit de grondstof van nu. */
export function snapItem(ctx: MaterialContext, i: SnapLineInput, category: string): SnapItem {
  const m = ctx.rows.get(i.material_id);
  const mat = ctx.mats.get(i.material_id);
  const eff = m?.eff_ifra ?? null;
  return {
    ...(i.item_id ? { item_id: i.item_id } : {}),
    material_id: i.material_id,
    name: m?.name ?? '',
    inci: m?.inci ?? null,
    cas: m?.cas ?? null,
    dilution_pct: Number(m?.dilution_pct ?? 100),
    is_solvent: Boolean(m?.is_solvent),
    grams: i.grams,
    planned_g: i.planned_g,
    ...(i.carrier ? { carrier: true } : {}),
    note_position: i.layer ?? mat?.notePosition ?? null,
    strength: mat?.strength ?? null,
    tenacity_hours: mat?.tenacityHours ?? null,
    allergens: ctx.composition.get(i.material_id) ?? null,
    ifra: eff
      ? {
          limit: eff.limits?.[category] ?? null,
          source: eff.basis,
          indicative: eff.indicative,
          prohibited: eff.prohibited,
          specification: eff.specification,
          matchedName: eff.matchedName,
        }
      : null,
  };
}

/** Eén regel voor de controles, met de grondstof van nu. */
export function preflightLine(ctx: MaterialContext, materialId: string, grams: number): PreflightLine {
  const m = ctx.rows.get(materialId);
  return {
    materialId,
    name: m?.name ?? '',
    grams,
    dilutionPct: Number(m?.dilution_pct ?? 100),
    isSolvent: Boolean(m?.is_solvent),
    stock: ctx.stock.get(materialId) ?? null,
    eff: m?.eff_ifra ?? null,
    composition: ctx.cumulative.get(materialId) ?? null,
  };
}
export function preflightCarrier(ctx: MaterialContext, id: string | null): PreflightInput['carrier'] {
  const c = id ? ctx.rows.get(id) : null;
  return c ? { materialId: c.id, name: c.name, stock: ctx.stock.get(c.id) ?? null, inci: c.inci } : null;
}

/** De pre-flight op de server, met dezelfde regels als de batchdialoog. */
export function serverPreflight(
  ctx: MaterialContext,
  input: {
    items: SnapLineInput[];
    carrierId: string | null;
    weighFormula: number;
    weighCarrier: number;
    category: string;
    purpose: BatchPurpose;
    specConfirmed: string[];
    trial: boolean;
  },
): PreflightCheck[] {
  const lines = input.items.filter((i) => !i.carrier).map((i) => preflightLine(ctx, i.material_id, i.grams));
  return buildPreflight({
    lines,
    carrier: preflightCarrier(ctx, input.carrierId),
    weighFormula: input.weighFormula,
    weighCarrier: input.weighCarrier,
    category: input.category,
    byCas: ctx.byCas,
    purpose: input.purpose,
    specConfirmed: input.specConfirmed,
    trial: input.trial,
  });
}

/** De refs die er voor deze batch toe doen: alleen CAS-nummers die in een samenstelling voorkomen. */
export function refsFor(items: SnapItem[], refs: AllergenRef[]): AllergenRef[] {
  const cas = new Set(items.flatMap((i) => (i.allergens ?? []).map((a) => a.cas)));
  return refs.filter((r) => cas.has(r.cas));
}

/** Vult de afgeleide velden (INCI-lijst, allergenen, klasse, publieke kaart) in een snapshot. */
export function finishSnapshot(snap: BatchSnapshot, opts: { actual?: Map<string, number> | null; createdOn?: string | null }): BatchSnapshot {
  const { card, declaration } = publicFromSnapshot(snap, { actual: opts.actual ?? null, createdOn: opts.createdOn ?? null });
  const pub = mergePublic(card, snap.public);
  return {
    ...snap,
    inci_list: pub.ingredients,
    allergen_declaration: declaration,
    conc_label: pub.kind === 'trial' ? 'concentrate' : pub.conc_class,
    public: pub,
  };
}

/**
 * Een oudere batch zonder volledige snapshot: één keer berekenen uit de huidige grondstoffen en bewaren
 * met reconstructed: true. Geeft de nieuwe snapshot, of null als bewaren niet lukte (bv. vergrendelde batch).
 */
export async function reconstructSnapshot(s: Db, batchId: string, opts?: { asService?: boolean }): Promise<BatchSnapshot | null> {
  const { data: b } = await s.from('batches').select('id,user_id,snapshot,ifra_category,created_at,locked').eq('id', batchId).maybeSingle();
  if (!b) return null;
  const userId = opts?.asService ? String((b as { user_id?: string }).user_id ?? '') || undefined : undefined;
  const snap = asSnapshot(b.snapshot);
  const { data: rows } = await s.from('batch_items').select('material_id,planned_g,actual_g').eq('batch_id', batchId);
  const list = (rows ?? []) as { material_id: string; planned_g: number; actual_g: number | null }[];
  const ctx = await loadMaterialContext(s, list.map((r) => String(r.material_id)), { userId });
  const category = String(b.ifra_category ?? snap.ifra_category ?? '4');
  const carrierId = snap.product?.carrier_id ?? null;
  const old = new Map((snap.items ?? []).map((i) => [i.material_id, i]));
  const items: SnapItem[] = list
    .filter((r) => Number(r.planned_g) > 0 || (r.actual_g != null && Number(r.actual_g) > 0))
    .map((r) => {
      const prev = old.get(String(r.material_id));
      const fresh = snapItem(ctx, { material_id: String(r.material_id), grams: prev?.grams ?? Number(r.planned_g), planned_g: Number(r.planned_g), carrier: String(r.material_id) === carrierId }, category);
      /* Wat al in de oude snapshot stond (naam, INCI, verdunning) blijft staan: dat was de batch. */
      return prev ? { ...fresh, name: prev.name || fresh.name, inci: prev.inci ?? fresh.inci, cas: prev.cas ?? fresh.cas, dilution_pct: prev.dilution_pct ?? fresh.dilution_pct, is_solvent: prev.is_solvent ?? fresh.is_solvent } : fresh;
    });
  const carrier = carrierId ? ctx.rows.get(carrierId) : null;
  const next = finishSnapshot(
    {
      ...snap,
      ...(snap.product ? { product: { ...snap.product, carrier_inci: snap.product.carrier_inci ?? carrier?.inci ?? null } } : {}),
      items,
      refs: refsFor(items, ctx.refs),
      reconstructed: true,
    },
    { actual: actualByMaterial(list), createdOn: String(b.created_at ?? '').slice(0, 10) || null },
  );
  if (b.locked) return next;
  /* Lukt bewaren niet, dan tonen we toch de berekende versie. */
  await s.from('batches').update({ snapshot: next }).eq('id', batchId);
  return next;
}
