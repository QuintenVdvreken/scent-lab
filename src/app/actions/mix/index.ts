'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { MAX_ADDS, openAdd, readAdds, readBase, type BatchAdd, type SnapBase } from '@/lib/batches/add';
import { insertBatch } from '@/lib/batches/insert';
import { EPS, carrierNeed, carrierTarget, glassOf, leftOf, matchItems, round3, spread, strengthOf } from '@/lib/batches/mix';
import { glassChecks, loadMixBatch, preflightRecord, versionFromGlass, versionOil, type Db, type MixVersion } from '@/lib/batches/mixServer';
import { adjustStock } from '@/lib/batches/stockServer';
import { MODS, readRound, type RoundInfo } from '@/lib/rounds';
import type { MixMaterial } from '@/lib/batches/mixMaterials';
import { blockingChecks, openChecks, type PreflightCode } from '@/lib/batches/preflight';
import { batchSchema } from '@/lib/batches/schema';
import { finishSnapshot, loadMaterialContext, refsFor, snapItem } from '@/lib/batches/snapshotServer';
import type { BatchSnapshot, SnapItem } from '@/lib/batches/snapshot';
import { emptyWeigh, parseWeighLabel, rescaleFactor } from '@/lib/batches/weigh';
import type { ConstituentLimit } from '@/lib/formulas/constituents';
import { makeFormat } from '@/lib/utils/format';

async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');
const uuid = z.string().uuid();

type No<R extends string> = { ok: false; reason: R | 'invalid' | 'db'; codes?: PreflightCode[] };
const Extra = z.object({ materialId: uuid, g: z.number().min(0.001).max(100_000) });
const Alcohol = z.object({ kind: z.enum(['spray', 'oil', 'home']), pct: z.number().min(0.5).max(60), carrierId: uuid }).nullable();

/** De grondstoffen voor de panelen "Toevoegen" en "Splitsen": pas opgehaald als je er een opent. */
export async function loadMixMaterials(): Promise<{ materials: MixMaterial[]; byCas: Record<string, ConstituentLimit> }> {
  const s = await auth();
  const ctx = await loadMaterialContext(s, null);
  const materials = [...ctx.rows.values()].map((m) => ({
    id: m.id,
    name: m.name,
    dilutionPct: Number(m.dilution_pct ?? 100),
    isSolvent: Boolean(m.is_solvent),
    stock: ctx.stock.get(m.id) ?? null,
    inci: m.inci ?? null,
    cas: m.cas ?? null,
    odor: m.odor_desc ?? null,
    family: m.family ?? null,
    position: ctx.mats.get(m.id)?.notePosition ?? null,
    eff: m.eff_ifra,
    composition: ctx.cumulative.get(m.id) ?? null,
  }));
  return { materials: materials.sort((a, b) => a.name.localeCompare(b.name)), byCas: ctx.byCas };
}

const AddInput = z.object({
  lines: z.array(Extra).max(10),
  alcohol: Alcohol,
  override: z.boolean(),
  specConfirmed: z.array(uuid).max(80),
  /** Wat je rook of wilde; staat bij de toevoeging. */
  why: z.string().trim().max(200).optional(),
  expect: z.object({ status: z.string().max(20), items: z.number().int() }),
});
export type AddToBatchResult = { ok: true; itemIds: string[] } | No<'locked' | 'open' | 'split' | 'changed' | 'carrier' | 'strength' | 'preflight'>;

/**
 * Iets bij een gemengde batch doen: grondstoffen, alcohol of allebei. Wat al gewogen is blijft staan; de batch gaat
 * terug naar wegen voor alleen de nieuwe regels. Met nieuwe grondstoffen krijgt de formule een eigen versie.
 */
export async function addToBatch(batchId: string, input: z.input<typeof AddInput>): Promise<AddToBatchResult> {
  const s = await auth();
  const p = AddInput.safeParse(input);
  if (!uuid.safeParse(batchId).success || !p.success || (!p.data.lines.length && !p.data.alcohol)) return { ok: false, reason: 'invalid' };
  const { lines: extra, expect, specConfirmed } = p.data;
  const schema = await batchSchema(s);
  const batch = await loadMixBatch(s, batchId, schema);
  const adds = readAdds(batch?.snapshot);
  if (!batch || batch.locked || batch.status === 'rejected' || adds.length >= MAX_ADDS) return { ok: false, reason: 'locked' };
  if (batch.parts.length) return { ok: false, reason: 'split' };
  if (batch.status !== expect.status || batch.rows.length !== expect.items) return { ok: false, reason: 'changed' };
  if (batch.status === 'planned' || !batch.weighed) return { ok: false, reason: 'open' };

  /* Zit er al alcohol in, dan blijft het dezelfde. */
  const { glass, snapshot: snap } = batch;
  const inGlass = glass.lines.find((line) => line.carrier)?.material_id ?? null;
  const carrierId = inGlass ?? p.data.alcohol?.carrierId ?? null;
  const ctx = await loadMaterialContext(s, [...batch.rows.map((row) => row.material_id), ...extra.map((line) => line.materialId), ...(carrierId ? [carrierId] : [])]);
  if (extra.some((line) => !ctx.rows.has(line.materialId))) return { ok: false, reason: 'invalid' };
  if (p.data.alcohol && !ctx.rows.get(carrierId!)?.is_solvent) return { ok: false, reason: 'carrier' };
  const oil = round3(glass.oil + extra.reduce((sum, line) => sum + line.g, 0));
  const pour = p.data.alcohol ? carrierNeed(oil, glass.carrier, p.data.alcohol.pct) : 0;
  if (p.data.alcohol && pour <= 0) return { ok: false, reason: 'strength' };

  const fresh = [
    ...extra.map((line) => ({ id: crypto.randomUUID() as string, material_id: line.materialId, grams: round3(line.g), carrier: false })),
    ...(pour > 0 ? [{ id: crypto.randomUUID() as string, material_id: carrierId!, grams: pour, carrier: true }] : []),
  ];
  const all = [...glass.lines, ...fresh];
  const checks = glassChecks(ctx, batch, { lines: all, added: fresh, carrierId, specConfirmed });
  const open = openChecks(checks);
  if (blockingChecks(checks).length || (open.length && !p.data.override)) return { ok: false, reason: 'preflight', codes: [...new Set(open.map((c) => c.code))] };

  const nameOf = (id: string) => ctx.rows.get(id)!.name;
  const f = makeFormat('en');
  const oilLines = all.filter((line) => !line.carrier);
  const version =
    extra.length && batch.formula_version_id
      ? await versionFromGlass(s, batch, oilLines, `${batch.number} + ${extra.map((line) => `${f.g(line.g)} ${nameOf(line.materialId)}`).join(', ')}`)
      : null;
  if (extra.length && batch.formula_version_id && !version) return { ok: false, reason: 'db' };
  const dropVersion = async () => {
    if (version) await s.from('formula_versions').delete().eq('id', version.id);
  };

  /* De regels van de snapshot: wat gemengd is, is voortaan het plan; zo telt een afwijking niet twee keer. */
  const old = matchItems(batch.rows, snap.items ?? []);
  const carriers = new Set(glass.lines.filter((line) => line.carrier).map((line) => line.row_id));
  const weigh = parseWeighLabel(batch.label);
  const factor = rescaleFactor(batch.rows.map((row) => ({ id: row.id, planned: row.planned_g, res: 0, isSolvent: carriers.has(row.id) })), weigh);
  const gramsOf = new Map(version ? oilLines.map((line, i) => ['row_id' in line ? line.row_id : line.id, version.rows[i]] as const) : []);
  const items: SnapItem[] = [
    ...batch.rows.map((row) => {
      const item = old.get(row.id) ?? snapItem(ctx, { material_id: row.material_id, grams: row.planned_g, planned_g: row.planned_g, carrier: false }, batch.category);
      return {
        ...item,
        item_id: row.id,
        ...(carriers.has(row.id) ? { carrier: true } : {}),
        ...(version ? { grams: gramsOf.get(row.id) ?? 0, planned_g: Number(row.actual_g ?? 0) } : { planned_g: round3(item.planned_g * factor) }),
      };
    }),
    ...fresh.map((line) => snapItem(ctx, { item_id: line.id, material_id: line.material_id, grams: gramsOf.get(line.id) ?? (line.carrier ? 0 : line.grams), planned_g: line.grams, carrier: line.carrier }, batch.category)),
  ];
  const carrierG = round3(glass.carrier + pour);
  const before: Omit<BatchSnapshot, 'adds'> & { adds?: BatchAdd[] } = { ...snap };
  delete before.adds;
  const next: BatchSnapshot = { ...snap, items, refs: refsFor(items, ctx.refs), ...preflightRecord(batch, open, specConfirmed) };
  if (version) Object.assign(next, { version: version.version, factor: oil / version.oil });
  if (carrierG > 0) {
    delete next.trial;
    next.product = { kind: snap.product?.kind ?? p.data.alcohol?.kind ?? 'spray', pct: strengthOf(oil, carrierG), carrier_id: carrierId!, carrier_inci: ctx.rows.get(carrierId!)?.inci ?? null };
  }
  /* Een met de hand aangepaste ingrediëntenlijst kent de nieuwe grondstof niet: opnieuw berekenen. */
  if (extra.length && next.public) next.public = { ...next.public, edited: false };
  const add: BatchAdd = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    done_at: null,
    item_ids: fresh.map((line) => line.id),
    mixed_ids: batch.rows.map((row) => row.id),
    version_id: version?.id ?? null,
    ...(p.data.why ? { why: p.data.why } : {}),
    before: {
      status: batch.status,
      formula_version_id: batch.formula_version_id,
      snapshot: before,
      weigh: batch.label.weigh ?? null,
      unmeasured: Array.isArray(batch.label.unmeasured) ? (batch.label.unmeasured as string[]) : [],
      finished_at: (batch.label.finished_at as string | undefined) ?? null,
      maturation_until: batch.maturation_until,
      maturation_days: batch.maturation_days ?? null,
      bottles: batch.bottles,
      bottle_ml: batch.bottle_ml,
      target_g: batch.target_g,
    },
  };
  const label: Record<string, unknown> = { ...batch.label, weigh: { ...emptyWeigh(), tare: weigh.tare, skips: weigh.skips } };
  delete label.finished_at;

  const position = Math.max(0, ...batch.rows.map((row, i) => Number(row.position ?? i))) + 1;
  const { error } = await s.from('batch_items').insert(
    fresh.map((line, i) => ({ id: line.id, batch_id: batchId, material_id: line.material_id, planned_g: line.grams, ...(schema.position ? { position: position + i } : {}) })),
  );
  if (error) {
    await dropVersion();
    return { ok: false, reason: 'db' };
  }
  const { data: saved, error: failed } = await s
    .from('batches')
    .update({
      status: 'planned',
      formula_version_id: version?.id ?? batch.formula_version_id,
      snapshot: { ...finishSnapshot(next, { createdOn: snap.public?.created_on ?? batch.created_at.slice(0, 10) }), adds: [...adds, add] },
      label,
      target_g: round3(oil + carrierG),
      maturation_until: null,
      ...(schema.maturationDays ? { maturation_days: null } : {}),
      bottles: null,
      bottle_ml: null,
    })
    .eq('id', batchId)
    .eq('status', expect.status)
    .select('id');
  if (failed || !saved?.length) {
    await s.from('batch_items').delete().in('id', add.item_ids);
    await dropVersion();
    return { ok: false, reason: failed ? 'db' : 'changed' };
  }
  refresh();
  return { ok: true, itemIds: add.item_ids };
}

/** Een toevoeging terugdraaien zolang er nog niets van gewogen is: de batch is weer precies zoals ervoor. */
export async function cancelAddition(batchId: string): Promise<{ ok: true } | No<'locked' | 'none' | 'started'>> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false, reason: 'invalid' };
  const schema = await batchSchema(s);
  const batch = await loadMixBatch(s, batchId, schema);
  if (!batch || batch.locked) return { ok: false, reason: 'locked' };
  const add = openAdd(batch.snapshot);
  if (!add?.before || batch.status !== 'planned') return { ok: false, reason: 'none' };
  const mine = new Set(add.item_ids);
  if (batch.rows.some((row) => mine.has(row.id) && row.actual_g != null)) return { ok: false, reason: 'started' };
  const { before } = add;
  const adds = readAdds(batch.snapshot).filter((other) => other.id !== add.id);
  const label: Record<string, unknown> = { ...batch.label, unmeasured: before.unmeasured };
  if (before.weigh) label.weigh = before.weigh;
  else delete label.weigh;
  if (before.finished_at) label.finished_at = before.finished_at;
  const { data: saved, error } = await s
    .from('batches')
    .update({
      status: before.status,
      formula_version_id: before.formula_version_id,
      snapshot: { ...before.snapshot, ...(adds.length ? { adds } : {}) },
      label,
      target_g: before.target_g,
      maturation_until: before.maturation_until,
      ...(schema.maturationDays ? { maturation_days: before.maturation_days } : {}),
      bottles: before.bottles,
      bottle_ml: before.bottle_ml,
    })
    .eq('id', batchId)
    .eq('status', 'planned')
    .select('id');
  if (error || !saved?.length) return { ok: false, reason: 'db' };
  await s.from('batch_items').delete().in('id', add.item_ids);
  if (add.version_id) {
    /* Alleen de versie van deze toevoeging, en alleen als geen andere batch ze gebruikt. */
    const { data: used } = await s.from('batches').select('id').eq('formula_version_id', add.version_id).limit(1);
    if (used && !used.length) await s.from('formula_versions').delete().eq('id', add.version_id);
  }
  refresh();
  return { ok: true };
}

const SplitInput = z.object({
  roundId: uuid,
  variants: z.array(z.object({ g: z.number().min(0.001).max(100_000), label: z.string().trim().max(60), add: z.array(Extra).max(10), alcohol: Alcohol })).min(1).max(4),
  override: z.boolean(),
  specConfirmed: z.array(uuid).max(80),
  expect: z.object({ left_g: z.number() }),
});
export type SplitBatchResult = { ok: true; roundId: string; batchIds: string[] } | No<'locked' | 'open' | 'short' | 'changed' | 'carrier' | 'preflight'>;

/** De batches van een ronde, in volgorde van letter. */
async function roundRows(s: Db, roundId: string) {
  const { data } = await s.from('batches').select('id,snapshot').contains('snapshot', { round: { id: roundId } });
  return ((data ?? []) as { id: string; snapshot: unknown }[]).filter((row) => readRound(row.snapshot)?.id === roundId).sort((a, b) => (readRound(a.snapshot)!.mod < readRound(b.snapshot)!.mod ? -1 : 1));
}

/**
 * Een gemengde batch verdelen in varianten, elk met eigen toevoegingen en sterkte. De batch zelf verandert niet:
 * wat eruit genomen is, volgt uit de varianten. Lukt er een niet, dan blijft er geen enkele achter.
 */
export async function splitBatch(batchId: string, input: z.input<typeof SplitInput>): Promise<SplitBatchResult> {
  const s = await auth();
  const p = SplitInput.safeParse(input);
  if (!uuid.safeParse(batchId).success || !p.success) return { ok: false, reason: 'invalid' };
  const { roundId, variants, specConfirmed } = p.data;
  /* Dubbel geklikt: de ronde is er al. */
  const there = await roundRows(s, roundId);
  if (there.length) return { ok: true, roundId, batchIds: there.map((row) => row.id) };
  const schema = await batchSchema(s);
  const batch = await loadMixBatch(s, batchId, schema);
  if (!batch || batch.locked || batch.status === 'rejected') return { ok: false, reason: 'locked' };
  if (batch.status === 'planned' || !batch.weighed) return { ok: false, reason: 'open' };
  const { glass, snapshot: snap } = batch;
  const left = leftOf(glass.total, batch.parts);
  if (Math.abs(left - p.data.expect.left_g) > EPS) return { ok: false, reason: 'changed' };
  if (variants.reduce((sum, v) => sum + v.g, 0) > left + EPS) return { ok: false, reason: 'short' };

  const inGlass = glass.lines.find((line) => line.carrier)?.material_id ?? null;
  const carrierIds = inGlass ? [inGlass] : variants.flatMap((v) => (v.alcohol ? [v.alcohol.carrierId] : []));
  const ctx = await loadMaterialContext(s, [...batch.rows.map((row) => row.material_id), ...variants.flatMap((v) => v.add.map((line) => line.materialId)), ...carrierIds]);
  if (variants.some((v) => v.add.some((line) => !ctx.rows.has(line.materialId)))) return { ok: false, reason: 'invalid' };
  if (!inGlass && carrierIds.some((id) => !ctx.rows.get(id)?.is_solvent)) return { ok: false, reason: 'carrier' };

  const grams = glass.lines.map((line) => line.grams);
  const plans = variants.map((variant, i) => {
    const part = spread(variant.g, grams);
    const alcohol = inGlass ? null : variant.alcohol;
    const base = glass.lines.flatMap((line, n) => (part[n] > 0 ? [{ id: crypto.randomUUID() as string, from: line.row_id, material_id: line.material_id, grams: part[n], carrier: line.carrier }] : []));
    const extra = variant.add.map((line) => ({ id: crypto.randomUUID() as string, material_id: line.materialId, grams: round3(line.g), carrier: false }));
    const oil = round3([...base, ...extra].reduce((sum, line) => sum + (line.carrier ? 0 : line.grams), 0));
    const pour = alcohol ? [{ id: crypto.randomUUID() as string, material_id: alcohol.carrierId, grams: carrierNeed(oil, 0, alcohol.pct), carrier: true }] : [];
    return { mod: MODS[i], label: variant.label, base, extra, added: [...extra, ...pour], oil, carrierId: inGlass ?? alcohol?.carrierId ?? null, alcohol };
  });
  /* Eerst alles nakijken, dan pas schrijven. De voorraad telt voor alle varianten samen. */
  const added = plans.flatMap((plan) => plan.added);
  const checks = plans.map((plan) => glassChecks(ctx, batch, { lines: [...plan.base, ...plan.added], added, carrierId: plan.carrierId, specConfirmed }));
  const open = checks.flatMap(openChecks);
  if (blockingChecks(open).length || (open.length && !p.data.override)) return { ok: false, reason: 'preflight', codes: [...new Set(open.map((c) => c.code))] };

  const from = batch.formula_version_id;
  const carriers = new Set(glass.lines.filter((line) => line.carrier).map((line) => line.material_id));
  const source = from ? await versionOil(s, from, carriers) : null;
  const old = matchItems(batch.rows, snap.items ?? []);
  const started = new Date().toISOString();
  const versions: string[] = [];
  const batchIds: string[] = [];
  const undo = async () => {
    if (batchIds.length) await s.from('batches').delete().in('id', batchIds);
    if (versions.length) await s.from('formula_versions').delete().in('id', versions);
  };
  for (const [i, plan] of plans.entries()) {
    const oilLines = [...plan.base, ...plan.extra].filter((line) => !line.carrier);
    let version: MixVersion | null = null;
    if (plan.extra.length && from) {
      version = await versionFromGlass(s, batch, oilLines, `Variant ${plan.mod} of ${batch.number}: ${plan.label}`);
      if (!version) {
        await undo();
        return { ok: false, reason: 'db' };
      }
      versions.push(version.id);
    }
    const gramsOf = new Map(version ? oilLines.map((line, n) => [line.id, version.rows[n]] as const) : []);
    const items: SnapItem[] = [
      ...plan.base.map((line) => {
        const item = old.get(line.from) ?? snapItem(ctx, { material_id: line.material_id, grams: line.grams, planned_g: line.grams, carrier: line.carrier }, batch.category);
        return { ...item, item_id: line.id, from_base: true as const, ...(line.carrier ? { carrier: true } : {}), grams: gramsOf.get(line.id) ?? item.grams, planned_g: line.grams };
      }),
      ...plan.added.map((line) => snapItem(ctx, { item_id: line.id, material_id: line.material_id, grams: gramsOf.get(line.id) ?? (line.carrier ? 0 : line.grams), planned_g: line.grams, carrier: line.carrier }, batch.category)),
    ];
    const total = round3([...plan.base, ...plan.added].reduce((sum, line) => sum + line.grams, 0));
    const versionG = version?.oil ?? source?.oil ?? 0;
    const round: RoundInfo = { id: roundId, mod: plan.mod, change: plan.label, started_at: started, split: true, ...(plans.length === 1 ? { solo: true as const } : {}) };
    const base: SnapBase = { batch_id: batchId, number: batch.number, taken_g: round3(variants[i].g), poured_at: null, item_ids: plan.base.map((line) => line.id) };
    const snapshot: BatchSnapshot = {
      ...(snap.formula_code ? { formula_code: snap.formula_code } : {}),
      ...(snap.formula_name ? { formula_name: snap.formula_name } : {}),
      ...(version || snap.version != null ? { version: version?.version ?? snap.version } : {}),
      ifra_category: batch.category,
      notes: null,
      factor: versionG > 0 ? plan.oil / versionG : 1,
      ...(plan.carrierId
        ? { product: { kind: snap.product?.kind ?? plan.alcohol?.kind ?? 'spray', pct: strengthOf(plan.oil, total - plan.oil), carrier_id: plan.carrierId, carrier_inci: ctx.rows.get(plan.carrierId)?.inci ?? null } }
        : { trial: true }),
      round,
      base,
      items,
      refs: refsFor(items, ctx.refs),
      purpose: batch.purpose,
      ...preflightRecord(batch, openChecks(checks[i]), specConfirmed),
    };
    const made = await insertBatch(s, {
      code: snap.formula_code ?? 'MIX',
      row: {
        formula_version_id: version?.id ?? from,
        product_name: batch.product_name,
        ifra_category: batch.ifra_category,
        snapshot: finishSnapshot(snapshot, { createdOn: started.slice(0, 10) }),
        target_g: total,
      },
      items: [...plan.base, ...plan.added].map((line, position) => ({ id: line.id, material_id: line.material_id, planned_g: line.grams, position })),
    });
    if (!made.ok) {
      await undo();
      return { ok: false, reason: 'db' };
    }
    batchIds.push(made.id);
  }
  refresh();
  return { ok: true, roundId, batchIds };
}

const CellInput = z.object({
  batchId: uuid,
  cell: z.union([z.object({ kind: z.literal('pour') }), z.object({ kind: z.literal('line'), itemId: uuid })]),
  g: z.number().min(0).max(100_000),
  expect: z.number().nullable(),
});
export type SaveSplitCellResult = { ok: true; status: string; left_g: number; short: number } | No<'locked' | 'order' | 'short' | 'changed'>;

/**
 * Eén cel van het weegblad van een splitsing: het deel overgieten, een toevoeging of de alcohol. Overgieten gaat niet
 * van je voorraad af, dat was al geboekt; toevoegingen en alcohol wel.
 */
export async function saveSplitCell(roundId: string, input: z.input<typeof CellInput>): Promise<SaveSplitCellResult> {
  const s = await auth();
  const p = CellInput.safeParse(input);
  if (!uuid.safeParse(roundId).success || !p.success) return { ok: false, reason: 'invalid' };
  const { batchId, cell, expect } = p.data;
  const g = round3(p.data.g);
  const batch = await loadMixBatch(s, batchId, await batchSchema(s));
  const round = readRound(batch?.snapshot);
  const base = readBase(batch?.snapshot);
  if (!batch || !base || round?.id !== roundId || round.dipped_at || batch.locked || !['planned', 'weighed'].includes(batch.status) || batch.parts.length || readAdds(batch.snapshot).length)
    return { ok: false, reason: 'locked' };

  const from = new Set(base.item_ids);
  const poured = batch.rows.filter((row) => from.has(row.id));
  const own = batch.rows.filter((row) => !from.has(row.id));
  const items = matchItems(batch.rows, batch.snapshot.items ?? []);
  const isCarrier = (row: { id: string }) => Boolean(items.get(row.id)?.carrier);
  const differs = (now: number | null) => (now == null) !== (expect == null) || Math.abs((now ?? 0) - (expect ?? 0)) > EPS;
  const parent = await loadMixBatch(s, base.batch_id, await batchSchema(s));
  /* Wat er in het glas zit zonder dit deel; is de batch zelf weg, dan is er geen grens meer. */
  const free = parent ? leftOf(parent.glass.total, parent.parts.filter((part) => part.id !== batchId)) : Infinity;
  const actual = new Map(batch.rows.map((row) => [row.id, row.actual_g]));
  let pouredAt = base.poured_at;
  let short = 0;
  const write = async (id: string, patch: Record<string, number>) => {
    const { error } = await s.from('batch_items').update(patch).eq('id', id).eq('batch_id', batchId);
    if (!error) actual.set(id, patch.actual_g);
    return !error;
  };

  if (cell.kind === 'pour') {
    const now = pouredAt ? round3(poured.reduce((sum, row) => sum + Number(row.actual_g), 0)) : null;
    if (differs(now)) return { ok: false, reason: 'changed' };
    if (g <= 0) return { ok: false, reason: 'invalid' };
    if (g > free + EPS) return { ok: false, reason: 'short' };
    const split = spread(g, poured.map((row) => row.planned_g));
    /* Stopt het halverwege, dan is het deel gewoon nog niet overgegoten: poured_at komt als laatste. */
    if ((await Promise.all(poured.map((row, i) => write(row.id, { actual_g: split[i] })))).includes(false)) return { ok: false, reason: 'db' };
    pouredAt = pouredAt ?? new Date().toISOString();
  } else {
    const row = own.find((other) => other.id === cell.itemId);
    if (!row) return { ok: false, reason: 'invalid' };
    if (!pouredAt || (isCarrier(row) && own.some((other) => !isCarrier(other) && other.actual_g == null))) return { ok: false, reason: 'order' };
    if (differs(row.actual_g)) return { ok: false, reason: 'changed' };
    /* Het doel staat vast bij de eerste weging: daarna is de sterkte in de snapshot de gemeten sterkte. */
    if (!(await write(row.id, { actual_g: g, ...(isCarrier(row) && row.actual_g == null ? { planned_g: carrierTarget(batch.rows.map((other) => ({ ...other, carrier: isCarrier(other) })), batch.snapshot.product!.pct) } : {}) }))) return { ok: false, reason: 'db' };
    short = await adjustStock(s, [{ id: row.id, material_id: row.material_id, actual_g: row.actual_g }], [{ id: row.id, actual_g: g }]);
  }

  const done = pouredAt != null && batch.rows.every((row) => actual.get(row.id) != null);
  const status = done ? 'weighed' : batch.status;
  const glass = glassOf(batch.rows.map((row) => ({ ...row, actual_g: actual.get(row.id)! })), batch.snapshot);
  let snapshot: BatchSnapshot = { ...batch.snapshot, base: { ...base, poured_at: pouredAt } };
  /* De echte sterkte, met wat er echt overgegoten en bijgedaan is. */
  if (done && snapshot.product) snapshot = finishSnapshot({ ...snapshot, product: { ...snapshot.product, pct: strengthOf(glass.oil, glass.carrier) } }, { createdOn: snapshot.public?.created_on ?? null });
  const { error } = await s.from('batches').update({ snapshot, status }).eq('id', batchId);
  if (error) return { ok: false, reason: 'db' };
  const mine = poured.reduce((sum, row) => sum + Number(actual.get(row.id)), 0);
  refresh();
  return { ok: true, status, left_g: parent ? round3(Math.max(0, free - mine)) : 0, short };
}
