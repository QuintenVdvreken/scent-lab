import type { MaterialRow, Tier } from '@/lib/types/materials';
import {
  EU_ALLERGENS,
  findCatalogMatch,
  findEuAllergenByCas,
  isComplexNaturalOrSpecialty,
  isFurocoumarinFreeName,
  isSchiffBase,
  solventDensity,
} from '@/lib/materials/catalog';

export const IFRA_CATS = ['1', '2', '3', '4', '5A', '5B', '5C', '5D', '6', '7A', '7B', '8', '9', '10A', '10B', '11A', '11B', '12'];

export type CsvTargetField =
  | 'ignore'
  | 'name'
  | 'cas'
  | 'inci'
  | 'material_type'
  | 'supplier_name'
  | 'note_position'
  | 'family'
  | 'odor_desc'
  | 'dilution_pct'
  | 'solvent'
  | 'is_solvent'
  | 'price'
  | 'pack_g'
  | 'stock_g'
  | 'unit'
  | 'lot_code'
  | 'density'
  | 'strength'
  | 'tenacity_hours'
  | 'ifra_all'
  | 'allergens';

export type CsvUnit = 'g' | 'kg' | 'mg' | 'ml' | 'l';

export type CsvEntryWarning =
  | 'ml_converted'
  | 'ml_default_density'
  | 'unmatched'
  | 'fcr_check_ifra'
  | 'natural_check_ifra'
  | 'schiff_check_ifra';

export type CsvDelimiter = ',' | ';' | '\t' | '|';

export interface ParsedCsvTable {
  delimiter: CsvDelimiter;
  headers: string[];
  rows: string[][];
  records: Record<string, string>[];
}

export type MaterialInsert = Omit<MaterialRow, 'id' | 'parent_id'>;

export interface ParsedMaterialEntry {
  material: MaterialInsert;
  stockG: number | null;
  rawQty: number | null;
  rawUnit: CsvUnit | null;
  stockEstimated: boolean;
  lotCode: string | null;
  materialType: string | null;
  catalogMatched: boolean;
  warnings: CsvEntryWarning[];
}

const DELIMITERS: CsvDelimiter[] = [';', ',', '\t', '|'];
const CAS_RE = /\b(\d{2,7}-\d{2}-\d)\b/;
const NO_LIMIT_RE = /^(no\s*(limit|restriction|standard)|unrestricted|not\s*restricted|geen\s*(limiet|beperking|standaard)|onbeperkt|vrij|nr)$/i;

/** Parses flexible numbers including European commas, currency symbols, units, and %. */
export function numFlex(raw?: string | null): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/[€$£¥%]/g, '').replace(/\b(eur|usd|gbp|gram|grams|gr|g|ml|uur|hours|hrs|h)\b/gi, '').trim();
  const match = s.match(/-?\d[\d.,\s']*/);
  if (!match) return null;
  let nStr = match[0].replace(/[\s']/g, '');
  if (nStr.includes(',') && nStr.includes('.')) {
    if (nStr.lastIndexOf(',') > nStr.lastIndexOf('.')) {
      nStr = nStr.replace(/\./g, '').replace(',', '.');
    } else {
      nStr = nStr.replace(/,/g, '');
    }
  } else if (nStr.includes(',')) {
    nStr = nStr.replace(',', '.');
  }
  const n = Number(nStr);
  return Number.isFinite(n) ? n : null;
}

/** Normalizes an explicit unit token like "ml", "g", "gram", "kg", "mg", "l". */
export function parseUnitToken(raw?: string | null): CsvUnit | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/\.+$/, '');
  if (!s) return null;
  if (/^(ml|milliliter|milliliters|millilitre|millilitres|cc|cm3)$/.test(s)) return 'ml';
  if (/^(l|lt|ltr|liter|liters|litre|litres)$/.test(s)) return 'l';
  if (/^(kg|kilo|kilogram|kilograms)$/.test(s)) return 'kg';
  if (/^(mg|milligram|milligrams)$/.test(s)) return 'mg';
  if (/^(g|gr|gram|grams|grammen)$/.test(s)) return 'g';
  return null;
}

/** Extracts an inline unit from a quantity string like "10 ml" or "0.5 kg". */
function detectInlineUnit(raw?: string | null): CsvUnit | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/\bkg\b/i.test(s) || /\bkilo(?:gram)?s?\b/i.test(s)) return 'kg';
  if (/\bmg\b/i.test(s) || /\bmilligrams?\b/i.test(s)) return 'mg';
  if (/\bml\b/i.test(s) || /\bmillilit(?:er|re)s?\b/i.test(s)) return 'ml';
  if (/\b(?:l|ltr|lit(?:er|re)s?)\b/i.test(s)) return 'l';
  if (/\b(?:g|gr|grams?|grammen)\b/i.test(s)) return 'g';
  return null;
}

/** Parses weight strings (converting kg -> g and mg -> g when explicit). */
export function parseWeightGrams(raw?: string | null): number | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const base = numFlex(s);
  if (base == null || base < 0) return null;
  const inline = detectInlineUnit(s);
  if (inline === 'kg') return Math.round(base * 1000 * 1000) / 1000;
  if (inline === 'mg') return Math.round((base / 1000) * 1000) / 1000;
  return base;
}

function parseRowsWithDelimiter(text: string, sep: CsvDelimiter): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = '';
  let inQuotes = false;

  const pushRow = () => {
    cur.push(field);
    field = '';
    if (cur.some((cell) => cell.trim() !== '')) rows.push(cur.map((c) => c.trim()));
    cur = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === sep) {
      cur.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      pushRow();
    } else {
      field += c;
    }
  }
  pushRow();
  return rows;
}

function detectDelimiter(text: string): { sep: CsvDelimiter; body: string } {
  let clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/);
  const firstLine = lines[0].trim();
  const sepMatch = firstLine.match(/^sep=(.|\\t)$/i);
  if (sepMatch) {
    const rawSep = sepMatch[1] === '\\t' ? '\t' : sepMatch[1];
    clean = lines.slice(1).join('\n');
    if (DELIMITERS.includes(rawSep as CsvDelimiter)) {
      return { sep: rawSep as CsvDelimiter, body: clean };
    }
  }

  const sample = lines.filter((l) => l.trim().length > 0).slice(0, 12).join('\n');
  let bestSep: CsvDelimiter = ',';
  let bestScore = -1;

  for (const sep of DELIMITERS) {
    const parsed = parseRowsWithDelimiter(sample, sep);
    const multiCol = parsed.filter((r) => r.length > 1);
    if (!multiCol.length) continue;
    const avgCols = multiCol.reduce((sum, r) => sum + r.length, 0) / multiCol.length;
    const counts = new Map<number, number>();
    for (const r of multiCol) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    const consistency = Math.max(...counts.values()) / multiCol.length;
    const score = multiCol.length * avgCols * (0.5 + consistency);
    if (score > bestScore) {
      bestScore = score;
      bestSep = sep;
    }
  }

  return { sep: bestSep, body: clean };
}

/**
 * Parses CSV/TSV/semicolon/pipe tables, skipping optional title rows before the real header.
 */
export function parseFlexibleTable(text: string): ParsedCsvTable {
  const { sep, body } = detectDelimiter(text);
  const rawRows = parseRowsWithDelimiter(body, sep);
  if (rawRows.length < 2) {
    return { delimiter: sep, headers: [], rows: [], records: [] };
  }

  // Skip leading single-cell title/banner lines if a multi-column header follows
  let headerIdx = 0;
  if (rawRows[0].filter(Boolean).length === 1) {
    const nextMulti = rawRows.slice(1, 5).findIndex((r) => r.filter(Boolean).length >= 2);
    if (nextMulti >= 0) headerIdx = nextMulti + 1;
  }

  const headerRow = rawRows[headerIdx];
  const dataRows = rawRows.slice(headerIdx + 1);
  const maxCols = Math.max(headerRow.length, ...dataRows.map((r) => r.length));

  const seen = new Map<string, number>();
  const headers: string[] = [];
  for (let i = 0; i < maxCols; i++) {
    const base = (headerRow[i] ?? '').trim() || `Column ${i + 1}`;
    const key = base.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    headers.push(count === 1 ? base : `${base} (${count})`);
  }

  const normalizedRows = dataRows.map((r) => headers.map((_, i) => (r[i] ?? '').trim()));
  const records = normalizedRows.map((r) =>
    Object.fromEntries(headers.map((h, i) => [h.toLowerCase(), r[i]])),
  );

  return { delimiter: sep, headers, rows: normalizedRows, records };
}

function normHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[€$£%#:/\\_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HEADER_SYNONYMS: Record<Exclude<CsvTargetField, 'ignore'>, string[]> = {
  name: [
    'name', 'naam', 'material', 'materiaal', 'raw material', 'grondstof', 'ingredient', 'product',
    'product name', 'productnaam', 'scent', 'geur', 'geurstof', 'aroma', 'substance', 'stof',
    'title', 'titel', 'item', 'oil', 'olie', 'essence',
  ],
  cas: ['cas', 'cas no', 'cas nr', 'cas number', 'cas nummer', 'casnr', 'cas num', 'cas id'],
  inci: ['inci', 'inci name', 'inci naam'],
  material_type: ['type', 'soort', 'kind', 'material type', 'class', 'klasse', 'vorm', 'form', 'nature'],
  supplier_name: ['supplier', 'leverancier', 'leverancier set', 'vendor', 'brand', 'merk', 'fabrikant', 'manufacturer', 'source', 'bron', 'shop', 'winkel', 'huis', 'house', 'set', 'kit'],
  note_position: ['note position', 'note', 'noot', 'piramide', 'pyramid', 'tier', 'laag', 'positie', 'position', 'level', 'top heart base', 'note tier'],
  family: ['family', 'familie', 'geurfamilie', 'scent family', 'olfactive', 'olfactive family', 'accord', 'akkoord', 'category', 'categorie', 'group', 'groep'],
  odor_desc: ['odor desc', 'odour desc', 'odor description', 'odour description', 'odor', 'odour', 'description', 'beschrijving', 'omschrijving', 'geurprofiel', 'scent profile', 'profile', 'profiel', 'notes', 'notities', 'opmerking', 'opmerkingen', 'comments', 'comment', 'smell', 'aroma profile'],
  dilution_pct: ['dilution pct', 'dilution', 'verdunning', 'conc', 'concentration', 'concentratie', 'purity', 'zuiverheid', 'pct', 'percentage'],
  solvent: ['solvent', 'oplosmiddel', 'carrier', 'drager', 'diluent'],
  is_solvent: ['is solvent', 'solvent?', 'oplosmiddel?', 'carrier?'],
  price: ['price', 'prijs', 'cost', 'kosten', 'aankoopprijs', 'unit price', 'stukprijs', 'bedrag', 'eur', 'usd'],
  pack_g: ['pack g', 'pack', 'pack size', 'verpakking', 'package', 'bottle', 'fles', 'size', 'inhoud', 'content', 'unit weight', 'gewicht', 'weight'],
  stock_g: ['stock g', 'stock', 'voorraad', 'voorraad g', 'qty', 'quantity', 'aantal', 'hoeveelheid', 'in stock', 'on hand', 'available', 'beschikbaar', 'gram', 'grams', 'remaining', 'rest', 'saldo', 'amount', 'volume'],
  unit: ['unit', 'eenheid', 'uom', 'measure', 'maat', 'units', 'eenheden'],
  lot_code: ['lot code', 'lot', 'lot nr', 'lot number', 'batch', 'batch nr', 'charge'],
  density: ['density', 'dichtheid', 'sg', 'specific gravity', 'soortelijk gewicht'],
  strength: ['strength', 'sterkte', 'intensity', 'intensiteit', 'impact', 'kracht', 'power'],
  tenacity_hours: ['tenacity hours', 'tenacity', 'houdbaarheid', 'longevity', 'hours', 'uren', 'duur', 'substantivity'],
  ifra_all: ['ifra', 'ifra 4', 'ifra cat 4', 'ifra max', 'max ifra', 'cat 4', 'cat4', 'max pct', 'max', 'limit', 'limiet', 'ifra limit'],
  allergens: ['allergens', 'allergenen', 'allergen', 'eu allergens'],
};

/**
 * Automatically maps arbitrary CSV column headers (plus value pattern sniffing) to Scent Lab fields.
 */
export function suggestColumnMapping(headers: string[], sampleRows: string[][] = []): CsvTargetField[] {
  const result: CsvTargetField[] = headers.map(() => 'ignore');
  const used = new Set<CsvTargetField>();

  const claim = (idx: number, field: Exclude<CsvTargetField, 'ignore'>) => {
    if (field !== 'odor_desc' && used.has(field)) return;
    if (field === 'odor_desc' && used.has('odor_desc')) return;
    result[idx] = field;
    used.add(field);
  };

  // Pass 1: exact synonym match
  headers.forEach((h, idx) => {
    const n = normHeader(h);
    if (!n) return;
    if (/^ifra\s*(1|2|3|4|5a|5b|5c|5d|6|7a|7b|8|9|10a|10b|11a|11b|12)$/i.test(n)) {
      if (n.endsWith('4')) claim(idx, 'ifra_all');
      return;
    }
    for (const [field, synonyms] of Object.entries(HEADER_SYNONYMS) as [Exclude<CsvTargetField, 'ignore'>, string[]][]) {
      if (synonyms.includes(n)) {
        claim(idx, field);
        break;
      }
    }
  });

  // Pass 2: fuzzy substring match for remaining unmapped columns
  headers.forEach((h, idx) => {
    if (result[idx] !== 'ignore') return;
    const n = normHeader(h);
    if (!n) return;
    for (const [field, synonyms] of Object.entries(HEADER_SYNONYMS) as [Exclude<CsvTargetField, 'ignore'>, string[]][]) {
      if (used.has(field)) continue;
      if (synonyms.some((syn) => syn.length >= 3 && (n.includes(syn) || syn.includes(n)))) {
        claim(idx, field);
        break;
      }
    }
  });

  // Pass 3: value-based sniffing for unmapped columns (CAS, note tier, name fallback)
  if (!used.has('cas')) {
    headers.forEach((_, idx) => {
      if (result[idx] !== 'ignore' || used.has('cas')) return;
      const vals = sampleRows.slice(0, 8).map((r) => (r[idx] ?? '').trim()).filter(Boolean);
      if (vals.length > 0 && vals.filter((v) => CAS_RE.test(v)).length >= Math.ceil(vals.length * 0.6)) {
        claim(idx, 'cas');
      }
    });
  }

  if (!used.has('note_position')) {
    headers.forEach((_, idx) => {
      if (result[idx] !== 'ignore' || used.has('note_position')) return;
      const vals = sampleRows.slice(0, 8).map((r) => (r[idx] ?? '').trim()).filter(Boolean);
      if (vals.length > 0 && vals.filter((v) => parseTierValue(v) != null).length >= Math.ceil(vals.length * 0.6)) {
        claim(idx, 'note_position');
      }
    });
  }

  if (!used.has('unit')) {
    headers.forEach((_, idx) => {
      if (result[idx] !== 'ignore' || used.has('unit')) return;
      const vals = sampleRows.slice(0, 8).map((r) => (r[idx] ?? '').trim()).filter(Boolean);
      if (vals.length > 0 && vals.filter((v) => parseUnitToken(v) != null).length >= Math.ceil(vals.length * 0.7)) {
        claim(idx, 'unit');
      }
    });
  }

  if (!used.has('name')) {
    const firstTextIdx = headers.findIndex((_, idx) => result[idx] === 'ignore');
    if (firstTextIdx >= 0) claim(firstTextIdx, 'name');
  }

  return result;
}

const POS_MAP: Record<string, Tier> = {
  top: 'top', t: 'top', kop: 'top', head: 'top', tete: 'top', topnote: 'top',
  heart: 'heart', h: 'heart', hart: 'heart', mid: 'heart', m: 'heart', middle: 'heart', midden: 'heart', coeur: 'heart', core: 'heart',
  base: 'base', b: 'base', basis: 'base', fond: 'base', bottom: 'base', drydown: 'base',
};

export function parseTierValue(raw?: string | null): Tier | null {
  if (!raw) return null;
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(note|notes|noot|noten)\b/g, ' ')
    .trim();
  for (const token of clean.split(/[/,;|\-\s]+/)) {
    if (POS_MAP[token]) return POS_MAP[token];
  }
  return null;
}

export function parseStrengthValue(raw?: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/(very\s*strong|zeer\s*sterk|extreme|potent|intense)/i.test(s)) return 4;
  if (/(strong|sterk|high|hoog)/i.test(s)) return 3;
  if (/(med|medium|gemiddeld|normaal|moderate)/i.test(s)) return 2;
  if (/(low|light|weak|zwak|licht)/i.test(s)) return 1;
  const n = numFlex(s);
  if (n == null || n <= 0) return null;
  if (n <= 4) return Math.round(n);
  if (n <= 10) return Math.max(1, Math.min(4, Math.round(n / 2.5)));
  return 4;
}

export function parseTenacityValue(raw?: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  const n = numFlex(s);
  if (n == null || n < 0) return null;
  if (/\b(day|days|dag|dagen|d)\b/i.test(s)) return Math.round(n * 24 * 10) / 10;
  if (/\b(week|weeks|weken|wk)\b/i.test(s)) return Math.round(n * 168 * 10) / 10;
  return n;
}

export function parseDilutionAndSolvent(raw?: string | null): { dilutionPct: number; solvent: string | null } {
  if (!raw) return { dilutionPct: 100, solvent: null };
  const s = raw.trim();
  if (!s) return { dilutionPct: 100, solvent: null };
  if (/^(pure|neat|puur|100%?)$/i.test(s)) return { dilutionPct: 100, solvent: null };
  const pct = numFlex(s);
  const dilutionPct = pct != null && pct > 0 && pct <= 100 ? pct : 100;
  const solvMatch = s.match(/\b(?:in|@|met|with)\s+([a-z0-9\s.-]{2,40})$/i)
    ?? s.match(/%\s*([a-z]{2,24})$/i);
  const solvent = solvMatch ? solvMatch[1].trim() : null;
  return { dilutionPct, solvent };
}

const ALLERGEN_CAS_BY_NAME = new Map<string, { name: string; cas: string }>(
  EU_ALLERGENS.map(([name, cas]) => [name.toLowerCase(), { name, cas }]),
);

export function parseAllergensFlexible(raw?: string | null): { name: string; cas: string; pct: number }[] | null {
  if (!raw) return null;
  const out: { name: string; cas: string; pct: number }[] = [];
  for (const part of raw.split(/[\n;,]+/)) {
    const line = part.trim();
    if (!line) continue;
    if (line.includes('|')) {
      const [name, cas, pct] = line.split('|').map((x) => x.trim());
      const n = numFlex(pct);
      if (name && cas && n != null && n >= 0 && n <= 100) {
        out.push({ name, cas, pct: n });
      }
      continue;
    }
    const casMatch = line.match(CAS_RE);
    const pctMatch = line.match(/(\d+(?:[.,]\d+)?)\s*%?\s*$/);
    const pct = pctMatch ? numFlex(pctMatch[1]) : null;
    if (pct == null || pct < 0 || pct > 100) continue;
    const label = line
      .replace(CAS_RE, '')
      .replace(/(\d+(?:[.,]\d+)?)\s*%?\s*$/, '')
      .replace(/[():]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (casMatch && label) {
      out.push({ name: label, cas: casMatch[1], pct });
    } else if (label) {
      const known = ALLERGEN_CAS_BY_NAME.get(label.toLowerCase())
        ?? [...ALLERGEN_CAS_BY_NAME.entries()].find(([k]) => k.includes(label.toLowerCase()) || label.toLowerCase().includes(k))?.[1];
      if (known) out.push({ name: known.name, cas: known.cas, pct });
    }
  }
  return out.length ? out : null;
}

export function parseIfraFlexible(raw?: string | null): Record<string, number> | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^(no limit|geen limiet|unlimited|unrestricted|nl)$/i.test(s)) return { '4': 100 };
  if (s.includes('=')) {
    const out: Record<string, number> = {};
    for (const part of s.split(/[,;\n]/)) {
      const [k, v] = part.split('=');
      const cat = k.trim().toUpperCase();
      const n = numFlex(v);
      if (IFRA_CATS.includes(cat) && n != null && n >= 0) out[cat] = n;
    }
    return Object.keys(out).length ? out : null;
  }
  const single = numFlex(s);
  if (single != null && single >= 0 && single <= 100) return { '4': single };
  return null;
}

const yes = (s?: string) => ['1', 'true', 'ja', 'yes', 'x', 'y', 'solvent', 'oplosmiddel', 'carrier'].includes((s ?? '').trim().toLowerCase());

/**
 * Converts a raw row + explicit column mapping into a complete material insert + optional initial stock lot.
 * Automatically enriches missing fields (CAS, INCI, note position, family, strength, density, odor, EU allergen)
 * from the curated perfumery catalog without ever overwriting values present in the CSV.
 */
export function buildMaterialEntryFromCells(
  cells: string[],
  headers: string[],
  mapping: CsvTargetField[],
  options?: { autoEnrich?: boolean },
): ParsedMaterialEntry | null {
  const autoEnrich = options?.autoEnrich !== false;
  const fields: Partial<Record<CsvTargetField, string>> = {};
  const ifra: Record<string, number> = {};

  for (let i = 0; i < mapping.length; i++) {
    const val = (cells[i] ?? '').trim();
    if (!val) continue;
    const target = mapping[i];
    const normH = normHeader(headers[i] ?? '');
    const ifraCatMatch = normH.match(/^ifra\s*(1|2|3|4|5a|5b|5c|5d|6|7a|7b|8|9|10a|10b|11a|11b|12)$/i);
    if (ifraCatMatch) {
      const cat = ifraCatMatch[1].toUpperCase();
      if (NO_LIMIT_RE.test(val)) {
        ifra[cat] = 100;
      } else {
        const n = numFlex(val);
        if (n != null && n >= 0 && n <= 100) ifra[cat] = n;
      }
      continue;
    }
    if (target === 'ignore') continue;
    if (target === 'odor_desc' && fields.odor_desc) {
      fields.odor_desc = `${fields.odor_desc}; ${val}`;
    } else if (!fields[target]) {
      fields[target] = val;
    }
  }

  const name = (fields.name ?? '').trim();
  if (!name) return null;

  const materialType = fields.material_type?.trim() || null;
  const casMatch = fields.cas?.match(CAS_RE);
  const rawCas = casMatch ? casMatch[1] : fields.cas?.trim() || null;

  const catalog = autoEnrich
    ? (rawCas ? findCatalogMatch(rawCas) : null) ?? findCatalogMatch(name)
    : null;

  const cas = rawCas ?? catalog?.cas ?? null;
  const euAllergen = autoEnrich && cas ? findEuAllergenByCas(cas) : null;

  const dilParsed = parseDilutionAndSolvent(fields.dilution_pct);
  const solvent = fields.solvent?.trim() || dilParsed.solvent || null;

  const ifraFromCol = parseIfraFlexible(fields.ifra_all);
  const mergedIfra = { ...(ifraFromCol ?? {}), ...ifra };
  const explicitNoLimit =
    Object.keys(mergedIfra).length === 0 && NO_LIMIT_RE.test((fields.ifra_all ?? '').trim());

  const rawNotePos = parseTierValue(fields.note_position);
  const typeIsSolvent = /^(solvent|oplosmiddel|carrier|drager|diluent)$/i.test(materialType ?? '');
  const familyIsSolvent = /^(solvent|oplosmiddel|carrier|drager)$/i.test(fields.family ?? '')
    || /^(solvent|oplosmiddel|carrier|drager)$/i.test(fields.note_position ?? '');
  const isSolvent = yes(fields.is_solvent) || familyIsSolvent || typeIsSolvent || Boolean(!fields.is_solvent && catalog?.solvent);

  const rawDensity = numFlex(fields.density);
  const density = rawDensity ?? catalog?.density ?? null;

  const rawQty = numFlex(fields.stock_g);
  const unitFromCol = parseUnitToken(fields.unit);
  const rawUnit: CsvUnit | null = unitFromCol ?? detectInlineUnit(fields.stock_g) ?? (rawQty != null ? 'g' : null);

  let stockG: number | null = null;
  let stockEstimated = false;
  const warnings: CsvEntryWarning[] = [];

  if (rawQty != null && rawQty > 0) {
    if (rawUnit === 'kg') {
      stockG = Math.round(rawQty * 1000 * 1000) / 1000;
    } else if (rawUnit === 'mg') {
      stockG = Math.round((rawQty / 1000) * 1000) / 1000;
    } else if (rawUnit === 'ml' || rawUnit === 'l') {
      const ml = rawUnit === 'l' ? rawQty * 1000 : rawQty;
      const baseDensity = density ?? 0.9;
      const effectiveDensity =
        dilParsed.dilutionPct < 100 && solvent
          ? (dilParsed.dilutionPct / 100) * baseDensity + (1 - dilParsed.dilutionPct / 100) * solventDensity(solvent)
          : baseDensity;
      stockG = Math.round(ml * effectiveDensity * 100) / 100;
      stockEstimated = true;
      warnings.push(density != null ? 'ml_converted' : 'ml_default_density');
    } else {
      stockG = Math.round(rawQty * 1000) / 1000;
    }
  }

  let allergens = parseAllergensFlexible(fields.allergens);
  if (!allergens && autoEnrich && cas && (euAllergen || catalog?.allergen)) {
    /* v8 ignore next -- data: every catalog entry flagged as allergen has an INCI name today */
    const label = catalog?.inci ?? euAllergen?.name ?? catalog?.name ?? name;
    allergens = [{ name: label, cas, pct: 100 }];
  }

  if (autoEnrich && !catalog && !rawCas) {
    warnings.push('unmatched');
  }
  if (isFurocoumarinFreeName(name) && !Object.keys(mergedIfra).length) {
    warnings.push('fcr_check_ifra');
  } else if (isSchiffBase(name, cas) && !Object.keys(mergedIfra).length) {
    warnings.push('schiff_check_ifra');
  } else if (isComplexNaturalOrSpecialty(name, cas, materialType) && !Object.keys(mergedIfra).length) {
    warnings.push('natural_check_ifra');
  }

  const rawPack = numFlex(fields.pack_g);
  const packInline = detectInlineUnit(fields.pack_g);
  let packG: number | null = parseWeightGrams(fields.pack_g);
  if (rawPack != null && rawPack > 0 && (packInline === 'ml' || packInline === 'l')) {
    const ml = packInline === 'l' ? rawPack * 1000 : rawPack;
    packG = Math.round(ml * (density ?? 0.9) * 100) / 100;
  }

  const family = isSolvent
    ? null
    : fields.family?.trim() || catalog?.family || null;

  const odorDesc = fields.odor_desc?.trim()
    || (catalog?.odor ?? null);

  return {
    material: {
      name: name.slice(0, 160),
      inci: fields.inci?.trim() || catalog?.inci || (euAllergen ? euAllergen.name.toUpperCase() : null),
      cas,
      supplier_name: fields.supplier_name?.trim() || null,
      dilution_pct: dilParsed.dilutionPct,
      solvent,
      is_solvent: isSolvent,
      price: numFlex(fields.price),
      pack_g: packG,
      density,
      odor_desc: odorDesc,
      family,
      note_position: rawNotePos ?? catalog?.pos ?? null,
      tenacity_hours: parseTenacityValue(fields.tenacity_hours) ?? catalog?.tenacity ?? null,
      strength: parseStrengthValue(fields.strength) ?? catalog?.strength ?? null,
      ifra: Object.keys(mergedIfra).length ? mergedIfra : null,
      ifra_amendment: explicitNoLimit ? 'none' : null,
      allergens,
    },
    stockG: stockG != null && stockG > 0 ? stockG : null,
    rawQty: rawQty != null && rawQty > 0 ? rawQty : null,
    rawUnit,
    stockEstimated,
    lotCode: fields.lot_code?.trim().slice(0, 60) || null,
    materialType,
    catalogMatched: Boolean(catalog),
    warnings,
  };
}

/**
 * Parses arbitrary CSV/TSV text with either a user-adjusted column mapping or automatic column detection.
 */
export function parseMaterialEntries(
  text: string,
  customMapping?: CsvTargetField[],
  options?: { autoEnrich?: boolean },
): ParsedMaterialEntry[] {
  const table = parseFlexibleTable(text);
  if (!table.headers.length || !table.rows.length) return [];
  const mapping =
    customMapping && customMapping.length === table.headers.length
      ? customMapping
      : suggestColumnMapping(table.headers, table.rows);
  return table.rows
    .map((cells) => buildMaterialEntryFromCells(cells, table.headers, mapping, options))
    .filter((entry): entry is ParsedMaterialEntry => entry !== null);
}
