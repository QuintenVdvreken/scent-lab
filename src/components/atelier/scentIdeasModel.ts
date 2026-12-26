import { makeFormat } from '@/lib/utils/format';
import { scentPhoto, type MotifKey } from '@/lib/materials/photos';
import { STARTER } from '@/lib/materials/starter';

/** Gedeelde types en hulpfuncties voor de geurpiramide (kaart en dialoog). */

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

/** Eén geur in de bibliotheek: uit je eigen collectie, de startcatalogus of zelf aangemaakt. */
export interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
  source: 'owned' | 'catalogue' | 'custom';
  stock: number | null;
  odorDesc: string | null;
  /** Waar het naar ruikt, als foto. */
  photo?: MotifKey | null;
}

export const TIERS: ScentTier[] = ['top', 'heart', 'base'];

/** Maximum dat de server bewaart (zie saveScentIdeas). */
export const MAX_IDEAS = 60;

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

export const norm = (value: string) => value.trim().toLowerCase();

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

export const tierOf = (value: string | null | undefined): ScentTier | null =>
  value === 'top' || value === 'heart' || value === 'base' ? value : null;

export function formatStock(stock: number | null | undefined, locale: string): string | null {
  if (stock == null || !Number.isFinite(stock)) return null;
  return makeFormat(locale === 'nl' ? 'nl' : 'en').g(stock, { dp: 1 });
}

export function tierCopy(tier: ScentTier, L: Record<string, string>, nl: boolean) {
  const label = tier === 'top' ? L.noteTop : tier === 'heart' ? L.noteHeart : L.noteBase;
  const short = tier === 'top' ? 'Opening' : tier === 'heart' ? (nl ? 'Kern' : 'Core') : 'Dry-down';
  const hint =
    tier === 'top'
      ? nl
        ? 'Opening · eerste minuten'
        : 'Opening · first minutes'
      : tier === 'heart'
        ? nl
          ? 'Kern · de eerste uren'
          : 'Core · the first hours'
        : nl
          ? 'Dry-down · blijft het langst'
          : 'Dry-down · lasts longest';
  return { label, short, hint };
}

const CATALOGUE = STARTER.filter((entry) => !entry.solvent).map((entry) => ({
  name: entry.name,
  position: tierOf(entry.pos),
  family: entry.family,
  odor: entry.odor,
  cas: entry.cas,
}));

/** Bouwt de volledige bibliotheek: eigen collectie eerst, dan catalogus en eigen geuren, zonder dubbels. */
export function buildLibrary(owned: ScentMaterial[], custom: LibraryEntry[], placed: ScentIdea[] = []): LibraryEntry[] {
  const seen = new Set<string>();
  const out: LibraryEntry[] = [];
  const push = ({ cas, ...entry }: Omit<LibraryEntry, 'key' | 'photo'> & { cas?: string | null }) => {
    const name = entry.name.trim();
    const key = norm(name);
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push({ ...entry, name, photo: scentPhoto({ name, cas, odor_desc: entry.odorDesc }), key: `${entry.source[0]}-${key.slice(0, 60)}` });
  };
  for (const material of owned) {
    if (material.isSolvent) continue;
    push({
      name: material.name,
      position: tierOf(material.position),
      family: material.family ?? '',
      source: 'owned',
      stock: material.stock ?? null,
      odorDesc: material.odorDesc ?? null,
      cas: material.cas,
    });
  }
  for (const entry of CATALOGUE) {
    push({ name: entry.name, position: entry.position, family: entry.family, source: 'catalogue', stock: null, odorDesc: entry.odor, cas: entry.cas });
  }
  for (const entry of custom) push(entry);
  /* Eigen geuren die al in de piramide staan, blijven vindbaar. */
  for (const item of placed) {
    push({ name: item.name, position: item.position, family: item.family ?? '', source: 'custom', stock: null, odorDesc: null });
  }
  return out;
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
