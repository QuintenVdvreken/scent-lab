import { GoogleGenAI, Type } from '@google/genai';
import { IFRA_CATS } from '@/lib/materials';
import { isValidCas } from '@/lib/materials/starter';
import type { MaterialKind, ParsedMaterialDocument } from '@/lib/materials/pdfParse';

const MODEL = 'gemini-4-hydrogen';

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

/** Gebruikt Gemini (server-side @google/genai) als extra parser voor lastig opgemaakte IFRA/SDS PDF's. */
export async function aiExtractMaterialFromPdfText(text: string): Promise<Partial<ParsedMaterialDocument> | null> {
  const ai = getClient();
  if (!ai || !text.trim()) return null;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents:
        'Extract fragrance material compliance details from the following IFRA Certificate / Safety Data Sheet text. ' +
        'For concentration ranges like "1 - 5%", output the safe upper bound (5). Use category keys strictly from: ' +
        IFRA_CATS.join(', ') +
        '. Return "No restriction" as 100 and "Prohibited" as 0.\n\n' +
        text.slice(0, 28000),
      config: {
        systemInstruction:
          'You extract structured perfumery regulatory data from IFRA certificates and SDS sheets. Never invent CAS numbers or limits that are not in the source text.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            kind: { type: Type.STRING, description: 'One of: fragrance_oil, essential, aroma, solvent' },
            name: { type: Type.STRING },
            supplier: { type: Type.STRING },
            inci: { type: Type.STRING },
            ufi: { type: Type.STRING },
            density: { type: Type.NUMBER },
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
            allergens: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  cas: { type: Type.STRING },
                  pct: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      kind?: string;
      name?: string;
      supplier?: string;
      inci?: string;
      ufi?: string;
      density?: number;
      ifraLimits?: { category?: string; limitPct?: number }[];
      allergens?: { name?: string; cas?: string; pct?: number }[];
    };

    const ifra: Record<string, number> = {};
    for (const row of parsed.ifraLimits ?? []) {
      const cat = String(row.category ?? '').trim().toUpperCase();
      const val = Number(row.limitPct);
      if (IFRA_CATS.includes(cat) && Number.isFinite(val) && val >= 0 && val <= 100) {
        ifra[cat] = Math.round(val * 10000) / 10000;
      }
    }

    const allergens = (parsed.allergens ?? [])
      .filter((a) => a.name && a.cas && isValidCas(String(a.cas).trim()) && Number.isFinite(Number(a.pct)) && Number(a.pct) > 0 && Number(a.pct) <= 100)
      .map((a) => ({
        name: String(a.name).trim().slice(0, 80),
        cas: String(a.cas).trim(),
        pct: Math.round(Number(a.pct) * 10000) / 10000,
      }));

    const kind = (['aroma', 'essential', 'fragrance_oil', 'solvent'].includes(String(parsed.kind)) ? parsed.kind : null) as MaterialKind | null;

    return {
      kind,
      name: parsed.name?.trim() || null,
      supplier: parsed.supplier?.trim() || null,
      inci: parsed.inci?.trim() || null,
      ufi: parsed.ufi?.trim().toUpperCase() || null,
      density: typeof parsed.density === 'number' && parsed.density >= 0.5 && parsed.density <= 2.2 ? parsed.density : null,
      ifra,
      allergens,
    };
  } catch {
    return null;
  }
}

export interface ScentEnrichment {
  family: string | null;
  notePosition: 'top' | 'heart' | 'base' | null;
  strength: number | null;
  odorDesc: string | null;
}

/** Vult alleen zachte geureigenschappen aan als een stof niet in de eigen databank staat. Raakt nooit IFRA/allergenen aan. */
export async function aiSuggestScentProfile(query: string, iupac: string | null, locale: 'nl' | 'en'): Promise<ScentEnrichment | null> {
  const ai = getClient();
  if (!ai) return null;

  try {
    const langHint = locale === 'nl' ? 'Dutch' : 'English';
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: `Perfumery material lookup: "${query}"${iupac ? ` (IUPAC: ${iupac})` : ''}. Provide olfactory pyramid position, scent family, strength (1-4), and concise odor description in ${langHint}.`,
      config: {
        systemInstruction:
          'You are a senior perfumer database assistant. If the material is unknown or odorless solvent, keep odorDesc concise and accurate. Family should be a standard fragrance family word (citrus, bloemig/floral, houtig/woody, amber, muskus/musky, kruidig/spicy, fruitig/fruity, groen/green, poederig/powdery, zoet/sweet, aromatisch/aromatic, balsamico, marien/marine).',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            family: { type: Type.STRING },
            notePosition: { type: Type.STRING, description: 'top, heart, or base' },
            strength: { type: Type.INTEGER, description: '1 to 4' },
            odorDesc: { type: Type.STRING },
          },
        },
      },
    });

    const p = JSON.parse((response.text ?? '{}').trim()) as {
      family?: string;
      notePosition?: string;
      strength?: number;
      odorDesc?: string;
    };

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
