import { FULL_CATALOG, catalogText } from '@/lib/materials/catalog';
import { scentKey } from '@/lib/materials/families';
import { byPhoto, capital, groupOf, type OwnScent, type ScentPick } from '@/lib/materials/gallery';
import { photoLabel, scentPhoto, type MotifKey } from '@/lib/materials/photos';
import type { Tier } from '@/lib/types/materials';

/**
 * Welke bekende grondstoffen horen bij een foto? Apart van gallery.ts, want de catalogus is groot
 * en hoort niet in de code die op elke pagina meekomt.
 */
export interface KnownScent extends ScentPick {
  /** Ontbreekt als we geen stof kennen die zo ruikt: dan is het de foto zelf ("Cherry"). */
  cas?: string;
}

/* De startset staat vooraan in de catalogus, dus de gangbaarste stof komt eerst. */
const BY_MOTIF = new Map<MotifKey, (typeof FULL_CATALOG)[number][]>();
for (const entry of FULL_CATALOG) {
  const motif = scentPhoto({ name: entry.name, cas: entry.cas, is_solvent: entry.solvent });
  if (motif) BY_MOTIF.set(motif, [...(BY_MOTIF.get(motif) ?? []), entry]);
}

/** Bekende grondstoffen voor dit beeld die niet van jou hoeven te zijn; zonder bekende stof het beeld zelf ("Cherry"). */
export function knownScents(motif: MotifKey, nl: boolean): KnownScent[] {
  const known = BY_MOTIF.get(motif);
  /* Alleen oplosmiddelen missen een positie, en die hebben geen beeld. */
  if (known) return known.map((entry) => ({ name: catalogText(entry, nl).name, position: entry.pos!, family: entry.family, cas: entry.cas }));
  const group = groupOf(motif);
  return [{ name: capital(photoLabel(motif, nl)), position: group.pos, family: group.family }];
}

export interface GalleryQuery<T extends OwnScent> {
  /** Zoekwoord, in kleine letters. */
  term: string;
  pos: string;
  fam: string;
  /** Filter op iets dat alleen je eigen grondstoffen hebben (tag, voorraad, IFRA). */
  ownOnly: boolean;
  /** Alles wat van jou is, wat door alle filters komt, en wat door de filters komt zonder het zoekwoord. */
  owned: Map<MotifKey, T[]>;
  matched: Map<MotifKey, T[]>;
  unsearched: Map<MotifKey, T[]>;
}

/**
 * Wat laat het foto-overzicht zien bij een foto? Je eigen grondstoffen, een lege lijst als je er nog geen hebt maar ze wel past,
 * of null als de foto wegvalt. Zoeken gaat over je grondstoffen, de foto ("rose"), de groep ("flowers") en bekende stoffen.
 */
export function galleryRows<T extends OwnScent>(motif: MotifKey, { term, pos, fam, ownOnly, owned, matched, unsearched }: GalleryQuery<T>): T[] | null {
  const group = groupOf(motif);
  const says = (texts: string[]) => texts.some((text) => text.toLowerCase().includes(term));
  const byPicture = says([group.en, group.nl, photoLabel(motif, false), photoLabel(motif, true)]);
  const mine = byPicture ? unsearched.get(motif) : matched.get(motif);
  if (mine) return mine;
  if (ownOnly || owned.has(motif)) return null;
  const fits = knownScents(motif, false).filter((scent) => (!pos || scent.position === pos) && (!fam || scentKey(scent.family) === fam));
  if (!fits.length) return null;
  return byPicture || says([...knownScents(motif, false), ...knownScents(motif, true)].map((scent) => scent.name)) ? [] : null;
}

const isTier = (value: unknown): value is Tier => value === 'top' || value === 'heart' || value === 'base';

/**
 * Van gekozen foto's naar geuren voor je piramide. Heb je zelf iets dat zo ruikt, dan komt dat erin:
 * liefst iets dat ook zo heet (roos: "Rose absolute" voor "Citronellol"), en puur voor verdund.
 */
export function picksFor(motifs: MotifKey[], rows: OwnScent[], nl: boolean): ScentPick[] {
  const own = byPhoto(rows, new Map(rows.map((row) => [row.id, row])));
  const seen = new Set<string>();
  return motifs.flatMap((motif) => {
    const group = groupOf(motif);
    const labels = [photoLabel(motif, false), photoLabel(motif, true)];
    const score = (row: OwnScent) => Number(labels.some((label) => row.name.toLowerCase().includes(label))) * 2 + Number((row.dilution_pct ?? 100) >= 100);
    const mine = [...(own.get(motif) ?? [])].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0];
    const known = knownScents(motif, nl)[0];
    const pick: ScentPick = mine
      ? { name: mine.name.slice(0, 80), position: isTier(mine.note_position) ? mine.note_position : group.pos, family: mine.family || group.family }
      : { name: known.name, position: known.position, family: known.family };
    if (seen.has(pick.name.toLowerCase())) return [];
    seen.add(pick.name.toLowerCase());
    return [pick];
  });
}
