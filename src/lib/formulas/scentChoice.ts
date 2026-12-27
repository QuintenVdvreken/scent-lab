import { STARTER } from '@/lib/materials/starter';
import { groupOf } from '@/lib/materials/gallery';
import { scentPhoto, type MotifKey } from '@/lib/materials/photos';
import type { Mat, MaterialRow, Tier } from '@/lib/types/materials';

/**
 * De geuren van een idee, zoals Inspiratie, The Lab en "Kies geuren" ze samen tonen.
 * Wat je hebt staat als regel in de versie; wat je nog niet hebt is een wens bij het idee.
 */

/** "Javanol 10% in Ethanol (parfumalcohol)" wordt "Javanol 10%": het oplosmiddel staat bij de grondstof zelf. */
export const shortScent = (name: string) => name.replace(/(\d\s?%) in .+$/i, '$1');

export const TIERS: readonly Tier[] = ['top', 'heart', 'base'];
/** Zoveel regels bewaart de server per versie (`saveVersion`) en zoveel wensen per idee (`saveScentIdeas`). */
export const MAX_ROWS = 80;
export const MAX_IDEAS = 60;

/** Een geur bij het idee, zoals `formulas.scent_ideas` hem bewaart. */
export interface Idea {
  id: string;
  name: string;
  position: Tier;
  family?: string | null;
}

/** Een gekozen geur, voor de bakjes in de dialoog en het paneel bij Inspiratie. */
export interface ChosenScent {
  /** Sleutel van de regel, of van de wens. */
  key: string;
  /** Welke geur op de fotomuur dit is. */
  scent: string;
  name: string;
  tier: Tier | null;
  photo: MotifKey | null;
  owned: boolean;
  solvent: boolean;
  /** Waar je een geur die je nog niet hebt, toevoegt. */
  href?: string;
  family?: string | null;
}

/** Een geur op de fotomuur: van jou, of uit de catalogus. */
export interface WallScent {
  key: string;
  /** De grondstof; ontbreekt bij wat je nog niet hebt. */
  id?: string;
  name: string;
  tier: Tier | null;
  photo: MotifKey | null;
  /** Soort geur (`SCENT_GROUPS`), of null zonder foto. */
  group: string | null;
  odor: string | null;
  family: string | null;
  solvent: boolean;
  dilution: number;
  /** Gram op voorraad; null = niet bijgehouden. */
  stock: number | null;
  strength: number | null;
}

export const nameKey = (name: string) => name.trim().toLowerCase();
export const ownKey = (id: string) => `m:${id}`;
export const wishKey = (name: string) => `n:${nameKey(name)}`;

export const newIdeaId = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

type PhotoRow = Pick<MaterialRow, 'id' | 'name' | 'cas' | 'odor_desc' | 'is_solvent' | 'parent_id'>;

/** Een verdunning leent het beeld van haar pure grondstof als ze zelf niets herkenbaars zegt. */
export function photoFinder(rows: PhotoRow[]) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (id: string): MotifKey | null => {
    const row = byId.get(id);
    return row ? scentPhoto(row, row.parent_id ? byId.get(row.parent_id) : null) : null;
  };
}

/** Verdeelt de wensen van een idee: wat je als grondstof hebt, en wat nog niet van jou is. Dubbele namen vallen weg. */
export function splitIdeas<M extends { id: string; name: string }>(ideas: readonly Idea[], materials: readonly M[]): { owned: { idea: Idea; material: M }[]; wants: Idea[] } {
  const byName = new Map(materials.map((material) => [nameKey(material.name), material]));
  const seen = new Set<string>();
  const owned: { idea: Idea; material: M }[] = [];
  const wants: Idea[] = [];
  for (const idea of ideas) {
    const key = nameKey(idea.name);
    if (seen.has(key)) continue;
    seen.add(key);
    const material = byName.get(key);
    if (material) owned.push({ idea, material });
    else wants.push(idea);
  }
  return { owned, wants };
}

/** De laag om te bewaren: leeg zolang je de laag van de grondstof zelf volgt. */
export const layerToKeep = (tier: Tier | null, own: Tier | null | undefined): Tier | null => (tier && tier !== own ? tier : null);

/** De laag waarin een regel staat. Een oplosmiddel heeft er geen. */
export const layerOf = (row: { layer?: Tier | null }, material: Pick<Mat, 'notePosition' | 'isSolvent'> | undefined): Tier | null =>
  material?.isSolvent ? null : (row.layer ?? material?.notePosition ?? null);

const CATALOGUE = STARTER.filter((entry) => !entry.solvent);
const KNOWN = new Map(CATALOGUE.map((entry) => [nameKey(entry.name), entry]));

/** De foto van een geur die je nog niet hebt: via de catalogus op CAS, anders op de naam zelf. */
export const wishPhoto = (name: string): MotifKey | null => scentPhoto({ name, cas: KNOWN.get(nameKey(name))?.cas });

/** Alles wat je kunt kiezen: eerst je eigen grondstoffen, dan de catalogus, dan je eigen wensen die nergens in staan. */
export function wallScents(materials: readonly Mat[], rows: readonly MaterialRow[], stock: Record<string, number>, wants: readonly Idea[], nl: boolean): WallScent[] {
  const raw = new Map(rows.map((row) => [row.id, row]));
  const photoOf = photoFinder([...rows]);
  const group = (photo: MotifKey | null) => (photo ? groupOf(photo).key : null);
  const names = new Set<string>();
  const cas = new Set<string>();
  const out: WallScent[] = [];
  for (const material of materials) {
    const photo = photoOf(material.id);
    names.add(nameKey(material.name));
    const number = raw.get(material.id)?.cas?.trim();
    if (number) cas.add(number);
    out.push({
      key: ownKey(material.id),
      id: material.id,
      name: material.name,
      tier: material.isSolvent ? null : material.notePosition,
      photo,
      group: group(photo),
      odor: material.odorDesc?.trim() || null,
      family: material.family ?? null,
      solvent: material.isSolvent,
      dilution: material.dilutionPct,
      stock: stock[material.id] ?? null,
      strength: material.strength,
    });
  }
  out.sort((a, b) => Number((b.stock ?? 0) > 0) - Number((a.stock ?? 0) > 0) || a.name.localeCompare(b.name));
  const other = (name: string, tier: Tier | null, family: string | null, odor: string | null, number?: string, strength?: number) => {
    if (names.has(nameKey(name)) || (number && cas.has(number))) return;
    names.add(nameKey(name));
    const photo = scentPhoto({ name, cas: number, odor_desc: odor });
    out.push({ key: wishKey(name), name, tier, photo, group: group(photo), odor, family, solvent: false, dilution: 100, stock: null, strength: strength ?? null });
  };
  /* Alleen een oplosmiddel heeft geen laag, en die zitten niet in de catalogus. */
  for (const entry of CATALOGUE) other(entry.name, entry.pos!, entry.family, nl ? entry.odorNl : entry.odor, entry.cas, entry.strength);
  for (const want of wants) other(want.name, want.position, want.family ?? null, null);
  return out;
}

export interface ChoiceRow {
  key: string;
  material_id: string;
  layer?: Tier | null;
}

/** De gekozen geuren, van de regels van de versie en de wensen van het idee. */
export function chosenScents(
  rows: readonly ChoiceRow[],
  wants: readonly Idea[],
  materials: ReadonlyMap<string, Pick<Mat, 'name' | 'notePosition' | 'isSolvent' | 'family'>>,
  photoOf: (id: string) => MotifKey | null,
  hrefOf: (want: Idea) => string,
): ChosenScent[] {
  return [
    ...rows.flatMap((row): ChosenScent[] => {
      const material = materials.get(row.material_id);
      return material
        ? [{ key: row.key, scent: ownKey(row.material_id), name: material.name, tier: layerOf(row, material), photo: photoOf(row.material_id), owned: true, solvent: material.isSolvent, family: material.family ?? null }]
        : [];
    }),
    ...wants.map(
      (want): ChosenScent => ({
        key: `w:${want.id}`,
        scent: wishKey(want.name),
        name: want.name,
        tier: want.position,
        photo: wishPhoto(want.name),
        owned: false,
        solvent: false,
        href: hrefOf(want),
        family: want.family ?? null,
      }),
    ),
  ];
}

/** Wat het idee onthoudt: elke geur met een laag, en wat je nog wilt halen. Bestaande wensen houden hun id. */
export function ideasOf(chosen: readonly ChosenScent[], before: readonly Idea[]): Idea[] {
  const ids = new Map(before.map((idea) => [nameKey(idea.name), idea.id]));
  const seen = new Set<string>();
  const out: Idea[] = [];
  for (const scent of chosen) {
    const key = nameKey(scent.name);
    if (!scent.tier || seen.has(key)) continue;
    seen.add(key);
    out.push({ id: ids.get(key) ?? newIdeaId(), name: scent.name.trim().slice(0, 80), position: scent.tier, family: scent.family?.trim().slice(0, 40) || null });
  }
  return out.slice(0, MAX_IDEAS);
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export interface WallFilter {
  q: string;
  /** Soort geur, `solvent`, of `all`. */
  group: string;
  inStock: boolean;
}

/** Filtert de fotomuur. Oplosmiddelen staan er alleen als je ernaar vraagt. */
export function filterWall(scents: readonly WallScent[], { q, group, inStock }: WallFilter, words: (scent: WallScent) => string): WallScent[] {
  const query = plain(q);
  return scents.filter(
    (scent) =>
      (group === 'solvent' ? scent.solvent : group === 'all' ? Boolean(query) || !scent.solvent : scent.group === group && !scent.solvent) &&
      (!inStock || (scent.stock ?? 0) > 0) &&
      (!query || plain(`${scent.name} ${scent.odor ?? ''} ${words(scent)}`).includes(query)),
  );
}
