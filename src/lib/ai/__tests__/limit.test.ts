import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI_LIMITS, interpretTake, isMissingFunction, limitBody, takeAi } from '@/lib/ai/limit';
import { AI_MODELS } from '@/lib/ai/providers';
import { en, nl } from '@/lib/utils/i18n/wp/e';

const fake = (result: { data: unknown; error: { code?: string; message?: string } | null } | Error) => {
  const calls: unknown[] = [];
  return {
    calls,
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      if (result instanceof Error) return Promise.reject(result);
      return Promise.resolve(result);
    },
  };
};

test('limits match the management table', () => {
  assert.deepEqual(AI_LIMITS.atelier, [6, 60]);
  assert.deepEqual(AI_LIMITS.jarvis_lab, [10, 120]);
  assert.deepEqual(AI_LIMITS.jarvis, [10, 100]);
  assert.deepEqual(AI_LIMITS.lookup, [10, 50]);
});

test('only an undefined-function error fails open', () => {
  assert.equal(isMissingFunction({ code: '42883' }), true);
  assert.equal(isMissingFunction({ code: 'PGRST202' }), true);
  assert.equal(isMissingFunction({ code: '42501' }), false);
  assert.equal(isMissingFunction(null), false);
  assert.deepEqual(interpretTake(null, { code: 'PGRST202' }), { ok: true });
  assert.deepEqual(interpretTake(null, { code: '42501', message: 'permission denied' }), { ok: false, scope: 'minute', retryAfter: 30 });
});

test('interprets ok, minute and day answers', () => {
  assert.deepEqual(interpretTake({ ok: true, scope: null, retry_after: 0 }, null), { ok: true });
  assert.deepEqual(interpretTake({ ok: false, scope: 'minute', retry_after: 12.2 }, null), { ok: false, scope: 'minute', retryAfter: 13 });
  assert.deepEqual(interpretTake({ ok: false, scope: 'day', retry_after: 5000 }, null), { ok: false, scope: 'day', retryAfter: 5000 });
  /* onverwacht antwoord: geblokkeerd met een redelijke wachttijd */
  assert.deepEqual(interpretTake({ ok: false }, null), { ok: false, scope: 'minute', retryAfter: 30 });
});

test('takeAi passes route and limits, never a user id', async () => {
  const c = fake({ data: { ok: true }, error: null });
  assert.deepEqual(await takeAi(c, 'atelier'), { ok: true });
  assert.deepEqual(c.calls[0], { fn: 'ai_take', args: { p_route: 'atelier', p_per_min: 6, p_per_day: 60 } });
});

test('takeAi fails open when the RPC is missing, closed on other failures', async () => {
  assert.deepEqual(await takeAi(fake({ data: null, error: { code: 'PGRST202' } }), 'jarvis'), { ok: true });
  assert.equal((await takeAi(fake({ data: null, error: { code: '57014' } }), 'jarvis')).ok, false);
  assert.equal((await takeAi(fake(new Error('network')), 'jarvis')).ok, false);
});

test('429 body carries scope and retryAfter, and keeps the old minute code for Mixlab', () => {
  assert.deepEqual(limitBody({ ok: false, scope: 'minute', retryAfter: 20 }), { error: 'local-rate-limit', scope: 'minute', retryAfter: 20, retryAfterSec: 20 });
  assert.equal(limitBody({ ok: false, scope: 'day', retryAfter: 100 }).error, 'daily-limit');
});

test('the privacy page names every AI provider the code can call, in both languages', () => {
  const label: Record<string, RegExp> = { gemini: /Gemini/, groq: /Groq/, openrouter: /OpenRouter/, openai: /OpenAI/, anthropic: /Anthropic/ };
  for (const dict of [en, nl]) {
    const text = Object.entries(dict).filter(([k]) => k.startsWith('ePrivAi')).map(([, v]) => v).join(' ');
    for (const provider of new Set(AI_MODELS.map((m) => m.provider))) {
      assert.match(text, label[provider] ?? new RegExp(provider), `privacy page misses ${provider}`);
    }
    assert.match(text, /PubChem/);
  }
});

test('FAQ export answer names JSON and CSV', () => {
  for (const dict of [en, nl]) {
    assert.match(dict.eFaqExportA, /JSON/);
    assert.match(dict.eFaqExportA, /CSV/);
    assert.match(dict.eFaqDataA, /Vercel/);
  }
});
