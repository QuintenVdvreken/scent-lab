import type { Tier } from '@/lib/types/materials';
import { STARTER } from '@/lib/materials/starter';

/** Klassieke lijst van 26 geurallergenen. */
export const STARTER_ALLERGENS: [string, string][] = [
  ['Amyl cinnamal', '122-40-7'], ['Amylcinnamyl alcohol', '101-85-9'], ['Anise alcohol', '105-13-5'], ['Benzyl alcohol', '100-51-6'], ['Benzyl benzoate', '120-51-4'], ['Benzyl cinnamate', '103-41-3'],
  ['Benzyl salicylate', '118-58-1'], ['Butylphenyl methylpropional', '80-54-6'], ['Cinnamal', '104-55-2'], ['Cinnamyl alcohol', '104-54-1'], ['Citral', '5392-40-5'], ['Citronellol', '106-22-9'],
  ['Coumarin', '91-64-5'], ['Eugenol', '97-53-0'], ['Evernia furfuracea extract', '90028-67-4'], ['Evernia prunastri extract', '90028-68-5'], ['Farnesol', '4602-84-0'], ['Geraniol', '106-24-1'],
  ['Hexyl cinnamal', '101-86-0'], ['Hydroxycitronellal', '107-75-5'], ['Hydroxyisohexyl 3-cyclohexene carboxaldehyde', '31906-04-4'], ['Isoeugenol', '97-54-1'], ['Limonene', '138-86-3'],
  ['Linalool', '78-70-6'], ['Methyl 2-octynoate', '111-12-6'], ['Alpha-isomethyl ionone', '127-51-5'],
];

export interface CatalogEntry {
  name: string;
  cas: string;
  inci?: string;
  family: string;
  pos?: Tier;
  strength?: number;
  tenacity?: number;
  density?: number;
  odor: string;
  solvent?: boolean;
  allergen?: boolean;
  aliases?: string[];
}

/** Uitgebreide Europese allergenenlijst (klassieke 26 + belangrijke uitbreiding Verordening EU 2023/1545). */
export const EU_ALLERGENS: [string, string][] = [
  ...STARTER_ALLERGENS,
  ['Acetyl cedrene', '32388-55-9'],
  ['Amyl salicylate', '2050-08-0'],
  ['Anethole', '104-46-1'],
  ['Benzaldehyde', '100-52-7'],
  ['Beta-caryophyllene', '87-44-5'],
  ['Camphor', '76-22-2'],
  ['Carvone', '99-49-0'],
  ['Citrus aurantium bergamia peel oil', '8007-75-8'],
  ['Citrus limon peel oil', '8008-56-8'],
  ['Citrus sinensis peel oil', '8008-57-9'],
  ['Dimethyl phenethyl acetate', '151-05-3'],
  ['Eugenia caryophyllus oil', '8000-34-8'],
  ['Hexadecanolactone', '109-29-5'],
  ['Hexamethylindanopyran (Galaxolide)', '1222-05-5'],
  ['Isoeugenol', '5932-68-3'],
  ['Jasmine oil/extract', '8022-96-6'],
  ['Juniperus virginiana oil', '8000-27-9'],
  ['Lavandula oil/extract', '8000-28-0'],
  ['Limonene (d-Limonene)', '5989-27-5'],
  ['Limonene (l-Limonene)', '5989-54-8'],
  ['Linalyl acetate', '115-95-7'],
  ['Menthol', '89-78-1'],
  ['Methyl salicylate', '119-36-8'],
  ['Pelargonium graveolens flower oil', '8000-46-2'],
  ['Pinene (alpha)', '80-56-8'],
  ['Pinene (beta)', '127-91-3'],
  ['Pogostemon cablin oil', '8014-09-3'],
  ['Rose ketones (Damascenone)', '23696-85-7'],
  ['Santalol', '11031-45-1'],
  ['Santalol (alpha)', '115-71-9'],
  ['Santalol (beta)', '77-42-9'],
  ['Terpineol', '98-55-5'],
  ['Terpinolene', '586-62-9'],
  ['Tetramethyl acetyloctahydronaphthalenes (Iso E Super)', '54464-57-2'],
  ['Trimethylbenzenepropanol (Majantol)', '103694-68-4'],
  ['Vanillin', '121-33-5'],
  ['Cananga odorata oil/extract', '8006-81-3'],
];

export type AllergenRefRow = {
  cas: string;
  inci: string;
  threshold_leave_on: number;
  threshold_rinse_off: number;
};

export const DEFAULT_ALLERGEN_REF_ROWS: AllergenRefRow[] = EU_ALLERGENS.map(([inci, cas]) => ({
  inci,
  cas,
  threshold_leave_on: 0.001,
  threshold_rinse_off: 0.01,
}));

/**
 * Eigen referentierijen (bv. een geïmporteerde allergenenlijst) liggen óver de standaardlijst, per CAS.
 * Ze vervangen die lijst nooit: één eigen rij mag de ~80 standaardallergenen niet laten verdwijnen.
 */
export function withDefaultAllergenRefs<T extends { cas: string | null }>(rows: T[] | null | undefined): (T | AllergenRefRow)[] {
  const own = (rows ?? []).filter((r) => (r.cas ?? '').trim());
  if (!own.length) return DEFAULT_ALLERGEN_REF_ROWS;
  const ownCas = new Set(own.map((r) => r.cas!.trim())); // own rows all have a CAS
  return [...DEFAULT_ALLERGEN_REF_ROWS.filter((d) => !ownCas.has(d.cas)), ...own];
}

/** Curated parfum-databank met veelgebruikte aromachemicaliën, harsen en etherische oliën. */
export const EXTRA_CATALOG: CatalogEntry[] = [
  { name: 'Galaxolide (HHCB)', cas: '1222-05-5', inci: 'HEXAMETHYLINDANOPYRAN', family: 'muskus', pos: 'base', strength: 2, tenacity: 400, density: 1.0, odor: 'schone witte muskus, bloemig, zacht', allergen: true, aliases: ['galaxolide', 'hhcb'] },
  { name: 'Habanolide', cas: '111879-80-2', family: 'muskus', pos: 'base', strength: 2, tenacity: 350, density: 0.945, odor: 'zilverachtige muskus, metaalachtig, peer' },
  { name: 'Exaltolide', cas: '106-02-5', family: 'muskus', pos: 'base', strength: 2, tenacity: 320, density: 0.94, odor: 'fijne poederige muskus, warm, huidachtig' },
  { name: 'Ambrettolide', cas: '28645-51-4', family: 'muskus', pos: 'base', strength: 3, tenacity: 340, density: 0.955, odor: 'plantaardige muskus, fruitig, peer' },
  { name: 'Muscenone', cas: '82356-51-2', family: 'muskus', pos: 'base', strength: 3, tenacity: 300, density: 0.92, odor: 'dierlijke en schone muskus, poederig' },
  { name: 'Vertofix Coeur (Acetylcedreen)', cas: '32388-55-9', inci: 'ACETYL CEDRENE', family: 'houtig', pos: 'base', strength: 2, tenacity: 240, density: 1.005, odor: 'warm cederhout, amber, leerachtig', allergen: true, aliases: ['vertofix'] },
  { name: 'Javanol', cas: '198404-98-7', family: 'houtig', pos: 'base', strength: 4, tenacity: 400, density: 0.918, odor: 'romig sandelhout, transparant, grapefruit' },
  { name: 'Ebanol', cas: '67801-20-1', family: 'houtig', pos: 'base', strength: 3, tenacity: 320, density: 0.922, odor: 'rijk sandelhout, muskus' },
  { name: 'Sandalore', cas: '65113-99-7', family: 'houtig', pos: 'base', strength: 2, tenacity: 280, density: 0.896, odor: 'zacht sandelhout, warm, melkachtig' },
  { name: 'Bacdanol', cas: '28219-61-6', family: 'houtig', pos: 'base', strength: 3, tenacity: 260, density: 0.914, odor: 'helder sandelhout, bloemig hout' },
  { name: 'Norlimbanol', cas: '70788-30-6', family: 'houtig', pos: 'base', strength: 4, tenacity: 380, density: 0.916, odor: 'droog houtig, ambergris, zeer krachtig' },
  { name: 'Ambrocenide', cas: '211299-54-6', family: 'amber', pos: 'base', strength: 4, tenacity: 400, density: 0.99, odor: 'krachtig droog amberhout, wierook' },
  { name: 'Cetalox', cas: '3738-00-9', family: 'amber', pos: 'base', strength: 3, tenacity: 360, density: 0.96, odor: 'ambergris, mineraal, cederhout' },
  { name: 'Kephalis', cas: '36306-87-3', family: 'houtig', pos: 'base', strength: 2, tenacity: 220, density: 0.955, odor: 'warm houtig, tabak, amber' },
  { name: 'gamma-Nonalacton (Aldehyde C-18)', cas: '104-61-0', family: 'zoet', pos: 'base', strength: 3, tenacity: 160, density: 0.967, odor: 'kokosnoot, romig, perzik', aliases: ['aldehyde c18', 'c-18'] },
  { name: 'delta-Decalacton', cas: '705-86-2', family: 'fruitig', pos: 'base', strength: 2, tenacity: 140, density: 0.954, odor: 'romig, melk, zoete perzik' },
  { name: 'Heliotropine (Piperonal)', cas: '120-57-0', family: 'poederig', pos: 'base', strength: 3, tenacity: 120, density: 1.33, odor: 'poederig, heliotroop, amandel, vanille', aliases: ['piperonal'] },
  { name: 'p-Anijsaldehyde', cas: '123-11-5', family: 'poederig', pos: 'heart', strength: 3, tenacity: 80, density: 1.12, odor: 'zoet bloemig, meidoorn, anijs' },
  { name: 'Benzaldehyde', cas: '100-52-7', inci: 'BENZALDEHYDE', family: 'fruitig', pos: 'top', strength: 3, tenacity: 8, density: 1.044, odor: 'bittere amandel, kers', allergen: true },
  { name: 'Kaneelaldehyde (Cinnamal)', cas: '104-55-2', inci: 'CINNAMAL', family: 'kruidig', pos: 'heart', strength: 4, tenacity: 64, density: 1.05, odor: 'warme kaneel, kruidig', allergen: true, aliases: ['cinnamal'] },
  { name: 'beta-Ionon', cas: '14901-07-6', family: 'poederig', pos: 'heart', strength: 3, tenacity: 96, density: 0.945, odor: 'viooltje, framboos, warm hout' },
  { name: 'alfa-Ionon', cas: '127-41-3', family: 'poederig', pos: 'heart', strength: 3, tenacity: 88, density: 0.931, odor: 'viooltje, iris, zoet poederig' },
  { name: 'beta-Damascenon', cas: '23696-85-7', inci: 'ROSE KETONES', family: 'bloemig', pos: 'heart', strength: 4, tenacity: 140, density: 0.942, odor: 'diepe roos, pruim, gedroogd fruit', allergen: true, aliases: ['damascenone'] },
  { name: 'beta-Damascon', cas: '23726-92-3', family: 'bloemig', pos: 'heart', strength: 4, tenacity: 110, density: 0.934, odor: 'roos, appel, zwart fruit' },
  { name: 'cis-Jasmon', cas: '488-10-8', family: 'bloemig', pos: 'heart', strength: 3, tenacity: 72, density: 0.943, odor: 'warme jasmijn, kruidig' },
  { name: 'Indol', cas: '120-72-9', family: 'bloemig', pos: 'base', strength: 4, tenacity: 120, density: 1.07, odor: 'witte bloemen, jasmijn, dierlijk' },
  { name: 'Helional', cas: '1205-17-0', family: 'marien', pos: 'heart', strength: 3, tenacity: 96, density: 1.16, odor: 'ozon, watermeloen, hooi, cyclaam' },
  { name: 'Floralozone', cas: '67634-15-5', family: 'marien', pos: 'top', strength: 3, tenacity: 48, density: 0.94, odor: 'frisse zeelucht, ozon, schoon' },
  { name: 'Triplal (Ligustral)', cas: '68039-49-6', family: 'groen', pos: 'top', strength: 4, tenacity: 24, density: 0.96, odor: 'intens groen, gekneusde bladeren, citrus' },
  { name: 'Aldehyde C-10 (Decanal)', cas: '112-31-2', family: 'citrus', pos: 'top', strength: 4, tenacity: 20, density: 0.828, odor: 'sinaasappelschil, zeepachtig, helder', aliases: ['aldehyde c10'] },
  { name: 'Aldehyde C-11 Undecyleen', cas: '112-45-8', family: 'fris', pos: 'top', strength: 4, tenacity: 36, density: 0.84, odor: 'wasachtig, roos, iris, aldehyde', aliases: ['aldehyde c11'] },
  { name: 'Aldehyde C-12 MNA', cas: '110-41-8', family: 'fris', pos: 'top', strength: 4, tenacity: 48, density: 0.831, odor: 'schoon metaalachtig, ambergris, dennenaald', aliases: ['aldehyde c12 mna'] },
  { name: 'Allyl-amylglycolaat', cas: '67634-00-8', family: 'fruitig', pos: 'top', strength: 4, tenacity: 36, density: 0.94, odor: 'groene ananas, galbanum, metaal' },
  { name: 'Manzanate', cas: '39255-32-8', family: 'fruitig', pos: 'top', strength: 3, tenacity: 12, density: 0.875, odor: 'groene appel, ananas, sprankelend' },
  { name: 'Fructone', cas: '6413-10-1', family: 'fruitig', pos: 'top', strength: 2, tenacity: 24, density: 1.078, odor: 'zoete appel, aardbei, houtig fruit' },
  { name: 'Furaneol (Aardbeifuranon)', cas: '3658-77-3', family: 'zoet', pos: 'base', strength: 4, tenacity: 160, density: 1.15, odor: 'karamel, geroosterde suiker, aardbei', aliases: ['furaneol'] },
  { name: 'Methylbenzoaat', cas: '93-58-3', family: 'bloemig', pos: 'top', strength: 3, tenacity: 16, density: 1.088, odor: 'ylang-ylang, fenolisch zoet' },
  { name: 'Fenylethylacetaat', cas: '103-45-7', family: 'bloemig', pos: 'heart', strength: 2, tenacity: 36, density: 1.032, odor: 'zoete roos, honing, appel' },
  { name: 'Geranylacetaat', cas: '105-87-3', family: 'bloemig', pos: 'top', strength: 2, tenacity: 24, density: 0.916, odor: 'frisse roos, lavendel, peer' },
  { name: 'Citronellylacetaat', cas: '150-84-5', family: 'bloemig', pos: 'top', strength: 2, tenacity: 20, density: 0.892, odor: 'citrusroos, peer, fris' },
  { name: 'Benzylcinnamaat', cas: '103-41-3', inci: 'BENZYL CINNAMATE', family: 'balsamico', pos: 'base', strength: 2, tenacity: 220, density: 1.109, odor: 'zoet balsemachtig, cacao, kaneel', allergen: true },
  { name: 'Anisylalcohol', cas: '105-13-5', inci: 'ANISE ALCOHOL', family: 'zoet', pos: 'heart', strength: 1, tenacity: 60, density: 1.113, odor: 'zacht zoet, bloemig, vanille', allergen: true },
  { name: 'alpha-Pineen', cas: '80-56-8', inci: 'PINENE', family: 'aromatisch', pos: 'top', strength: 3, tenacity: 6, density: 0.858, odor: 'dennenaald, terpeen, fris harsig', allergen: true },
  { name: 'beta-Caryofylleen', cas: '87-44-5', inci: 'BETA-CARYOPHYLLENE', family: 'kruidig', pos: 'heart', strength: 2, tenacity: 48, density: 0.902, odor: 'peper, kruidnagel, droog hout', allergen: true },
  { name: 'Eucalyptol (1,8-Cineol)', cas: '470-82-6', family: 'aromatisch', pos: 'top', strength: 3, tenacity: 8, density: 0.924, odor: 'eucalyptus, kamfer, fris medicinaal', aliases: ['cineol', 'eucalyptol'] },
  { name: 'Menthol', cas: '89-78-1', inci: 'MENTHOL', family: 'aromatisch', pos: 'top', strength: 4, tenacity: 16, density: 0.89, odor: 'pepermunt, verkoelend', allergen: true },
  { name: 'Kamfer', cas: '76-22-2', inci: 'CAMPHOR', family: 'aromatisch', pos: 'top', strength: 3, tenacity: 12, density: 0.99, odor: 'kamfer, scherp fris', allergen: true },
  { name: 'Methylsalicylaat', cas: '119-36-8', inci: 'METHYL SALICYLATE', family: 'aromatisch', pos: 'top', strength: 4, tenacity: 24, density: 1.174, odor: 'wintergroen, zoete munt', allergen: true },
  { name: 'Carvon', cas: '99-49-0', inci: 'CARVONE', family: 'aromatisch', pos: 'top', strength: 3, tenacity: 20, density: 0.96, odor: 'groene munt / karwij', allergen: true },
  { name: 'Anethol', cas: '104-46-1', inci: 'ANETHOLE', family: 'kruidig', pos: 'top', strength: 3, tenacity: 24, density: 0.988, odor: 'zoete anijs, venkel, drop', allergen: true },
  { name: 'Mandarijnolie', cas: '8008-31-9', family: 'citrus', pos: 'top', strength: 2, tenacity: 8, density: 0.85, odor: 'zoete mandarijn, bloemige schil' },
  { name: 'Grapefruitolie', cas: '8016-20-4', family: 'citrus', pos: 'top', strength: 3, tenacity: 6, density: 0.855, odor: 'bittere grapefruit, fris zwavelig' },
  { name: 'Limoenolie (gedestilleerd)', cas: '8008-26-2', family: 'citrus', pos: 'top', strength: 3, tenacity: 6, density: 0.86, odor: 'frisse limoen, snoepachtig citrus' },
  { name: 'Neroliolie', cas: '8016-38-4', family: 'bloemig', pos: 'top', strength: 3, tenacity: 36, density: 0.875, odor: 'oranjebloesem, honing, groen' },
  { name: 'Petitgrainolie', cas: '8014-17-3', family: 'groen', pos: 'top', strength: 3, tenacity: 24, density: 0.89, odor: 'groene takjes, bittere sinaasappel' },
  { name: 'Rozemarijnolie', cas: '8000-25-7', family: 'aromatisch', pos: 'top', strength: 3, tenacity: 18, density: 0.908, odor: 'kruidige rozemarijn, kamfer' },
  { name: 'Scharleiolie (Clary Sage)', cas: '8016-63-5', family: 'aromatisch', pos: 'heart', strength: 3, tenacity: 72, density: 0.90, odor: 'kruidig, amber, hooi, thee' },
  { name: 'Kardemomolie', cas: '8000-66-6', family: 'kruidig', pos: 'top', strength: 3, tenacity: 36, density: 0.93, odor: 'koele specerij, kamferig zoet' },
  { name: 'Zwarte peperolie', cas: '8006-82-4', family: 'kruidig', pos: 'top', strength: 3, tenacity: 24, density: 0.875, odor: 'droge peper, warm houtig' },
  { name: 'Roze peperolie', cas: '949619-20-9', family: 'kruidig', pos: 'top', strength: 3, tenacity: 24, density: 0.865, odor: 'fruitige peper, bloemig, jeneverbes' },
  { name: 'Kruidnagelolie', cas: '8000-34-8', inci: 'EUGENIA CARYOPHYLLUS OIL', family: 'kruidig', pos: 'heart', strength: 4, tenacity: 96, density: 1.045, odor: 'warme kruidnagel, eugenol', allergen: true },
  { name: 'Rozenolie (Rosa damascena)', cas: '8007-01-0', family: 'bloemig', pos: 'heart', strength: 3, tenacity: 120, density: 0.855, odor: 'rijke roos, honing, kruidig' },
  { name: 'Sandelhoutolie (Mysore/Album)', cas: '8006-87-9', family: 'houtig', pos: 'base', strength: 2, tenacity: 300, density: 0.975, odor: 'melkachtig sandelhout, fluweel' },
  { name: 'Cederhoutolie (Atlas)', cas: '8023-85-6', inci: 'CEDRUS ATLANTICA OIL/EXTRACT', family: 'houtig', pos: 'base', strength: 3, tenacity: 200, density: 0.935, odor: 'zoet harsig cederhout', aliases: ['ceder atlas', 'cederhout atlas', 'atlas cedarwood', 'cedarwood atlas'] },
  { name: 'Guaiachoutolie', cas: '8016-23-7', family: 'houtig', pos: 'base', strength: 2, tenacity: 240, density: 0.968, odor: 'rokerig, roosachtig hout, vanille', aliases: ['guaiacwood', 'guaiac wood', 'guaiachout'] },
  { name: 'Wierookolie (Olibanum)', cas: '8016-36-2', family: 'balsamico', pos: 'base', strength: 2, tenacity: 140, density: 0.875, odor: 'citrus-harsig, kerkwierook, peper', aliases: ['wierook', 'olibanum', 'frankincense'] },
  { name: 'Mirre-olie', cas: '8016-37-3', family: 'balsamico', pos: 'base', strength: 3, tenacity: 180, density: 1.005, odor: 'bittere balsem, drop, aards', aliases: ['mirre', 'myrrh'] },
  { name: 'Labdanum resinoïde', cas: '8016-26-0', inci: 'CISTUS LADANIFERUS RESIN', family: 'amber', pos: 'base', strength: 3, tenacity: 360, density: 1.04, odor: 'diepe amber, leer, honing, rokerig', aliases: ['labdanum', 'labdanum absolue', 'labdanum absolute', 'cistus labdanum'] },
  { name: 'Benzoë resinoïde (Siam)', cas: '9000-72-0', inci: 'STYRAX TONKINENSIS RESIN EXTRACT', family: 'balsamico', pos: 'base', strength: 2, tenacity: 260, density: 1.09, odor: 'vanillebalsem, kaneel, romig', aliases: ['benzoe siam', 'benzoin siam', 'benzoe', 'benzoin', 'styrax tonkinensis'] },
  { name: 'Tonkaboon absolue', cas: '8046-22-8', family: 'zoet', pos: 'base', strength: 3, tenacity: 280, density: 1.05, odor: 'coumarine, amandel, tabak, vanille', aliases: ['tonka', 'tonkaboon', 'tonka bean'] },
  { name: 'Galbanumolie', cas: '8023-91-4', family: 'groen', pos: 'top', strength: 4, tenacity: 48, density: 0.88, odor: 'bitter groen, gekneusde stengel, hars', aliases: ['galbanum'] },
  { name: 'Eikenmos absolue (IFRA-conform)', cas: '90028-68-5', inci: 'EVERNIA PRUNASTRI EXTRACT', family: 'houtig', pos: 'base', strength: 4, tenacity: 320, density: 0.98, odor: 'vochtig bos, chypre, inkt, aards', allergen: true, aliases: ['eikenmos', 'eikenmos absolue', 'oakmoss', 'oakmoss absolute', 'mousse de chene'] },
  { name: 'Evernyl (Veramoss)', cas: '4707-47-5', family: 'houtig', pos: 'base', strength: 2, tenacity: 260, density: 1.25, odor: 'schoon eikenmos, poederig, houtig', aliases: ['veramoss', 'evernyl', 'methyl atrarate'] },
  { name: 'Methyljonon (gemengde isomeren)', cas: '1335-46-2', inci: 'METHYL IONONES', family: 'poederig', pos: 'heart', strength: 2, tenacity: 110, density: 0.93, odor: 'viooltje, iris, poederig, warm hout', aliases: ['methyljonon', 'methylionon', 'methyl ionone', 'methyl ionone gamma', 'raldeine'] },
  { name: 'Aldehyde C-12 Lauryl (Dodecanal)', cas: '112-54-9', inci: 'DODECANAL', family: 'fris', pos: 'top', strength: 4, tenacity: 48, density: 0.835, odor: 'schoon zeepachtig, wasachtig, citrus, bloemig', aliases: ['aldehyde c12 lauryl', 'aldehyde c12 lauric', 'aldehyde c 12 lauryl', 'lauric aldehyde', 'lauryl aldehyde', 'dodecanal'] },
  { name: 'Aurantiol', cas: '89-43-0', inci: 'HYDROXYCITRONELLAL METHYL ANTHRANILATE', family: 'bloemig', pos: 'base', strength: 3, tenacity: 300, density: 1.073, odor: 'rijke oranjebloesem, neroli, honing, druif', aliases: ['aurantiol', 'aurantiol pure', 'aurantiol extra', 'aurantiol schiff base', 'aurantiene'] },
  { name: 'Hexylacetaat', cas: '142-92-7', family: 'fruitig', pos: 'top', strength: 2, odor: 'sappige peer, groene appel' },
  { name: 'Frambozenketon', cas: '5471-51-2', family: 'fruitig', pos: 'base', strength: 2, odor: 'rijpe framboos, zoet, jamachtig' },
  { name: 'Ethylfenylacetaat', cas: '101-97-3', family: 'zoet', pos: 'heart', strength: 3, odor: 'honing, zoet bloemig' },
  { name: '2,3,5-Trimethylpyrazine', cas: '14667-55-1', family: 'zoet', pos: 'top', strength: 4, odor: 'geroosterde cacao, hazelnoot, koffie' },
  { name: 'Isobutylchinoline', cas: '65442-31-1', family: 'leer', pos: 'base', strength: 4, odor: 'leer, aards, mosachtig' },
];

/** Engelse naam en geur van de uitgebreide catalogus, per CAS. De app is Engels eerst. */
const EN_TEXT: Record<string, readonly [name: string, odor: string]> = {
  '1222-05-5': ['Galaxolide (HHCB)', 'clean white musk, floral, soft'],
  '111879-80-2': ['Habanolide', 'silvery musk, metallic, pear'],
  '106-02-5': ['Exaltolide', 'fine powdery musk, warm, skin-like'],
  '28645-51-4': ['Ambrettolide', 'plant musk, fruity, pear'],
  '82356-51-2': ['Muscenone', 'animalic yet clean musk, powdery'],
  '32388-55-9': ['Vertofix Coeur (acetyl cedrene)', 'warm cedarwood, amber, leathery'],
  '198404-98-7': ['Javanol', 'creamy sandalwood, transparent, grapefruit'],
  '67801-20-1': ['Ebanol', 'rich sandalwood, musk'],
  '65113-99-7': ['Sandalore', 'soft sandalwood, warm, milky'],
  '28219-61-6': ['Bacdanol', 'bright sandalwood, floral wood'],
  '70788-30-6': ['Norlimbanol', 'dry woody, ambergris, very powerful'],
  '211299-54-6': ['Ambrocenide', 'powerful dry amber wood, incense'],
  '3738-00-9': ['Cetalox', 'ambergris, mineral, cedarwood'],
  '36306-87-3': ['Kephalis', 'warm woody, tobacco, amber'],
  '104-61-0': ['gamma-Nonalactone (aldehyde C-18)', 'coconut, creamy, peach'],
  '705-86-2': ['delta-Decalactone', 'creamy, milk, sweet peach'],
  '120-57-0': ['Heliotropin (piperonal)', 'powdery, heliotrope, almond, vanilla'],
  '123-11-5': ['p-Anisaldehyde', 'sweet floral, hawthorn, anise'],
  '100-52-7': ['Benzaldehyde', 'bitter almond, cherry'],
  '104-55-2': ['Cinnamaldehyde (cinnamal)', 'warm cinnamon, spicy'],
  '14901-07-6': ['beta-Ionone', 'violet, raspberry, warm wood'],
  '127-41-3': ['alpha-Ionone', 'violet, iris, sweet powdery'],
  '23696-85-7': ['beta-Damascenone', 'deep rose, plum, dried fruit'],
  '23726-92-3': ['beta-Damascone', 'rose, apple, dark fruit'],
  '488-10-8': ['cis-Jasmone', 'warm jasmine, herbal'],
  '120-72-9': ['Indole', 'white flowers, jasmine, animalic'],
  '1205-17-0': ['Helional', 'ozone, watermelon, hay, cyclamen'],
  '67634-15-5': ['Floralozone', 'fresh sea air, ozone, clean'],
  '68039-49-6': ['Triplal (Ligustral)', 'intense green, crushed leaves, citrus'],
  '112-31-2': ['Aldehyde C-10 (decanal)', 'orange peel, soapy, bright'],
  '112-45-8': ['Aldehyde C-11 undecylenic', 'waxy, rose, iris, aldehydic'],
  '110-41-8': ['Aldehyde C-12 MNA', 'clean metallic, ambergris, pine needle'],
  '67634-00-8': ['Allyl amyl glycolate', 'green pineapple, galbanum, metallic'],
  '39255-32-8': ['Manzanate', 'green apple, pineapple, sparkling'],
  '6413-10-1': ['Fructone', 'sweet apple, strawberry, woody fruit'],
  '3658-77-3': ['Furaneol (strawberry furanone)', 'caramel, toasted sugar, strawberry'],
  '93-58-3': ['Methyl benzoate', 'ylang-ylang, phenolic sweet'],
  '103-45-7': ['Phenylethyl acetate', 'sweet rose, honey, apple'],
  '105-87-3': ['Geranyl acetate', 'fresh rose, lavender, pear'],
  '150-84-5': ['Citronellyl acetate', 'citrus rose, pear, fresh'],
  '103-41-3': ['Benzyl cinnamate', 'sweet balsamic, cocoa, cinnamon'],
  '105-13-5': ['Anisyl alcohol', 'soft sweet, floral, vanilla'],
  '80-56-8': ['alpha-Pinene', 'pine needle, terpenic, fresh resinous'],
  '87-44-5': ['beta-Caryophyllene', 'pepper, clove, dry wood'],
  '470-82-6': ['Eucalyptol (1,8-cineole)', 'eucalyptus, camphor, fresh medicinal'],
  '89-78-1': ['Menthol', 'peppermint, cooling'],
  '76-22-2': ['Camphor', 'camphor, sharp fresh'],
  '119-36-8': ['Methyl salicylate', 'wintergreen, sweet mint'],
  '99-49-0': ['Carvone', 'spearmint / caraway'],
  '104-46-1': ['Anethole', 'sweet anise, fennel, liquorice'],
  '8008-31-9': ['Mandarin oil', 'sweet mandarin, floral peel'],
  '8016-20-4': ['Grapefruit oil', 'bitter grapefruit, fresh sulphurous'],
  '8008-26-2': ['Lime oil (distilled)', 'fresh lime, candied citrus'],
  '8016-38-4': ['Neroli oil', 'orange blossom, honey, green'],
  '8014-17-3': ['Petitgrain oil', 'green twigs, bitter orange'],
  '8000-25-7': ['Rosemary oil', 'herbal rosemary, camphor'],
  '8016-63-5': ['Clary sage oil', 'herbal, amber, hay, tea'],
  '8000-66-6': ['Cardamom oil', 'cool spice, camphorous sweet'],
  '8006-82-4': ['Black pepper oil', 'dry pepper, warm woody'],
  '949619-20-9': ['Pink pepper oil', 'fruity pepper, floral, juniper'],
  '8000-34-8': ['Clove oil', 'warm clove, eugenol'],
  '8007-01-0': ['Rose oil (Rosa damascena)', 'rich rose, honey, spicy'],
  '8006-87-9': ['Sandalwood oil (Mysore/album)', 'milky sandalwood, velvet'],
  '8023-85-6': ['Cedarwood oil (Atlas)', 'sweet resinous cedarwood'],
  '8016-23-7': ['Guaiacwood oil', 'smoky, rosy wood, vanilla'],
  '8016-36-2': ['Frankincense oil (olibanum)', 'citrus resin, church incense, pepper'],
  '8016-37-3': ['Myrrh oil', 'bitter balsam, liquorice, earthy'],
  '8016-26-0': ['Labdanum resinoid', 'deep amber, leather, honey, smoky'],
  '9000-72-0': ['Benzoin resinoid (Siam)', 'vanilla balsam, cinnamon, creamy'],
  '8046-22-8': ['Tonka bean absolute', 'coumarin, almond, tobacco, vanilla'],
  '8023-91-4': ['Galbanum oil', 'bitter green, crushed stem, resin'],
  '90028-68-5': ['Oakmoss absolute (IFRA compliant)', 'damp forest, chypre, ink, earthy'],
  '4707-47-5': ['Evernyl (Veramoss)', 'clean oakmoss, powdery, woody'],
  '1335-46-2': ['Methyl ionone (mixed isomers)', 'violet, iris, powdery, warm wood'],
  '112-54-9': ['Aldehyde C-12 lauric (dodecanal)', 'clean soapy, waxy, citrus, floral'],
  '89-43-0': ['Aurantiol', 'rich orange blossom, neroli, honey, grape'],
  '142-92-7': ['Hexyl acetate', 'juicy pear, green apple'],
  '5471-51-2': ['Raspberry ketone', 'ripe raspberry, sweet, jammy'],
  '101-97-3': ['Ethyl phenylacetate', 'honey, sweet floral'],
  '14667-55-1': ['2,3,5-Trimethylpyrazine', 'roasted cocoa, hazelnut, coffee'],
  '65442-31-1': ['Isobutyl quinoline', 'leather, earthy, mossy'],
};

const NL_STARTER = new Map(STARTER.map((s) => [s.cas, s]));

/** Naam en geurbeschrijving in de taal van de app. */
export function catalogText(entry: CatalogEntry, nl: boolean): { name: string; odor: string } {
  const starter = NL_STARTER.get(entry.cas);
  if (starter) return nl ? { name: starter.nl, odor: starter.odorNl } : { name: starter.name, odor: starter.odor };
  if (nl) return { name: entry.name, odor: entry.odor };
  const [name, odor] = EN_TEXT[entry.cas];
  return { name, odor };
}

/** Aanvullende dichtheden (g/ml), INCI-namen en veelgebruikte NL/EN-synoniemen voor de basiscatalogus. */
const STARTER_META: Record<string, { density?: number; inci?: string; tenacity?: number; aliases?: string[] }> = {
  '64-17-5': { density: 0.789, inci: 'ALCOHOL DENAT.', aliases: ['ethanol', 'alcohol', 'parfumalcohol', 'perfumers alcohol', 'sda 40b'] },
  '25265-71-8': { density: 1.023, inci: 'DIPROPYLENE GLYCOL', aliases: ['dpg', 'dipropylene glycol', 'dipropyleenglycol'] },
  '110-27-0': { density: 0.853, inci: 'ISOPROPYL MYRISTATE', aliases: ['ipm', 'isopropyl myristate'] },
  '77-93-0': { density: 1.137, inci: 'TRIETHYL CITRATE', aliases: ['tec', 'triethyl citrate'] },
  '7732-18-5': { density: 1.0, inci: 'AQUA', aliases: ['aqua', 'water', 'demiwater', 'distilled water'] },
  '138-86-3': { density: 0.842, tenacity: 6, aliases: ['limonene', 'limoneen', 'd limonene'] },
  '78-70-6': { density: 0.861, tenacity: 12, aliases: ['linalool'] },
  '115-95-7': { density: 0.901, inci: 'LINALYL ACETATE', tenacity: 16, aliases: ['linalyl acetate', 'linalylacetaat'] },
  '5392-40-5': { density: 0.888, tenacity: 14, aliases: ['citral'] },
  '18479-58-8': { density: 0.835, tenacity: 24, aliases: ['dihydromyrcenol', 'dhm'] },
  '928-96-1': { density: 0.848, tenacity: 8, aliases: ['cis 3 hexenol', 'leaf alcohol'] },
  '140-11-4': { density: 1.055, inci: 'BENZYL ACETATE', tenacity: 16, aliases: ['benzyl acetate', 'benzylacetaat'] },
  '100-51-6': { density: 1.044, tenacity: 20, aliases: ['benzyl alcohol', 'benzylalcohol'] },
  '28940-11-6': { density: 1.2, tenacity: 72, aliases: ['calone', 'calone 1951', 'calone 17', 'watermelon ketone'] },
  '106-22-9': { density: 0.855, tenacity: 36, aliases: ['citronellol'] },
  '106-24-1': { density: 0.879, tenacity: 36, aliases: ['geraniol'] },
  '107-75-5': { density: 0.922, tenacity: 80, aliases: ['hydroxycitronellal'] },
  '60-12-8': { density: 1.02, inci: 'PHENETHYL ALCOHOL', tenacity: 28, aliases: ['phenylethyl alcohol', 'phenethyl alcohol', 'pea', 'fenylethylalcohol'] },
  '24851-98-7': { density: 1.003, inci: 'METHYL DIHYDROJASMONATE', tenacity: 120, aliases: ['hedione', 'hedione hc', 'methyl dihydrojasmonate', 'kharismal', 'mdj'] },
  '101-86-0': { density: 0.95, tenacity: 140, aliases: ['hexyl cinnamal', 'hexyl cinnamic aldehyde', 'hca'] },
  '122-40-7': { density: 0.97, tenacity: 120, aliases: ['amyl cinnamal', 'amyl cinnamic aldehyde'] },
  '127-51-5': { density: 0.931, tenacity: 120, aliases: ['isoraldeine 95', 'isoraldeine 70', 'isoraldeine', 'alpha isomethyl ionone', 'alfa isomethylionon', 'isomethyl ionone', 'cetone alpha'] },
  '97-53-0': { density: 1.066, tenacity: 96, aliases: ['eugenol'] },
  '97-54-1': { density: 1.08, tenacity: 110, aliases: ['isoeugenol'] },
  '104-54-1': { density: 1.044, tenacity: 120, aliases: ['cinnamyl alcohol', 'kaneelalcohol'] },
  '4602-84-0': { density: 0.887, tenacity: 140, aliases: ['farnesol'] },
  '134-20-3': { density: 1.168, tenacity: 80, aliases: ['methyl anthranilate', 'methylanthranilaat'] },
  '104-67-6': { density: 0.944, tenacity: 160, aliases: ['gamma undecalactone', 'aldehyde c14', 'peach aldehyde'] },
  '2050-08-0': { density: 1.052, inci: 'AMYL SALICYLATE', tenacity: 120, aliases: ['amyl salicylate', 'amylsalicylaat'] },
  '6259-76-3': { density: 1.036, inci: 'HEXYL SALICYLATE', tenacity: 160, aliases: ['hexyl salicylate', 'hexylsalicylaat'] },
  '118-58-1': { density: 1.179, tenacity: 220, aliases: ['benzyl salicylate', 'benzylsalicylaat'] },
  '120-51-4': { density: 1.118, tenacity: 240, aliases: ['benzyl benzoate', 'benzylbenzoaat'] },
  '91-64-5': { density: 0.935, tenacity: 280, aliases: ['coumarin', 'coumarine', 'cumarine'] },
  '121-33-5': { density: 1.056, inci: 'VANILLIN', tenacity: 320, aliases: ['vanillin', 'vanilline'] },
  '121-32-4': { density: 1.186, tenacity: 360, aliases: ['ethyl vanillin', 'ethylvanilline'] },
  '118-71-8': { density: 1.3, tenacity: 200, aliases: ['maltol'] },
  '4940-11-8': { density: 1.25, tenacity: 240, aliases: ['ethyl maltol', 'ethylmaltol', 'veltol plus'] },
  '54464-57-2': { density: 0.962, inci: 'TETRAMETHYL ACETYLOCTAHYDRONAPHTHALENES', tenacity: 170, aliases: ['iso e super', 'timbersilk', 'sylvamber', 'otne', 'isocyclemone e', 'orbitone'] },
  '33704-61-9': { density: 0.96, tenacity: 260, aliases: ['cashmeran'] },
  '77-53-2': { density: 0.99, tenacity: 300, aliases: ['cedrol'] },
  '117-98-6': { density: 0.995, tenacity: 260, aliases: ['vetiveryl acetate', 'vetiverylacetaat'] },
  '6790-58-5': { density: 0.97, tenacity: 400, aliases: ['ambroxan', 'ambrox', 'ambroxide', 'ambrofix', 'ambrox super'] },
  '105-95-3': { density: 1.042, inci: 'ETHYLENE BRASSYLATE', tenacity: 380, aliases: ['ethylene brassylate', 'ethyleenbrassylaat', 'musk t', 'astrone'] },
  '8007-75-8': { density: 0.878, inci: 'CITRUS AURANTIUM BERGAMIA PEEL OIL', tenacity: 10, aliases: ['bergamot', 'bergamot oil', 'bergamotolie', 'bergamot fcr', 'bergamot fcf', 'bergamot bf'] },
  '8008-56-8': { density: 0.85, inci: 'CITRUS LIMON PEEL OIL', tenacity: 6, aliases: ['citroen', 'citroen cp', 'citroenolie', 'lemon', 'lemon oil', 'lemon cp'] },
  '8008-57-9': { density: 0.844, inci: 'CITRUS SINENSIS PEEL OIL', tenacity: 6, aliases: ['sinaasappel', 'sinaasappel zoet', 'zoete sinaasappel', 'sweet orange', 'orange sweet', 'orange oil'] },
  '8000-28-0': { density: 0.885, inci: 'LAVANDULA OIL/EXTRACT', tenacity: 18, aliases: ['lavendel', 'lavendelolie', 'lavender', 'lavender oil', 'lavender bulgaria'] },
  '8000-46-2': { density: 0.892, inci: 'PELARGONIUM GRAVEOLENS FLOWER OIL', tenacity: 48, aliases: ['geranium', 'geraniumolie', 'geranium oil', 'geranium egypt', 'geranium bourbon'] },
  '8006-81-3': { density: 0.935, inci: 'CANANGA ODORATA OIL/EXTRACT', tenacity: 96, aliases: ['ylang ylang', 'ylang ylang compleet', 'ylang ylang complete', 'ylang ylang extra', 'ylang'] },
  '8022-96-6': { density: 0.945, inci: 'JASMINUM GRANDIFLORUM FLOWER EXTRACT', tenacity: 140, aliases: ['jasmijn', 'jasmijn absolue', 'jasmine', 'jasmine absolute', 'jasmine grandiflorum'] },
  '8000-27-9': { density: 0.945, inci: 'JUNIPERUS VIRGINIANA OIL', tenacity: 220, aliases: ['cederhout virginia', 'ceder virginia', 'virginia cedarwood', 'cedarwood virginia', 'juniperus virginiana'] },
  '8016-96-4': { density: 1.005, tenacity: 340, aliases: ['vetiver', 'vetiverolie', 'vetiver oil'] },
  '8014-09-3': { density: 0.96, inci: 'POGOSTEMON CABLIN OIL', tenacity: 360, aliases: ['patchouli', 'patchoeli', 'patchouliolie', 'patchouli oil', 'patchouli dark', 'patchouli light'] },
};

export const FULL_CATALOG: (CatalogEntry & { aliases: string[] })[] = [
  ...STARTER.map((s) => {
    const meta = STARTER_META[s.cas];
    return {
      name: s.name,
      cas: s.cas,
      inci: s.inci ?? meta?.inci,
      family: s.family,
      pos: s.pos,
      strength: s.strength,
      tenacity: meta?.tenacity,
      density: meta?.density,
      odor: s.odor,
      solvent: s.solvent,
      allergen: s.allergen,
      /* De oude Nederlandse naam blijft vindbaar. */
      /* v8 ignore next -- data: every starter material has aliases in STARTER_META today */
      aliases: [...(meta?.aliases ?? []), s.nl].filter((alias) => alias !== s.name),
    };
  }),
  /* De Engelse naam vindt dezelfde stof. */
  ...EXTRA_CATALOG.map((entry) => ({ ...entry, aliases: [...(entry.aliases ?? []), EN_TEXT[entry.cas][0]] })),
];

const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const SUPPLIER_PAREN_RE = /\(([^)]*(?:givaudan|iff|firmenich|symrise|takasago|mane|robertet|basf|bedoukian|kalle|de hekserij|hekserij|ventos|kao|berje|pell wall|fraterworks|perfumers apprentice|tpa|heinsson|dsm|biolandes|payan|charabot)[^)]*)\)/gi;

const QUALIFIER_TOKENS = new Set([
  'cp', 'fcr', 'fcf', 'bf', 'eo', 'co2', 'hc', 'np', 'abs', 'res', 'pure', 'puur', 'extra', 'superior',
  'compleet', 'complete', 'rectified', 'gerectificeerd', 'distilled', 'gedestilleerd', 'expressed',
  'geperst', 'koudgeperst', 'cold', 'pressed', 'bio', 'organic', 'biologisch', 'natural', 'natuurlijk',
  'bergapten', 'furocoumarin', 'free', 'reduced', 'conform', 'ifra',
  'oil', 'olie', 'essential', 'etherische', 'absolue', 'absolute', 'resinoide', 'resinoid', 'hars',
  'resin', 'extract', 'tinctuur', 'tincture', 'wax', 'concrete',
  'bulgarije', 'bulgaria', 'bulgarian', 'indonesie', 'indonesia', 'indonesian', 'egypte', 'egypt',
  'egyptian', 'frankrijk', 'france', 'french', 'italie', 'italy', 'italian', 'calabrie', 'calabria',
  'india', 'indian', 'madagascar', 'comoren', 'comoros', 'marokko', 'morocco', 'haiti', 'java',
  'bourbon', 'spanje', 'spain', 'spanish', 'china', 'chinese', 'usa', 'brazil', 'brazilie', 'paraguay',
  'nagel', 'knop', 'bud', 'blad', 'leaf', 'schil', 'peel', 'bloem', 'flower', 'wortel', 'root', 'hout', 'wood',
  'top', 'select', 'grade', 'i', 'ii', 'iii', 'dark', 'light', 'iron',
]);

/** Verwijdert leveranciers-tags zoals "(IFF)" of "(Firmenich)" voor schonere naamkoppeling. */
export function stripSupplierTags(raw: string): string {
  return raw.replace(SUPPLIER_PAREN_RE, ' ').replace(/\s+/g, ' ').trim();
}

function coreTokens(raw: string): string[] {
  const cleaned = norm(stripSupplierTags(raw));
  if (!cleaned) return [];
  return cleaned
    .split(' ')
    .map((tok) => (tok.length > 5 && tok.endsWith('olie') ? tok.slice(0, -4) : tok))
    .filter((tok) => tok.length > 0 && !QUALIFIER_TOKENS.has(tok));
}

/** Detecteert bergapteen-/furocoumarinevrije citrusoliën (FCR / FCF / BF). */
export function isFurocoumarinFreeName(name?: string | null): boolean {
  if (!name) return false;
  return /\b(?:fcr|fcf|bf|bergapten[\s-]*free|furocoumarin[\s-]*(?:free|reduced)|bergapteenvrij)\b/i.test(name);
}

/** Detecteert Schiff-basen (zoals Aurantiol) die IFRA-beperkte bestanddelen bevatten/vrijgeven. */
export function isSchiffBase(name?: string | null, cas?: string | null): boolean {
  if (cas?.trim() === '89-43-0') return true;
  if (!name) return false;
  return /\b(?:aurantiol|aurantiene|schiff[\s-]*base|verdantiol|vertosine|meorantol|ligantraal)\b/i.test(name);
}

/**
 * Herkent complexe natuurlijke oliën, absolues, harsen of samengestelde geuroliën/specialties.
 * Deze mogen nooit zomaar "geen IFRA-beperking" krijgen zonder leverancierscertificaat.
 */
export function isComplexNaturalOrSpecialty(
  name?: string | null,
  cas?: string | null,
  materialType?: string | null,
): boolean {
  const cleanCas = (cas ?? '').trim();
  /* NCS-nummers: 8xxx, 9xxx en 90xxx–94xxx, plus de EINECS-reeksen 68xxx, 84xxx, 85xxx en 89xxx.
     68xxx bevat ook synthetische stoffen (bv. 68039-49-6): een directe IFRA-standaard op CAS gaat daarom altijd voor. */
  if (/^(?:8\d{3}|9\d{3,4}|68\d{3}|8[459]\d{3})-\d{2}-\d$/.test(cleanCas)) return true;
  const typeStr = (materialType ?? '').trim();
  if (/(?:etherische\s*olie|essential\s*oil|\bolie\b|\boil\b|absolue|absolute|\bhars\b|resin|resino|extract|co2|geurolie|fragrance|base|specialty|tinctu|natuurlijk|natural)/i.test(typeStr)) {
    return true;
  }
  const n = (name ?? '').trim();
  if (/(?:\bolie\b|\boil\b|absolue|absolute|\bhars\b|resin|resino|extract|tinctu|geurolie|fragrance\s*oil)/i.test(n)) {
    return true;
  }
  return isSchiffBase(name, cas);
}

/** Standaard dichtheid (g/ml) voor veelgebruikte dragers / oplosmiddelen. */
export function solventDensity(solvent?: string | null): number {
  const s = norm(solvent ?? '');
  if (!s) return 0.95;
  if (s.includes('ethanol') || s.includes('alcohol') || s.includes('sda')) return 0.789;
  if (s === 'dpg' || s.includes('dipropyl') || s.includes('dipropyleen')) return 1.023;
  if (s === 'ipm' || s.includes('isopropyl')) return 0.853;
  if (s === 'tec' || s.includes('triethyl')) return 1.137;
  if (s === 'bb' || s.includes('benzyl benz') || s.includes('benzylbenz')) return 1.118;
  if (s.includes('water') || s.includes('aqua')) return 1.0;
  if (s.includes('jojoba') || s.includes('fraction') || s.includes('mct')) return 0.92;
  return 0.95;
}

export function findCatalogMatch(query: string): CatalogEntry | null {
  const q = query.trim();
  if (!q) return null;
  const byCas = FULL_CATALOG.find((c) => c.cas === q);
  if (byCas) return byCas;

  const nq = norm(q);
  const nqNoSup = norm(stripSupplierTags(q));
  if (!nq) return null;

  // 1. Exacte match op naam, INCI of alias (ook na strippen van "(Givaudan)", "(IFF)", "(Firmenich)")
  const exact = FULL_CATALOG.find((c) => {
    const names = [c.name, c.inci ?? '', ...c.aliases].map(norm).filter(Boolean);
    return names.includes(nq) || (nqNoSup && names.includes(nqNoSup));
  });
  if (exact) return exact;

  // 2. Kern-token match (stript herkomst/graad zoals CP, FCR, Bulgarije, Indonesië, Egypte, compleet, nagel)
  const qCore = coreTokens(q);
  if (qCore.length > 0) {
    const qCoreKey = qCore.join(' ');
    const qSet = new Set(qCore);
    let best: { entry: CatalogEntry; score: number } | null = null;

    for (const c of FULL_CATALOG) {
      const variants = [c.name, ...c.aliases, ...(c.inci ? [c.inci] : [])];
      for (const v of variants) {
        const vCore = coreTokens(v);
        /* v8 ignore next -- data: no catalog name consists only of qualifiers (CP, FCR, ...) today */
        if (!vCore.length) continue;
        const vCoreKey = vCore.join(' ');
        if (vCoreKey === qCoreKey) {
          return c;
        }
        // Check of een volledige multi-token variant of unieke enkele-token kern exact in de query zit
        const vInQ = vCore.every((t) => qSet.has(t));
        const qInV = qCore.every((t) => vCore.includes(t));
        if (vInQ && (vCore.length >= 2 || (vCore[0].length >= 5 && qCore.length <= 2))) {
          const score = vCore.length * 100 - Math.abs(qCore.length - vCore.length) * 15 + vCoreKey.length;
          if (!best || score > best.score) best = { entry: c, score };
        } else if (qInV && qCore.length >= 2) {
          const score = qCore.length * 90 - Math.abs(vCore.length - qCore.length) * 15 + qCoreKey.length;
          if (!best || score > best.score) best = { entry: c, score };
        }
      }
    }
    if (best) return best.entry;
  }

  // 3. Veilige substring-match (alleen voor langere, eenduidige queries)
  if (nqNoSup.length >= 5) {
    return (
      FULL_CATALOG.find(
        (c) =>
          norm(c.name).includes(nqNoSup) ||
          (c.inci && norm(c.inci).includes(nqNoSup)) ||
          c.aliases.some((a) => norm(a).includes(nqNoSup)),
      ) ?? null
    );
  }

  return null;
}

export function findEuAllergenByCas(cas: string): { name: string; cas: string } | null {
  const clean = cas.trim();
  if (!clean) return null;
  const hit = EU_ALLERGENS.find(([, c]) => c === clean);
  return hit ? { name: hit[0], cas: hit[1] } : null;
}
