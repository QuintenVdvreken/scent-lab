'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/db/server';
import { loadModules } from '@/lib/modules-server';
import { enableModule, type Modules } from '@/lib/modules';

/**
 * Zet één module aan vanaf zijn eigen pagina (bv. "Mixlab aanzetten"), zonder het hele instellingenformulier.
 * Bewaart dezelfde sleutels als saveSettings (layout.app_modules en layout.mixlab). Uitzetten blijft bij Instellingen.
 */
export async function turnOnModule(key: keyof Modules): Promise<{ ok: boolean }> {
  if (key !== 'nose' && key !== 'collection' && key !== 'mixlab') return { ok: false };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };
  const [{ data: profile, error: readError }, current] = await Promise.all([
    supabase.from('profiles').select('layout').eq('id', user.id).single(),
    loadModules(),
  ]);
  if (readError) return { ok: false };
  const layout = (profile?.layout as Record<string, unknown> | null) ?? {};
  const next = enableModule(current, key);
  const { error } = await supabase
    .from('profiles')
    .update({ layout: { ...layout, app_modules: next, mixlab: next.mixlab } })
    .eq('id', user.id);
  if (error) return { ok: false };
  revalidatePath('/app', 'layout');
  return { ok: true };
}
