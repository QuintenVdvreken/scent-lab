import { photoLabel, scentPhoto, type MotifKey, type PhotoSubject } from '@/lib/materials/photos';
import { STARTER } from '@/lib/materials/starter';
import type { Tier } from '@/lib/types/materials';

/** Alle beelden in groepen, van fris naar warm. `pos` en `family` gelden alleen als geen grondstof ze bepaalt. */
export const SCENT_GROUPS: { key: string; en: string; nl: string; pos: Tier; family: string; motifs: MotifKey[] }[] = [
  { key: 'citrus', en: 'Citrus', nl: 'Citrus', pos: 'top', family: 'citrus', motifs: ['bergamot', 'lemon', 'orange', 'mandarin', 'grapefruit', 'lime'] },
  { key: 'fresh', en: 'Fresh', nl: 'Fris', pos: 'top', family: 'fris', motifs: ['sea', 'linen', 'soap', 'mint', 'eucalyptus', 'watermelon'] },
  { key: 'green', en: 'Green', nl: 'Groen', pos: 'top', family: 'groen', motifs: ['grass', 'leaves', 'lavender', 'rosemary', 'sage', 'pine', 'hay', 'clover'] },
  { key: 'fruit', en: 'Fruit', nl: 'Fruit', pos: 'heart', family: 'fruitig', motifs: ['apple', 'pear', 'peach', 'plum', 'cherry', 'strawberry', 'raspberry', 'pineapple', 'coconut'] },
  {
    key: 'floral', en: 'Flowers', nl: 'Bloemen', pos: 'heart', family: 'bloemig',
    motifs: ['rose', 'jasmine', 'orangeblossom', 'lilyvalley', 'violet', 'iris', 'ylang', 'geranium', 'lily', 'hyacinth', 'carnation', 'linden', 'hawthorn', 'heliotrope', 'blossom'],
  },
  { key: 'spice', en: 'Spices', nl: 'Kruiden', pos: 'heart', family: 'kruidig', motifs: ['cardamom', 'pinkpepper', 'pepper', 'cinnamon', 'clove', 'anise'] },
  { key: 'sweet', en: 'Sweet', nl: 'Zoet', pos: 'base', family: 'zoet', motifs: ['vanilla', 'caramel', 'candyfloss', 'honey', 'cocoa', 'almond'] },
  { key: 'wood', en: 'Wood', nl: 'Hout', pos: 'base', family: 'houtig', motifs: ['cedar', 'wood', 'vetiver', 'patchouli', 'oakmoss', 'tobacco', 'leather'] },
  { key: 'warm', en: 'Warm', nl: 'Warm', pos: 'base', family: 'amber', motifs: ['amber', 'cashmere', 'labdanum', 'incense', 'resin'] },
];

const GROUP_OF = new Map(SCENT_GROUPS.flatMap((group) => group.motifs.map((motif) => [motif, group] as const)));

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Een geur zoals hij in een geurpiramide past: een naam, een laag en een familie. */
export interface ScentPick {
  name: string;
  position: Tier;
  family: string;
}

const STARTERS = STARTER.map((entry) => ({ entry, motif: scentPhoto({ name: entry.name, cas: entry.cas, is_solvent: entry.solvent }) }));

/** Bekende grondstoffen voor dit beeld die niet van jou hoeven te zijn; zonder startstof het beeld zelf ("Rosemary"). */
export function knownScents(motif: MotifKey, nl: boolean): (ScentPick & { cas?: string })[] {
  const group = GROUP_OF.get(motif)!;
  const known = STARTERS.filter((item) => item.motif === motif).map(({ entry }) => ({
    name: nl ? entry.nl : entry.name,
    /* Alleen oplosmiddelen missen een positie, en die hebben geen beeld. */
    position: entry.pos!,
    family: entry.family,
    cas: entry.cas,
  }));
  return known.length ? known : [{ name: capital(photoLabel(motif, nl)), position: group.pos, family: group.family }];
}

export interface OwnScent extends PhotoSubject {
  id: string;
  parent_id?: string | null;
  note_position?: string | null;
  family?: string | null;
  dilution_pct?: number | null;
}

/** Je grondstoffen per beeld. Een verdunning leent het beeld van haar pure grondstof. */
export function byPhoto<T extends OwnScent>(rows: T[], all: Map<string, T>): Map<MotifKey, T[]> {
  const out = new Map<MotifKey, T[]>();
  for (const row of rows) {
    const motif = scentPhoto(row, row.parent_id ? all.get(row.parent_id) : null);
    if (motif) out.set(motif, [...(out.get(motif) ?? []), row]);
  }
  return out;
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
    const group = GROUP_OF.get(motif)!;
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

/** Leest een lijst sleutels uit een formulier; wat we niet kennen valt weg. */
export const readMotifs = (value: unknown): MotifKey[] =>
  [...new Set(String(value ?? '').split(','))].filter((key): key is MotifKey => GROUP_OF.has(key as MotifKey)).slice(0, 24);

/** "Rose, vanilla": een naam voor een idee dat alleen uit foto's bestaat. */
export const motifNames = (motifs: MotifKey[], nl: boolean) => capital(motifs.slice(0, 3).map((motif) => photoLabel(motif, nl)).join(', '));
