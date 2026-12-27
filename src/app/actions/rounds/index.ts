'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { createBatch, saveWeights } from '@/app/actions/batches';
import { versionItems } from '@/lib/formulas/versionItems';
import { MODS, applyChange, describeChange, readRound, type Change, type RoundInfo, type Tier } from '@/lib/rounds';

type Db = Awaited<ReturnType<typeof createClient>>;
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }
const uuid = z.string().uuid();

const ChangeZ = z.union([
  z.object({ kind: z.literal('scale'), material_id: z.string().uuid(), factor: z.number().min(0.05).max(5) }),
  z.object({ kind: z.literal('remove'), material_id: z.string().uuid() }),
  z.object({ kind: z.literal('add'), material_id: z.string().uuid(), grams: z.number().min(0.001).max(10000) }),
  z.object({ kind: z.literal('tier'), tier: z.enum(['top', 'heart', 'base']), factor: z.number().min(0.05).max(5) }),
]);

export type StartRoundResult = { ok: true; id: string } | { ok: false; detail: string };

/**
 * Start een proefronde: A is de versie zoals ze is, B en C zijn kopieën met elk één verandering.
 * Van alle drie komt een klein proefje (alleen de formule, zonder alcohol) dat je samen afweegt.
 */
export async function startRound(versionId: string, changes: Change[], sizeG: number, nl: boolean): Promise<StartRoundResult> {
  const s = await auth();
  const list = z.array(ChangeZ).min(1).max(2).safeParse(changes);
  if (!uuid.safeParse(versionId).success || !list.success || !(sizeG >= 0.5 && sizeG <= 200)) return { ok: false, detail: 'invalid' };

  const { data: v } = await s.from('formula_versions').select('id,formula_id,version,ifra_category').eq('id', versionId).single();
  if (!v) return { ok: false, detail: 'version' };
  const { data: rows } = await versionItems(s, versionId, 'material_id,grams,position,flag');
  const base = (rows ?? []).map((row) => ({ material_id: String(row.material_id), grams: Number(row.grams), flag: row.flag ?? '', layer: row.layer ?? '' }));
  if (!base.length) return { ok: false, detail: 'empty' };

  const ids = [...new Set([...base.map((line) => line.material_id), ...list.data.flatMap((c) => ('material_id' in c ? [c.material_id] : []))])];
  const { data: mats } = await s.from('materials').select('id,name,note_position').in('id', ids);
  const byId = new Map((mats ?? []).map((m) => [String(m.id), m as { id: string; name: string; note_position: Tier | null }]));
  const nameOf = (id: string) => byId.get(id)?.name ?? '?';
  const withTier = base.map((line) => ({ ...line, tier: (line.layer || byId.get(line.material_id)?.note_position || null) as Tier | null }));

  const roundId = crypto.randomUUID();
  const started = new Date().toISOString();
  const plan: { versionId: string; info: RoundInfo }[] = [{ versionId, info: { id: roundId, mod: 'A', change: '', started_at: started } }];

  for (let i = 0; i < list.data.length; i++) {
    const change = list.data[i];
    const mod = MODS[i + 1];
    const label = describeChange(change, nameOf, nl);
    const { data: cloned, error } = await s.rpc('clone_formula_version', { p_from: versionId });
    if (error || !cloned) return { ok: false, detail: 'clone' };
    const next = applyChange(withTier, change).filter((line) => line.grams > 0);
    const items = next.map((line, position) => ({ material_id: line.material_id, grams: line.grams, position, flag: 'flag' in line ? (line as { flag: string }).flag : '', layer: 'layer' in line ? (line as { layer: string }).layer : '' }));
    const note = nl ? `Variant ${mod} van de proefronde op versie ${v.version}: ${label}` : `Variant ${mod} of the trial round on version ${v.version}: ${label}`;
    const { error: e2 } = await s.rpc('replace_formula_items', { p_version: cloned as string, p_notes: note, p_ifra: v.ifra_category, p_items: items });
    if (e2) return { ok: false, detail: 'items' };
    plan.push({ versionId: cloned as string, info: { id: roundId, mod, change: label, started_at: started } });
  }

  for (const step of plan) {
    const made = await createBatch(step.versionId, sizeG, undefined, { kind: 'trial' }, { round: step.info });
    if (!made.ok) return { ok: false, detail: made.reason };
  }
  revalidatePath('/app', 'layout');
  return { ok: true, id: roundId };
}

/** Alle proefjes van een ronde, in volgorde A, B, C. */
async function roundBatches(s: Db, roundId: string) {
  const { data } = await s.from('batches').select('id,status,snapshot,formula_version_id').contains('snapshot', { round: { id: roundId } });
  return ((data ?? []) as { id: string; status: string; snapshot: Record<string, unknown>; formula_version_id: string | null }[])
    .map((row) => ({ ...row, round: readRound(row.snapshot) }))
    .filter((row) => row.round?.id === roundId)
    .sort((a, b) => (a.round!.mod < b.round!.mod ? -1 : 1));
}

async function patchRound(s: Db, roundId: string, patch: Partial<RoundInfo>) {
  for (const row of await roundBatches(s, roundId)) {
    const snapshot = { ...row.snapshot, round: { ...(row.snapshot.round as object), ...patch } };
    const { error } = await s.from('batches').update({ snapshot }).eq('id', row.id);
    if (error) return false;
  }
  return true;
}

/** Eén weegblad voor de hele ronde: elk afgevinkt proefje krijgt zijn geplande grammen als gewogen. */
export async function weighRound(roundId: string, batchIds: string[]): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(roundId).success || !z.array(z.string().uuid()).max(3).safeParse(batchIds).success) return { ok: false };
  const rows = await roundBatches(s, roundId);
  /* Varianten uit een gemengde batch giet je over, cel per cel (saveSplitCell). */
  if (rows.some((row) => row.round!.split)) return { ok: false };
  const mine = new Set(rows.map((row) => row.id));
  for (const id of batchIds) {
    if (!mine.has(id)) return { ok: false };
    const { data: items } = await s.from('batch_items').select('id,planned_g,actual_g').eq('batch_id', id);
    const payload = (items ?? []).map((item) => ({ id: String(item.id), actual_g: item.actual_g == null ? Number(item.planned_g) : Number(item.actual_g), lot_code: '' }));
    const done = await saveWeights(id, { items: payload });
    if (!done.ok) return { ok: false };
  }
  revalidatePath(`/app/rounds/${roundId}`);
  return { ok: true };
}

/** De strips zijn gedoopt: vanaf nu lopen de ruikmomenten. */
export async function dipRound(roundId: string): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!uuid.safeParse(roundId).success) return { ok: false };
  const ok = await patchRound(s, roundId, { dipped_at: new Date().toISOString() });
  revalidatePath(`/app/rounds/${roundId}`);
  return { ok };
}

const MomentZ = z.object({
  minutes: z.number().int().min(0).max(60 * 24 * 14),
  strips: z.array(z.object({ batchId: z.string().uuid(), intensity: z.number().int().min(1).max(5).nullable(), notes: z.string().trim().max(500) })).max(4),
  favourite: z.string().uuid().nullable(),
});

/** Wat je op één moment rook, voor alle strips tegelijk. Je favoriet van dat moment krijgt een hartje in de notitie. */
export async function saveMoment(roundId: string, payload: z.input<typeof MomentZ>): Promise<{ ok: boolean }> {
  const s = await auth();
  const p = MomentZ.safeParse(payload);
  if (!uuid.safeParse(roundId).success || !p.success) return { ok: false };
  const batches = await roundBatches(s, roundId);
  const byId = new Map(batches.map((row) => [row.id, row]));
  for (const strip of p.data.strips) {
    const row = byId.get(strip.batchId);
    if (!row) return { ok: false };
    const fav = p.data.favourite === strip.batchId;
    if (strip.intensity == null && !strip.notes && !fav) continue;
    const notes = [fav ? '♥' : '', strip.notes].filter(Boolean).join(' ');
    const { error } = await s.from('evaluations').insert({
      batch_id: strip.batchId,
      formula_version_id: row.formula_version_id,
      timepoint_min: p.data.minutes,
      intensity: strip.intensity,
      notes: notes || null,
    });
    if (error) return { ok: false };
  }
  revalidatePath(`/app/rounds/${roundId}`);
  return { ok: true };
}

/**
 * De winnaar wordt een nieuwe versie bovenaan, met de verandering in de notitie.
 * De andere proefjes gaan naar afgekeurd; hun versies en beoordelingen blijven staan. Bij varianten uit een gemengde
 * batch is kiezen alleen een markering: die leven elk verder.
 */
export async function pickWinner(roundId: string, batchId: string, nl: boolean): Promise<{ ok: boolean; formulaId?: string; version?: number }> {
  const s = await auth();
  if (!uuid.safeParse(roundId).success || !uuid.safeParse(batchId).success) return { ok: false };
  const batches = await roundBatches(s, roundId);
  const win = batches.find((row) => row.id === batchId);
  if (!win?.formula_version_id) return { ok: false };
  const { data: own } = await s.from('formula_versions').select('formula_id,version').eq('id', win.formula_version_id).single();
  if (!own) return { ok: false };
  const { data: top } = await s.from('formula_versions').select('version').eq('formula_id', own.formula_id).order('version', { ascending: false }).limit(1).maybeSingle();
  let v = own as { formula_id: string; version: number };
  /* Staat de winnaar al bovenaan, dan is een kopie overbodig. */
  if (Number(top?.version ?? 0) > Number(own.version)) {
    const { data: cloned, error } = await s.rpc('clone_formula_version', { p_from: win.formula_version_id });
    if (error || !cloned) return { ok: false };
    const { data: next } = await s.from('formula_versions').select('formula_id,version').eq('id', cloned as string).single();
    if (next) v = next as typeof v;
    const label = win.round!.change || (nl ? 'de formule zoals ze was' : 'the formula as it was');
    const note = nl ? `Winnaar van de proefronde: ${win.round!.mod}, ${label}.` : `Winner of the trial round: ${win.round!.mod}, ${label}.`;
    await s.from('formula_versions').update({ notes: note }).eq('id', cloned as string);
  }
  await patchRound(s, roundId, { winner: batchId });
  for (const row of win.round!.split ? [] : batches) {
    if (row.id !== batchId && row.status !== 'rejected') await s.from('batches').update({ status: 'rejected' }).eq('id', row.id);
  }
  revalidatePath('/app', 'layout');
  return { ok: true, formulaId: v.formula_id, version: v.version };
}
