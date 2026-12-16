import type { Locale } from '@/lib/utils/i18n/dict';

/**
 * Eén lijst voor de hele app. De sleutel is wat we opslaan (lowercase), het label wat je ziet.
 * De volgorde loopt van bovennoten (fris, citrus) naar de basis (houtig, amber), zoals een geurpiramide leest.
 * Zo kiest de maker overal uit dezelfde families: in een nieuw idee, bij een grondstof en in de filters.
 */
export interface ScentFamily { key: string; nl: string; en: string }

export const SCENT_FAMILIES: ScentFamily[] = [
  { key: 'citrus', nl: 'Citrus', en: 'Citrus' },
  { key: 'fris', nl: 'Fris', en: 'Fresh' },
  { key: 'groen', nl: 'Groen', en: 'Green' },
  { key: 'aromatisch', nl: 'Aromatisch', en: 'Aromatic' },
  { key: 'marien', nl: 'Marien', en: 'Marine' },
  { key: 'fruitig', nl: 'Fruitig', en: 'Fruity' },
  { key: 'bloemig', nl: 'Bloemig', en: 'Floral' },
  { key: 'kruidig', nl: 'Kruidig', en: 'Spicy' },
  { key: 'zoet', nl: 'Zoet', en: 'Sweet' },
  { key: 'balsamico', nl: 'Balsamico', en: 'Balsamic' },
  { key: 'houtig', nl: 'Houtig', en: 'Woody' },
  { key: 'amber', nl: 'Amber', en: 'Amber' },
  { key: 'muskus', nl: 'Muskus', en: 'Musk' },
  { key: 'poederig', nl: 'Poederig', en: 'Powdery' },
  { key: 'leer', nl: 'Leer', en: 'Leather' },
];

/* Geen geurfamilie, wel een waarde die de startset gebruikt: zo staat er in het Engels geen Nederlands woord. */
const NON_SCENT: ScentFamily[] = [{ key: 'oplosmiddel', nl: 'Oplosmiddel', en: 'Solvent' }];

const norm = (v: string) => v.trim().toLowerCase();

/** Zoekt de familie bij een opgeslagen waarde. Oude vrije invoer ("Bloemig", "floral") valt ook goed. */
function match(value: string | null | undefined) {
  if (!value) return undefined;
  const v = norm(value);
  return [...SCENT_FAMILIES, ...NON_SCENT].find((f) => f.key === v || norm(f.nl) === v || norm(f.en) === v);
}

/** De stabiele sleutel waarop we filteren en vergelijken. Onbekende eigen invoer blijft lowercase bewaard. */
export function scentKey(value: string | null | undefined): string {
  if (!value) return '';
  return match(value)?.key ?? norm(value);
}

/** Wat je leest: de vertaalde familienaam, of je eigen invoer als het geen bekende familie is. */
export function scentLabel(value: string | null | undefined, locale: Locale): string {
  if (!value) return '';
  const hit = match(value);
  return hit ? (locale === 'nl' ? hit.nl : hit.en) : value.trim();
}

/** Alle families in leesbare volgorde, klaar om als chips of filter te tonen. */
export function scentChoices(locale: Locale): { key: string; label: string }[] {
  return SCENT_FAMILIES.map((f) => ({ key: f.key, label: locale === 'nl' ? f.nl : f.en }));
}
