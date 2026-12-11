'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { assignCodes } from '@/lib/blind/codes';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}

const Sample = z.object({
  label: z.string().trim().min(1).max(80),
  kind: z.enum(['batch', 'free']),
  ref: z.string().uuid().optional(),
});
const Create = z.object({ title: z.string().trim().max(120), samples: z.array(Sample).min(2).max(6) });

export async function createBlindTest(input: z.input<typeof Create>): Promise<{ ok: boolean; id?: string }> {
  const { s } = await me();
  const p = Create.safeParse(input);
  if (!p.success) return { ok: false };
  const items = assignCodes(p.data.samples);
  const { data, error } = await s.from('blind_tests').insert({ title: p.data.title, items }).select('id').single();
  revalidatePath('/app/blind');
  return { ok: !error, id: data?.id as string | undefined };
}

const Ratings = z.record(z.string().regex(/^\d{3}$/), z.object({ score: z.number().int().min(1).max(5).nullable(), words: z.string().trim().max(500) }));

export async function saveBlindRatings(id: string, ratings: z.input<typeof Ratings>, winner: string | null, reveal: boolean): Promise<{ ok: boolean }> {
  const { s } = await me();
  const p = Ratings.safeParse(ratings);
  if (!p.success || !z.string().uuid().safeParse(id).success || (winner != null && !/^\d{3}$/.test(winner))) return { ok: false };
  const { data: test } = await s.from('blind_tests').select('revealed_at').eq('id', id).single();
  if (!test || test.revealed_at) return { ok: false };
  const { error } = await s
    .from('blind_tests')
    .update({ ratings: p.data, winner, ...(reveal ? { revealed_at: new Date().toISOString() } : {}) })
    .eq('id', id);
  revalidatePath('/app/blind');
  return { ok: !error };
}

export async function deleteBlindTest(id: string): Promise<{ ok: boolean }> {
  const { s } = await me();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { error } = await s.from('blind_tests').delete().eq('id', id);
  revalidatePath('/app/blind');
  return { ok: !error };
}
