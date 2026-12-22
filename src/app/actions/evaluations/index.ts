'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { createVersionFromBatchReview } from '@/app/actions/batches';
import { DRYDOWN_LIMITS, drydownFlags, parseDrydown, type Drydown } from '@/lib/smell';
async function auth() { const s = await createClient(); const { data: { user } } = await s.auth.getUser(); if (!user) redirect('/login'); return s; }

const Eval = z.object({
  timepoint_min: z.number().int().min(0).max(60 * 24 * 60),
  intensity: z.number().int().min(0).max(5).nullable(),
  notes: z.string().trim().max(500),
});

/** Beoordeling hoort bij een batch en erft de formuleversie van die batch. */
export async function addEvaluation(batchId: string, payload: z.input<typeof Eval>): Promise<{ ok: boolean }> {
  const s = await auth();
  const p = Eval.safeParse(payload);
  if (!p.success || !z.string().uuid().safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('formula_version_id').eq('id', batchId).single();
  if (!b) return { ok: false };
  const { error } = await s.from('evaluations').insert({
    batch_id: batchId, formula_version_id: b.formula_version_id,
    timepoint_min: p.data.timepoint_min, intensity: p.data.intensity, notes: p.data.notes || null,
  });
  revalidatePath(`/app/batches/${batchId}`);
  revalidatePath('/app');
  return { ok: !error };
}

export async function deleteEvaluation(id: string): Promise<{ ok: boolean }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('evaluations').delete().eq('id', id);
  revalidatePath('/app');
  return { ok: !error };
}

/* ---------- Drydown-notitie (ruikschema) ---------- */

const words = z.array(z.string().trim().min(1).max(40)).max(DRYDOWN_LIMITS.descriptors);
const scale = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable();
const DrydownSchema = z.object({
  day: z.number().int().min(DRYDOWN_LIMITS.day[0]).max(DRYDOWN_LIMITS.day[1]),
  medium: z.enum(['blotter', 'skin']),
  opening: words,
  heart: words,
  drydown: words,
  longevityH: z.number().min(DRYDOWN_LIMITS.longevityH[0]).max(DRYDOWN_LIMITS.longevityH[1]).nullable(),
  projection: scale,
  rating: scale,
  items: z.record(z.string().min(1).max(64), z.object({ balance: z.enum(['too_strong', 'balanced', 'too_weak']).nullable().optional() })),
  offNotes: z.string().trim().max(DRYDOWN_LIMITS.offNotes),
  verdict: z.enum(['keep', 'adjust', 'reject']).nullable(),
});

/** Korte leesbare samenvatting in `notes`, zodat lijsten, log en Lumen de notitie ook zien. */
function drydownNotes(d: Drydown): string | null {
  const parts = [
    d.opening.length ? `Opening: ${d.opening.join(', ')}` : '',
    d.heart.length ? `Heart: ${d.heart.join(', ')}` : '',
    d.drydown.length ? `Drydown: ${d.drydown.join(', ')}` : '',
    d.longevityH != null ? `Longevity ${d.longevityH} h` : '',
    d.rating != null ? `Rating ${d.rating}/5` : '',
    d.offNotes ? `Off-notes: ${d.offNotes}` : '',
    d.verdict ? `Verdict: ${d.verdict}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ').slice(0, 500) : null;
}

/**
 * Bewaart een drydown-notitie als beoordeling (timepoint = dag van de rijping).
 * Alles blijft in evaluations (privé); niets gaat naar batches.label, dat publiek kan worden via de geurkaart.
 */
export async function addDrydown(batchId: string, payload: z.input<typeof DrydownSchema>): Promise<{ ok: boolean; id?: string }> {
  const s = await auth();
  const p = DrydownSchema.safeParse(payload);
  if (!p.success || !z.string().uuid().safeParse(batchId).success) return { ok: false };
  const { data: b } = await s.from('batches').select('formula_version_id').eq('id', batchId).single();
  if (!b) return { ok: false };
  const items: Drydown['items'] = {};
  for (const [k, v] of Object.entries(p.data.items)) if (v.balance) items[k] = { balance: v.balance };
  const d: Drydown = { ...p.data, items };
  const row = {
    batch_id: batchId,
    formula_version_id: b.formula_version_id,
    timepoint_min: d.day * 1440,
    intensity: d.projection,
    notes: drydownNotes(d),
  };
  const save = (values: object) => s.from('evaluations').insert(values).select('id').single();
  let { data, error } = await save({ ...row, drydown: d });
  /* De kolom `drydown` (migratie 0020) kan nog ontbreken: dan bewaren we de notitie als tekst in plaats van niets. */
  if (error && ['42703', 'PGRST204'].includes(error.code)) ({ data, error } = await save(row));
  revalidatePath(`/app/batches/${batchId}`);
  revalidatePath('/app');
  return error || !data ? { ok: false } : { ok: true, id: String(data.id) };
}

/**
 * Nieuwe formuleversie vanuit een drydown-notitie. Hergebruikt het bestaande pad van de batch-review
 * (kloon, markeringen en reviewsamenvatting) en legt daarna de markeringen en bijgeurtjes van de notitie erover.
 */
export async function createVersionFromDrydown(evaluationId: string): Promise<{ ok: boolean; formulaId?: string; version?: number }> {
  const s = await auth();
  if (!z.string().uuid().safeParse(evaluationId).success) return { ok: false };
  const { data: ev } = await s.from('evaluations').select('batch_id,drydown').eq('id', evaluationId).single();
  const d = parseDrydown(ev?.drydown);
  if (!ev?.batch_id || !d) return { ok: false };

  const res = await createVersionFromBatchReview(String(ev.batch_id));
  if (!res.ok || !res.formulaId || res.version == null) return res;

  const { data: ver } = await s
    .from('formula_versions')
    .select('id,notes')
    .eq('formula_id', res.formulaId)
    .eq('version', res.version)
    .single();
  if (!ver) return res;

  for (const [mid, flag] of Object.entries(drydownFlags(d))) {
    await s.from('formula_items').update({ flag }).eq('version_id', ver.id).eq('material_id', mid);
  }
  const { data: b } = await s.from('batches').select('number').eq('id', ev.batch_id).single();
  const note = [d.offNotes ? `Off-notes: ${d.offNotes}` : '', d.verdict ? `Verdict: ${d.verdict}` : ''].filter(Boolean).join(' · ');
  if (note) {
    const notes = [ver.notes ? String(ver.notes).trim() : '', `[Drydown ${b?.number ?? ''} day ${d.day}]: ${note}`].filter(Boolean).join('\n\n');
    await s.from('formula_versions').update({ notes: notes.slice(0, 2000) }).eq('id', ver.id);
  }
  revalidatePath('/app/atelier');
  return res;
}
