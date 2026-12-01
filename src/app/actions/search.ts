'use server';
import { createClient, getUser } from '@/lib/supabase/server';

export type SearchKind = 'material' | 'formula' | 'batch';
export interface SearchHit {
  id: string;
  kind: SearchKind;
  title: string;
  sub: string;
  href: string;
}

/** Alleen letters, cijfers, spaties en streepjes: houdt PostgREST-filters heel. */
const clean = (value: string) => value.replace(/[^a-zA-Z0-9\u00C0-\u024F\s-]/g, '').trim().slice(0, 60);

/** Snelzoeken over grondstoffen, formules en batches. Klein en begrensd: dit is een sprong, geen zoekmachine. */
export async function searchAll(raw: string): Promise<SearchHit[]> {
  const user = await getUser();
  if (!user) return [];
  const q = clean(raw);
  if (q.length < 2) return [];
  const like = `%${q}%`;
  const supabase = await createClient();

  const [materials, formulas, batches] = await Promise.all([
    supabase.from('materials').select('id,name,cas').or(`name.ilike.${like},cas.ilike.${like}`).order('name').limit(6),
    supabase.from('formulas').select('id,name,code').or(`name.ilike.${like},code.ilike.${like}`).order('created_at', { ascending: false }).limit(6),
    supabase.from('batches').select('id,number,product_name').or(`number.ilike.${like},product_name.ilike.${like}`).order('created_at', { ascending: false }).limit(6),
  ]);

  return [
    ...(materials.data ?? []).map((row) => ({
      id: String(row.id),
      kind: 'material' as const,
      title: String(row.name),
      sub: String(row.cas ?? ''),
      href: `/app/materials/edit/${row.id}`,
    })),
    ...(formulas.data ?? []).map((row) => ({
      id: String(row.id),
      kind: 'formula' as const,
      title: String(row.name),
      sub: String(row.code ?? ''),
      href: `/app/atelier/${row.id}`,
    })),
    ...(batches.data ?? []).map((row) => ({
      id: String(row.id),
      kind: 'batch' as const,
      title: String(row.number),
      sub: String(row.product_name ?? ''),
      href: `/app/batches/${row.id}`,
    })),
  ];
}
