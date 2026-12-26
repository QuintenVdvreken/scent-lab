import { photoLabel, scentPhoto, type MotifKey, type PhotoSubject } from '@/lib/materials/photos';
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
/** Elke foto zit in precies één groep. */
export const groupOf = (motif: MotifKey) => GROUP_OF.get(motif)!;

export const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Een geur zoals hij in een geurpiramide past: een naam, een laag en een familie. */
export interface ScentPick {
  name: string;
  position: Tier;
  family: string;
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

/** Leest een lijst sleutels uit een formulier; wat we niet kennen valt weg. */
export const readMotifs = (value: unknown): MotifKey[] =>
  [...new Set(String(value ?? '').split(','))].filter((key): key is MotifKey => GROUP_OF.has(key as MotifKey)).slice(0, 24);

/** "Rose, vanilla": een naam voor een idee dat alleen uit foto's bestaat. */
export const motifNames = (motifs: MotifKey[], nl: boolean) => capital(motifs.slice(0, 3).map((motif) => photoLabel(motif, nl)).join(', '));
