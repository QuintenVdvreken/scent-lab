import { cache } from 'react';
import { createClient } from '@/lib/db/server';
import { hasModuleChoice, parseModules, type Modules } from '@/lib/modules';

/**
 * Welke modules staan aan voor deze gebruiker. Eén keer per request: layout en pagina delen het antwoord.
 * Pas als iemand nog nooit gekozen heeft, kijken we of er al gegevens in staan.
 */
export const loadModules = cache(async (): Promise<Modules> => {
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('layout').single();
  const layout = (profile?.layout as Record<string, unknown> | null) ?? null;
  if (hasModuleChoice(layout)) return parseModules(layout);

  const head = { count: 'exact' as const, head: true };
  const [journal, blind, training, perfumes] = await Promise.all([
    supabase.from('scent_journal').select('id', head),
    supabase.from('blind_tests').select('id', head),
    supabase.from('nose_training').select('id', head),
    supabase.from('perfumes').select('id', head),
  ]);
  const used = (result: { count: number | null }) => (result.count ?? 0) > 0;
  return parseModules(layout, {
    nose: used(journal) || used(blind) || used(training),
    collection: used(perfumes),
  });
});
