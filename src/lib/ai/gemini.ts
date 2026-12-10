import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { buildCandidateChain, type AiModelOption } from '@/lib/ai/providers';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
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

export type AiFailureKind = 'no-provider' | 'quota' | 'auth' | 'unavailable';

export class AiServiceError extends Error {
  readonly kind: AiFailureKind;
  readonly tried: string[];
  readonly detail: string;

  constructor(kind: AiFailureKind, tried: string[], detail = '') {
    super(kind);
    this.kind = kind;
    this.tried = tried;
    this.detail = detail;
  }
}

function classifyError(err: unknown): 'quota' | 'not-found' | 'auth' | 'retryable' | 'fatal' {
  const msg = err instanceof Error ? err.message : String(err);
  if (/\b401\b|\b403\b|API_KEY_INVALID|PERMISSION_DENIED|invalid_api_key|unauthorized/i.test(msg)) {
    return 'auth';
  }
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|rate_limit|rate limit|too many requests/i.test(msg)) {
    return 'quota';
  }
  if (/\b404\b|not found|is not found|unsupported/i.test(msg)) {
    return 'not-found';
  }
  if (/\b(500|502|503|504)\b|UNAVAILABLE|overloaded|timeout|abort|network|ECONN/i.test(msg)) {
    return 'retryable';
  }
  return 'fatal';
}

function extractJsonText(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const cleaned = withoutThink
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (cleaned.startsWith('{') || cleaned.startsWith('[')) return cleaned;
  const firstObj = cleaned.indexOf('{');
  const lastObj = cleaned.lastIndexOf('}');
  if (firstObj !== -1 && lastObj > firstObj) {
    return cleaned.slice(firstObj, lastObj + 1);
  }
  return cleaned;
}

export interface StructuredGeminiOptions {
  prompt: string;
  systemInstruction?: string;
  responseSchema?: Schema;
  temperature?: number;
  preferredModel?: string | null;
}

function describeSchema(schema?: Schema, depth = 0): string {
  if (!schema || depth > 3) return 'unknown';
  if (schema.type === Type.ARRAY) {
    return `[${describeSchema(schema.items, depth + 1)}]`;
  }
  if (schema.type === Type.OBJECT && schema.properties) {
    const entries = Object.entries(schema.properties).map(([k, v]) => {
      const hint = v.description ? ` (${v.description})` : '';
      return `"${k}": ${describeSchema(v, depth + 1)}${hint}`;
    });
    return `{ ${entries.join(', ')} }`;
  }
  if (schema.type === Type.NUMBER || schema.type === Type.INTEGER) return 'number';
  if (schema.type === Type.BOOLEAN) return 'boolean';
  return 'string';
}

async function callGemini(opt: StructuredGeminiOptions, model: string): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) throw new Error('no-key');
  const res = await ai.models.generateContent({
    model,
    contents: opt.prompt,
    config: {
      systemInstruction: opt.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: opt.responseSchema,
      temperature: opt.temperature ?? 0.45,
    },
  });
  return res.text ?? '';
}

async function callOpenAiCompat(
  url: string,
  apiKey: string,
  model: string,
  opt: StructuredGeminiOptions,
  extraHeaders?: Record<string, string>,
): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 32_000);
  const schemaLine = opt.responseSchema
    ? `Required JSON schema: ${describeSchema(opt.responseSchema)}`
    : '';
  const sys = [
    opt.systemInstruction ?? '',
    schemaLine,
    'Respond ONLY with a single valid JSON object. No markdown, no explanation outside JSON.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify({
        model,
        temperature: opt.temperature ?? 0.45,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: opt.prompt },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 260)}`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? '';
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic(apiKey: string, model: string, opt: StructuredGeminiOptions): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 32_000);
  const schemaLine = opt.responseSchema
    ? `Required JSON schema: ${describeSchema(opt.responseSchema)}`
    : '';
  const sys = [
    opt.systemInstruction ?? '',
    schemaLine,
    'Respond ONLY with a valid JSON object matching the instructions.',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2200,
        temperature: opt.temperature ?? 0.45,
        system: sys,
        messages: [{ role: 'user', content: opt.prompt }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 260)}`);
    }
    const data = (await res.json()) as { content?: { type?: string; text?: string }[] };
    const textBlock = data.content?.find((b) => b.type === 'text');
    return textBlock?.text ?? '';
  } finally {
    clearTimeout(timer);
  }
}

async function invokeCandidate(cand: AiModelOption, opt: StructuredGeminiOptions): Promise<string> {
  switch (cand.provider) {
    case 'gemini':
      return callGemini(opt, cand.model);
    case 'groq': {
      const key = process.env.GROQ_API_KEY?.trim();
      if (!key) throw new Error('no-key');
      return callOpenAiCompat('https://api.groq.com/openai/v1/chat/completions', key, cand.model, opt);
    }
    case 'openrouter': {
      const key = process.env.OPENROUTER_API_KEY?.trim();
      if (!key) throw new Error('no-key');
      return callOpenAiCompat(
        'https://openrouter.ai/api/v1/chat/completions',
        key,
        cand.model,
        opt,
        { 'HTTP-Referer': 'https://geurlab.app', 'X-Title': 'Geurlab Pro' },
      );
    }
    case 'openai': {
      const key = process.env.OPENAI_API_KEY?.trim();
      if (!key) throw new Error('no-key');
      return callOpenAiCompat('https://api.openai.com/v1/chat/completions', key, cand.model, opt);
    }
    case 'anthropic': {
      const key = process.env.ANTHROPIC_API_KEY?.trim();
      if (!key) throw new Error('no-key');
      return callAnthropic(key, cand.model, opt);
    }
  }
}

/**
 * Roept het gekozen AI-model aan (Gemini via @google/genai, Groq, OpenRouter, OpenAI of Anthropic)
 * en schakelt bij quota-, model- of netwerkfouten automatisch door naar de volgende geconfigureerde provider/model.
 */
export async function geminiStructured<T = unknown>(
  options: StructuredGeminiOptions,
): Promise<{ data: T; model: string }> {
  const chain = buildCandidateChain(options.preferredModel);
  if (!chain.length) {
    throw new AiServiceError('no-provider', [], 'No AI API key configured');
  }

  const tried: string[] = [];
  let sawQuota = false;
  let sawAuth = false;
  let lastDetail = '';

  for (const cand of chain) {
    tried.push(cand.id);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const rawText = await invokeCandidate(cand, options);
        const text = extractJsonText(rawText);
        if (!text) throw new Error('empty-response');
        return { data: JSON.parse(text) as T, model: cand.id };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastDetail = msg.slice(0, 220);
        const kind = classifyError(err);

        if (kind === 'quota') {
          sawQuota = true;
          // Bij quota meteen door naar ander model/provider in plaats van tijd verliezen aan retries
          break;
        }
        if (kind === 'auth') {
          sawAuth = true;
          break;
        }
        if (kind === 'not-found') {
          break;
        }
        if (err instanceof SyntaxError && attempt === 0) {
          // 1 korte herpoging als een licht model scheef JSON gaf
          await sleep(200);
          continue;
        }
        if (kind === 'retryable' && attempt === 0) {
          await sleep(450);
          continue;
        }
        break;
      }
    }
  }

  if (sawQuota) throw new AiServiceError('quota', tried, lastDetail);
  if (sawAuth) throw new AiServiceError('auth', tried, lastDetail);
  throw new AiServiceError('unavailable', tried, lastDetail);
}

/** Backwards-compatible JSON helper (gebruikt door MixLab JARVIS e.a.). */
export async function geminiJson(prompt: string, preferredModel?: string | null): Promise<{ data: unknown; model: string }> {
  return geminiStructured({ prompt, preferredModel, temperature: 0.5 });
}
