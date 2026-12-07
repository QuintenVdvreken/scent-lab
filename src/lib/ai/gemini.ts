import { GoogleGenAI, type Schema } from '@google/genai';

const PRIMARY_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
const FALLBACK_MODELS = [PRIMARY_MODEL, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'].filter(
  (model, idx, arr) => Boolean(model) && arr.indexOf(model) === idx,
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isRetryable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(404|429|500|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|quota|rate/i.test(msg);
}

export interface StructuredGeminiOptions {
  prompt: string;
  systemInstruction?: string;
  responseSchema?: Schema;
  temperature?: number;
}

/**
 * Roept Gemini server-side aan via @google/genai (standaard gemini-4-hydrogen)
 * met optioneel strict responseSchema en automatische fallback bij tijdelijke overbelasting.
 */
export async function geminiStructured<T = unknown>(
  options: StructuredGeminiOptions,
): Promise<{ data: T; model: string }> {
  const ai = getGeminiClient();
  if (!ai) throw new Error('no-key');

  let lastError = '';
  for (const model of FALLBACK_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: options.prompt,
          config: {
            systemInstruction: options.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: options.responseSchema,
            temperature: options.temperature ?? 0.45,
          },
        });
        const text = (res.text ?? '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        if (!text) throw new Error('empty-response');
        return { data: JSON.parse(text) as T, model };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (err instanceof SyntaxError || !isRetryable(err)) {
          break;
        }
        await sleep(500 * (attempt + 1));
      }
    }
  }
  throw new Error(lastError || 'unavailable');
}

/** Backwards-compatible JSON helper (gebruikt door MixLab JARVIS). */
export async function geminiJson(prompt: string): Promise<unknown> {
  const { data } = await geminiStructured({ prompt, temperature: 0.5 });
  return data;
}
