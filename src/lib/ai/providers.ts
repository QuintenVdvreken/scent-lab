export type AiProviderId = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'anthropic';

export interface AiModelOption {
  /** Volledige waarde opgeslagen in profiel/API, bv. "gemini:gemini-4-hydrogen" of "auto". */
  id: string;
  provider: AiProviderId;
  model: string;
  label: string;
  tierNoteNl: string;
  tierNoteEn: string;
  envKey: string;
}

export const AI_MODELS: AiModelOption[] = [
  {
    id: 'gemini:gemini-4-hydrogen',
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    tierNoteNl: 'Standaard (Google)',
    tierNoteEn: 'Default (Google)',
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'gemini:gemini-3.5-flash-lite',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    tierNoteNl: 'Licht & snel (Google)',
    tierNoteEn: 'Light & fast (Google)',
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'gemini:gemini-2.5-flash',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    tierNoteNl: 'Stabiele API (Google)',
    tierNoteEn: 'Stable API (Google)',
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'gemini:gemini-2.5-flash-lite',
    provider: 'gemini',
    model: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    tierNoteNl: 'Hoge limiet (Google)',
    tierNoteEn: 'High quota (Google)',
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'groq:openai/gpt-oss-120b',
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    label: 'Groq · GPT-OSS 120B',
    tierNoteNl: 'Gratis tier · sterkste redenering',
    tierNoteEn: 'Free tier · strongest reasoning',
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'groq:qwen/qwen3.8-27b',
    provider: 'groq',
    model: 'qwen/qwen3.8-27b',
    label: 'Groq · Qwen 3.8 27B',
    tierNoteNl: 'Gratis tier · gebalanceerd',
    tierNoteEn: 'Free tier · balanced',
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'groq:openai/gpt-oss-20b',
    provider: 'groq',
    model: 'openai/gpt-oss-20b',
    label: 'Groq · GPT-OSS 20B',
    tierNoteNl: 'Gratis tier · licht & snel',
    tierNoteEn: 'Free tier · fast & light',
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'groq:llama-3.3-70b-versatile',
    provider: 'groq',
    model: 'llama-3.3-70b-versatile',
    label: 'Groq · Llama 3.3 70B',
    tierNoteNl: 'Gratis tier · ultrasnel',
    tierNoteEn: 'Free tier · ultra fast',
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'groq:llama-3.1-8b-instant',
    provider: 'groq',
    model: 'llama-3.1-8b-instant',
    label: 'Groq · Llama 3.1 8B',
    tierNoteNl: 'Gratis tier · hoogste limiet',
    tierNoteEn: 'Free tier · highest quota',
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'openrouter:openrouter/free',
    provider: 'openrouter',
    model: 'openrouter/free',
    label: 'OpenRouter · Auto Free',
    tierNoteNl: 'Gratis router (vele modellen)',
    tierNoteEn: 'Free router (many models)',
    envKey: 'OPENROUTER_API_KEY',
  },
  {
    id: 'openrouter:meta-llama/llama-3.3-70b-instruct:free',
    provider: 'openrouter',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    label: 'OpenRouter · Llama 3.3 70B (Free)',
    tierNoteNl: 'Gratis model',
    tierNoteEn: 'Free model',
    envKey: 'OPENROUTER_API_KEY',
  },
  {
    id: 'openrouter:google/gemma-3-27b-it:free',
    provider: 'openrouter',
    model: 'google/gemma-3-27b-it:free',
    label: 'OpenRouter · Gemma 3 27B (Free)',
    tierNoteNl: 'Gratis model',
    tierNoteEn: 'Free model',
    envKey: 'OPENROUTER_API_KEY',
  },
  {
    id: 'openai:gpt-4.1-mini',
    provider: 'openai',
    model: 'gpt-4.1-mini',
    label: 'OpenAI · GPT-4.1 mini',
    tierNoteNl: 'OpenAI API',
    tierNoteEn: 'OpenAI API',
    envKey: 'OPENAI_API_KEY',
  },
  {
    id: 'openai:gpt-4o-mini',
    provider: 'openai',
    model: 'gpt-4o-mini',
    label: 'OpenAI · GPT-4o mini',
    tierNoteNl: 'OpenAI API',
    tierNoteEn: 'OpenAI API',
    envKey: 'OPENAI_API_KEY',
  },
  {
    id: 'anthropic:claude-sonnet-4-5',
    provider: 'anthropic',
    model: 'claude-sonnet-4-5',
    label: 'Anthropic · Claude Sonnet',
    tierNoteNl: 'Anthropic API',
    tierNoteEn: 'Anthropic API',
    envKey: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'anthropic:claude-3-5-haiku-latest',
    provider: 'anthropic',
    model: 'claude-3-5-haiku-latest',
    label: 'Anthropic · Claude Haiku',
    tierNoteNl: 'Snel (Anthropic)',
    tierNoteEn: 'Fast (Anthropic)',
    envKey: 'ANTHROPIC_API_KEY',
  },
];

export const VALID_AI_MODEL_IDS = new Set<string>(['auto', ...AI_MODELS.map((m) => m.id)]);

export interface ProviderStatus {
  provider: AiProviderId;
  label: string;
  envKey: string;
  configured: boolean;
}

export function getProviderStatuses(): ProviderStatus[] {
  const has = (k: string) => Boolean(process.env[k]?.trim());
  return [
    { provider: 'gemini', label: 'Google Gemini', envKey: 'GEMINI_API_KEY', configured: has('GEMINI_API_KEY') },
    { provider: 'groq', label: 'Groq (Llama)', envKey: 'GROQ_API_KEY', configured: has('GROQ_API_KEY') },
    { provider: 'openrouter', label: 'OpenRouter', envKey: 'OPENROUTER_API_KEY', configured: has('OPENROUTER_API_KEY') },
    { provider: 'openai', label: 'OpenAI', envKey: 'OPENAI_API_KEY', configured: has('OPENAI_API_KEY') },
    { provider: 'anthropic', label: 'Anthropic (Claude)', envKey: 'ANTHROPIC_API_KEY', configured: has('ANTHROPIC_API_KEY') },
  ];
}

/** Is er minstens één AI-dienst ingesteld? Zo niet, dan tonen we geen knoppen voor Lumen. */
export const lumenReady = () => getProviderStatuses().some((p) => p.configured);

export function getAvailableModels(): (AiModelOption & { configured: boolean })[] {
  const statuses = new Map(getProviderStatuses().map((s) => [s.provider, s.configured]));
  return AI_MODELS.map((m) => ({
    ...m,
    configured: Boolean(statuses.get(m.provider)),
  }));
}

export function readPreferredAiModel(layout: unknown): string {
  if (!layout || typeof layout !== 'object') return 'auto';
  const raw = (layout as Record<string, unknown>).ai_model;
  if (typeof raw === 'string' && VALID_AI_MODEL_IDS.has(raw)) return raw;
  return 'auto';
}

export function formatAiModelBadge(id: string | null | undefined): string {
  if (!id || id === 'auto') return 'Auto';
  const found = AI_MODELS.find((m) => m.id === id);
  if (found) return found.label;
  return id.includes(':') ? id.split(':').slice(1).join(':') : id;
}

/** Bepaalt de geordende failover-keten van (provider, model) op basis van voorkeur + geconfigureerde API-sleutels. */
export function buildCandidateChain(preferredModel?: string | null): AiModelOption[] {
  const available = getAvailableModels().filter((m) => m.configured);
  if (!available.length) return [];

  const chosen = preferredModel && preferredModel !== 'auto'
    ? available.find((m) => m.id === preferredModel)
    : undefined;

  // Als GEMINI_MODEL in env staat, zet dat Gemini-model vooraan bij 'auto'
  const envGemini = process.env.GEMINI_MODEL?.trim();
  const envGroq = process.env.GROQ_MODEL?.trim();
  const envOpenRouter = process.env.OPENROUTER_MODEL?.trim();
  const envOpenAi = process.env.OPENAI_MODEL?.trim();
  const envAnthropic = process.env.ANTHROPIC_MODEL?.trim();

  const customFirst: AiModelOption[] = [];
  if (envGemini && process.env.GEMINI_API_KEY?.trim()) {
    customFirst.push({
      id: `gemini:${envGemini}`,
      provider: 'gemini',
      model: envGemini,
      label: `Gemini (${envGemini})`,
      tierNoteNl: 'Env model',
      tierNoteEn: 'Env model',
      envKey: 'GEMINI_API_KEY',
    });
  }
  if (envGroq && process.env.GROQ_API_KEY?.trim()) {
    customFirst.push({
      id: `groq:${envGroq}`,
      provider: 'groq',
      model: envGroq,
      label: `Groq (${envGroq})`,
      tierNoteNl: 'Env model',
      tierNoteEn: 'Env model',
      envKey: 'GROQ_API_KEY',
    });
  }
  if (envOpenRouter && process.env.OPENROUTER_API_KEY?.trim()) {
    customFirst.push({
      id: `openrouter:${envOpenRouter}`,
      provider: 'openrouter',
      model: envOpenRouter,
      label: `OpenRouter (${envOpenRouter})`,
      tierNoteNl: 'Env model',
      tierNoteEn: 'Env model',
      envKey: 'OPENROUTER_API_KEY',
    });
  }
  if (envOpenAi && process.env.OPENAI_API_KEY?.trim()) {
    customFirst.push({
      id: `openai:${envOpenAi}`,
      provider: 'openai',
      model: envOpenAi,
      label: `OpenAI (${envOpenAi})`,
      tierNoteNl: 'Env model',
      tierNoteEn: 'Env model',
      envKey: 'OPENAI_API_KEY',
    });
  }
  if (envAnthropic && process.env.ANTHROPIC_API_KEY?.trim()) {
    customFirst.push({
      id: `anthropic:${envAnthropic}`,
      provider: 'anthropic',
      model: envAnthropic,
      label: `Anthropic (${envAnthropic})`,
      tierNoteNl: 'Env model',
      tierNoteEn: 'Env model',
      envKey: 'ANTHROPIC_API_KEY',
    });
  }

  // Standaard volgorde: gekozen model eerst -> env modellen -> alle geconfigureerde (diversiteit over providers eerst!)
  const seen = new Set<string>();
  const out: AiModelOption[] = [];
  const push = (m: AiModelOption | undefined) => {
    if (!m || seen.has(m.id)) return;
    seen.add(m.id);
    out.push(m);
  };

  push(chosen);
  for (const m of customFirst) push(m);

  // Spreid over providers (1e model per provider eerst, zodat bij Gemini-quota meteen Groq/OpenRouter/OpenAI geprobeerd wordt!)
  const byProvider = new Map<AiProviderId, AiModelOption[]>();
  for (const m of available) {
    const arr = byProvider.get(m.provider) ?? [];
    arr.push(m);
    byProvider.set(m.provider, arr);
  }
  const maxLen = Math.max(...[...byProvider.values()].map((a) => a.length), 0);
  for (let idx = 0; idx < maxLen; idx++) {
    for (const arr of byProvider.values()) {
      if (arr[idx]) push(arr[idx]);
    }
  }

  return out;
}
