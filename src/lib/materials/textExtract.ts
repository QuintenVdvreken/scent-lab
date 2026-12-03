import { findCatalogMatch } from '@/lib/materials/catalog';
import { scentLabel } from '@/lib/materials/families';
import { parseDocumentText, type MaterialKind, type ParsedConstituent } from '@/lib/materials/pdfParse';
import type { Locale } from '@/lib/utils/i18n/dict';
import type { Tier } from '@/lib/types/materials';

export interface DescriptionExtractResult {
  kind: MaterialKind | null;
  name: string | null;
  supplier: string | null;
  cas: string | null;
  inci: string | null;
  density: number | null;
  family: string | null;
  note_position: Tier | null;
  strength: number | null;
  tenacity_hours: number | null;
  odor_desc: string | null;
  dilution_pct: number | null;
  solvent: string | null;
  ifra: Record<string, number>;
  allergens: { name: string; cas: string; pct: number }[];
}

const FAMILY_RULES: { key: string; re: RegExp; pos?: Tier; strength?: number; descNl: string; descEn: string }[] = [
  {
    key: 'houtig',
    re: /\b(?:oudh?|agarwood|santalol|sandalwood|sandelhout|cedar|ceder|cedrene|vetiver|patchouli|guaiac|hinoki|woody|houtig|hout|cypress|cipres|iso\s*e\s*super|clovanyl)\b/i,
    pos: 'base',
    strength: 3,
    descNl: 'warm hout, diep houtig',
    descEn: 'warm woody, deep wood',
  },
  {
    key: 'amber',
    re: /\b(?:amber(?:gris)?|ambroxan|cetalox|labdanum|cistus|myrrh|mirre|benzoin|benzo[eë]|olibanum|frankincense|wierook|resin(?:oid)?|hars(?:achtig)?|balsam)\b/i,
    pos: 'base',
    strength: 3,
    descNl: 'warme hars, amberachtig',
    descEn: 'warm resinous amber',
  },
  {
    key: 'rokerig',
    re: /\b(?:smok(?:y|e)|rokerig|rook|leather|leer|leder|birch\s*tar|berkenteer|cade|incense|castoreum|tar|tabak|tobacco)\b/i,
    pos: 'base',
    strength: 4,
    descNl: 'rokerig, leerachtig',
    descEn: 'smoky, leathery',
  },
  {
    key: 'muskus',
    re: /\b(?:musk(?:us)?|galaxolide|habanolide|exaltolide|ambrettolide|cashmeran|tonalide|white\s*musk)\b/i,
    pos: 'base',
    strength: 2,
    descNl: 'zachte muskus, schoon',
    descEn: 'soft clean musk',
  },
  {
    key: 'citrus',
    re: /\b(?:citrus|bergamot|lemon|citroen|lime|limoen|orange|sinaasappel|grapefruit|mandarin|mandarijn|yuzu|neroli|limonene|citral)\b/i,
    pos: 'top',
    strength: 3,
    descNl: 'fris citrus, sprankelend',
    descEn: 'crisp sparkling citrus',
  },
  {
    key: 'bloemig',
    re: /\b(?:floral|bloemig|rose|roos|jasmine|jasmijn|nerolidol|ylang|tuberose|gardenia|magnolia|lily|lelie|geraniol|linalool|hedione|farnesol|peony|pioen)\b/i,
    pos: 'heart',
    strength: 3,
    descNl: 'bloemig, zacht boeket',
    descEn: 'floral, soft petals',
  },
  {
    key: 'kruidig',
    re: /\b(?:spic(?:y|e)|kruidig|specerij|pepper|peper|cinnamon|kaneel|clove|kruidnagel|eugenol|cardamom|kardemom|nutmeg|saffron|saffraan|ginger|gember)\b/i,
    pos: 'heart',
    strength: 3,
    descNl: 'warm kruidig',
    descEn: 'warm spicy',
  },
  {
    key: 'zoet',
    re: /\b(?:sweet|zoet|vanilla|vanille|vanillin|coumarin|tonka|caramel|karamel|honey|honing|praline|gourmand|maltol)\b/i,
    pos: 'base',
    strength: 3,
    descNl: 'zoet, romig warm',
    descEn: 'sweet, creamy warm',
  },
  {
    key: 'poederig',
    re: /\b(?:powdery|poederig|iris|orris|violet|viooltje|ionone|ionon|heliotropine|mimetisch)\b/i,
    pos: 'heart',
    strength: 2,
    descNl: 'zacht poederig, iris',
    descEn: 'soft powdery, orris',
  },
  {
    key: 'groen',
    re: /\b(?:green|groen|galbanum|leaf|blad|grass|gras|stem|vioolblad|fig\s*leaf|vijgenblad|petitgrain)\b/i,
    pos: 'top',
    strength: 3,
    descNl: 'knisperend groen, bladachtig',
    descEn: 'crisp green, leafy',
  },
  {
    key: 'aromatisch',
    re: /\b(?:aromatic|aromatisch|lavender|lavendel|rosemary|rozemarijn|sage|salie|thyme|tijm|mint|munt|eucalyptus|camphor|kamfer)\b/i,
    pos: 'top',
    strength: 3,
    descNl: 'kruidig aromatisch',
    descEn: 'herbal aromatic',
  },
  {
    key: 'fruitig',
    re: /\b(?:fruity|fruitig|peach|perzik|apple|appel|berry|bes|plum|pruim|pear|peer|blackcurrant|cassis|tropical|tropisch)\b/i,
    pos: 'top',
    strength: 3,
    descNl: 'sappig fruitig',
    descEn: 'juicy fruity',
  },
  {
    key: 'marien',
    re: /\b(?:marine|marien|aquatic|aquatisch|calone|ozon(?:ic)?|sea|zee|salt|zout)\b/i,
    pos: 'top',
    strength: 3,
    descNl: 'fris marien, ozon',
    descEn: 'fresh marine, ozonic',
  },
];

/**
 * Lichte, snelle geuranalyse op basis van naam + Rubriek 3 bestanddelen (0 netwerk/latency).
 */
export function inferScentProfileFromMeta(
  name: string | null,
  constituents: ParsedConstituent[],
  locale: Locale,
): {
  family: string | null;
  note_position: Tier | null;
  strength: number | null;
  odor_desc: string | null;
} {
  const nl = locale === 'nl';
  const haystack = [name ?? '', ...constituents.map((c) => c.name)].join(' ');
  if (!haystack.trim()) {
    return { family: null, note_position: null, strength: null, odor_desc: null };
  }

  const hits = FAMILY_RULES.filter((r) => r.re.test(haystack));
  const descriptors: string[] = [];

  if (/\boudh?\b/i.test(name ?? '')) descriptors.push(nl ? 'oudh' : 'oud');

  for (const c of constituents.slice(0, 6)) {
    const cat = findCatalogMatch(c.cas) ?? findCatalogMatch(c.name);
    if (cat?.odor) {
      const firstFacet = cat.odor.split(',')[0]?.trim();
      if (firstFacet && !descriptors.includes(firstFacet)) descriptors.push(firstFacet);
    } else if (/myrrh|mirre/i.test(c.name)) {
      descriptors.push(nl ? 'mirre-hars' : 'myrrh resin');
    } else if (/santalol/i.test(c.name)) {
      descriptors.push(nl ? 'sandelhout' : 'sandalwood');
    } else if (/cedrene|ceder/i.test(c.name)) {
      descriptors.push(nl ? 'droog cederhout' : 'dry cedarwood');
    } else if (/nerolidol/i.test(c.name)) {
      descriptors.push(nl ? 'zacht hout-bloemig' : 'soft woody floral');
    }
  }

  if (!descriptors.length && hits.length) {
    for (const h of hits.slice(0, 2)) descriptors.push(nl ? h.descNl : h.descEn);
  }

  const primary = hits[0] ?? null;
  let pos: Tier | null = primary?.pos ?? null;
  if (/\b(?:oud|firbest|resin|amber|musk|sandal|mirre|myrrh|base)\b/i.test(haystack)) {
    pos = 'base';
  }

  let strength: number | null = primary?.strength ?? null;
  if (/\b(?:oud|firbest|ambrocenide|norlimbanol)\b/i.test(haystack)) {
    strength = 4;
  }

  return {
    family: primary ? scentLabel(primary.key, locale) : null,
    note_position: pos,
    strength,
    odor_desc: descriptors.length ? descriptors.slice(0, 4).join(', ').slice(0, 120) : null,
  };
}

/**
 * Lichte tekstextractor voor productomschrijvingen, webshop-kopie of eigen notities (zonder AI-afhankelijkheid).
 */
export function extractFromDescription(text: string, locale: Locale): DescriptionExtractResult {
  const clean = text.replace(/\r/g, '\n').trim();
  const doc = parseDocumentText(clean);

  /* Geurfamilie */
  let familyKey: string | null = null;
  const matchedFamilies = FAMILY_RULES.filter((r) => r.re.test(clean));
  if (matchedFamilies.length) familyKey = matchedFamilies[0].key;

  /* Piramide-positie */
  let notePos: Tier | null = null;
  if (/\b(?:base\s*note|basis\s*noot|basisnoot|fondnoot|bottom\s*note|fixative|fixatief)\b/i.test(clean)) {
    notePos = 'base';
  } else if (/\b(?:heart\s*note|middle\s*note|hart\s*noot|hartnoot|middennoot)\b/i.test(clean)) {
    notePos = 'heart';
  } else if (/\b(?:top\s*note|head\s*note|top\s*noot|topnoot|kopnoot)\b/i.test(clean)) {
    notePos = 'top';
  } else if (matchedFamilies[0]?.pos) {
    notePos = matchedFamilies[0].pos;
  }

  /* Sterkte (1-4) */
  let strength: number | null = null;
  const numStr = clean.match(/\b(?:sterkte|strength|impact|intensity)\s*[:\-]?\s*([1-4])\b/i);
  if (numStr) {
    strength = Number(numStr[1]);
  } else if (/\b(?:zeer\s+krachtig|very\s+strong|extremely\s+powerful|intense|overwhelming|extreem\s+sterk)\b/i.test(clean)) {
    strength = 4;
  } else if (/\b(?:krachtig|strong|potent|rich|rijk)\b/i.test(clean)) {
    strength = 3;
  } else if (/\b(?:gemiddeld|moderate|medium|evenwichtig)\b/i.test(clean)) {
    strength = 2;
  } else if (/\b(?:subtiel|delicate|fijn|licht|heel\s+zacht|subtle)\b/i.test(clean)) {
    strength = 1;
  }

  /* Houdbaarheid in uren */
  let tenacityHours: number | null = null;
  const daysMatch = clean.match(/\b(\d+(?:[.,]\d+)?)\s*(?:days?|dagen)\b/i);
  const hoursMatch = clean.match(/\b(\d{1,4})\s*(?:hours?|uur|uren|h\b)/i);
  if (daysMatch) {
    const d = Number(daysMatch[1].replace(',', '.'));
    if (Number.isFinite(d) && d > 0 && d <= 60) tenacityHours = Math.round(d * 24);
  } else if (hoursMatch) {
    const h = Number(hoursMatch[1]);
    if (Number.isFinite(h) && h > 0 && h <= 2000) tenacityHours = h;
  }

  /* Verdunning & oplosmiddel in beschrijving (bijv. "10% in DPG" of "verdunt op 20% in ethanol") */
  let dilutionPct: number | null = null;
  let solvent: string | null = null;
  const dilSolvent = clean.match(
    /\b(\d{1,3}(?:[.,]\d+)?)\s*%\s*(?:in|diluted\s+in|opgelost\s+in)\s+(DPG|Ethanol|Alcohol|IPM|TEC|BB|Benzyl\s+benzoate|Dipropylene\s+glycol|Isopropyl\s+myristate|Triethyl\s+citrate)\b/i,
  );
  if (dilSolvent) {
    const pct = Number(dilSolvent[1].replace(',', '.'));
    if (Number.isFinite(pct) && pct > 0 && pct <= 100) dilutionPct = pct;
    solvent = dilSolvent[2].trim();
  }

  /* Geurbeschrijving uit expliciet label of beknopte samenvatting van de omschrijving */
  let odorDesc: string | null = null;
  const explicitOdor = clean.match(
    /(?:odou?r(?:\s+profile|\s+description)?|geur(?:profiel|\s+beschrijving|\s+omschrijving)?|aroma|scent\s+notes?|noten)\s*[:\-]\s*([^\n.]{4,140})/i,
  );
  if (explicitOdor) {
    odorDesc = explicitOdor[1].trim().slice(0, 120);
  } else {
    const firstSentence = clean
      .split(/\n+/)
      .map((l) => l.trim())
      .find(
        (l) =>
          l.length >= 12 &&
          !/^(?:cas|ec|ufi|ifra|category|categorie|supplier|leverancier|density|dichtheid)\b/i.test(l),
      );
    if (firstSentence) {
      odorDesc = firstSentence.replace(/^[-•*]\s*/, '').slice(0, 120);
    } else if (matchedFamilies.length) {
      odorDesc = matchedFamilies
        .slice(0, 2)
        .map((f) => (locale === 'nl' ? f.descNl : f.descEn))
        .join(', ')
        .slice(0, 120);
    }
  }

  /* Bekende parfumhuizen uit vrije tekst herkennen als er geen expliciet "Leverancier:" stond */
  let supplier = doc.supplier;
  if (!supplier) {
    const brandMatch = clean.match(
      /\b(De\s+Hekserij|Firmenich|DSM-Firmenich|Givaudan|IFF|Symrise|Robertet|Takasago|Mane|CPL\s+Aromas|Ventos|Llu[ií]s\s+Caball[eé]|Perfumer'?s\s+Apprentice|PerfumersWorld|Pell\s+Wall|Creating\s+Perfume|Fraterworks)\b/i,
    );
    if (brandMatch) supplier = brandMatch[1];
  }

  return {
    kind: doc.kind,
    name: doc.name,
    supplier,
    cas: doc.cas,
    inci: doc.inci,
    density: doc.density,
    family: familyKey ? scentLabel(familyKey, locale) : null,
    note_position: notePos,
    strength,
    tenacity_hours: tenacityHours,
    odor_desc: odorDesc,
    dilution_pct: dilutionPct,
    solvent,
    ifra: doc.ifra,
    allergens: doc.allergens,
  };
}
