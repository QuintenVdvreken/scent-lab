import credits from '@/lib/materials/photoCredits.json';

/**
 * Foto's bij grondstoffen: waar ruikt het naar? Een molecuul als Hedione zegt niets, een jasmijnbloesem wel.
 * Per stof één beeld, gekozen op CAS-nummer; zonder bekend CAS op het eerste woord in de naam of geurbeschrijving
 * dat we herkennen. Oplosmiddelen en onbekende stoffen krijgen geen foto (nooit een gok op familie).
 *
 * De bestanden staan in public/assets/scents: `<key>.webp` (640 × 480) en `<key>-s.webp` (96 × 96).
 * Maker, licentie en bron van elke foto staan in photoCredits.json en worden bij de grote foto getoond.
 */
interface Motif {
  en: string;
  nl: string;
  /** Begin van woorden (zonder accenten, kleine letters) in namen en geurbeschrijvingen, Engels en Nederlands. */
  words: string;
}

export const MOTIFS = {
  orange: { en: 'orange', nl: 'sinaasappel', words: 'orange(?! ?(?:blossom|flower))|sinaasappel|limonene?\\b|limoneen|decanal' },
  mandarin: { en: 'mandarin', nl: 'mandarijn', words: 'mandari|tangerine' },
  lemon: { en: 'lemon', nl: 'citroen', words: 'lemon|citroen|citral\\b|elemi' },
  lime: { en: 'lime', nl: 'limoen', words: 'lime\\b|limes\\b|limoen|dihydromyrcenol' },
  bergamot: { en: 'bergamot', nl: 'bergamot', words: 'bergamot|linalyl' },
  grapefruit: { en: 'grapefruit', nl: 'grapefruit', words: 'grapefruit|pompelmoes' },
  grass: { en: 'freshly cut grass', nl: 'versgemaaid gras', words: 'grass|gras\\b|versgemaaid|cis 3 hexen' },
  leaves: { en: 'green leaves', nl: 'groene bladeren', words: 'green lea|leaf\\b|leaves|blader|gekneusd|crushed|galbanum|triplal|petitgrain' },
  mint: { en: 'mint', nl: 'munt', words: 'mint|munt|pepermunt|peppermint|menthol|carvon|wintergr' },
  rosemary: { en: 'rosemary', nl: 'rozemarijn', words: 'rosemary|rozemarijn' },
  sage: { en: 'sage in bloom', nl: 'bloeiende salie', words: 'sage\\b|scharlei|salie|clary' },
  eucalyptus: { en: 'eucalyptus', nl: 'eucalyptus', words: 'eucalypt|cineol' },
  pine: { en: 'pine needles', nl: 'dennennaalden', words: 'pine\\b|pinen|pineen|dennen|spar\\b|fir\\b' },
  lavender: { en: 'lavender', nl: 'lavendel', words: 'lavend|lavandin' },
  sea: { en: 'the sea', nl: 'de zee', words: 'sea\\b|zee(?!p)|marine|marien|ozon|floralozone|calone' },
  watermelon: { en: 'watermelon', nl: 'watermeloen', words: 'watermel|helional|melon|meloen' },
  soap: { en: 'clean soap', nl: 'schone zeep', words: 'soap|zeep|aldehyde c ?1[012]|dodecanal|lauryl' },
  apple: { en: 'green apple', nl: 'groene appel', words: 'apple|appel|manzanate|fructone' },
  pear: { en: 'pear', nl: 'peer', words: 'pear\\b|pears\\b|peer' },
  peach: { en: 'peach', nl: 'perzik', words: 'peach|perzik|undecalac|decalac' },
  plum: { en: 'plum', nl: 'pruim', words: 'plum|pruim|prune|damascenon' },
  pineapple: { en: 'pineapple', nl: 'ananas', words: 'pineapple|ananas|allyl amyl' },
  strawberry: { en: 'strawberry', nl: 'aardbei', words: 'strawberr|aardbei|furaneol' },
  raspberry: { en: 'raspberry', nl: 'framboos', words: 'raspberr|framboos|frambozen' },
  cherry: { en: 'cherry', nl: 'kers', words: 'cherr|kers\\b|kersen' },
  almond: { en: 'almond', nl: 'amandel', words: 'almond|amandel|tonka|benzaldehyd' },
  coconut: { en: 'coconut', nl: 'kokosnoot', words: 'coco(?!a)|kokos|nonalac' },
  rose: { en: 'rose', nl: 'roos', words: 'rose\\b|roses\\b|rosa\\b|roos|rozen|citronellol|geraniol|phenyl ?ethyl|fenyl ?ethyl|damascone?\\b' },
  geranium: { en: 'geranium', nl: 'geranium', words: 'geranium|pelargon' },
  jasmine: { en: 'jasmine', nl: 'jasmijn', words: 'jasmin|jasmijn|jasmon|hedione|indol' },
  ylang: { en: 'ylang-ylang', nl: 'ylang-ylang', words: 'ylang' },
  orangeblossom: { en: 'orange blossom', nl: 'oranjebloesem', words: 'orange ?(?:blossom|flower)|oranjebloesem|neroli|aurantiol' },
  lilyvalley: { en: 'lily of the valley', nl: 'lelietje-van-dalen', words: 'lily of the valley|lelietje|muguet|hydroxycitronellal' },
  lily: { en: 'lily', nl: 'lelie', words: 'lily\\b(?! of)|lilies|lelie\\b|lelies' },
  linden: { en: 'linden blossom', nl: 'lindebloesem', words: 'linden|linde\\b|lindebloesem|farnesol' },
  hyacinth: { en: 'hyacinth', nl: 'hyacint', words: 'hyacint' },
  carnation: { en: 'carnation', nl: 'anjer', words: 'carnation|anjer|isoeugenol' },
  clover: { en: 'clover', nl: 'klaver', words: 'clover|klaver|amyl ?salic' },
  hawthorn: { en: 'hawthorn', nl: 'meidoorn', words: 'hawthorn|meidoorn' },
  blossom: { en: 'soft white blossom', nl: 'zachte witte bloesem', words: 'white flower|witte bloem|hexyl ?salic|benzyl ?salic' },
  violet: { en: 'violet', nl: 'viooltje', words: 'violet|viool|ionone?\\b|jonon|isoraldein|methylionon|methyljonon' },
  iris: { en: 'iris', nl: 'iris', words: 'iris\\b|orris' },
  heliotrope: { en: 'heliotrope', nl: 'heliotroop', words: 'heliotro|piperonal' },
  clove: { en: 'clove', nl: 'kruidnagel', words: 'clove(?!r)|kruidnagel|eugenol' },
  cinnamon: { en: 'cinnamon', nl: 'kaneel', words: 'cinnamon|kaneel' },
  pepper: { en: 'peppercorns', nl: 'peperkorrels', words: 'black pepper|pepper\\b|peper\\b|zwarte peper|caryo' },
  pinkpepper: { en: 'pink pepper', nl: 'roze peper', words: 'pink pepper|roze ?peper' },
  cardamom: { en: 'cardamom', nl: 'kardemom', words: 'cardamom|kardemom' },
  anise: { en: 'star anise', nl: 'steranijs', words: 'anis|anijs|anethol|licorice|liquorice|drop\\b|venkel|fennel' },
  vanilla: { en: 'creamy vanilla', nl: 'romige vanille', words: 'vanil|ethyl ?vanil' },
  hay: { en: 'hay', nl: 'hooi', words: 'hay\\b|hooi|coumarin' },
  caramel: { en: 'caramel', nl: 'karamel', words: 'caramel|karamel|maltol' },
  candyfloss: { en: 'candyfloss', nl: 'suikerspin', words: 'candy ?floss|cotton candy|suikerspin|ethyl ?maltol' },
  honey: { en: 'honey', nl: 'honing', words: 'honey|honing' },
  cocoa: { en: 'cocoa', nl: 'cacao', words: 'cocoa|cacao|chocola' },
  tobacco: { en: 'tobacco', nl: 'tabak', words: 'tobacco|tabak|kephalis' },
  leather: { en: 'leather', nl: 'leer', words: 'leather|leer(?:\\b|achtig)|suede' },
  cedar: { en: 'cedarwood', nl: 'cederhout', words: 'cedar|ceder|cedrol|iso e super|vertofix|otne' },
  wood: { en: 'warm wood', nl: 'warm hout', words: 'sandal|sandel|santal|javanol|ebanol|bacdanol|guaia' },
  vetiver: { en: 'dry, earthy roots', nl: 'droge, aardse wortels', words: 'vetiver' },
  patchouli: { en: 'damp earth and leaves', nl: 'vochtige aarde en bladeren', words: 'patchou|patchoe' },
  oakmoss: { en: 'moss and lichen', nl: 'mos en korstmos', words: 'oak ?moss|eikenmos|evern|veramoss|moss\\b|mos\\b' },
  cashmere: { en: 'soft cashmere', nl: 'zacht kasjmier', words: 'cashmer|kasjmier' },
  amber: { en: 'warm amber', nl: 'warme amber', words: 'amber(?!a)|ambrox|cetalox|ambrofix' },
  labdanum: { en: 'cistus (labdanum)', nl: 'cistusroos (labdanum)', words: 'labdanum|cistus' },
  resin: { en: 'aromatic resin', nl: 'geurige hars', words: 'benzoin|benzoe\\b|benzyl ?benzo|myrrh|mirre|resin|hars|balsem|balsam' },
  incense: { en: 'incense', nl: 'wierook', words: 'frankincense|incense|olibanum|wierook|kerkwierook' },
  linen: { en: 'clean linen', nl: 'schoon linnen', words: 'musk|muskus|galaxolide|habanolide|exaltolide|ambrettolide|muscenone|[a-z]*brassyla' },
} satisfies Record<string, Motif>;

export type MotifKey = keyof typeof MOTIFS;

/** Waar de naam of beschrijving een ander beeld zou kiezen dan wat je echt ruikt, of waar ze niets herkenbaars noemt. */
const BY_CAS: Record<string, MotifKey> = {
  /* startset */
  '138-86-3': 'orange', '5989-27-5': 'orange', '78-70-6': 'lavender', '115-95-7': 'bergamot', '5392-40-5': 'lemon', '18479-58-8': 'lime',
  '928-96-1': 'grass', '140-11-4': 'jasmine', '100-51-6': 'blossom', '28940-11-6': 'sea', '106-22-9': 'rose', '106-24-1': 'rose',
  '107-75-5': 'lilyvalley', '60-12-8': 'rose', '24851-98-7': 'jasmine', '101-86-0': 'jasmine', '122-40-7': 'jasmine', '127-51-5': 'violet',
  '97-53-0': 'clove', '97-54-1': 'carnation', '5932-68-3': 'carnation', '104-54-1': 'hyacinth', '4602-84-0': 'linden', '134-20-3': 'orangeblossom',
  '104-67-6': 'peach', '2050-08-0': 'clover', '6259-76-3': 'blossom', '118-58-1': 'blossom', '120-51-4': 'resin', '91-64-5': 'hay',
  '121-33-5': 'vanilla', '121-32-4': 'vanilla', '118-71-8': 'caramel', '4940-11-8': 'candyfloss', '54464-57-2': 'cedar', '33704-61-9': 'cashmere',
  '77-53-2': 'cedar', '117-98-6': 'vetiver', '6790-58-5': 'amber', '105-95-3': 'linen', '8007-75-8': 'bergamot', '8008-56-8': 'lemon',
  '8008-57-9': 'orange', '8000-28-0': 'lavender', '8000-46-2': 'geranium', '8006-81-3': 'ylang', '8022-96-6': 'jasmine', '8000-27-9': 'cedar',
  '8016-96-4': 'vetiver', '8014-09-3': 'patchouli',
  /* de rest van de catalogus */
  '1222-05-5': 'linen', '111879-80-2': 'linen', '106-02-5': 'linen', '28645-51-4': 'linen', '82356-51-2': 'linen', '32388-55-9': 'cedar',
  '198404-98-7': 'wood', '70788-30-6': 'cedar', '211299-54-6': 'amber', '3738-00-9': 'amber', '36306-87-3': 'tobacco',
  '104-61-0': 'coconut', '705-86-2': 'peach', '120-57-0': 'heliotrope', '123-11-5': 'hawthorn', '100-52-7': 'almond', '104-55-2': 'cinnamon',
  '14901-07-6': 'violet', '127-41-3': 'violet', '23696-85-7': 'plum', '23726-92-3': 'rose', '488-10-8': 'jasmine', '120-72-9': 'jasmine',
  '1205-17-0': 'watermelon', '67634-15-5': 'sea', '68039-49-6': 'leaves', '112-31-2': 'orange', '112-45-8': 'soap', '110-41-8': 'soap',
  '112-54-9': 'soap', '67634-00-8': 'pineapple', '39255-32-8': 'apple', '6413-10-1': 'apple', '3658-77-3': 'strawberry', '93-58-3': 'ylang',
  '103-45-7': 'rose', '105-87-3': 'rose', '150-84-5': 'rose', '103-41-3': 'cinnamon', '105-13-5': 'vanilla', '80-56-8': 'pine', '87-44-5': 'pepper',
  '470-82-6': 'eucalyptus', '89-78-1': 'mint', '76-22-2': 'eucalyptus', '119-36-8': 'mint', '99-49-0': 'mint', '104-46-1': 'anise',
  '8008-31-9': 'mandarin', '8016-20-4': 'grapefruit', '8008-26-2': 'lime', '8016-38-4': 'orangeblossom', '8014-17-3': 'leaves', '8000-25-7': 'rosemary',
  '8016-63-5': 'sage', '8000-66-6': 'cardamom', '8006-82-4': 'pepper', '949619-20-9': 'pinkpepper', '8000-34-8': 'clove', '8007-01-0': 'rose',
  '8006-87-9': 'wood', '8023-85-6': 'cedar', '8016-23-7': 'wood', '8016-36-2': 'incense', '8016-37-3': 'resin', '8016-26-0': 'labdanum',
  '9000-72-0': 'resin', '8046-22-8': 'almond', '8023-91-4': 'leaves', '90028-68-5': 'oakmoss', '4707-47-5': 'oakmoss', '1335-46-2': 'violet',
  '89-43-0': 'orangeblossom', '142-92-7': 'pear', '5471-51-2': 'raspberry', '101-97-3': 'honey', '14667-55-1': 'cocoa', '65442-31-1': 'leather',
};

const KEYS = Object.keys(MOTIFS) as MotifKey[];
const PATTERNS = KEYS.map((key) => [key, new RegExp(`\\b(?:${MOTIFS[key].words})`)] as const);

const norm = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Het beeld dat het vroegst in de tekst genoemd wordt: een beschrijving begint met wat het sterkst opvalt. */
function firstMention(text: string | null | undefined): MotifKey | null {
  if (!text) return null;
  const clean = norm(text);
  let best: { key: MotifKey; at: number } | null = null;
  for (const [key, pattern] of PATTERNS) {
    /* Twee beelden beginnen nooit op dezelfde plek: "orange" slaat "orange blossom" over (zie `words`). */
    const at = clean.search(pattern);
    if (at >= 0 && (!best || at < best.at)) best = { key, at };
  }
  return best?.key ?? null;
}

export interface PhotoSubject {
  name: string;
  cas?: string | null;
  odor_desc?: string | null;
  is_solvent?: boolean;
}

/** Het beeld bij een grondstof, of null. Geef bij een verdunning de pure grondstof mee: die weet vaak meer. */
export function scentPhoto(material: PhotoSubject, parent?: PhotoSubject | null): MotifKey | null {
  if (material.is_solvent) return null;
  for (const m of [material, parent]) {
    if (!m) continue;
    const known = BY_CAS[m.cas?.trim() ?? ''] ?? firstMention(m.name) ?? firstMention(m.odor_desc);
    if (known) return known;
  }
  return null;
}

export const photoLabel = (key: MotifKey, nl: boolean) => (nl ? MOTIFS[key].nl : MOTIFS[key].en);
export const photoSrc = (key: MotifKey, size: 'full' | 'thumb' = 'full') => `/assets/scents/${key}${size === 'thumb' ? '-s' : ''}.webp`;

export interface PhotoCredit {
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}
export const photoCredit = (key: MotifKey) => (credits as Record<MotifKey, PhotoCredit>)[key];
