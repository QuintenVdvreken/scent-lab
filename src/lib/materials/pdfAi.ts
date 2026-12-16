import { Type } from '@google/genai';
import { geminiStructured, getGeminiClient } from '@/lib/ai/gemini';
import { IFRA_CATS } from '@/lib/materials';
import { findEuAllergenByCas } from '@/lib/materials/catalog';
import { isValidCas } from '@/lib/materials/starter';
import type { MaterialKind, ParsedConstituent, ParsedMaterialDocument } from '@/lib/materials/pdfParse';

const GEMINI_PDF_MODELS = [
  process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
].filter((m, idx, arr) => arr.indexOf(m) === idx);
const MAX_INLINE_PDF_BYTES = 14 * 1024 * 1024;

const PDF_EXTRACT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    docType: { type: Type.STRING, description: 'One of: ifra, sds, combined, unknown' },
    productForm: { type: Type.STRING, description: 'One of: substance, mixture' },
    kind: { type: Type.STRING, description: 'One of: aroma, essential, fragrance_oil, solvent' },
    name: { type: Type.STRING },
    primaryCas: { type: Type.STRING, description: 'Primary CAS number if single substance / essential oil, omit for blended fragrance oils' },
    supplier: { type: Type.STRING, description: 'Company / supplier name from Section 1.3 or header' },
    inci: { type: Type.STRING },
    ufi: { type: Type.STRING },
    density: { type: Type.NUMBER, description: 'Relative density in g/cm3 around 20C' },
    iupac: { type: Type.STRING },
    formula: { type: Type.STRING },
    ifraLimits: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          limitPct: { type: Type.NUMBER },
        },
      },
    },
    constituents: {
      type: Type.ARRAY,
      description: 'All Section 3 composition rows with valid CAS numbers and upper-bound %',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cas: { type: Type.STRING },
          pct: { type: Type.NUMBER },
          isEuAllergen: { type: Type.BOOLEAN },
        },
      },
    },
  },
};

interface RawAiPdfPayload {
  docType?: string;
  productForm?: string;
  kind?: string;
  name?: string;
  primaryCas?: string;
  supplier?: string;
  inci?: string;
  ufi?: string;
  density?: number;
  iupac?: string;
  formula?: string;
  ifraLimits?: { category?: string; limitPct?: number }[];
  constituents?: { name?: string; cas?: string; pct?: number; isEuAllergen?: boolean }[];
}

function normalizeAiPdfPayload(parsed: RawAiPdfPayload): Partial<ParsedMaterialDocument> {
  const ifra: Record<string, number> = {};
  for (const row of parsed.ifraLimits ?? []) {
    const cat = String(row.category ?? '').trim().toUpperCase();
    const val = Number(row.limitPct);
    if (IFRA_CATS.includes(cat) && Number.isFinite(val) && val >= 0 && val <= 100) {
      ifra[cat] = Math.round(val * 10000) / 10000;
    }
  }

  const constituentMap = new Map<string, ParsedConstituent>();
  for (const row of parsed.constituents ?? []) {
    const cas = String(row.cas ?? '').trim();
    const pct = Number(row.pct);
    if (!cas || !isValidCas(cas) || !Number.isFinite(pct) || pct <= 0 || pct > 100) continue;
    const knownAllergen = findEuAllergenByCas(cas);
    /* Only the EU list decides; the model's isEuAllergen flag is never trusted on its own. */
    const isAllergen = Boolean(knownAllergen);
    const rounded = Math.round(pct * 10000) / 10000;
    const label = knownAllergen?.name ?? (String(row.name ?? '').trim().slice(0, 80) || `CAS ${cas}`);
    const prev = constituentMap.get(cas);
    if (!prev || rounded > prev.pct) {
      constituentMap.set(cas, { name: label, cas, pct: rounded, isAllergen });
    }
  }

  const constituents = [...constituentMap.values()].sort((a, b) => b.pct - a.pct);
  const allergens = constituents
    .filter((c) => c.isAllergen)
    .map(({ name, cas, pct }) => ({ name, cas, pct }));

  const kind = (['aroma', 'essential', 'fragrance_oil', 'solvent'].includes(String(parsed.kind))
    ? parsed.kind
    : null) as MaterialKind | null;
  const docType = (['ifra', 'sds', 'combined', 'unknown'].includes(String(parsed.docType))
    ? parsed.docType
    : undefined) as ParsedMaterialDocument['docType'] | undefined;
  const productForm =
    parsed.productForm === 'substance' || parsed.productForm === 'mixture' ? parsed.productForm : null;

  const rawCas = parsed.primaryCas?.trim() ?? '';
  const cas = rawCas && isValidCas(rawCas) && productForm !== 'mixture' ? rawCas : null;

  return {
    ...(docType ? { docType } : {}),
    productForm,
    kind,
    name: parsed.name?.trim() || null,
    cas,
    supplier: parsed.supplier?.trim() || null,
    inci: parsed.inci?.trim() || null,
    ufi: parsed.ufi?.trim().toUpperCase() || null,
    density:
      typeof parsed.density === 'number' && parsed.density >= 0.5 && parsed.density <= 2.2
        ? Math.round(parsed.density * 10000) / 10000
        : null,
    iupac: parsed.iupac?.trim() || null,
    formula: parsed.formula?.trim() || null,
    ifra,
    allergens,
    constituents,
  };
}

/**
 * Multimodale Gemini PDF-extractor: stuurt het echte PDF-bestand (inlineData) mee zodat ook tabellen zonder %-tekens,
 * zwevende adresblokken en gescande IFRA/SDS-documenten nauwkeurig worden uitgelezen.
 */
export async function aiExtractMaterialFromPdfs(
  files: { name: string; bytes: Uint8Array }[],
  textFallback: string,
): Promise<Partial<ParsedMaterialDocument> | null> {
  const ai = getGeminiClient();
  const totalBytes = files.reduce((s, f) => s + f.bytes.byteLength, 0);
  const useMultimodal = Boolean(ai) && files.length > 0 && totalBytes > 0 && totalBytes <= MAX_INLINE_PDF_BYTES;
  if (!useMultimodal && !textFallback.trim()) return null;

  const instruction =
    'Extract structured regulatory perfumery data from the provided IFRA Certificate and/or Safety Data Sheet (SDS). ' +
    'CRITICAL DISTINCTIONS: ' +
    '(1) Do NOT confuse CLP hazard categories (e.g. "Aquatic Chronic Category 3, H412") with IFRA categories! Only populate ifraLimits from an actual IFRA conformity table (categories strictly from: ' +
    IFRA_CATS.join(', ') +
    '; "No restriction" = 100, "Prohibited" = 0). ' +
    '(2) Distinguish single substances ("Product form: Substance" / "Fragrance raw material" -> kind "aroma" or "essential", extract primaryCas from Section 1.1) from blended mixtures ("Fragrance oil" / "Mixture" / UFI / INCI: Parfum -> kind "fragrance_oil"). ' +
    '(3) Extract ALL Section 3 composition rows into constituents with exact CAS numbers and upper-bound numeric percentages (e.g. ">= 80" -> 80, "<= 20" -> 20, "1 - < 5%" -> 5). ' +
    '(4) Extract the supplier company name from Section 1.3 or the page-1 address block, and density from Section 9.';

  if (ai && useMultimodal) {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: instruction },
    ];
    for (const file of files) {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: Buffer.from(file.bytes).toString('base64'),
        },
      });
    }
    if (textFallback.trim()) {
      parts.push({ text: `Extracted plain text reference:\n${textFallback.slice(0, 24000)}` });
    }

    for (const model of GEMINI_PDF_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: parts,
          config: {
            systemInstruction:
              'You extract exact regulatory perfumery data from IFRA certificates and REACH Safety Data Sheets. Never invent CAS numbers, suppliers, or IFRA limits that are not present in the document.',
            responseMimeType: 'application/json',
            responseSchema: PDF_EXTRACT_SCHEMA,
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as RawAiPdfPayload;
        return normalizeAiPdfPayload(parsed);
      } catch {
        /* volgende Gemini-model proberen */
      }
    }
  }

  // Fallback via multi-provider tekstextractie als Gemini-quota op is maar geëxtraheerde PDF-tekst bestaat
  if (textFallback.trim()) {
    try {
      const { data } = await geminiStructured<RawAiPdfPayload>({
        systemInstruction:
          'You extract exact regulatory perfumery data from IFRA certificates and REACH Safety Data Sheets as JSON matching schema: {docType, productForm, kind, name, primaryCas, supplier, inci, ufi, density, iupac, formula, ifraLimits:[{category,limitPct}], constituents:[{name,cas,pct,isEuAllergen}]}. Never invent numbers or CAS numbers.',
        prompt: `${instruction}\n\nDocument text:\n${textFallback.slice(0, 24000)}`,
        responseSchema: PDF_EXTRACT_SCHEMA,
        temperature: 0.1,
      });
      return normalizeAiPdfPayload(data);
    } catch {
      return null;
    }
  }
  return null;
}

/** Gebruikt Gemini/multi-provider AI als extra parser voor lastig opgemaakte IFRA/SDS-tekst. */
export async function aiExtractMaterialFromPdfText(text: string): Promise<Partial<ParsedMaterialDocument> | null> {
  return aiExtractMaterialFromPdfs([], text);
}

export interface ScentEnrichment {
  family: string | null;
  notePosition: 'top' | 'heart' | 'base' | null;
  strength: number | null;
  odorDesc: string | null;
}

/** Vult alleen zachte geureigenschappen aan als een stof niet in de eigen databank staat. Raakt nooit IFRA/allergenen aan. */
export async function aiSuggestScentProfile(query: string, iupac: string | null, locale: 'nl' | 'en'): Promise<ScentEnrichment | null> {
  try {
    const langHint = locale === 'nl' ? 'Dutch' : 'English';
    const { data: p } = await geminiStructured<{
      family?: string;
      notePosition?: string;
      strength?: number;
      odorDesc?: string;
    }>({
      systemInstruction:
        'You are a senior perfumer database assistant. Return JSON {family, notePosition: "top"|"heart"|"base", strength: 1..4, odorDesc}. If unknown/odorless solvent keep concise. Family should be standard (citrus, bloemig/floral, houtig/woody, amber, muskus/musky, kruidig/spicy, fruitig/fruity, groen/green, poederig/powdery, zoet/sweet, aromatisch/aromatic, balsamico, marien/marine).',
      prompt: `Perfumery material lookup: "${query}"${iupac ? ` (IUPAC: ${iupac})` : ''}. Provide olfactory pyramid position, scent family, strength (1-4), and concise odor description in ${langHint}.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          family: { type: Type.STRING },
          notePosition: { type: Type.STRING, description: 'top, heart, or base' },
          strength: { type: Type.INTEGER, description: '1 to 4' },
          odorDesc: { type: Type.STRING },
        },
      },
      temperature: 0.25,
    });

    const pos = p.notePosition === 'top' || p.notePosition === 'heart' || p.notePosition === 'base' ? p.notePosition : null;
    const str = typeof p.strength === 'number' && p.strength >= 1 && p.strength <= 4 ? Math.round(p.strength) : null;

    return {
      family: p.family?.trim().slice(0, 40) || null,
      notePosition: pos,
      strength: str,
      odorDesc: p.odorDesc?.trim().slice(0, 120) || null,
    };
  } catch {
    return null;
  }
}

export interface AiDescriptionExtraction {
  kind: MaterialKind | null;
  name: string | null;
  supplier: string | null;
  family: string | null;
  notePosition: 'top' | 'heart' | 'base' | null;
  strength: number | null;
  tenacityHours: number | null;
  odorDesc: string | null;
  density: number | null;
  cas: string | null;
  ifra: Record<string, number>;
}

/** Lichte optionele AI-extractor voor geplakte webshop-/leveranciersomschrijvingen. */
export async function aiExtractFromDescription(
  description: string,
  contextName: string | null,
  locale: 'nl' | 'en',
): Promise<AiDescriptionExtraction | null> {
  if (!description.trim()) return null;

  try {
    const langHint = locale === 'nl' ? 'Dutch' : 'English';
    const { data: p } = await geminiStructured<{
      kind?: string;
      name?: string;
      supplier?: string;
      family?: string;
      notePosition?: string;
      strength?: number;
      tenacityHours?: number;
      odorDesc?: string;
      density?: number;
      cas?: string;
      ifraLimits?: { category?: string; limitPct?: number }[];
    }>({
      systemInstruction:
        'Extract perfumery attributes accurately from free-form text as JSON {kind, name, supplier, family, notePosition, strength, tenacityHours, odorDesc, density, cas, ifraLimits:[{category,limitPct}]}. Never fabricate CAS numbers or IFRA limits.',
      prompt:
        `Extract perfumery material properties from this user/supplier product description` +
        `${contextName ? ` (for "${contextName}")` : ''}. Respond with odorDesc and family in ${langHint}. ` +
        `Only include IFRA limits or CAS numbers explicitly mentioned in the text.\n\n` +
        description.slice(0, 6000),
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          kind: { type: Type.STRING, description: 'aroma, essential, fragrance_oil, or solvent' },
          name: { type: Type.STRING },
          supplier: { type: Type.STRING },
          family: { type: Type.STRING },
          notePosition: { type: Type.STRING, description: 'top, heart, or base' },
          strength: { type: Type.INTEGER, description: '1 to 4' },
          tenacityHours: { type: Type.NUMBER },
          odorDesc: { type: Type.STRING },
          density: { type: Type.NUMBER },
          cas: { type: Type.STRING },
          ifraLimits: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                limitPct: { type: Type.NUMBER },
              },
            },
          },
        },
      },
      temperature: 0.2,
    });

    const ifra: Record<string, number> = {};
    for (const row of p.ifraLimits ?? []) {
      const cat = String(row.category ?? '').trim().toUpperCase();
      const val = Number(row.limitPct);
      if (IFRA_CATS.includes(cat) && Number.isFinite(val) && val >= 0 && val <= 100) {
        ifra[cat] = Math.round(val * 10000) / 10000;
      }
    }

    const pos = p.notePosition === 'top' || p.notePosition === 'heart' || p.notePosition === 'base' ? p.notePosition : null;
    const str = typeof p.strength === 'number' && p.strength >= 1 && p.strength <= 4 ? Math.round(p.strength) : null;
    const kind = (['aroma', 'essential', 'fragrance_oil', 'solvent'].includes(String(p.kind)) ? p.kind : null) as MaterialKind | null;
    const rawCas = p.cas?.trim() ?? '';

    return {
      kind,
      name: p.name?.trim().slice(0, 120) || null,
      supplier: p.supplier?.trim().slice(0, 100) || null,
      family: p.family?.trim().slice(0, 40) || null,
      notePosition: pos,
      strength: str,
      tenacityHours: typeof p.tenacityHours === 'number' && p.tenacityHours > 0 && p.tenacityHours <= 2000 ? Math.round(p.tenacityHours) : null,
      odorDesc: p.odorDesc?.trim().slice(0, 120) || null,
      density: typeof p.density === 'number' && p.density >= 0.5 && p.density <= 2.2 ? Math.round(p.density * 10000) / 10000 : null,
      cas: rawCas && isValidCas(rawCas) ? rawCas : null,
      ifra,
    };
  } catch {
    return null;
  }
}
