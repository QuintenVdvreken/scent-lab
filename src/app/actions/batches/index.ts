'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { nextBatchNumber } from '@/lib/batches/batch';
import { BATCH_MODULES, DB_STATUS, STAGES, isStage, parseStageModules, parseStages, stageIndex } from '@/lib/batches/calc';
import { buildBatchLabelSummary, defaultBottleSplitFromGrams } from '@/lib/batches/label';
import { batchSchema } from '@/lib/batches/schema';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { concentrateFor, isProductKind, pickCarrier, type ProductKind } from '@/lib/formulas/product';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const refresh = () => revalidatePath('/app', 'layout');
const uuid = z.string().uuid();

/** Wat je in de batchdialoog koos: een proefje van alleen de formule, of een product op een sterkte met een drager. */
export type BatchChoice = { kind: 'trial' } | { kind: ProductKind; pct: number; carrierId: string };
const Choice = z.union([
  z.object({ kind: z.literal('trial') }),
  z.object({ kind: z.enum(['spray', 'oil', 'home']), pct: z.number().min(0.5).max(60), carrierId: z.string().uuid() }),
]);

export type CreateBatchResult = { ok: true; id: string } | { ok: false; reason: 'empty' | 'schema' | 'db' | 'carrier'; detail?: string };
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Maakt een batch met automatisch batchnummer, met een onveranderlijke kopie van de formule.
 * Bewust zonder databasefunctie: die ontbrak op omgevingen waar migratie 0003 niet was toegepast.
 */
export async function createBatch(versionId: string, targetG: number, pack?: { bottles?: number; bottle_ml?: number }, choiceInput?: BatchChoice, extra?: Record<string, unknown>): Promise<CreateBatchResult> {
  try {
  const s = await auth();
  if (!uuid.safeParse(versionId).success || !(targetG > 0 && targetG <= 1_000_000)) return { ok: false, reason: 'db', detail: 'ongeldige invoer' };
  const parsedChoice = choiceInput === undefined ? null : Choice.safeParse(choiceInput);
  if (parsedChoice && !parsedChoice.success) return { ok: false, reason: 'db', detail: 'ongeldige keuze' };
  const choice = parsedChoice?.data ?? null;
  /* De verpakking die je bij "batch maken" koos, gaat meteen mee: op de batchpagina word je niet opnieuw gevraagd. */
  const packCols = pack && Number.isInteger(pack.bottles) && (pack.bottles ?? 0) >= 1 && (pack.bottle_ml ?? 0) > 0
    ? { bottles: pack.bottles as number, bottle_ml: Math.round((pack.bottle_ml as number) * 100) / 100 }
    : {};
  const { data: v } = await s.from('formula_versions').select('formula_id,version,ifra_category,notes,target_concentrate_pct,product_kind,solvent').eq('id', versionId).single();
  if (!v) return { ok: false, reason: 'db', detail: 'versie niet gevonden' };
  const { data: f } = await s.from('formulas').select('code,name').eq('id', v.formula_id).single();
  if (!f) return { ok: false, reason: 'db', detail: 'formule niet gevonden' };
  const { data: formulaItems } = await s.from('formula_items').select('material_id,grams,position').eq('version_id', versionId).order('position');
  const total = (formulaItems ?? []).reduce((a, i) => a + Number(i.grams), 0);
  if (!formulaItems?.length || total <= 0) return { ok: false, reason: 'empty' };
  /* De formule zijn de grondstoffen. Bij een product komt de drager erbij op de gekozen sterkte; een proefje is alleen de formule.
     Zonder keuze geldt wat bij de versie bewaard is; oudere versies hadden de alcohol nog in de formule en worden gewoon geschaald. */
  let carrier: { id: string; grams: number } | null = null;
  let product: { kind: ProductKind; pct: number } | null = null;
  let fac = targetG / total;
  if (choice && choice.kind !== 'trial') {
    const { data: own } = await s.from('materials').select('id').eq('id', choice.carrierId).eq('is_solvent', true).maybeSingle();
    if (!own) return { ok: false, reason: 'carrier' };
    product = { kind: choice.kind, pct: choice.pct };
    carrier = { id: choice.carrierId, grams: 0 };
    /* Je keuze wordt de standaard voor de volgende batch van deze versie. */
    await s.from('formula_versions').update({ product_kind: choice.kind, target_concentrate_pct: choice.pct, solvent: choice.carrierId }).eq('id', versionId);
  } else if (!choice) {
    const pct = v.target_concentrate_pct == null ? null : Number(v.target_concentrate_pct);
    if (isProductKind(v.product_kind) && pct != null && pct > 0 && pct < 100) {
      const kind: ProductKind = v.product_kind;
      const { data: solvents } = await s.from('materials').select('id,name').eq('is_solvent', true);
      const carrierId = pickCarrier(kind, (solvents ?? []).map((m) => ({ id: String(m.id), name: String(m.name) })), v.solvent);
      if (!carrierId) return { ok: false, reason: 'carrier' };
      product = { kind, pct };
      carrier = { id: carrierId, grams: 0 };
    }
  }
  if (carrier && product) {
    const concentrateG = concentrateFor(targetG, product.pct);
    fac = concentrateG / total;
    carrier.grams = targetG - concentrateG;
  }
  const items = [
    ...formulaItems.map((i) => ({ material_id: String(i.material_id), grams: Number(i.grams), position: i.position as number | null, carrier: false })),
    ...(carrier ? [{ material_id: carrier.id, grams: 0, position: formulaItems.length, carrier: true }] : []),
  ];
  const plannedOf = (i: { grams: number; carrier: boolean }) => (carrier && i.carrier ? round3(carrier.grams) : round3(i.grams * fac));
  const { data: mats } = await s.from('materials').select('id,name,inci,cas,dilution_pct,is_solvent').in('id', [...new Set(items.map((i) => i.material_id))]);
  const byId = new Map((mats ?? []).map((m) => [m.id, m]));
  const snapshot = {
    formula_code: f.code, formula_name: f.name, version: v.version, ifra_category: v.ifra_category, notes: v.notes, factor: fac,
    ...(carrier && product ? { product: { kind: product.kind, pct: product.pct, carrier_id: carrier.id } } : {}),
    ...(choice?.kind === 'trial' ? { trial: true } : {}),
    ...(extra && typeof extra.round === 'object' ? { round: extra.round } : {}),
    items: items.map((i) => { const m = byId.get(i.material_id); return { material_id: i.material_id, name: m?.name ?? '', inci: m?.inci ?? null, cas: m?.cas ?? null, dilution_pct: m?.dilution_pct ?? 100, is_solvent: m?.is_solvent ?? false, grams: i.grams, planned_g: plannedOf(i) }; }),
  };
  const schema = await batchSchema(s);
  const { data: existing } = await s.from('batches').select('number');
  const { data: prof } = await s.from('profiles').select('batch_format').single();
  const taken = new Set((existing ?? []).map((r) => String(r.number)));
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = nextBatchNumber(prof?.batch_format ?? 'GL-{YY}{MM}{DD}-{CODE}-{NN}', new Date(), String(f.code), taken);
    const { data: b, error } = await s.from('batches').insert({ number, formula_version_id: versionId, product_name: f.name, ifra_category: v.ifra_category, snapshot, target_g: round3(targetG), ...packCols }).select('id').single();
    if (error || !b) {
      if (error?.code === '23505') { taken.add(number); continue; }
      return { ok: false, reason: 'db', detail: `${error?.code ?? ''} ${error?.message ?? ''}`.trim().slice(0, 180) };
    }
    const rows = items.map((i, n) => ({ batch_id: b.id, material_id: i.material_id, planned_g: plannedOf(i), ...(schema.position ? { position: i.position ?? n } : {}) }));
    const { error: e2 } = await s.from('batch_items').insert(rows);
    if (e2) {
      await s.from('batches').delete().eq('id', b.id);
      return { ok: false, reason: 'schema', detail: `${e2.code ?? ''} ${e2.message ?? ''}`.trim().slice(0, 180) };
    }
    refresh();
    return { ok: true, id: b.id };
  }
  return { ok: false, reason: 'db', detail: 'geen vrij batchnummer' };
  } catch (e) {
    return { ok: false, reason: 'db', detail: (e instanceof Error ? e.message : 'onbekende fout').slice(0, 180) };
  }
}
const Weights = z.object({ items: z.array(z.object({ id: z.string().uuid(), actual_g: z.number().min(0).max(1_000_000).nullable(), lot_code: z.string().max(60) })).max(80), notes: z.string().max(2000).optional() });
/** Boekt het verschil tussen de oude en nieuwe weging af op de loten (eerst wat het eerst verloopt). */
async function adjustStock(
  s: Awaited<ReturnType<typeof createClient>>,
  before: { id: string; material_id: string; actual_g: number | null }[],
  items: { id: string; actual_g: number | null }[],
) {
  const prev = new Map(before.map((b) => [b.id, b]));
  const delta = new Map<string, number>();
  for (const it of items) {
    const b = prev.get(it.id); if (!b) continue;
    const d = Number(it.actual_g ?? 0) - Number(b.actual_g ?? 0);
    if (d) delta.set(b.material_id, (delta.get(b.material_id) ?? 0) + d);
  }
  if (!delta.size) return 0;
  const { data: lots } = await s.from('material_lots').select('id,material_id,qty_g').in('material_id', [...delta.keys()]).order('expires_on', { ascending: true, nullsFirst: false });
  if (!lots?.length) return 0;
  let short = 0;
  for (const [mid, d] of delta) {
    const mine = lots.filter((l) => l.material_id === mid);
    if (!mine.length) continue; // voorraad niet bijgehouden
    if (d < 0) { const lot = mine[0]; await s.from('material_lots').update({ qty_g: Math.round((Number(lot.qty_g ?? 0) - d) * 1000) / 1000 }).eq('id', lot.id); continue; }
    let need = d;
    for (const lot of mine) {
      if (need <= 0.0005) break;
      const have = Number(lot.qty_g ?? 0); if (have <= 0) continue;
      const take = Math.min(have, need);
      const { error } = await s.from('material_lots').update({ qty_g: Math.round((have - take) * 1000) / 1000 }).eq('id', lot.id);
      if (!error) need -= take;
    }
    if (need > 0.0005) short++;
  }
  return short;
}
export async function saveWeights(batchId: string, payload: z.input<typeof Weights>): Promise<{ ok: boolean; status?: string; short?: number; detail?: string }> {
  const s = await auth(); const p = Weights.safeParse(payload); if (!p.success || !uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked,label').eq('id', batchId).single();
  if (!b || b.locked) return { ok: false, detail: 'vergrendeld' };
  const curStage = stageIndex(String(b.status), b.label as { finished_at?: string | null } | null);
  /* Zodra een batch gebotteld is of verder, zitten alle grondstoffen vast in de fles. */
  if (curStage >= 2) return { ok: false, detail: 'vergrendeld' };
  const { data: before } = await s.from('batch_items').select('id,material_id,actual_g').eq('batch_id', batchId);
  if (!before?.length) return { ok: false, detail: 'geen regels' };
  const beforeMap = new Map(before.map((x) => [x.id, x]));
  const schema = await batchSchema(s);
  const effectiveItems = p.data.items.filter((it) => beforeMap.has(it.id)).map((it) => {
    const prevRow = beforeMap.get(it.id)!;
    /* Zodra de batch gewogen is, mag een al afgewogen regel niet meer terug op leeg gezet worden. */
    const nextActual = it.actual_g == null && curStage >= 1 && prevRow.actual_g != null
      ? Number(prevRow.actual_g)
      : it.actual_g;
    return { ...it, actual_g: nextActual };
  });
  for (const it of effectiveItems) {
    const patch: Record<string, unknown> = { actual_g: it.actual_g == null ? null : Math.round(it.actual_g * 1000) / 1000 };
    if (schema.lotCode) patch.lot_code = it.lot_code.trim() || null;
    const { error } = await s.from('batch_items').update(patch).eq('id', it.id).eq('batch_id', batchId);
    if (error) return { ok: false, detail: `${error.code ?? ''} ${error.message ?? ''}`.trim().slice(0, 180) };
  }
  const { data: rows } = await s.from('batch_items').select('id,actual_g').eq('batch_id', batchId);
  const missing = (rows ?? []).filter((r) => r.actual_g == null).length;
  let st = String(b.status);
  if (!missing && b.status === 'planned') st = 'weighed';
  const patch: Record<string, unknown> = { status: st };
  if (schema.notes && p.data.notes !== undefined) patch.notes = p.data.notes;
  const { error } = await s.from('batches').update(patch).eq('id', batchId);
  if (error) return { ok: false, detail: `${error.code ?? ''} ${error.message ?? ''}`.trim().slice(0, 180) };
  const short = await adjustStock(s, (before ?? []) as unknown as { id: string; material_id: string; actual_g: number | null }[], effectiveItems);
  refresh(); return { ok: true, status: st, short };
}

export async function saveBatchNotes(batchId: string, notes: string): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('locked').eq('id', batchId).single();
  if (!b || b.locked) return { ok: false };
  const schema = await batchSchema(s);
  if (!schema.notes) return { ok: true };
  const { error } = await s.from('batches').update({ notes: String(notes ?? '').slice(0, 2000) }).eq('id', batchId);
  refresh(); return { ok: !error };
}

const BatchWorkflowSchema = z.object({
  stages: z.array(z.object({
    key: z.enum(STAGES),
    label: z.string().max(24).optional(),
    hidden: z.boolean().optional(),
  })).min(1).max(STAGES.length),
  modules: z.record(z.enum(STAGES), z.array(z.enum(BATCH_MODULES))),
});

/** Slaat proces en paginablokken uitsluitend voor deze ene batch op in batches.label.workflow. */
export async function saveBatchWorkflowOverride(
  batchId: string,
  payload: z.input<typeof BatchWorkflowSchema> | null,
): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('locked,label').eq('id', batchId).single();
  if (!b || b.locked) return { ok: false };
  const prevLabel =
    b.label && typeof b.label === 'object'
      ? { ...(b.label as Record<string, unknown>) }
      : ({} as Record<string, unknown>);

  if (payload === null) {
    delete prevLabel.workflow;
  } else {
    const parsed = BatchWorkflowSchema.safeParse(payload);
    if (!parsed.success) return { ok: false };
    prevLabel.workflow = {
      stages: parseStages(parsed.data.stages),
      modules: parseStageModules({ batch_modules: parsed.data.modules }),
    };
  }

  const { error } = await s.from('batches').update({ label: prevLabel }).eq('id', batchId);
  refresh();
  return { ok: !error };
}

const BatchReviewSchema = z.object({
  verdict: z.enum(['keep', 'adjust', 'reject']).nullable().optional(),
  summary: z.string().max(2000).optional(),
  items: z.record(
    z.string().min(1).max(64),
    z.object({
      balance: z.enum(['too_strong', 'balanced', 'too_weak']).nullable().optional(),
      note: z.string().max(400).optional(),
    }),
  ).optional(),
});

/** Slaat de review-beoordeling (eindoordeel, indruk en geurbalans per ingrediënt) op in batches.label.review. */
export async function saveBatchReview(
  batchId: string,
  payload: z.input<typeof BatchReviewSchema>,
): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const parsed = BatchReviewSchema.safeParse(payload);
  if (!parsed.success) return { ok: false };

  const { data: b } = await s.from('batches').select('locked,label').eq('id', batchId).single();
  if (!b || b.locked) return { ok: false };

  const prevLabel =
    b.label && typeof b.label === 'object'
      ? { ...(b.label as Record<string, unknown>) }
      : ({} as Record<string, unknown>);

  const cleanItems: Record<string, { balance?: 'too_strong' | 'balanced' | 'too_weak' | null; note?: string }> = {};
  for (const [key, val] of Object.entries(parsed.data.items ?? {})) {
    const cleanNote = val.note?.trim() ?? '';
    const bal = val.balance ?? null;
    if (bal || cleanNote) {
      cleanItems[key] = {
        ...(bal ? { balance: bal } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
      };
    }
  }

  prevLabel.review = {
    verdict: parsed.data.verdict ?? null,
    summary: (parsed.data.summary ?? '').trim(),
    items: cleanItems,
    updated_at: new Date().toISOString(),
  };

  const { error } = await s.from('batches').update({ label: prevLabel }).eq('id', batchId);
  refresh();
  return { ok: !error };
}

const AiReviewPlanSchema = z.object({
  items: z
    .array(
      z.object({
        material_id: z.string().uuid(),
        grams: z.number().min(0).max(100_000),
      }),
    )
    .max(80),
  note: z.string().max(1200).optional(),
});

/** Maakt vanuit de batch-review meteen een nieuwe formuleversie aan met markeringen of AI-voorstel in The Lab. */
export async function createVersionFromBatchReview(
  batchId: string,
  aiPlan?: z.input<typeof AiReviewPlanSchema>,
): Promise<{ ok: boolean; formulaId?: string; version?: number }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const parsedPlan = aiPlan ? AiReviewPlanSchema.safeParse(aiPlan) : null;
  if (parsedPlan && !parsedPlan.success) return { ok: false };

  const { data: b } = await s
    .from('batches')
    .select('number,formula_version_id,label')
    .eq('id', batchId)
    .single();
  if (!b?.formula_version_id) return { ok: false };

  const { data: newVerId, error: cloneErr } = await s.rpc('clone_formula_version', {
    p_from: b.formula_version_id,
  });
  if (cloneErr || !newVerId) return { ok: false };

  const { data: newVer } = await s
    .from('formula_versions')
    .select('id,formula_id,version,notes')
    .eq('id', newVerId as string)
    .single();
  if (!newVer) return { ok: false };

  const labelObj = (b.label && typeof b.label === 'object' ? b.label : {}) as {
    review?: { summary?: string; items?: Record<string, { balance?: string | null; note?: string }> };
  };
  const reviewItems = labelObj.review?.items ?? {};

  const { data: bItems } = await s
    .from('batch_items')
    .select('id,material_id')
    .eq('batch_id', batchId);

  const flagByMaterial = new Map<string, 'strong' | 'weak' | null>();
  for (const row of bItems ?? []) {
    const mid = String(row.material_id);
    const entry = reviewItems[mid] ?? reviewItems[String(row.id)];
    if (entry?.balance === 'too_strong') flagByMaterial.set(mid, 'strong');
    else if (entry?.balance === 'too_weak') flagByMaterial.set(mid, 'weak');
    else if (entry?.balance === 'balanced') flagByMaterial.set(mid, null);
  }

  for (const [mid, flag] of flagByMaterial.entries()) {
    await s
      .from('formula_items')
      .update({ flag })
      .eq('version_id', newVer.id)
      .eq('material_id', mid);
  }

  if (parsedPlan?.success && parsedPlan.data.items.length) {
    const requestedIds = [...new Set(parsedPlan.data.items.map((x) => x.material_id))];
    const { data: ownedMats } = await s.from('materials').select('id').in('id', requestedIds);
    const allowedIds = new Set((ownedMats ?? []).map((m) => String(m.id)));

    const { data: clonedLines } = await s
      .from('formula_items')
      .select('id,material_id,position')
      .eq('version_id', newVer.id)
      .order('position');

    const byMat = new Map<string, { id: string; position: number }>();
    let nextPos = 0;
    for (const ln of clonedLines ?? []) {
      const pos = Number(ln.position ?? 0);
      if (pos >= nextPos) nextPos = pos + 1;
      byMat.set(String(ln.material_id), { id: String(ln.id), position: pos });
    }

    for (const change of parsedPlan.data.items) {
      if (!allowedIds.has(change.material_id)) continue;
      const g = Math.round(change.grams * 1000) / 1000;
      const existing = byMat.get(change.material_id);
      if (g <= 0) {
        if (existing) {
          await s.from('formula_items').delete().eq('id', existing.id);
          byMat.delete(change.material_id);
        }
      } else if (existing) {
        await s.from('formula_items').update({ grams: g }).eq('id', existing.id);
      } else {
        const pos = nextPos++;
        await s.from('formula_items').insert({
          version_id: newVer.id,
          material_id: change.material_id,
          grams: g,
          position: pos,
          flag: null,
        });
        byMat.set(change.material_id, { id: '', position: pos });
      }
    }
  }

  const noteParts: string[] = [];
  if (newVer.notes) noteParts.push(String(newVer.notes).trim());
  const summary = labelObj.review?.summary?.trim();
  if (summary) noteParts.push(`[Review ${b.number}]: ${summary}`);
  const aiNote = parsedPlan?.success ? parsedPlan.data.note?.trim() : '';
  if (aiNote) noteParts.push(`[AI ${b.number}]: ${aiNote}`);
  if (noteParts.length && (summary || aiNote)) {
    await s.from('formula_versions').update({ notes: noteParts.join('\n\n').slice(0, 2000) }).eq('id', newVer.id);
  }

  refresh();
  return {
    ok: true,
    formulaId: String(newVer.formula_id),
    version: Number(newVer.version),
  };
}

export type MoveResult = { ok: true; filled?: number; short?: number } | { ok: false; reason: 'locked' | 'db' };
/**
 * Verplaatsen op het bord. Wie een batch van "gepland" naar "gewogen" sleept,
 * heeft de metingen gevolgd: lege regels vullen we met het plan en boeken we
 * van de voorraad af. Zo blijven etiket en voorraad kloppen zonder extra werk.
 */
export async function moveBatch(batchId: string, to: string, maturationDays?: number): Promise<MoveResult> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success || !isStage(to)) return { ok: false, reason: 'db' };
  const { data: b } = await s
    .from('batches')
    .select('status,locked,maturation_until,released_at,bottles,bottle_ml,label,snapshot,created_at')
    .eq('id', batchId)
    .single();
  if (!b || b.locked || b.status === 'rejected') return { ok: false, reason: 'locked' };
  let filled = 0; let short = 0;
  if (stageIndex(to) >= 1) {
    const { data: rows } = await s.from('batch_items').select('id,material_id,planned_g,actual_g').eq('batch_id', batchId);
    const list = (rows ?? []) as unknown as { id: string; material_id: string; planned_g: number; actual_g: number | null }[];
    const missing = list.filter((r) => r.actual_g == null);
    if (missing.length) {
      for (const r of missing) {
        const { error } = await s.from('batch_items').update({ actual_g: r.planned_g }).eq('id', r.id).eq('batch_id', batchId);
        if (error) return { ok: false, reason: 'db' };
      }
      const before = list.map((r) => ({ id: r.id, material_id: r.material_id, actual_g: r.actual_g }));
      const after = list.map((r) => ({ id: r.id, actual_g: r.actual_g ?? r.planned_g }));
      short = await adjustStock(s, before, after);
      filled = missing.length;
    }
  }
  const patch: Record<string, unknown> = { status: DB_STATUS[to] };
  const prevLabel = (b.label && typeof b.label === 'object' ? { ...(b.label as Record<string, unknown>) } : null) as Record<string, unknown> | null;
  let nextLabel: Record<string, unknown> | null = prevLabel;

  if (stageIndex(to) >= 2) {
    const needsEnrich = !prevLabel || prevLabel.concentrate_pct == null || !prevLabel.pyramid;
    if (needsEnrich || b.bottles == null || b.bottle_ml == null) {
      const [{ data: bItems }, { data: refs }] = await Promise.all([
        s
          .from('batch_items')
          .select('planned_g,actual_g,materials(name,inci,dilution_pct,is_solvent,allergens,note_position,strength,tenacity_hours)')
          .eq('batch_id', batchId),
        s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
      ]);
      type JoinedItem = {
        planned_g: number;
        actual_g: number | null;
        materials: {
          name: string;
          inci: string | null;
          dilution_pct: number;
          is_solvent: boolean;
          allergens: { cas: string; pct: number }[] | null;
          note_position: 'top' | 'heart' | 'base' | null;
          strength: number | null;
          tenacity_hours: number | null;
        };
      };
      const typedItems = (bItems ?? []) as unknown as JoinedItem[];
      const snap = (b.snapshot ?? {}) as { version?: number; notes?: string | null };
      const summary = buildBatchLabelSummary(
        typedItems.map((it) => ({
          name: it.materials.name,
          inci: it.materials.inci,
          dilutionPct: Number(it.materials.dilution_pct ?? 100),
          isSolvent: Boolean(it.materials.is_solvent),
          grams: Number(it.actual_g ?? it.planned_g ?? 0),
          composition: it.materials.allergens ? it.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null,
          notePosition: it.materials.note_position,
          strength: it.materials.strength == null ? null : Number(it.materials.strength),
          tenacityHours: it.materials.tenacity_hours == null ? null : Number(it.materials.tenacity_hours),
        })),
        withDefaultAllergenRefs(refs).map((r) => ({
          cas: String(r.cas),
          inci: String(r.inci),
          thresholdLeaveOn: Number(r.threshold_leave_on),
          thresholdRinseOff: Number(r.threshold_rinse_off),
        })),
        {
          version: snap.version,
          inspiration: snap.notes ?? null,
          created_on: String(b.created_at ?? '').slice(0, 10) || undefined,
        },
      );
      if (needsEnrich) {
        nextLabel = prevLabel ? { ...summary.payload, ...prevLabel } : { ...summary.payload };
      }
      if (b.bottles == null || b.bottle_ml == null) {
        const split = defaultBottleSplitFromGrams(summary.totalGrams);
        patch.bottles = b.bottles ?? split.bottles;
        patch.bottle_ml = b.bottle_ml ?? split.bottle_ml;
      }
    }
  }

  let labelChanged = false;
  if (to === 'finished') {
    nextLabel = { ...(nextLabel ?? {}), finished_at: new Date().toISOString() };
    labelChanged = true;
  } else if (nextLabel && 'finished_at' in nextLabel) {
    delete nextLabel.finished_at;
    labelChanged = true;
  }
  if (nextLabel && (labelChanged || nextLabel !== prevLabel)) {
    patch.label = nextLabel;
  }

  if (to === 'macerating') {
    const days = Math.round(Number(maturationDays));
    const d = new Date(); d.setDate(d.getDate() + (days >= 1 && days <= 365 ? days : 28));
    patch.maturation_until = d.toISOString().slice(0, 10);
  } else if (stageIndex(to) < 2) patch.maturation_until = null;
  if ((to === 'review' || to === 'finished') && !b.released_at) patch.released_at = new Date().toISOString();
  const { error } = await s.from('batches').update(patch).eq('id', batchId); refresh();
  return error ? { ok: false, reason: 'db' } : { ok: true, filled, short };
}

export async function reopenBatch(batchId: string): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked,label').eq('id', batchId).single();
  if (!b || b.locked || b.status === 'rejected') return { ok: false };
  const nextLabel = b.label && typeof b.label === 'object' ? { ...(b.label as Record<string, unknown>) } : {};
  delete nextLabel.finished_at;
  const { error } = await s.from('batches').update({ status: 'released', label: nextLabel }).eq('id', batchId);
  refresh(); return { ok: !error };
}

export async function rejectBatch(batchId: string): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked').eq('id', batchId).single();
  if (!b || b.locked || b.status === 'rejected') return { ok: false };
  const { error } = await s.from('batches').update({ status: 'rejected' }).eq('id', batchId);
  refresh(); return { ok: !error };
}

const Label = z.object({
  bottles: z.number().int().min(1).max(100000),
  bottle_ml: z.number().min(0.5).max(10000),
  ingredients: z.array(z.string().trim().min(1).max(120)).min(1).max(120),
  allergens: z.array(z.string().trim().min(1).max(120)).max(120),
});
/** Etiketgegevens horen vanaf het bottelen bij de batch, niet pas bij het vrijgeven. */
export async function saveLabel(batchId: string, payload: z.input<typeof Label>): Promise<{ ok: boolean }> {
  const s = await auth(); const p = Label.safeParse(payload);
  if (!p.success || !uuid.safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('status,locked,released_at,label,snapshot,created_at').eq('id', batchId).single();
  if (!b || b.locked || stageIndex(String(b.status), b.label as { finished_at?: string | null } | null) < 2) return { ok: false };
  let prev = (b.label && typeof b.label === 'object' ? b.label : {}) as Record<string, unknown>;
  if (prev.concentrate_pct == null || !prev.pyramid) {
    const [{ data: bItems }, { data: refs }] = await Promise.all([
      s
        .from('batch_items')
        .select('planned_g,actual_g,materials(name,inci,dilution_pct,is_solvent,allergens,note_position,strength,tenacity_hours)')
        .eq('batch_id', batchId),
      s.from('allergen_refs').select('inci,cas,threshold_leave_on,threshold_rinse_off'),
    ]);
    type JoinedItem = {
      planned_g: number;
      actual_g: number | null;
      materials: {
        name: string;
        inci: string | null;
        dilution_pct: number;
        is_solvent: boolean;
        allergens: { cas: string; pct: number }[] | null;
        note_position: 'top' | 'heart' | 'base' | null;
        strength: number | null;
        tenacity_hours: number | null;
      };
    };
    const typedItems = (bItems ?? []) as unknown as JoinedItem[];
    const snap = (b.snapshot ?? {}) as { version?: number; notes?: string | null };
    const summary = buildBatchLabelSummary(
      typedItems.map((it) => ({
        name: it.materials.name,
        inci: it.materials.inci,
        dilutionPct: Number(it.materials.dilution_pct ?? 100),
        isSolvent: Boolean(it.materials.is_solvent),
        grams: Number(it.actual_g ?? it.planned_g ?? 0),
        composition: it.materials.allergens ? it.materials.allergens.map((a) => ({ cas: a.cas, pct: a.pct })) : null,
        notePosition: it.materials.note_position,
        strength: it.materials.strength == null ? null : Number(it.materials.strength),
        tenacityHours: it.materials.tenacity_hours == null ? null : Number(it.materials.tenacity_hours),
      })),
      withDefaultAllergenRefs(refs).map((r) => ({
        cas: String(r.cas),
        inci: String(r.inci),
        thresholdLeaveOn: Number(r.threshold_leave_on),
        thresholdRinseOff: Number(r.threshold_rinse_off),
      })),
      {
        version: snap.version,
        inspiration: snap.notes ?? null,
        created_on: String(b.created_at ?? '').slice(0, 10) || undefined,
      },
    );
    prev = { ...summary.payload, ...prev };
  }
  const patch: Record<string, unknown> = {
    bottles: p.data.bottles,
    bottle_ml: Math.round(p.data.bottle_ml * 10) / 10,
    label: {
      ...prev,
      ingredients: p.data.ingredients,
      allergens: p.data.allergens,
    },
  };
  if (!b.released_at) patch.released_at = new Date().toISOString();
  const { error } = await s.from('batches').update(patch).eq('id', batchId);
  refresh(); return { ok: !error };
}
