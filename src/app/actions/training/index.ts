'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { nextCodes } from '@/lib/training/pick';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}

/** Elke pure grondstof zonder code krijgt er een; met `fresh` krijgen alle flesjes een nieuwe code. */
export async function assignBlindCodes(fresh = false): Promise<{ ok: boolean; n?: number }> {
  const { s } = await me();
  const { data: rows, error } = await s.from('materials').select('id,blind_code,parent_id,is_solvent');
  if (error) return { ok: false };
  const list = (rows ?? []) as { id: string; blind_code: string | null; parent_id: string | null; is_solvent: boolean }[];
  const eligible = list.filter((row) => !row.parent_id && !row.is_solvent);
  if (fresh) {
    const { error: clearError } = await s.from('materials').update({ blind_code: null }).not('blind_code', 'is', null);
    if (clearError) return { ok: false };
  }
  const todo = eligible.filter((row) => fresh || !row.blind_code);
  const taken = fresh ? [] : list.map((row) => row.blind_code).filter((code): code is string => Boolean(code));
  const codes = nextCodes(taken, todo.length);
  for (let i = 0; i < todo.length; i++) {
    const { error: e } = await s.from('materials').update({ blind_code: codes[i] }).eq('id', todo[i].id);
    if (e) return { ok: false };
  }
  revalidatePath('/app/training');
  return { ok: true, n: todo.length };
}

const Answer = z.object({
  materialId: z.string().uuid(),
  mode: z.enum(['family', 'name', 'free']),
  answer: z.string().trim().max(200),
  correct: z.boolean(),
});

export async function saveTrainingAnswer(input: z.input<typeof Answer>): Promise<{ ok: boolean }> {
  const { s } = await me();
  const p = Answer.safeParse(input);
  if (!p.success) return { ok: false };
  const { error } = await s.from('nose_training').insert({ material_id: p.data.materialId, mode: p.data.mode, answer: p.data.answer, correct: p.data.correct });
  return { ok: !error };
}
