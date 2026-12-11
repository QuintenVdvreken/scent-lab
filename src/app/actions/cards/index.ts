'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}

const Card = z.object({
  story: z.string().trim().max(1200),
  maker: z.string().trim().max(80),
  feedbackOpen: z.boolean(),
});

/** Het verhaal, de maker en of mensen mogen reageren op de publieke geurkaart. */
export async function saveBatchCard(batchId: string, input: z.input<typeof Card>): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  if (!z.string().uuid().safeParse(batchId).success) return { ok: false };
  const p = Card.safeParse(input);
  if (!p.success) return { ok: false };
  const { error } = await s.from('batch_cards').upsert(
    {
      batch_id: batchId,
      user_id: user.id,
      story: p.data.story,
      maker: p.data.maker || null,
      feedback_open: p.data.feedbackOpen,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'batch_id' },
  );
  if (error) return { ok: false };
  revalidatePath(`/app/batches/${batchId}`);
  return { ok: true };
}

/** Een reactie weghalen die je op een geurkaart kreeg. */
export async function deleteFeedback(id: string, batchId: string): Promise<{ ok: boolean }> {
  const { s } = await me();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('batch_feedback').delete().eq('id', id);
  if (error) return { ok: false };
  revalidatePath(`/app/batches/${batchId}`);
  return { ok: true };
}

const Feedback = z.object({
  token: z.string().uuid(),
  name: z.string().trim().max(60),
  rating: z.number().int().min(1).max(5),
  words: z.string().trim().max(1000),
  // Onzichtbaar veld: alleen bots vullen het in.
  website: z.string().max(200),
});

/** Iemand die de QR-code scande laat weten wat die van de geur vindt. Geen account nodig. */
export async function sendFeedback(input: z.input<typeof Feedback>): Promise<{ ok: boolean }> {
  const p = Feedback.safeParse(input);
  if (!p.success) return { ok: false };
  if (p.data.website) return { ok: true };
  const s = await createClient();
  const { data, error } = await s.rpc('submit_batch_feedback', {
    p_token: p.data.token,
    p_name: p.data.name,
    p_rating: p.data.rating,
    p_words: p.data.words,
  });
  return { ok: !error && data === true };
}
