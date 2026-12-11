'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/db/server';
import { MAX_MEDIA_BYTES, MEDIA_BUCKET, MEDIA_TYPES, mediaPath, ownsMediaPath } from '@/lib/media/paths';

async function me() {
  const s = await createClient();
  const {
    data: { user },
  } = await s.auth.getUser();
  if (!user) redirect('/login');
  return { s, user };
}

const Entry = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(140),
  body: z.string().trim().max(4000),
  place: z.string().trim().max(120),
  moods: z.array(z.string().trim().min(1).max(30)).max(12),
  smelled_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export interface JournalResult {
  ok: boolean;
  id?: string;
  error?: 'invalid' | 'photo' | 'save';
}

/** Een geur uit het echte leven vastleggen of bijwerken, met een optionele foto. */
export async function saveJournalEntry(fd: FormData): Promise<JournalResult> {
  const { s, user } = await me();
  const moods = String(fd.get('moods') ?? '')
    .split(',')
    .map((m) => m.trim().toLowerCase())
    .filter(Boolean);
  const p = Entry.safeParse({
    id: fd.get('id') || undefined,
    title: fd.get('title'),
    body: fd.get('body') ?? '',
    place: fd.get('place') ?? '',
    moods: [...new Set(moods)],
    smelled_on: fd.get('smelled_on'),
  });
  if (!p.success) return { ok: false, error: 'invalid' };

  let previous: string | null = null;
  if (p.data.id) {
    const { data } = await s.from('scent_journal').select('photo_path').eq('id', p.data.id).single();
    if (!data) return { ok: false, error: 'save' };
    previous = (data.photo_path as string | null) ?? null;
  }

  let photo_path: string | null | undefined;
  const file = fd.get('photo');
  if (file instanceof File && file.size > 0) {
    if (!(MEDIA_TYPES as readonly string[]).includes(file.type) || file.size > MAX_MEDIA_BYTES) return { ok: false, error: 'photo' };
    const path = mediaPath(user.id, 'journal', file.type);
    const { error } = await s.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) return { ok: false, error: 'photo' };
    photo_path = path;
  } else if (fd.get('remove_photo') === '1') {
    photo_path = null;
  }

  const row = {
    title: p.data.title,
    body: p.data.body,
    place: p.data.place || null,
    moods: p.data.moods,
    smelled_on: p.data.smelled_on,
    ...(photo_path !== undefined ? { photo_path } : {}),
  };
  const result = p.data.id
    ? await s.from('scent_journal').update(row).eq('id', p.data.id).select('id').single()
    : await s.from('scent_journal').insert(row).select('id').single();
  if (result.error || !result.data) {
    if (photo_path) await s.storage.from(MEDIA_BUCKET).remove([photo_path]);
    return { ok: false, error: 'save' };
  }
  if (photo_path !== undefined && ownsMediaPath(user.id, previous) && previous !== photo_path) await s.storage.from(MEDIA_BUCKET).remove([previous]);
  revalidatePath('/app/journal');
  return { ok: true, id: result.data.id as string };
}

export async function deleteJournalEntry(id: string): Promise<{ ok: boolean }> {
  const { s, user } = await me();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { data } = await s.from('scent_journal').select('photo_path').eq('id', id).single();
  const { error } = await s.from('scent_journal').delete().eq('id', id);
  if (!error && ownsMediaPath(user.id, data?.photo_path as string | null)) await s.storage.from(MEDIA_BUCKET).remove([data!.photo_path as string]);
  revalidatePath('/app/journal');
  return { ok: !error };
}

const autoCode = (name: string) => {
  const s = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (s.slice(0, 5) || 'IDEE').padEnd(2, 'X');
};

/** Van herinnering naar idee: een nieuw idee met je notitie als vertrekpunt. */
export async function journalToIdea(id: string): Promise<{ ok: boolean; formulaId?: string }> {
  const { s } = await me();
  if (!z.string().uuid().safeParse(id).success) return { ok: false };
  const { data: entry } = await s.from('scent_journal').select('title,body,place,moods,formula_id').eq('id', id).single();
  if (!entry) return { ok: false };
  if (entry.formula_id) return { ok: true, formulaId: entry.formula_id as string };
  const { data: prof } = await s.from('profiles').select('ifra_category,solvent').single();
  const name = String(entry.title).slice(0, 120);
  const place = entry.place ? ` (${entry.place})` : '';
  const moods = (entry.moods as string[] | null)?.length ? `\n${(entry.moods as string[]).join(', ')}` : '';
  const notes = `${entry.title}${place}${entry.body ? `\n${entry.body}` : ''}${moods}`.slice(0, 2000);
  const base = autoCode(name);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = attempt === 0 ? base : `${base.slice(0, 6)}${attempt + 1}`.slice(0, 8);
    const { data: f, error } = await s.from('formulas').insert({ code, name }).select('id').single();
    if (error?.code === '23505') continue;
    if (error || !f) return { ok: false };
    const { error: e2 } = await s
      .from('formula_versions')
      .insert({ formula_id: f.id, version: 1, ifra_category: prof?.ifra_category ?? '4', solvent: prof?.solvent ?? null, notes });
    if (e2) return { ok: false };
    await s.from('scent_journal').update({ formula_id: f.id }).eq('id', id);
    revalidatePath('/app/journal');
    revalidatePath('/app/atelier');
    return { ok: true, formulaId: f.id as string };
  }
  return { ok: false };
}
