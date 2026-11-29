'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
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
