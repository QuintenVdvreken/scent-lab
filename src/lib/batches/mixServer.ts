/*
 * Wat toevoegen en splitsen op de server delen: de batch met haar glas lezen, een eigen formuleversie maken en de
 * controles draaien.
 */
import type { createClient } from '@/lib/db/server';
import { asSnapshot, hasFullSnapshot, type BatchSnapshot } from '@/lib/batches/snapshot';
import { glassOf, versionLines, type Glass, type MixRow } from '@/lib/batches/mix';
import { versionItems } from '@/lib/formulas/versionItems';
import { loadParts, type BatchPart } from '@/lib/batches/parts';
import { checkGlass, type BatchPurpose, type GlassInput, type PreflightCheck } from '@/lib/batches/preflight';
import { preflightCarrier, preflightLine, reconstructSnapshot, type MaterialContext } from '@/lib/batches/snapshotServer';

export type Db = Awaited<ReturnType<typeof createClient>>;

export interface MixBatch {
  id: string;
  number: string;
  status: string;
  locked: boolean;
  formula_version_id: string | null;
  product_name: string | null;
  ifra_category: string;
  target_g: number | null;
  label: Record<string, unknown>;
  created_at: string;
  maturation_until: string | null;
  maturation_days?: number | null;
  bottles: number | null;
  bottle_ml: number | null;
  snapshot: BatchSnapshot;
  rows: (MixRow & { position?: number | null })[];
  /** Alle regels hebben een gewicht. */
  weighed: boolean;
  glass: Glass;
  parts: BatchPart[];
  purpose: BatchPurpose;
  category: string;
}

export async function loadMixBatch(s: Db, id: string, schema: { position: boolean; maturationDays: boolean }): Promise<MixBatch | null> {
  const cols = `id,number,status,locked,formula_version_id,product_name,ifra_category,target_g,label,created_at,maturation_until,bottles,bottle_ml,snapshot${schema.maturationDays ? ',maturation_days' : ''}`;
  const { data } = await s.from('batches').select(cols).eq('id', id).maybeSingle();
  if (!data) return null;
  const batch = data as unknown as Omit<MixBatch, 'snapshot' | 'rows'> & { snapshot: unknown };
  let snapshot = asSnapshot(batch.snapshot);
  if (!hasFullSnapshot(snapshot)) snapshot = (await reconstructSnapshot(s, id)) ?? snapshot;
  const query = s.from('batch_items').select(`id,material_id,planned_g,actual_g${schema.position ? ',position' : ''}`).eq('batch_id', id);
  const { data: items } = await (schema.position ? query.order('position') : query);
  const rows = ((items ?? []) as unknown as MixBatch['rows']).map((row) => ({ ...row, planned_g: Number(row.planned_g), actual_g: row.actual_g == null ? null : Number(row.actual_g) }));
  return {
    ...batch,
    label: batch.label && typeof batch.label === 'object' ? batch.label : {},
    snapshot,
    rows,
    weighed: rows.length > 0 && rows.every((row) => row.actual_g != null || row.planned_g <= 0),
    glass: glassOf(rows, snapshot),
    parts: await loadParts(s, id),
    purpose: snapshot.purpose ?? 'me',
    category: String(batch.ifra_category ?? '4'),
  };
}

/** De controles over een glas, met wat je eerder al bevestigde. */
export function glassChecks(ctx: MaterialContext, batch: MixBatch, input: Pick<GlassInput, 'lines' | 'added' | 'carrierId' | 'specConfirmed'>): PreflightCheck[] {
  return checkGlass(
    { ...input, category: batch.category, byCas: ctx.byCas, purpose: batch.purpose, specConfirmed: [...(batch.snapshot.preflight?.specConfirmed ?? []), ...input.specConfirmed] },
    { line: (id, grams) => preflightLine(ctx, id, grams), carrier: (id) => preflightCarrier(ctx, id) },
  );
}

/** Wat er in de snapshot over de controles komt te staan. */
export function preflightRecord(batch: MixBatch, open: PreflightCheck[], specConfirmed: string[]): Pick<BatchSnapshot, 'preflight' | 'ifra_worst'> {
  const has = (...codes: string[]) => open.some((check) => codes.includes(check.code));
  return {
    preflight: {
      purpose: batch.purpose,
      open: [...new Set(open.map((check) => check.code))],
      checks: open.slice(0, 40),
      overridden: open.length > 0,
      specConfirmed: [...new Set([...(batch.snapshot.preflight?.specConfirmed ?? []), ...specConfirmed])],
      at: new Date().toISOString(),
    },
    ifra_worst: has('ifra_over', 'ifra_prohibited', 'ifra_cumulative') ? 'over' : has('ifra_unverified') ? 'unknown' : has('ifra_spec') ? 'spec' : 'ok',
  };
}

export interface MixVersion {
  id: string;
  version: number;
  /** Gram in de formule per meegegeven regel. */
  rows: number[];
  /** Hoeveel gram olie de versie telt. */
  oil: number;
}

/** Gram olie in een versie, zonder de alcohol die oude versies nog in de formule hadden. */
export async function versionOil(s: Db, versionId: string, carriers: ReadonlySet<string>): Promise<{ oil: number; flags: Map<string, string>; layers: Map<string, string> }> {
  const { data } = await versionItems(s, versionId, 'material_id,grams,flag');
  const items = data ?? [];
  return {
    oil: items.reduce((sum, item) => sum + (carriers.has(item.material_id) ? 0 : Number(item.grams)), 0),
    flags: new Map(items.map((item) => [item.material_id, item.flag ?? ''])),
    layers: new Map(items.map((item) => [item.material_id, item.layer ?? ''])),
  };
}

/**
 * Een nieuwe versie van de formule met wat er nu in het glas zit, even groot als de versie waar ze van komt.
 * Bestaande versies veranderen nooit. Geeft null als bewaren niet lukt (er blijft dan niets achter).
 */
export async function versionFromGlass(s: Db, batch: MixBatch, oilLines: { material_id: string; grams: number }[], note: string): Promise<MixVersion | null> {
  const from = batch.formula_version_id!;
  const carriers = new Set(batch.glass.lines.filter((line) => line.carrier).map((line) => line.material_id));
  for (const line of oilLines) carriers.delete(line.material_id);
  const source = await versionOil(s, from, carriers);
  const oil = source.oil > 0 ? source.oil : oilLines.reduce((sum, line) => sum + line.grams, 0);
  const { rows, items } = versionLines(oilLines, oil);
  const { data: id, error } = await s.rpc('clone_formula_version', { p_from: from });
  if (error || !id) return null;
  const { error: failed } = await s.rpc('replace_formula_items', {
    p_version: id as string,
    p_notes: note,
    p_ifra: batch.category,
    p_items: items.map((item, position) => ({ ...item, position, flag: source.flags.get(item.material_id) ?? '', layer: source.layers.get(item.material_id) ?? '' })),
  });
  const { data: row } = await s.from('formula_versions').select('version').eq('id', id as string).single();
  if (failed || !row) {
    await s.from('formula_versions').delete().eq('id', id as string);
    return null;
  }
  return { id: String(id), version: Number(row.version), rows, oil };
}
