import type { Tier } from '@/lib/types/materials';
import type { MaterialInsert } from '@/lib/materials';
/** CAS-nummers hebben een controlecijfer. Dit vangt typefouten, het bevestigt niet welke stof erbij hoort. */
export function isValidCas(cas: string) {
  const m = /^(\d{2,7})-(\d{2})-(\d)$/.exec(cas); if (!m) return false;
  const digits = (m[1] + m[2]).split('').reverse();
  return digits.reduce((s, d, i) => s + (i + 1) * Number(d), 0) % 10 === Number(m[3]);
}
interface S {
  /** Engelse naam (de app is Engels eerst). */
  name: string;
  /** Nederlandse naam: voor het Nederlands zaaien en om oude namen vindbaar te houden. */
  nl: string;
  cas: string; inci?: string; family: string; pos?: Tier; strength?: number;
  odor: string; odorNl: string; solvent?: boolean;
  /** Staat op de EU-allergenenlijst (catalog.ts EU_ALLERGENS). */
  allergen?: boolean;
}
/**
 * Veelgebruikte grondstoffen. IFRA komt uit de ingebouwde IFRA 51-referentie (effectiveIfra), niet uit deze lijst.
 * Bewust zonder prijzen en houdbaarheid: die vul je zelf in. Positie en sterkte zijn grove startwaarden.
 */
export const STARTER: S[] = [
  { name: "Ethanol (perfumer's alcohol)", nl: 'Ethanol (parfumalcohol)', cas: '64-17-5', inci: 'ALCOHOL DENAT.', family: 'oplosmiddel', odor: 'carrier', odorNl: 'drager', solvent: true },
  { name: 'Dipropylene glycol (DPG)', nl: 'Dipropyleenglycol (DPG)', cas: '25265-71-8', inci: 'DIPROPYLENE GLYCOL', family: 'oplosmiddel', odor: 'odourless carrier', odorNl: 'geurloze drager', solvent: true },
  { name: 'Isopropyl myristate', nl: 'Isopropylmyristaat', cas: '110-27-0', inci: 'ISOPROPYL MYRISTATE', family: 'oplosmiddel', odor: 'odourless carrier', odorNl: 'geurloze drager', solvent: true },
  { name: 'Triethyl citrate', nl: 'Triethylcitraat', cas: '77-93-0', inci: 'TRIETHYL CITRATE', family: 'oplosmiddel', odor: 'odourless carrier and fixative', odorNl: 'geurloze drager en fixeerder', solvent: true },
  { name: 'Water', nl: 'Water', cas: '7732-18-5', inci: 'AQUA', family: 'oplosmiddel', odor: 'carrier', odorNl: 'drager', solvent: true },
  { name: 'Limonene', nl: 'Limoneen', cas: '138-86-3', inci: 'LIMONENE', family: 'citrus', pos: 'top', strength: 2, odor: 'citrus, orange peel', odorNl: 'citrus, sinaasappelschil', allergen: true },
  { name: 'Linalool', nl: 'Linalool', cas: '78-70-6', inci: 'LINALOOL', family: 'bloemig', pos: 'top', strength: 2, odor: 'floral, lavender, wood', odorNl: 'bloemig, lavendel, hout', allergen: true },
  { name: 'Linalyl acetate', nl: 'Linalylacetaat', cas: '115-95-7', inci: 'LINALYL ACETATE', family: 'bloemig', pos: 'top', strength: 2, odor: 'bergamot, lavender', odorNl: 'bergamot, lavendel', allergen: true },
  { name: 'Citral', nl: 'Citral', cas: '5392-40-5', inci: 'CITRAL', family: 'citrus', pos: 'top', strength: 3, odor: 'strong lemon', odorNl: 'sterke citroen', allergen: true },
  { name: 'Dihydromyrcenol', nl: 'Dihydromyrcenol', cas: '18479-58-8', family: 'fris', pos: 'top', strength: 2, odor: 'fresh, citrus, lime', odorNl: 'fris, citrus, limoen' },
  { name: 'cis-3-Hexenol', nl: 'cis-3-Hexenol', cas: '928-96-1', family: 'groen', pos: 'top', strength: 3, odor: 'green, freshly cut grass', odorNl: 'groen, versgemaaid gras' },
  { name: 'Benzyl acetate', nl: 'Benzylacetaat', cas: '140-11-4', family: 'bloemig', pos: 'top', strength: 2, odor: 'jasmine, fruity', odorNl: 'jasmijn, fruitig' },
  { name: 'Benzyl alcohol', nl: 'Benzylalcohol', cas: '100-51-6', inci: 'BENZYL ALCOHOL', family: 'bloemig', pos: 'top', strength: 1, odor: 'faintly floral', odorNl: 'zwak bloemig', allergen: true },
  { name: 'Calone', nl: 'Calone', cas: '28940-11-6', family: 'marien', pos: 'top', strength: 4, odor: 'sea breeze, watermelon', odorNl: 'zeewind, watermeloen' },
  { name: 'Citronellol', nl: 'Citronellol', cas: '106-22-9', inci: 'CITRONELLOL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'rose, citrus', odorNl: 'roos, citrus', allergen: true },
  { name: 'Geraniol', nl: 'Geraniol', cas: '106-24-1', inci: 'GERANIOL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'rose, geranium', odorNl: 'roos, geranium', allergen: true },
  { name: 'Hydroxycitronellal', nl: 'Hydroxycitronellal', cas: '107-75-5', inci: 'HYDROXYCITRONELLAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'lily of the valley', odorNl: 'lelietje-van-dalen', allergen: true },
  { name: 'Phenylethyl alcohol', nl: 'Fenylethylalcohol', cas: '60-12-8', family: 'bloemig', pos: 'heart', strength: 1, odor: 'rose, honey', odorNl: 'roos, honing' },
  { name: 'Hedione (methyl dihydrojasmonate)', nl: 'Hedione (methyldihydrojasmonaat)', cas: '24851-98-7', family: 'bloemig', pos: 'heart', strength: 1, odor: 'transparent jasmine', odorNl: 'transparante jasmijn' },
  { name: 'Hexyl cinnamal', nl: 'Hexylcinnamal', cas: '101-86-0', inci: 'HEXYL CINNAMAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'jasmine, chamomile', odorNl: 'jasmijn, kamille', allergen: true },
  { name: 'Amyl cinnamal', nl: 'Amylcinnamal', cas: '122-40-7', inci: 'AMYL CINNAMAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'jasmine', odorNl: 'jasmijn', allergen: true },
  { name: 'alpha-Isomethyl ionone', nl: 'alfa-Isomethylionon', cas: '127-51-5', inci: 'ALPHA-ISOMETHYL IONONE', family: 'poederig', pos: 'heart', strength: 2, odor: 'violet, powdery', odorNl: 'viooltje, poederig', allergen: true },
  { name: 'Eugenol', nl: 'Eugenol', cas: '97-53-0', inci: 'EUGENOL', family: 'kruidig', pos: 'heart', strength: 3, odor: 'clove', odorNl: 'kruidnagel', allergen: true },
  { name: 'Isoeugenol', nl: 'Isoeugenol', cas: '97-54-1', inci: 'ISOEUGENOL', family: 'kruidig', pos: 'heart', strength: 3, odor: 'clove, carnation', odorNl: 'kruidnagel, anjer', allergen: true },
  { name: 'Cinnamyl alcohol', nl: 'Kaneelalcohol', cas: '104-54-1', inci: 'CINNAMYL ALCOHOL', family: 'balsamico', pos: 'heart', strength: 2, odor: 'balsamic, hyacinth', odorNl: 'balsamico, hyacint', allergen: true },
  { name: 'Farnesol', nl: 'Farnesol', cas: '4602-84-0', inci: 'FARNESOL', family: 'bloemig', pos: 'heart', strength: 1, odor: 'linden, lily', odorNl: 'linde, lelie', allergen: true },
  { name: 'Methyl anthranilate', nl: 'Methylanthranilaat', cas: '134-20-3', family: 'bloemig', pos: 'heart', strength: 3, odor: 'orange blossom, grape', odorNl: 'oranjebloesem, druif' },
  { name: 'gamma-Undecalactone', nl: 'gamma-Undecalacton', cas: '104-67-6', family: 'fruitig', pos: 'heart', strength: 2, odor: 'peach, creamy', odorNl: 'perzik, romig' },
  { name: 'Amyl salicylate', nl: 'Amylsalicylaat', cas: '2050-08-0', inci: 'AMYL SALICYLATE', family: 'bloemig', pos: 'heart', strength: 2, odor: 'orchid, clover', odorNl: 'orchidee, klaver', allergen: true },
  { name: 'Hexyl salicylate', nl: 'Hexylsalicylaat', cas: '6259-76-3', family: 'bloemig', pos: 'base', strength: 2, odor: 'floral, green', odorNl: 'bloemig, groen' },
  { name: 'Benzyl salicylate', nl: 'Benzylsalicylaat', cas: '118-58-1', inci: 'BENZYL SALICYLATE', family: 'bloemig', pos: 'base', strength: 1, odor: 'soft floral', odorNl: 'zacht bloemig', allergen: true },
  { name: 'Benzyl benzoate', nl: 'Benzylbenzoaat', cas: '120-51-4', inci: 'BENZYL BENZOATE', family: 'balsamico', pos: 'base', strength: 1, odor: 'soft balsamic', odorNl: 'zacht balsamico', allergen: true },
  { name: 'Coumarin', nl: 'Coumarine', cas: '91-64-5', inci: 'COUMARIN', family: 'zoet', pos: 'base', strength: 3, odor: 'hay, tonka', odorNl: 'hooi, tonka', allergen: true },
  { name: 'Vanillin', nl: 'Vanilline', cas: '121-33-5', inci: 'VANILLIN', family: 'zoet', pos: 'base', strength: 3, odor: 'vanilla', odorNl: 'vanille', allergen: true },
  { name: 'Ethyl vanillin', nl: 'Ethylvanilline', cas: '121-32-4', family: 'zoet', pos: 'base', strength: 4, odor: 'strong vanilla', odorNl: 'sterke vanille' },
  { name: 'Maltol', nl: 'Maltol', cas: '118-71-8', family: 'zoet', pos: 'base', strength: 3, odor: 'caramel, candyfloss', odorNl: 'karamel, suikerspin' },
  { name: 'Ethyl maltol', nl: 'Ethylmaltol', cas: '4940-11-8', family: 'zoet', pos: 'base', strength: 4, odor: 'candyfloss, fruity', odorNl: 'suikerspin, fruitig' },
  { name: 'Iso E Super (OTNE)', nl: 'Iso E Super (OTNE)', cas: '54464-57-2', inci: 'TETRAMETHYL ACETYLOCTAHYDRONAPHTHALENES', family: 'houtig', pos: 'base', strength: 2, odor: 'cedarwood, velvety', odorNl: 'cederhout, fluweelzacht', allergen: true },
  { name: 'Cashmeran', nl: 'Cashmeran', cas: '33704-61-9', family: 'houtig', pos: 'base', strength: 3, odor: 'spicy wood, musk', odorNl: 'kruidig hout, muskus' },
  { name: 'Cedrol', nl: 'Cedrol', cas: '77-53-2', family: 'houtig', pos: 'base', strength: 2, odor: 'dry cedarwood', odorNl: 'droog cederhout' },
  { name: 'Vetiveryl acetate', nl: 'Vetiverylacetaat', cas: '117-98-6', family: 'houtig', pos: 'base', strength: 2, odor: 'vetiver, dry wood', odorNl: 'vetiver, droog hout' },
  { name: 'Ambroxan', nl: 'Ambroxan', cas: '6790-58-5', family: 'amber', pos: 'base', strength: 3, odor: 'amber, skin-like', odorNl: 'amber, huidachtig' },
  { name: 'Ethylene brassylate', nl: 'Ethyleenbrassylaat', cas: '105-95-3', family: 'muskus', pos: 'base', strength: 2, odor: 'sweet, powdery musk', odorNl: 'zoete, poederige muskus' },
  { name: 'Bergamot oil', nl: 'Bergamotolie', cas: '8007-75-8', family: 'citrus', pos: 'top', strength: 3, odor: 'bergamot', odorNl: 'bergamot' },
  { name: 'Lemon oil', nl: 'Citroenolie', cas: '8008-56-8', family: 'citrus', pos: 'top', strength: 3, odor: 'lemon', odorNl: 'citroen' },
  { name: 'Sweet orange oil', nl: 'Zoete sinaasappelolie', cas: '8008-57-9', family: 'citrus', pos: 'top', strength: 3, odor: 'orange', odorNl: 'sinaasappel' },
  { name: 'Lavender oil', nl: 'Lavendelolie', cas: '8000-28-0', family: 'aromatisch', pos: 'heart', strength: 3, odor: 'lavender', odorNl: 'lavendel' },
  { name: 'Geranium oil', nl: 'Geraniumolie', cas: '8000-46-2', family: 'bloemig', pos: 'heart', strength: 3, odor: 'geranium, rose, green', odorNl: 'geranium, roos, groen' },
  { name: 'Ylang-ylang oil', nl: 'Ylang-ylangolie', cas: '8006-81-3', family: 'bloemig', pos: 'heart', strength: 3, odor: 'creamy, sweet flower', odorNl: 'romige, zoete bloem' },
  { name: 'Jasmine absolute', nl: 'Jasmijnabsolue', cas: '8022-96-6', family: 'bloemig', pos: 'heart', strength: 4, odor: 'rich jasmine', odorNl: 'rijke jasmijn' },
  { name: 'Cedarwood oil (Virginia)', nl: 'Cederhoutolie (Virginia)', cas: '8000-27-9', family: 'houtig', pos: 'base', strength: 2, odor: 'pencil, cedarwood', odorNl: 'potlood, cederhout' },
  { name: 'Vetiver oil', nl: 'Vetiverolie', cas: '8016-96-4', family: 'houtig', pos: 'base', strength: 3, odor: 'earthy, smoky wood', odorNl: 'aards, rokerig hout' },
  { name: 'Patchouli oil', nl: 'Patchouliolie', cas: '8014-09-3', family: 'houtig', pos: 'base', strength: 4, odor: 'earthy, dark wood', odorNl: 'aards, donker hout' },
];
/** Natuurlijke grondstoffen (NCS, CAS 8xxx/9xxx): hun samenstelling komt uit de IFRA-annex of de SDS, niet uit deze lijst. */
const isNatural = (s: S) => /^(?:8\d{3}|9\d{3,4})-/.test(s.cas);
/**
 * Een enkelvoudig allergeen is zelf het allergeen (100% is een bewust voorzichtige schatting van de zuiverheid).
 * Een enkelvoudige stof die geen allergeen is krijgt [] (bekend: geen); een natuurlijke olie null (onbekend, de annex vult aan).
 */
export function starterRows(locale: 'en' | 'nl' = 'en'): MaterialInsert[] {
  return STARTER.map((s) => ({
    name: locale === 'nl' ? s.nl : s.name, inci: s.inci ?? null, cas: s.cas, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: !!s.solvent, price: null, pack_g: null, density: null,
    odor_desc: locale === 'nl' ? s.odorNl : s.odor, family: s.family,
    note_position: s.pos ?? null, tenacity_hours: null, strength: s.strength ?? null, ifra: null,
    /* v8 ignore next -- data: every starter allergen has an INCI name today */
    allergens: s.allergen ? [{ cas: s.cas, name: s.inci ?? s.name, pct: 100 }] : isNatural(s) ? null : [],
  }));
}
/** Voorbeeldformule om de editor te leren kennen: gram per CAS-nummer, aangevuld met ethanol tot 100 g. Geen advies en geen veilig recept. */
export const EXAMPLE: { cas: string; grams: number }[] = [
  { cas: '78-70-6', grams: 1.0 }, { cas: '18479-58-8', grams: 0.8 }, { cas: '138-86-3', grams: 0.5 }, { cas: '24851-98-7', grams: 3.5 }, { cas: '60-12-8', grams: 0.5 },
  { cas: '54464-57-2', grams: 3.0 }, { cas: '6790-58-5', grams: 0.4 }, { cas: '33704-61-9', grams: 0.3 }, { cas: '91-64-5', grams: 0.2 },
];
export const EXAMPLE_SOLVENT = '64-17-5';
