'use server';
import { getUser } from '@/lib/supabase/server';
import { lookupPubChem, type PubChemHit } from '@/lib/pubchem';

/** Alleen ingelogde gebruikers; de server doet de oproep zodat er geen sleutel of CORS nodig is. */
export async function lookupMaterial(query: string): Promise<{ ok: true; hit: PubChemHit } | { ok: false }> {
  const user = await getUser();
  if (!user) return { ok: false };
  const hit = await lookupPubChem(String(query));
  return hit ? { ok: true, hit } : { ok: false };
}
