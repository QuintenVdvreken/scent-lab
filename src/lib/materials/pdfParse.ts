import { IFRA_CATS, STARTER_ALLERGENS } from '@/lib/materials';
import { EU_ALLERGENS, findCatalogMatch, findEuAllergenByCas } from '@/lib/materials/catalog';
import { isValidCas } from '@/lib/materials/starter';

const STARTER_ALLERGEN_CAS = new Set(STARTER_ALLERGENS.map(([, cas]) => cas));

export type MaterialKind = 'aroma' | 'essential' | 'fragrance_oil' | 'solvent';

export interface ParsedConstituent {
  name: string;
  cas: string;
  pct: number;
  isAllergen: boolean;
}

export interface ParsedMaterialDocument {
  docType: 'ifra' | 'sds' | 'combined' | 'unknown';
  productForm: 'substance' | 'mixture' | null;
  kind: MaterialKind | null;
  name: string | null;
  supplier: string | null;
  inci: string | null;
  cas: string | null;
  ufi: string | null;
  density: number | null;
  iupac: string | null;
  formula: string | null;
  ifra: Record<string, number>;
  ifraAmendment?: string | null;
  odor?: string | null;
  /** 'declared' = exacte allergenenlijst uit het document (1Doc-tabel / SDS rubriek 2), 'composition' = afgeleid uit Sectie 3-bereiken. */
  allergenSource?: 'declared' | 'composition' | null;
  allergens: { name: string; cas: string; pct: number }[];
  constituents: ParsedConstituent[];
  notes: string[];
}

const normName = (v: string) => v.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Koppelt een allergeennaam uit een document aan de EU-lijst. De CAS-kolom in 1Doc-tabellen plakt synoniemen aan elkaar
 * ("138-86-37705-14-85989-27-5"), dus eerst zoeken we bekende allergeen-CAS-nummers als deelstring.
 */
function resolveDeclaredAllergen(rawName: string, casField: string): { name: string; cas: string } | null {
  const digits = casField.replace(/\s+/g, '');
  if (digits) {
    const byCas = EU_ALLERGENS.filter(([, c]) => digits.includes(c)).sort((a, b) => b[1].length - a[1].length);
    const preferred = byCas.find(([, c]) => digits.startsWith(c)) ?? byCas[0];
    if (preferred) return { name: preferred[0], cas: preferred[1] };
  }
  /* Names start with a letter or digit (see the callers' patterns), so the key is never empty. */
  const key = normName(rawName);
  const byName =
    EU_ALLERGENS.find(([n]) => normName(n) === key) ??
    EU_ALLERGENS.find(([n]) => normName(n).split(' ')[0] === key) ??
    EU_ALLERGENS.find(([n]) => normName(n).replace(/\s+/g, '') === key.replace(/\s+/g, ''));
  if (byName) return { name: byName[0], cas: byName[1] };
  const firstCas = digits.match(/^\d{2,7}-\d{2}-\d/)?.[0];
  if (firstCas && isValidCas(firstCas)) return { name: titleCase(rawName), cas: firstCas };
  return null;
}

function titleCase(v: string): string {
  const s = v.trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Leest exacte allergenendeclaraties:
 * - 1Doc/leveranciers-tabel: "LIMONENE:138-86-37705-14-85989-27-5:27.00" ("-" = niet aanwezig)
 * - SDS rubriek 2 "Allergenic fragrances > 0.01 %:" gevolgd door regels "0,5839  TERPINOLENE"
 */
function extractDeclaredAllergens(lines: string[]): { name: string; cas: string; pct: number }[] {
  const out = new Map<string, { name: string; cas: string; pct: number }>();
  const add = (rawName: string, casField: string, rawPct: string) => {
    const pct = normalizePct(rawPct);
    if (pct == null || pct <= 0) return;
    const hit = resolveDeclaredAllergen(rawName, casField);
    if (!hit) return;
    const prev = out.get(hit.cas);
    if (!prev || pct > prev.pct) out.set(hit.cas, { ...hit, pct });
  };

  let inTable = false;
  let inSdsList = false;
  for (const line of lines) {
    if (/ingredient\s*name\s*cas\s*number|fragrance\s+allergens|allergens,\s*eu\s*cosmetics/i.test(line)) {
      inTable = true;
      continue;
    }
    if (inTable && /^(?:these\s+values|this\s+product\s+contains\s+the\s+following\s+additional|ifra\b|natural\b|disclaimer)/i.test(line)) {
      inTable = false;
    }
    if (inTable) {
      const m = line.match(/^([A-Z0-9][A-Z0-9 ,()/'.&+-]{1,90}?)\s*:\s*([\d\s-]*)\s*:\s*(-|\d+(?:[.,]\d+)?)\s*%?\s*$/);
      if (m && m[3] !== '-') add(m[1], m[2], m[3]);
      continue;
    }

    const sdsStart = line.match(/allergenic\s+fragrances?\s*(?:>|&gt;)\s*0[.,]0?1\s*%\s*:?\s*(.*)$/i);
    if (sdsStart) {
      inSdsList = true;
      const rest = sdsStart[1].trim();
      const m = rest.match(/^(\d+(?:[.,]\d+)?)\s+(.+?)\.?$/);
      if (m) add(m[2], '', m[1]);
      continue;
    }
    if (inSdsList) {
      const m = line.match(/^(\d+(?:[.,]\d+)?)\s+([A-Za-z][A-Za-z0-9 ,()'-]{1,80}?)\.?$/);
      if (m) add(m[2], '', m[1]);
      else inSdsList = false;
    }
  }
  return [...out.values()].sort((a, b) => b.pct - a.pct);
}

function extractOdor(lines: string[]): string | null {
  for (const line of lines) {
    const m = line.match(/^(?:odou?r|geur|olfactory\s+description|odou?r\s+description)\s*:\s*(.+)$/i);
    if (m && !isPlaceholderText(m[1]) && m[1].trim().length >= 3) return m[1].trim().replace(/\.$/, '').slice(0, 120);
  }
  return null;
}

function extractIfraAmendment(text: string): string | null {
  const m = text.match(/\b(\d{2})(?:st|nd|rd|th|e|ste)?\s*(?:amendment|amendement|wijziging)/i);
  return m ? `IFRA ${m[1]}` : null;
}

const CAT_SET = new Set(IFRA_CATS);
const UFI_RE = /\bUFI\s*[:#-]?\s*([A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4})\b/i;
const CAS_GLOBAL_RE = /\b(\d{2,7}-\d{2}-\d)\b/g;

const IFRA_LINE_RE =
  /\b(?:category|categorie|cat\.?)\s*(11[ab]|10[ab]|5[abcd]|7[ab]|1[0-2]|[1-9])\b(.*)$/i;
const IFRA_CLASS_RE = /^\s*(\d{1,2}[a-dA-D]?)\s+.*:\s*(\d+(?:[.,]\d+)?)\s*%\s*$/i;

const IFRA_CONTEXT_RE =
  /(?:%|no\s*restriction|not\s*restricted|geen\s*beperking|unlimited|prohibited|not\s*permitted|verboden|niet\s*toegestaan|not\s*applicable|n\.?a\.?|finished\s*product|leave[- ]on|rinse[- ]off|lip\b|deodorant|candles?|reed\s*diffusers?)/i;

const CLP_HAZARD_RE =
  /\b(?:chronic|acute|aquatic|skin|eye|repro|stot|aspiration|flam|hazard|regulation|1272\/2008|H\d{3}|EUH\d{3}|CLP)\b/i;

function normalizePct(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10000) / 10000 : null;
}

function isPlaceholderText(v: string): boolean {
  const s = v.trim().toLowerCase();
  return (
    !s ||
    s === '-' ||
    s === ':' ||
    /^no\s+additional\s+information/i.test(s) ||
    /^not\s+(?:available|applicable|determined|classified|regulated)/i.test(s) ||
    /^geen\s+aanvullende\s+informatie/i.test(s) ||
    /^niet\s+(?:beschikbaar|van\s+toepassing)/i.test(s) ||
    /^n\/?a$/i.test(s)
  );
}

/**
 * Haalt bedrijfsnaam uit REACH Rubriek 1.3 of een adresblok (postcode / e-mail / telefoon op pag. 1).
 */
function extractSupplier(lines: string[]): string | null {
  const raw = extractSupplierRaw(lines);
  if (!raw) return null;
  const cleaned = raw
    .replace(/\s*\d{3,}\s*-\s*.*$/, '')
    .replace(/\s*1Doc\b.*$/i, '')
    .trim();
  return cleaned.length >= 2 ? cleaned : null;
}

function extractSupplierRaw(lines: string[]): string | null {
  for (const line of lines.slice(0, 40)) {
    const copy = line.match(/©\s*([^|]{2,60}?)\s*(?:\||$)/);
    if (copy && !isPlaceholderText(copy[1])) return copy[1].trim();
  }
  for (let i = 0; i < Math.min(lines.length, 130); i++) {
    const line = lines[i];
    const sp = line.match(
      /^(?:supplier|company(?:\s+name)?|manufacturer|importer|leverancier|bedrijf|verstrekker)\s*[:\-]\s*(.+)$/i,
    );
    if (sp) {
      const candidate = sp[1].trim();
      if (candidate.length >= 2 && candidate.length <= 100 && !isPlaceholderText(candidate)) {
        return candidate;
      }
    }
  }

  /* REACH Rubriek 1.3 direct gevolgd door bedrijfsnaam */
  for (let i = 0; i < Math.min(lines.length, 90); i++) {
    if (/^(?:1\.3\.?\s*)?(?:details\s+of\s+the\s+supplier|gegevens\s+betreffende\s+de\s+verstrekker)/i.test(lines[i])) {
      for (let j = i + 1; j <= Math.min(i + 4, lines.length - 1); j++) {
        const cand = lines[j].trim();
        if (/^1\.4\.?\b|^section\s+2\b|^rubriek\s+2\b/i.test(cand)) break;
        if (isPlaceholderText(cand)) continue;
        if (/^[A-Za-zÀ-ÿ0-9].{1,80}$/.test(cand) && !/^(?:tel|t\s*\+|e-?mail|www\.|http|\d{4}\s*[A-Z]{2})/i.test(cand)) {
          return cand;
        }
      }
    }
  }

  /* Adresblok-heuristiek op pagina 1 (bij zwevende PDF-tekstkolommen zoals ChemADVISOR/Lisam):
     zoek postcode/e-mail/website en loop omhoog voorbij straat/land om de bedrijfsnaam te vinden. */
  const limit = Math.min(lines.length, 100);
  for (let i = 0; i < limit; i++) {
    const isContactAnchor =
      /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(lines[i]) ||
      /\b\d{4}\s*[A-Z]{2}\b/.test(lines[i]) ||
      /^T\s*\+\d{1,3}[\s\d-]{6,}$/i.test(lines[i]);
    if (!isContactAnchor) continue;

    for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
      const cand = lines[j].trim();
      if (cand.length < 2 || cand.length > 80) continue;
      if (
        /^(?:nederland|netherlands|belgi[eë]|belgium|germany|deutschland|france|united\s+kingdom|usa)$/i.test(cand) ||
        /\b\d{4}\s*[A-Z]{2}\b/.test(cand) ||
        /^T\s*\+\d|^\+\d|@|www\./i.test(cand) ||
        /\d{1,4}[a-z]?$/i.test(cand) /* straat + huisnummer zoals Spoorstraat 57 */
      ) {
        continue;
      }
      if (
        /(?:section|rubriek|safety\s+data|veiligheidsinformatie|according\s+to|contains\s+no|p\d{3}|h\d{3}|eu\s*-\s*en|clp|reach)/i.test(
          cand,
        )
      ) {
        break;
      }
      return cand;
    }
  }

  return null;
}

/**
 * Extraheert sectieregels tussen twee koppen (bijv. SECTION 3 ... SECTION 4).
 */
function sliceSectionLines(lines: string[], startRe: RegExp, endRe: RegExp): string[] | null {
  const startIdx = lines.findIndex((l) => startRe.test(l));
  if (startIdx < 0) return null;
  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (endRe.test(lines[i])) {
      endIdx = i;
      break;
    }
  }
  return lines.slice(startIdx, endIdx);
}

/**
 * Schoont een Rubriek 3-blok op van EC/REACH/Index/CLP-nummers zodat percentages (met of zonder %) zuiver blijven.
 */
function extractPctFromCompositionSlice(slice: string, allowBarePct: boolean): number | null {
  /* Voeg afgebroken registratie-, EC- en CAS-nummers samen ("9000- 45-7" -> "9000-45-7", "01-2119965149- 27" -> "01-2119965149-27") */
  const joined = slice
    .replace(/(\d+)-\s+(\d+(?:-\d+)?)\b/g, '$1-$2')
    /* Verwijder CAS-, EC-, EC Index-, EG-, EINECS- en REACH-identificatienummers (inclusief ; lijsten) */
    .replace(
      /\b(?:CAS|EC|EG|EINECS|Index|REACH)(?:[\s-]*(?:Index|No|Nr|Number|nummer))?\.?\s*[:#-]?\s*[0-9A-Z-]+(?:\s*;\s*[0-9A-Z-]+)*/gi,
      ' ',
    )
    .replace(/\b\d{2}-\d{6,12}-\d{2}\b/g, ' ')
    .replace(/\b\d{3}-\d{3}-\d{2}-\d\b/g, ' ')
    .replace(/\b\d{3}-\d{3}-\d\b/g, ' ')
    .replace(/\b\d{2,7}-\d{2}-\d\b/g, ' ')
    /* Verwijder CLP H-codes en gevarencategorieën */
    .replace(/\b(?:EU)?H\d{3}\b/gi, ' ')
    .replace(/\b(?:Category|Categorie|Chronic|Acute(?:\s+Tox\.?)?|Skin\s+\w+\.?|Eye\s+\w+\.?|Flam\.?\s+\w+\.?|STOT\s+\w+)\s*\d+\b/gi, ' ')
    .replace(/Regulation\s*\(EC\)\s*No\.?\s*1272\/2008/gi, ' ');

  /* 1. Bereik met % (bijv. "1 - < 5%", ">= 10 - <= 25%") */
  const rangePct = joined.match(
    /(?:>=?|≤|≥|<)?\s*\d+(?:[.,]\d+)?\s*%?\s*[-–to]+\s*(?:<=?|≤|<)?\s*(\d+(?:[.,]\d+)?)\s*%/i,
  );
  if (rangePct) return normalizePct(rangePct[1]);

  /* 2. Enkel percentage met % (bijv. ">= 80%", "<= 20%", "0.45%") */
  const singlePct = joined.match(/(?:<=?|>=?|≤|≥|<|>)?\s*(\d+(?:[.,]\d+)?)\s*%/);
  if (singlePct) return normalizePct(singlePct[1]);

  if (!allowBarePct) return null;

  /* 3. Bereik zonder % in een Rubriek 3-tabel waarvan de kolomkop "%" vermeldt */
  const bareRange = joined.match(
    /(?:^|\s)(?:>=?|≤|≥|<)?\s*\d+(?:[.,]\d+)?\s*[-–to]+\s*(?:<=?|≤|<)?\s*(\d+(?:[.,]\d+)?)(?:\s|$)/i,
  );
  if (bareRange) {
    const v = normalizePct(bareRange[1]);
    if (v != null && v > 0) return v;
  }

  /* 4. Los getal in een Rubriek 3-tabelcel (zoals "80 Aquatic Chronic 3" of "<= 20") */
  const bareMatches = [...joined.matchAll(/(?:^|\s)(?:<=?|>=?|≤|≥|<|>)?\s*(\d+(?:[.,]\d+)?)(?=\s|$)/g)];
  for (const m of bareMatches) {
    const v = normalizePct(m[1]);
    if (v != null && v > 0 && v <= 100) return v;
  }

  return null;
}

function resolveConstituentName(cas: string, rowLines: string[], beforeOnSameLine: string): string {
  const knownAllergen = findEuAllergenByCas(cas);
  if (knownAllergen) return knownAllergen.name;

  const catalogHit = findCatalogMatch(cas);
  if (catalogHit) return catalogHit.name;

  /* Probeer naam direct voor het CAS-nummer op dezelfde regel of voorgaande regels in Rubriek 3 */
  const cleanedInline = beforeOnSameLine
    .replace(/\b(?:CAS|EC|EG|REACH|Index|Product\s+identifier|Name)(?:[\s-]*(?:Index|No|Nr|Number|nummer))?\.?\s*[:\-]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanedInline.length >= 3 && !/^(?:no\.?|nr\.?)$/i.test(cleanedInline)) {
    return cleanedInline.slice(0, 80);
  }

  const prevCombined = rowLines
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 2 &&
        !/^(?:CAS|EC|EG|REACH|Index|Name|Product|Classification|Regulation|\[CLP\]|%)/i.test(l) &&
        !CAS_GLOBAL_RE.test(l),
    )
    .join(' ')
    .replace(/-\s+/g, '-')
    .trim();

  if (prevCombined.length >= 3) return prevCombined.slice(0, 80);
  return `CAS ${cas}`;
}

/**
 * Deterministische parser voor IFRA-certificaten en SDS/MSDS-documenten (NL & EN).
 * Ondersteunt zowel enkelvoudige aromachemicaliën (mono-constituent REACH SDS) als parfumolie-mengsels + IFRA-certificaten.
 */
export function parseDocumentText(text: string): ParsedMaterialDocument {
  const clean = text.replace(/\r/g, '\n');
  const lines = clean
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  /* Detecteer IFRA zonder te verwarren met CLP "Category 1/2/3/4" gevarencategorieën */
  const hasExplicitIfra = /\bifra\b/i.test(clean);
  const hasIfraCategoryLine = lines.some((line) => {
    const m = line.match(IFRA_LINE_RE);
    if (!m || !CAT_SET.has(m[1].toUpperCase())) return false;
    const tail = m[2];
    return !CLP_HAZARD_RE.test(line) && IFRA_CONTEXT_RE.test(tail);
  });
  const hasIfraSignals = hasExplicitIfra || hasIfraCategoryLine;

  const hasSdsSignals =
    /\b(?:safety data sheet|veiligheidsinformatieblad|msds)\b/i.test(clean) ||
    /\b(?:section\s*[123]|rubriek\s*[123])\b/i.test(clean) ||
    UFI_RE.test(clean);

  const docType: ParsedMaterialDocument['docType'] =
    hasIfraSignals && hasSdsSignals
      ? 'combined'
      : hasIfraSignals
        ? 'ifra'
        : hasSdsSignals
          ? 'sds'
          : 'unknown';

  let productForm: ParsedMaterialDocument['productForm'] = null;
  if (
    /\b(?:product\s*form|productvorm)\s*[:\-]\s*(?:substance|stof)\b/i.test(clean) ||
    /\bsubstance\s*type\s*[:\-]\s*(?:mono|multi)[-\s]?constituent\b/i.test(clean)
  ) {
    productForm = 'substance';
  } else if (
    /\b(?:product\s*form|productvorm)\s*[:\-]\s*(?:mixture|mengsel)\b/i.test(clean) ||
    UFI_RE.test(clean) ||
    /\b(?:fragrance\s*oil|parfumolie|fragrance\s*compound|geurstofmengsel)\b/i.test(clean)
  ) {
    productForm = 'mixture';
  }

  let name: string | null = null;
  let inci: string | null = null;
  let ufi: string | null = null;
  let density: number | null = null;
  let iupac: string | null = null;
  let formula: string | null = null;
  const ifra: Record<string, number> = {};

  const ufiMatch = clean.match(UFI_RE);
  if (ufiMatch) ufi = ufiMatch[1].toUpperCase();

  /* INCI alleen op PARFUM zetten bij expliciete INCI: PARFUM of een echt parfumolie-mengsel (niet "Fragrance raw material") */
  const explicitInci = clean.match(/\bINCI(?:\s*name)?\s*[:\-]\s*([A-Za-z0-9À-ÿ ,\-()/]{2,80})/i);
  if (explicitInci && !isPlaceholderText(explicitInci[1])) {
    const rawInci = explicitInci[1].trim();
    inci = /^parfum\b|^fragrance\b/i.test(rawInci) ? 'PARFUM' : rawInci.toUpperCase();
  } else if (
    ufi ||
    (productForm !== 'substance' &&
      /\b(?:parfumolie|fragrance\s+(?:oil|concentrate|compound)|geurstofmengsel)\b/i.test(clean))
  ) {
    inci = 'PARFUM';
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!name) {
      const nm = line.match(
        /^(?:product\s*name|product|productnaam|handelsnaam|trade\s*name|material\s*name|fragrance\s*name|substance\s*name|stofnaam|commercial\s*name)\s*[:\-]\s*(.+)$/i,
      );
      if (nm) {
        const cand = nm[1].trim().replace(/[;|]+$/, '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();
        if (cand.length >= 2 && cand.length <= 120 && !isPlaceholderText(cand) && !/^(?:trade\s+product|substance|mixture)$/i.test(cand)) {
          name = cand;
        }
      }
    }

    if (!iupac) {
      const im = line.match(/^IUPAC\s*(?:name)?\s*[:\-]\s*(.+)$/i);
      if (im && !isPlaceholderText(im[1])) iupac = im[1].trim().slice(0, 140);
    }

    if (!formula) {
      const fm = line.match(/^(?:molecular\s*)?formula\s*[:\-]\s*([A-Z][A-Za-z0-9]+)$/i);
      if (fm) formula = fm[1].trim();
    }

    if (density == null) {
      const dm = line.match(
        /(?:relative\s+density|relatieve\s+dichtheid|density|dichtheid|specific\s+gravity)\s*(?:at\s*20\s*°?c)?\s*[:\-]?\s*(\d[.,]\d{2,4})/i,
      );
      if (dm) {
        const d = Number(dm[1].replace(',', '.'));
        if (Number.isFinite(d) && d >= 0.55 && d <= 2.2) density = Math.round(d * 10000) / 10000;
      }
    }

    /* IFRA Categorie-regels (sla CLP-gevarencategorieën uit Rubriek 2/3/16 over) */
    const catMatch = line.match(IFRA_LINE_RE);
    if (catMatch && !CLP_HAZARD_RE.test(line)) {
      const cat = catMatch[1].toUpperCase();
      if (CAT_SET.has(cat)) {
        const sameLineTail = catMatch[2];
        const nextLine = lines[i + 1] ?? '';
        const tail = IFRA_CONTEXT_RE.test(sameLineTail)
          ? sameLineTail
          : hasExplicitIfra && nextLine && !IFRA_LINE_RE.test(nextLine) && !CLP_HAZARD_RE.test(nextLine)
            ? `${sameLineTail} ${nextLine}`
            : sameLineTail;

        if (/\b(?:no\s*restriction|not\s*restricted|geen\s*beperking|unlimited)\b/i.test(tail)) {
          ifra[cat] = 100;
        } else if (/\b(?:prohibited|not\s*permitted|verboden|niet\s*toegestaan)\b/i.test(tail)) {
          ifra[cat] = 0;
        } else {
          const pctMatch = tail.match(/(?:<=?|max\.?)?\s*(\d+(?:[.,]\d+)?)\s*%/i);
          if (pctMatch) {
            const val = normalizePct(pctMatch[1]);
            if (val != null) ifra[cat] = val;
          } else if (hasExplicitIfra && /\b\d+(?:[.,]\d+)?\b/.test(tail) && !/\b(?:amendment|version|section|page|ec|cas)\b/i.test(tail)) {
            const bare = tail.match(/^\s*[:\-–]?\s*(\d+(?:[.,]\d+)?)\s*$/);
            if (bare) {
              const val = normalizePct(bare[1]);
              if (val != null) ifra[cat] = val;
            }
          }
        }
      }
    }
  }

  /* IFRA Class formaat (1Doc/IFRA-certificaat): "1 Products applied to the lips. : 0,0 %" of over twee regels */
  let inIfraSection = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bIFRA\s*(?:QRE|Class|Limitation|standard)/i.test(line) || /maximum\s*use\s*level/i.test(line)) {
      inIfraSection = true;
      continue;
    }
    if (inIfraSection && /^(?:please\s*note|IFRA\s*-|this\s*product\s*contains)/i.test(line)) {
      inIfraSection = false;
      continue;
    }
    if (!inIfraSection) continue;

    // Probeer match op dezelfde regel
    let m = line.match(IFRA_CLASS_RE);
    if (m) {
      const cat = m[1].toUpperCase();
      if (CAT_SET.has(cat)) {
        const val = normalizePct(m[2]);
        if (val != null) ifra[cat] = val;
      }
      continue;
    }

    // Probeer match over twee regels: "12 ... skin." + ": 18.697 %"
    const numMatch = line.match(/^\s*(\d{1,2}[a-dA-D]?)\b/);
    if (numMatch) {
      const cat = numMatch[1].toUpperCase();
      if (CAT_SET.has(cat)) {
        const nextLine = lines[i + 1] ?? '';
        const pctMatch = nextLine.match(/^\s*:\s*(\d+(?:[.,]\d+)?)\s*%/);
        if (pctMatch) {
          const val = normalizePct(pctMatch[1]);
          if (val != null) ifra[cat] = val;
          i++; // skip next line
        }
      }
    }
  }

  /* Fallback naam uit kopregel van de PDF als er geen gelabelde naamregel was (bijv. regel 1 boven "Safety Data Sheet") */
  if (!name) {
    const sdsLineIdx = lines.findIndex((l) => /^(?:safety\s+data\s+sheet|veiligheidsinformatieblad|ifra\s+certificate)/i.test(l));
    if (sdsLineIdx > 0 && sdsLineIdx <= 3) {
      const top = lines[0].trim();
      if (top.length >= 2 && top.length <= 80 && !/^(?:section|page|date)/i.test(top)) {
        name = top;
      }
    }
  }

  const supplier = extractSupplier(lines);

  /* Primaire CAS-nummer zoeken in Rubriek 1 / 3.1 header (vóór Rubriek 2 of in Rubriek 3.1 kop) */
  const section1Lines = sliceSectionLines(lines, /^(?:SECTION|RUBRIEK)\s*1\b/i, /^(?:SECTION|RUBRIEK)\s*2\b/i) ?? lines.slice(0, 60);
  let headerCas: string | null = null;
  for (const line of section1Lines) {
    const cm = line.match(/\bCAS(?:\s*(?:No|Nr|Number|nummer))?\.?(?:\s*EU)?\s*[:\-]\s*(\d{2,7}-\d{2}-\d)\b/i);
    if (cm && isValidCas(cm[1])) {
      headerCas = cm[1];
      break;
    }
  }
  if (!headerCas) {
    const sec3HeaderLines = sliceSectionLines(lines, /^(?:3\.1\.?\s*Substances|3\.1\.?\s*Stoffen)/i, /^(?:Name\s+Product\s+identifier|SECTION\s*4|RUBRIEK\s*4)/i);
    for (const line of sec3HeaderLines ?? []) {
      const cm = line.match(/\bCAS(?:\s*(?:No|Nr|Number|nummer))?\.?\s*[:\-]\s*(\d{2,7}-\d{2}-\d)\b/i);
      if (cm && isValidCas(cm[1])) {
        headerCas = cm[1];
        break;
      }
    }
  }
  if (!headerCas) {
    for (const line of lines) {
      const cm = line.match(/\bCAS\s*(?:No|Nr|Number|nummer)?\.?\s*EU\s*[:\-]\s*(\d{2,7}-\d{2}-\d)\b/i);
      if (cm && isValidCas(cm[1])) {
        headerCas = cm[1];
        break;
      }
    }
  }

  /* Rubriek 3 samenstelling (constituents + EU-allergenen) */
  const section3Lines = sliceSectionLines(lines, /^(?:SECTION|RUBRIEK)\s*3\b/i, /^(?:SECTION|RUBRIEK)\s*4\b/i);
  const rawCompLines = section3Lines ?? lines;
  const compLines: string[] = [];
  for (let i = 0; i < rawCompLines.length; i++) {
    let cur = rawCompLines[i];
    while (
      i + 1 < rawCompLines.length &&
      /\d-$/.test(cur) &&
      /^\d+(?:-\d+)?\b/.test(rawCompLines[i + 1])
    ) {
      cur = `${cur}${rawCompLines[i + 1]}`;
      i++;
    }
    compLines.push(cur);
  }
  const headerHasPctSymbol = Boolean(
    section3Lines?.some((l) => /\b%\b|conc(?:entration)?\.?\s*\(?%\)?|weight\s*%/i.test(l)),
  );

  const constituentMap = new Map<string, ParsedConstituent>();

  for (let i = 0; i < compLines.length; i++) {
    const line = compLines[i];
    const casMatches = [...line.matchAll(CAS_GLOBAL_RE)];
    const validHits = casMatches.filter((m) => isValidCas(m[1]));
    if (!validHits.length) continue;

    /* Bouw voorwaartse rij-slice tot het volgende CAS-nummer of einde van de tabel */
    const forwardLines: string[] = [line];
    for (let k = i + 1; k < Math.min(i + 7, compLines.length); k++) {
      const nextL = compLines[k];
      if (/^(?:Full\s+text|Volledige\s+tekst|SECTION|RUBRIEK)/i.test(nextL)) break;
      const nextHasCas = [...nextL.matchAll(CAS_GLOBAL_RE)].some((m) => isValidCas(m[1]));
      if (nextHasCas) break;
      forwardLines.push(nextL);
    }

    /* Kijk max 2 regels terug voor chemische/IUPAC naam als CAS aan het begin van de regel staat */
    const backwardLines: string[] = [];
    for (let k = i - 1; k >= Math.max(0, i - 2); k--) {
      const prevL = compLines[k];
      if (/^(?:SECTION|RUBRIEK|3\.[12]\.|\[CLP\]|Name\s+Product)/i.test(prevL)) break;
      const prevHasCas = [...prevL.matchAll(CAS_GLOBAL_RE)].some((m) => isValidCas(m[1]));
      if (prevHasCas || /\bH\d{3}\b/.test(prevL) || /\bAquatic\s+\w+\s+\d\b/i.test(prevL)) break;
      backwardLines.unshift(prevL);
    }

    /* Onderscheid één ingrediënt met meerdere synoniem-CAS-nummers ("CAS-No.: 5932-68-3; 97-54-1")
       van een losse regel met meerdere ingrediënten+percentages op één regel ("Linalool 78-70-6 2%, Limonene 5989-27-5 1%"). */
    const isSynonymCasList =
      validHits.length > 1 && !/%/.test(line.slice(validHits[0].index!));

    const hitsToProcess = isSynonymCasList
      ? [
          validHits.find((h) => STARTER_ALLERGEN_CAS.has(h[1])) ??
            validHits.find((h) => Boolean(findEuAllergenByCas(h[1]))) ??
            validHits[0],
        ]
      : validHits;

    for (let hIdx = 0; hIdx < hitsToProcess.length; hIdx++) {
      const cas = hitsToProcess[hIdx][1];
      const casPos = hitsToProcess[hIdx].index!;
      const nextCasPos = !isSynonymCasList ? hitsToProcess[hIdx + 1]?.index : undefined;

      let sliceText: string;
      if (!isSynonymCasList && hitsToProcess.length > 1) {
        sliceText = line.slice(casPos + cas.length, nextCasPos);
      } else {
        const lastHit = validHits[validHits.length - 1];
        const tailStart = lastHit.index! + lastHit[1].length;
        const afterCasOnLine = line.slice(tailStart);
        sliceText = [afterCasOnLine, ...forwardLines.slice(1)].join(' ');
      }

      const pct = extractPctFromCompositionSlice(
        sliceText,
        Boolean(section3Lines && (headerHasPctSymbol || /CAS-No\.?/i.test(line))),
      );
      if (pct == null || pct <= 0) continue;

      const firstCasPos = validHits[0].index!;
      const beforeOnSameLine = line.slice(0, isSynonymCasList ? firstCasPos : casPos);
      const labelName = resolveConstituentName(cas, backwardLines, beforeOnSameLine);
      const isAllergen = Boolean(findEuAllergenByCas(cas));

      const prev = constituentMap.get(cas);
      if (!prev || pct > prev.pct) {
        constituentMap.set(cas, { name: labelName, cas, pct, isAllergen });
      }
    }
  }

  /* De stof zelf (bijv. "Elemi resinoid pure 100%") is geen bestanddeel van zichzelf. */
  if (!headerCas) {
    const self = [...constituentMap.values()].find((c) => c.pct >= 100);
    if (self) headerCas = self.cas;
  }
  if (headerCas) constituentMap.delete(headerCas);

  /* Losse 1Doc-regels als "METHYLEUGENOL 93-15-2 :0.3530 %" (Annex/IFRA-stoffen) */
  for (const line of lines) {
    const m = line.match(/^([A-Z][A-Z0-9 ,()'-]{2,60}?)\s+(\d{2,7}-\d{2}-\d)\s*:\s*(\d+(?:[.,]\d+)?)\s*%/);
    if (!m || !isValidCas(m[2]) || m[2] === headerCas) continue;
    const pct = normalizePct(m[3]);
    if (pct == null || pct <= 0) continue;
    const known = findEuAllergenByCas(m[2]);
    constituentMap.set(m[2], { name: known?.name ?? titleCase(m[1]), cas: m[2], pct, isAllergen: Boolean(known) });
  }

  /* Exacte allergenendeclaratie heeft voorrang op bovengrenzen uit Sectie 3. */
  const declared = extractDeclaredAllergens(lines).filter((a) => a.cas !== headerCas);
  for (const a of declared) {
    const base = normName(a.name).split(' ')[0];
    for (const [k, c] of constituentMap) {
      if (k !== a.cas && c.isAllergen && normName(c.name).split(' ')[0] === base) constituentMap.delete(k);
    }
    constituentMap.set(a.cas, { name: a.name, cas: a.cas, pct: a.pct, isAllergen: true });
  }

  const constituents = [...constituentMap.values()]
    .filter((c) => c.cas !== headerCas && c.pct < 100)
    .sort((a, b) => b.pct - a.pct);
  const allergenSource: ParsedMaterialDocument['allergenSource'] = declared.length
    ? 'declared'
    : constituents.some((c) => c.isAllergen)
      ? 'composition'
      : null;
  const allergens = declared.length
    ? declared
    : constituents
        .filter((c) => c.isAllergen)
        .map(({ name: aName, cas: aCas, pct }) => ({ name: aName, cas: aCas, pct }));

  /* Bepaal definitieve primaire CAS voor enkelvoudige stoffen (behou ook als Rubriek 3 bijproducten/isomeren toont) */
  const allCasList = [...new Set([...clean.matchAll(CAS_GLOBAL_RE)].map((m) => m[1]).filter(isValidCas))];
  const isClearMixture = productForm === 'mixture' || Boolean(ufi) || inci === 'PARFUM';
  let primaryCas: string | null = null;
  if (!isClearMixture) {
    if (headerCas) {
      primaryCas = headerCas;
    } else if (allCasList.length === 1) {
      primaryCas = allCasList[0];
    } else if (productForm === 'substance' && constituents.length > 0 && constituents[0].pct >= 50) {
      primaryCas = constituents[0].cas;
    }
  }

  let kind: MaterialKind | null = null;
  if (isClearMixture) {
    kind = 'fragrance_oil';
  } else if (
    /\b(?:essential\s*oil|etherische\s*olie|peel\s*oil|flower\s*oil|wood\s*oil|leaf\s*oil|resinoid|absolute|natural\s+aromatic\s+raw\s+material)\b/i.test(clean) ||
    (primaryCas != null && /^(?:8\d{3}|9\d{3,4})-\d{2}-\d$/.test(primaryCas))
  ) {
    kind = 'essential';
  } else if (
    name &&
    /\b(?:dipropylene\s*glycol|ethanol|isopropyl\s*myristate|triethyl\s*citrate|oplosmiddel|solvent)\b/i.test(name)
  ) {
    kind = 'solvent';
  } else if (primaryCas || productForm === 'substance') {
    kind = 'aroma';
  } else if (Object.keys(ifra).length > 0 || allergens.length > 0) {
    kind = 'fragrance_oil';
  }

  const notes: string[] = [];
  if (Object.keys(ifra).length) notes.push(`ifra:${Object.keys(ifra).length}`);
  if (allergens.length) notes.push(`allergens:${allergens.length}`);
  if (constituents.length) notes.push(`constituents:${constituents.length}`);
  if (ufi) notes.push(`ufi:${ufi}`);

  return {
    docType,
    productForm,
    kind,
    name,
    supplier,
    inci,
    cas: primaryCas,
    ufi,
    density,
    iupac,
    formula,
    ifra,
    ifraAmendment: Object.keys(ifra).length ? extractIfraAmendment(clean) : null,
    odor: extractOdor(lines),
    allergenSource,
    allergens,
    constituents,
    notes,
  };
}
