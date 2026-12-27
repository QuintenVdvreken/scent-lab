import { STARTER } from '@/lib/materials/starter';

/** Gedeelde types en hulpfuncties voor de geuren van een idee: het bord, de foto's en "voeg toe aan je collectie". */

export type ScentTier = 'top' | 'heart' | 'base';

export interface ScentIdea {
  id: string;
  name: string;
  position: ScentTier;
  family?: string | null;
}

export interface ScentIdeaData {
  items: ScentIdea[];
}

export interface ScentMaterial {
  id?: string;
  name: string;
  position: string | null;
  family: string | null;
  isSolvent?: boolean;
  stock?: number | null;
  odorDesc?: string | null;
  cas?: string | null;
}

export const TIERS: ScentTier[] = ['top', 'heart', 'base'];

export const TIER_TEXT: Record<ScentTier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};

export const TIER_BG: Record<ScentTier, string> = {
  top: 'bg-tier-top',
  heart: 'bg-tier-heart',
  base: 'bg-tier-base',
};

/** Waar je grondstoffen naar ruiken, en daarna wat de catalogus erover zegt. Je eigen grondstof gaat voor een gelijke naam. */
export function knownSmells(owned: ScentMaterial[]): { id: string; name: string; odor: string }[] {
  const all = [
    ...owned.filter((material) => !material.isSolvent).map((material) => ({ name: material.name, odor: material.odorDesc })),
    ...STARTER.filter((entry) => !entry.solvent).map((entry) => ({ name: entry.name, odor: entry.odor })),
  ];
  const seen = new Set<string>();
  return all.flatMap(({ name, odor }) => {
    const key = name.trim().toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return odor?.trim() ? [{ id: key, name: name.trim(), odor: odor.trim() }] : [];
  });
}

/**
 * Link om een geur die nog niet in je collectie zit als grondstof aan te maken. Met een CAS-nummer zoekt het paneel precies die stof op;
 * `lookup: false` is voor een geur zonder stof erachter ("Cherry"): daar valt niets op te zoeken.
 */
export function newMaterialHref(item: { name: string; position: ScentTier; family?: string | null; cas?: string; lookup?: false }, returnTo: string) {
  const qp = new URLSearchParams({
    name: item.name,
    pos: item.position,
    ...(item.lookup !== false && { lookup: '1' }),
    ...(item.cas && { cas: item.cas }),
    returnTo,
  });
  if (item.family) qp.set('family', item.family);
  return `/app/materials/edit/new?${qp.toString()}`;
}
