import type { Tier } from '@/lib/types/materials';
import type { MaterialInsert } from '@/lib/materials';
/** CAS-nummers hebben een controlecijfer. Dit vangt typefouten, het bevestigt niet welke stof erbij hoort. */
export function isValidCas(cas: string) {
  const m = /^(\d{2,7})-(\d{2})-(\d)$/.exec(cas); if (!m) return false;
  const digits = (m[1] + m[2]).split('').reverse();
  return digits.reduce((s, d, i) => s + (i + 1) * Number(d), 0) % 10 === Number(m[3]);
}
interface S { name: string; cas: string; inci?: string; family: string; pos?: Tier; strength?: number; odor: string; solvent?: boolean; allergen?: boolean }
/** Veelgebruikte grondstoffen. Bewust zonder IFRA-limieten, prijzen en houdbaarheid: die vul je zelf in. Positie en sterkte zijn grove startwaarden. */
export const STARTER: S[] = [
  { name: 'Ethanol (parfumalcohol)', cas: '64-17-5', family: 'oplosmiddel', odor: 'drager', solvent: true },
  { name: 'Dipropyleenglycol (DPG)', cas: '25265-71-8', family: 'oplosmiddel', odor: 'geurloze drager', solvent: true },
  { name: 'Isopropylmyristaat', cas: '110-27-0', family: 'oplosmiddel', odor: 'geurloze drager', solvent: true },
  { name: 'Triethylcitraat', cas: '77-93-0', family: 'oplosmiddel', odor: 'geurloze drager en fixeerder', solvent: true },
  { name: 'Water', cas: '7732-18-5', family: 'oplosmiddel', odor: 'drager', solvent: true },
  { name: 'Limoneen', cas: '138-86-3', inci: 'LIMONENE', family: 'citrus', pos: 'top', strength: 2, odor: 'citrus, sinaasappelschil', allergen: true },
  { name: 'Linalool', cas: '78-70-6', inci: 'LINALOOL', family: 'bloemig', pos: 'top', strength: 2, odor: 'bloemig, lavendel, hout', allergen: true },
  { name: 'Linalylacetaat', cas: '115-95-7', family: 'bloemig', pos: 'top', strength: 2, odor: 'bergamot, lavendel' },
  { name: 'Citral', cas: '5392-40-5', inci: 'CITRAL', family: 'citrus', pos: 'top', strength: 3, odor: 'sterke citroen', allergen: true },
  { name: 'Dihydromyrcenol', cas: '18479-58-8', family: 'fris', pos: 'top', strength: 2, odor: 'fris, citrus, limoen' },
  { name: 'cis-3-Hexenol', cas: '928-96-1', family: 'groen', pos: 'top', strength: 3, odor: 'groen, versgemaaid gras' },
  { name: 'Benzylacetaat', cas: '140-11-4', family: 'bloemig', pos: 'top', strength: 2, odor: 'jasmijn, fruitig' },
  { name: 'Benzylalcohol', cas: '100-51-6', inci: 'BENZYL ALCOHOL', family: 'bloemig', pos: 'top', strength: 1, odor: 'zwak bloemig', allergen: true },
  { name: 'Calone', cas: '28940-11-6', family: 'marien', pos: 'top', strength: 4, odor: 'zeewind, watermeloen' },
  { name: 'Citronellol', cas: '106-22-9', inci: 'CITRONELLOL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'roos, citrus', allergen: true },
  { name: 'Geraniol', cas: '106-24-1', inci: 'GERANIOL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'roos, geranium', allergen: true },
  { name: 'Hydroxycitronellal', cas: '107-75-5', inci: 'HYDROXYCITRONELLAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'lelietje-van-dalen', allergen: true },
  { name: 'Fenylethylalcohol', cas: '60-12-8', family: 'bloemig', pos: 'heart', strength: 1, odor: 'roos, honing' },
  { name: 'Hedione (methyldihydrojasmonaat)', cas: '24851-98-7', family: 'bloemig', pos: 'heart', strength: 1, odor: 'transparante jasmijn' },
  { name: 'Hexylcinnamal', cas: '101-86-0', inci: 'HEXYL CINNAMAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'jasmijn, kamille', allergen: true },
  { name: 'Amylcinnamal', cas: '122-40-7', inci: 'AMYL CINNAMAL', family: 'bloemig', pos: 'heart', strength: 2, odor: 'jasmijn', allergen: true },
  { name: 'alfa-Isomethylionon', cas: '127-51-5', inci: 'ALPHA-ISOMETHYL IONONE', family: 'poederig', pos: 'heart', strength: 2, odor: 'viooltje, poederig', allergen: true },
  { name: 'Eugenol', cas: '97-53-0', inci: 'EUGENOL', family: 'kruidig', pos: 'heart', strength: 3, odor: 'kruidnagel', allergen: true },
  { name: 'Isoeugenol', cas: '97-54-1', inci: 'ISOEUGENOL', family: 'kruidig', pos: 'heart', strength: 3, odor: 'kruidnagel, anjer', allergen: true },
  { name: 'Kaneelalcohol', cas: '104-54-1', inci: 'CINNAMYL ALCOHOL', family: 'balsamico', pos: 'heart', strength: 2, odor: 'balsamico, hyacint', allergen: true },
  { name: 'Farnesol', cas: '4602-84-0', inci: 'FARNESOL', family: 'bloemig', pos: 'heart', strength: 1, odor: 'linde, lelie', allergen: true },
  { name: 'Methylanthranilaat', cas: '134-20-3', family: 'bloemig', pos: 'heart', strength: 3, odor: 'oranjebloesem, druif' },
  { name: 'gamma-Undecalacton', cas: '104-67-6', family: 'fruitig', pos: 'heart', strength: 2, odor: 'perzik, romig' },
  { name: 'Amylsalicylaat', cas: '2050-08-0', family: 'bloemig', pos: 'heart', strength: 2, odor: 'orchidee, klaver' },
  { name: 'Hexylsalicylaat', cas: '6259-76-3', family: 'bloemig', pos: 'base', strength: 2, odor: 'bloemig, groen' },
  { name: 'Benzylsalicylaat', cas: '118-58-1', inci: 'BENZYL SALICYLATE', family: 'bloemig', pos: 'base', strength: 1, odor: 'zacht bloemig', allergen: true },
  { name: 'Benzylbenzoaat', cas: '120-51-4', inci: 'BENZYL BENZOATE', family: 'balsamico', pos: 'base', strength: 1, odor: 'zacht balsamico', allergen: true },
  { name: 'Coumarine', cas: '91-64-5', inci: 'COUMARIN', family: 'zoet', pos: 'base', strength: 3, odor: 'hooi, tonka', allergen: true },
  { name: 'Vanilline', cas: '121-33-5', family: 'zoet', pos: 'base', strength: 3, odor: 'vanille' },
  { name: 'Ethylvanilline', cas: '121-32-4', family: 'zoet', pos: 'base', strength: 4, odor: 'sterke vanille' },
  { name: 'Maltol', cas: '118-71-8', family: 'zoet', pos: 'base', strength: 3, odor: 'karamel, suikerspin' },
  { name: 'Ethylmaltol', cas: '4940-11-8', family: 'zoet', pos: 'base', strength: 4, odor: 'suikerspin, fruitig' },
  { name: 'Iso E Super (OTNE)', cas: '54464-57-2', family: 'houtig', pos: 'base', strength: 2, odor: 'cederhout, fluweelzacht' },
  { name: 'Cashmeran', cas: '33704-61-9', family: 'houtig', pos: 'base', strength: 3, odor: 'kruidig hout, muskus' },
  { name: 'Cedrol', cas: '77-53-2', family: 'houtig', pos: 'base', strength: 2, odor: 'droog cederhout' },
  { name: 'Vetiverylacetaat', cas: '117-98-6', family: 'houtig', pos: 'base', strength: 2, odor: 'vetiver, droog hout' },
  { name: 'Ambroxan', cas: '6790-58-5', family: 'amber', pos: 'base', strength: 3, odor: 'amber, huidachtig' },
  { name: 'Ethyleenbrassylaat', cas: '105-95-3', family: 'muskus', pos: 'base', strength: 2, odor: 'zoete, poederige muskus' },
  { name: 'Bergamotolie', cas: '8007-75-8', family: 'citrus', pos: 'top', strength: 3, odor: 'bergamot' },
  { name: 'Citroenolie', cas: '8008-56-8', family: 'citrus', pos: 'top', strength: 3, odor: 'citroen' },
  { name: 'Zoete sinaasappelolie', cas: '8008-57-9', family: 'citrus', pos: 'top', strength: 3, odor: 'sinaasappel' },
  { name: 'Lavendelolie', cas: '8000-28-0', family: 'aromatisch', pos: 'heart', strength: 3, odor: 'lavendel' },
  { name: 'Geraniumolie', cas: '8000-46-2', family: 'bloemig', pos: 'heart', strength: 3, odor: 'geranium, roos, groen' },
  { name: 'Ylang-ylangolie', cas: '8006-81-3', family: 'bloemig', pos: 'heart', strength: 3, odor: 'romige, zoete bloem' },
  { name: 'Jasmijnabsolue', cas: '8022-96-6', family: 'bloemig', pos: 'heart', strength: 4, odor: 'rijke jasmijn' },
  { name: 'Cederhoutolie (Virginia)', cas: '8000-27-9', family: 'houtig', pos: 'base', strength: 2, odor: 'potlood, cederhout' },
  { name: 'Vetiverolie', cas: '8016-96-4', family: 'houtig', pos: 'base', strength: 3, odor: 'aards, rokerig hout' },
  { name: 'Patchouliolie', cas: '8014-09-3', family: 'houtig', pos: 'base', strength: 4, odor: 'aards, donker hout' },
];
/** Een enkelvoudige allergeen is zelf het allergeen. 100% is een bewust voorzichtige schatting van de zuiverheid. */
export function starterRows(): MaterialInsert[] {
  return STARTER.map((s) => ({
    name: s.name, inci: s.inci ?? null, cas: s.cas, supplier_name: null, dilution_pct: 100, solvent: null, is_solvent: !!s.solvent, price: null, pack_g: null, density: null, odor_desc: s.odor, family: s.family,
    note_position: s.pos ?? null, tenacity_hours: null, strength: s.strength ?? null, ifra: null, allergens: s.allergen ? [{ cas: s.cas, name: s.inci ?? s.name, pct: 100 }] : null,
  }));
}
/** Voorbeeldformule om de editor te leren kennen: gram per CAS-nummer, aangevuld met ethanol tot 100 g. Geen advies en geen veilig recept. */
export const EXAMPLE: { cas: string; grams: number }[] = [
  { cas: '78-70-6', grams: 1.0 }, { cas: '18479-58-8', grams: 0.8 }, { cas: '138-86-3', grams: 0.5 }, { cas: '24851-98-7', grams: 3.5 }, { cas: '60-12-8', grams: 0.5 },
  { cas: '54464-57-2', grams: 3.0 }, { cas: '6790-58-5', grams: 0.4 }, { cas: '33704-61-9', grams: 0.3 }, { cas: '91-64-5', grams: 0.2 },
];
export const EXAMPLE_SOLVENT = '64-17-5';
