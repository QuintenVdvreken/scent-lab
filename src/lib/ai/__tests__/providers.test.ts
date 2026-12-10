import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCandidateChain,
  formatAiModelBadge,
  getProviderStatuses,
  readPreferredAiModel,
} from '@/lib/ai/providers';
import { AiServiceError, geminiStructured } from '@/lib/ai/gemini';

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const out = fn();
    if (out instanceof Promise) {
      return out.finally(restore);
    }
    restore();
    return;
  } catch (err) {
    restore();
    throw err;
  }
}

test('buildCandidateChain spreads across configured providers first and respects preferred model', () => {
  withEnv(
    {
      GEMINI_API_KEY: 'gk-test',
      GROQ_API_KEY: 'gq-test',
      OPENROUTER_API_KEY: 'or-test',
      OPENAI_API_KEY: undefined,
      ANTHROPIC_API_KEY: undefined,
      GEMINI_MODEL: undefined,
      GROQ_MODEL: undefined,
      OPENROUTER_MODEL: undefined,
      OPENAI_MODEL: undefined,
      ANTHROPIC_MODEL: undefined,
    },
    () => {
      const autoChain = buildCandidateChain('auto');
      // First three candidates must come from all 3 distinct providers so quota on Gemini fails over immediately
      assert.deepEqual(
        autoChain.slice(0, 3).map((m) => m.provider),
        ['gemini', 'groq', 'openrouter'],
      );

      const groqFirst = buildCandidateChain('groq:llama-3.3-70b-versatile');
      assert.equal(groqFirst[0]?.id, 'groq:llama-3.3-70b-versatile');
      assert.equal(new Set(groqFirst.map((m) => m.id)).size, groqFirst.length);
    },
  );
});

test('readPreferredAiModel validates stored layout.ai_model and defaults to auto', () => {
  assert.equal(readPreferredAiModel(null), 'auto');
  assert.equal(readPreferredAiModel({}), 'auto');
  assert.equal(readPreferredAiModel({ ai_model: 'invalid:model' }), 'auto');
  assert.equal(readPreferredAiModel({ ai_model: 'groq:llama-3.3-70b-versatile' }), 'groq:llama-3.3-70b-versatile');
  assert.equal(readPreferredAiModel({ ai_model: 'openrouter:openrouter/free' }), 'openrouter:openrouter/free');
});

test('formatAiModelBadge formats known and unknown model IDs cleanly', () => {
  assert.equal(formatAiModelBadge('auto'), 'Auto');
  assert.equal(formatAiModelBadge('groq:llama-3.3-70b-versatile'), 'Groq · Llama 3.3 70B');
  assert.equal(formatAiModelBadge('gemini:custom-slug'), 'custom-slug');
});

test('geminiStructured throws AiServiceError(no-provider) when no provider keys exist', async () => {
  await withEnv(
    {
      GEMINI_API_KEY: undefined,
      GROQ_API_KEY: undefined,
      OPENROUTER_API_KEY: undefined,
      OPENAI_API_KEY: undefined,
      ANTHROPIC_API_KEY: undefined,
    },
    async () => {
      assert.equal(getProviderStatuses().every((p) => !p.configured), true);
      await assert.rejects(
        () => geminiStructured({ prompt: 'test' }),
        (err: unknown) => err instanceof AiServiceError && err.kind === 'no-provider',
      );
    },
  );
});
