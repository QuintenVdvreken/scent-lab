import type { createClient } from '@/lib/db/server';
import type { Tier } from '@/lib/types/materials';

type Db = Awaited<ReturnType<typeof createClient>>;

export interface VersionItem {
  material_id: string;
  grams: number;
  position?: number | null;
  flag?: 'strong' | 'weak' | null;
  /** De laag die je in deze versie koos; leeg = die van de grondstof. */
  layer?: Tier | null;
}

/** Bestaat de kolom nog niet (migratie 0021), dan lezen we zonder: een leesfout mag nooit op een lege formule lijken. */
const NO_COLUMN = '42703';

/** De regels van een versie, in volgorde, met de gekozen laag. */
export async function versionItems(s: Db, versionId: string, cols: string): Promise<{ data: VersionItem[] | null }> {
  const read = (list: string) => s.from('formula_items').select(list).eq('version_id', versionId).order('position');
  const first = await read(`${cols},layer`);
  const { data } = first.error?.code === NO_COLUMN ? await read(cols) : first;
  return { data: data as VersionItem[] | null };
}
