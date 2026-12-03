import { IFRA_CATS } from '@/lib/materials';
import { findEuAllergenByCas } from '@/lib/materials/catalog';
import { isValidCas } from '@/lib/materials/starter';

export type MaterialKind = 'aroma' | 'essential' | 'fragrance_oil' | 'solvent';

export interface ParsedMaterialDocument {
  docType: 'ifra' | 'sds' | 'combined' | 'unknown';
  kind: MaterialKind | null;
  name: string | null;
  supplier: string | null;
  inci: string | null;
  cas: string | null;
  ufi: string | null;
  density: number | null;
  ifra: Record<string, number>;
  allergens: { name: string; cas: string; pct: number }[];
  notes: string[];
}

const CAT_SET = new Set(IFRA_CATS);
const UFI_RE = /\bUFI\s*[:#-]?\s*([A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4})\b/i;
const CAS_GLOBAL_RE = /\b(\d{2,7}-\d{2}-\d)\b/g;

function normalizeNum(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10000) / 10000 : null;
}

/**
 * Deterministische parser voor IFRA-certificaten en SDS/MSDS-documenten (NL & EN).
 * Haalt veilig categorieën (1 t/m 12), UFI-code, dichtheid, INCI en Rubriek 3 CAS-allergenen uit ruwe tekst.
 */
export function parseDocumentText(text: string): ParsedMaterialDocument {
  const clean = text.replace(/\r/g, '\n');
  const lines = clean
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const hasIfraSignals =
    /\bifra\b/i.test(clean) ||
    /\bcategory\s*(?:1|2|3|4|5a|10a|12)\b/i.test(clean) ||
    /\bcategorie\s*(?:1|2|3|4|5a|10a|12)\b/i.test(clean);
  const hasSdsSignals =
    /\b(?:safety data sheet|veiligheidsinformatieblad|msds)\b/i.test(clean) ||
    /\b(?:section\s*3|rubriek\s*3)\b/i.test(clean) ||
    UFI_RE.test(clean);

  const docType: ParsedMaterialDocument['docType'] =
    hasIfraSignals && hasSdsSignals
      ? 'combined'
      : hasIfraSignals
        ? 'ifra'
        : hasSdsSignals
          ? 'sds'
          : 'unknown';

  let name: string | null = null;
  let supplier: string | null = null;
  let inci: string | null = null;
  let ufi: string | null = null;
  let density: number | null = null;
  const ifra: Record<string, number> = {};
  const allergenMap = new Map<string, { name: string; cas: string; pct: number }>();

  const ufiMatch = clean.match(UFI_RE);
  if (ufiMatch) ufi = ufiMatch[1].toUpperCase();

  if (/\b(?:parfum|fragrance(?:\s+oil|\s+concentrate|\s+compound)?|geurstofmengsel)\b/i.test(clean)) {
    inci = 'PARFUM';
  }

  for (const line of lines) {
    if (!name) {
      const nm = line.match(
        /^(?:product\s*name|productnaam|handelsnaam|trade\s*name|material\s*name|fragrance\s*name|substance\s*name)\s*[:\-]\s*(.+)$/i,
      );
      if (nm && nm[1].trim().length >= 2 && nm[1].trim().length <= 120) {
        name = nm[1].trim().replace(/[;|]+$/, '');
      }
    }

    if (!supplier) {
      const sp = line.match(/^(?:supplier|company|manufacturer|leverancier|bedrijf)\s*[:\-]\s*(.+)$/i);
      if (sp && sp[1].trim().length >= 2 && sp[1].trim().length <= 100) {
        supplier = sp[1].trim();
      }
    }

    if (density == null) {
      const dm = line.match(
        /(?:relative\s+density|relatieve\s+dichtheid|density|dichtheid|specific\s+gravity)\s*(?:at\s*20\s*°?c)?\s*[:\-]?\s*(\d[.,]\d{2,4})/i,
      );
      if (dm) {
        const d = Number(dm[1].replace(',', '.'));
        if (Number.isFinite(d) && d >= 0.55 && d <= 2.2) density = Math.round(d * 1000) / 1000;
      }
    }

    /* IFRA Categorie-regels: ondersteunt "Category 4 ... 12.5%", "Cat 5A: Not restricted", "Categorie 12 - 100%" */
    const catMatch = line.match(/\b(?:category|categorie|cat\.?)\s*(11[ab]|10[ab]|5[abcd]|7[ab]|1[0-2]|[1-9])\b(.*)$/i);
    if (catMatch) {
      const cat = catMatch[1].toUpperCase();
      if (CAT_SET.has(cat)) {
        const tail = catMatch[2] ?? '';
        if (/\b(?:no\s*restriction|not\s*restricted|geen\s*beperking|unlimited)\b/i.test(tail)) {
          ifra[cat] = 100;
        } else if (/\b(?:prohibited|not\s*permitted|verboden|niet\s*toegestaan)\b/i.test(tail)) {
          ifra[cat] = 0;
        } else {
          const pctMatch = tail.match(/(?:<=?|max\.?)?\s*(\d+(?:[.,]\d+)?)\s*%/i) ?? tail.match(/\b(\d+(?:[.,]\d+)?)\b/);
          if (pctMatch) {
            const val = normalizeNum(pctMatch[1]);
            if (val != null) ifra[cat] = val;
          }
        }
      }
    }
  }

  /* SDS Rubriek 3 / ingrediëntentabel: zoek geldige CAS-nummers met concentratie of bereik (pak bovengrens voor veiligheid). */
  for (let i = 0; i < lines.length; i++) {
    const casHits = [...lines[i].matchAll(CAS_GLOBAL_RE)].map((m) => m[1]).filter(isValidCas);
    if (!casHits.length) continue;

    const lineHasPct = /%/.test(lines[i]);
    const searchSlice = lineHasPct ? lines[i] : `${lines[i]} ${lines[i + 1] ?? ''}`;

    for (const cas of casHits) {
      /* Als meerdere CAS-regels op één regel zouden staan, pak het stuk vanaf dit CAS-nummer */
      const fromCas = lineHasPct ? lines[i].slice(lines[i].indexOf(cas) + cas.length) : searchSlice;
      const target = /%/.test(fromCas) ? fromCas : searchSlice;
      /* Bereik zoals "1 - < 5%" / "0.1 - 1%" / ">= 10 - <= 25%" -> pak bovengrens */
      const rangeMatch = target.match(/(?:>=?|≤|<)?\s*\d+(?:[.,]\d+)?\s*%?\s*[-–to]+\s*(?:<=?|<)?\s*(\d+(?:[.,]\d+)?)\s*%/i);
      const singlePct = target.match(/(?:<=?|>=?|<)?\s*(\d+(?:[.,]\d+)?)\s*%/);
      const rawPct = rangeMatch?.[1] ?? singlePct?.[1];
      const pct = rawPct ? normalizeNum(rawPct) : null;
      if (pct == null || pct <= 0) continue;

      const knownAllergen = findEuAllergenByCas(cas);
      let labelName = knownAllergen?.name ?? '';
      if (!labelName) {
        const beforeCas = lines[i].split(cas)[0].replace(/[^a-zA-Z0-9À-ÿ,\-\s()]/g, ' ').trim();
        const words = beforeCas.split(/\s+/).slice(-4).join(' ').trim();
        labelName = words.length >= 3 ? words : `CAS ${cas}`;
      }

      const prev = allergenMap.get(cas);
      if (!prev || pct > prev.pct) {
        allergenMap.set(cas, { name: labelName.slice(0, 80), cas, pct });
      }
    }
  }

  /* Filter: als we > 1 CAS vinden en het document is duidelijk SDS/IFRA voor een parfumolie of olie */
  const allergens = [...allergenMap.values()].sort((a, b) => b.pct - a.pct);
  const casList = [...new Set([...clean.matchAll(CAS_GLOBAL_RE)].map((m) => m[1]).filter(isValidCas))];
  const singleCas = casList.length === 1 && !ufi && inci !== 'PARFUM' ? casList[0] : null;

  let kind: MaterialKind | null = null;
  if (ufi || inci === 'PARFUM' || /\b(?:fragrance\s*oil|parfumolie|fragrance\s*compound)\b/i.test(clean)) {
    kind = 'fragrance_oil';
  } else if (/\b(?:essential\s*oil|etherische\s*olie|peel\s*oil|flower\s*oil)\b/i.test(clean)) {
    kind = 'essential';
  } else if (singleCas && Object.keys(ifra).length > 0) {
    kind = 'aroma';
  } else if (Object.keys(ifra).length > 0) {
    kind = 'fragrance_oil';
  }

  const notes: string[] = [];
  if (Object.keys(ifra).length) notes.push(`ifra:${Object.keys(ifra).length}`);
  if (allergens.length) notes.push(`allergens:${allergens.length}`);
  if (ufi) notes.push(`ufi:${ufi}`);

  return {
    docType,
    kind,
    name,
    supplier,
    inci,
    cas: singleCas,
    ufi,
    density,
    ifra,
    allergens,
    notes,
  };
}
