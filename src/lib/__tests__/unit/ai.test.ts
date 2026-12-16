import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const g = vi.hoisted(() => ({ generateContent: vi.fn(), ctor: vi.fn() }));
vi.mock('@google/genai', async (orig) => {
  const real = await orig<typeof import('@google/genai')>();
  return {
    ...real,
    GoogleGenAI: class {
      models = { generateContent: g.generateContent };
      constructor(opts: unknown) { g.ctor(opts); }
    },
  };
});

import { Type } from '@google/genai';
import { AiServiceError, geminiJson, geminiStructured, getGeminiClient } from '@/lib/ai/gemini';
import { buildCandidateChain, formatAiModelBadge, readPreferredAiModel } from '@/lib/ai/providers';
import { aiAllowed, interpretTake, isMissingFunction, limitResponse, takeAi } from '@/lib/ai/limit';
import { lookupPubChem, parsePubChemDensity, parsePubChemHit } from '@/lib/ai/pubchem';
import { sanitizeActions } from '@/lib/ai/jarvis';
import { createDb } from '@/test/supabase';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_MODEL', 'GROQ_MODEL', 'OPENROUTER_MODEL', 'OPENAI_MODEL', 'ANTHROPIC_MODEL'];
const fetchMock = vi.fn();

beforeEach(() => {
  for (const k of KEYS) vi.stubEnv(k, '');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  g.generateContent.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const ok = (body: unknown) => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });
const fail = (status: number, text = 'nope') => ({ ok: false, status, text: async () => text, json: async () => ({}) });

describe('getGeminiClient', () => {
  test('needs a key', () => {
    expect(getGeminiClient()).toBeNull();
    vi.stubEnv('GEMINI_API_KEY', ' k ');
    expect(getGeminiClient()).not.toBeNull();
    expect(g.ctor.mock.calls.at(-1)![0]).toMatchObject({ apiKey: 'k' });
  });
});

describe('providers', () => {
  test('preferred model, badges', () => {
    expect(readPreferredAiModel(null)).toBe('auto');
    expect(readPreferredAiModel({ ai_model: 'gemini:gemini-2.5-flash' })).toBe('gemini:gemini-2.5-flash');
    expect(readPreferredAiModel({ ai_model: 'x' })).toBe('auto');
    expect(formatAiModelBadge(null)).toBe('Auto');
    expect(formatAiModelBadge('auto')).toBe('Auto');
    expect(formatAiModelBadge('gemini:gemini-2.5-flash')).toBe('Gemini 2.5 Flash');
    expect(formatAiModelBadge('groq:llama:big')).toBe('llama:big');
    expect(formatAiModelBadge('plain')).toBe('plain');
  });
  test('chain: none, env models first, chosen first', () => {
    expect(buildCandidateChain()).toEqual([]);
    for (const k of KEYS.slice(0, 5)) vi.stubEnv(k, 'key');
    vi.stubEnv('GEMINI_MODEL', 'gm');
    vi.stubEnv('GROQ_MODEL', 'qm');
    vi.stubEnv('OPENROUTER_MODEL', 'om');
    vi.stubEnv('OPENAI_MODEL', 'am');
    vi.stubEnv('ANTHROPIC_MODEL', 'cm');
    const ids = buildCandidateChain('anthropic:claude-sonnet-4-5').map((m) => m.id);
    expect(ids.slice(0, 6)).toEqual(['anthropic:claude-sonnet-4-5', 'gemini:gm', 'groq:qm', 'openrouter:om', 'openai:am', 'anthropic:cm']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(buildCandidateChain('auto')[0].id).toBe('gemini:gm');
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', '');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', '');
    expect(buildCandidateChain('gemini:gemini-2.5-flash').map((m) => m.id)[0]).toBe('anthropic:cm');
  });
});

describe('geminiStructured', () => {
  const schema = {
    type: Type.OBJECT,
    properties: {
      a: { type: Type.STRING, description: 'hint' },
      n: { type: Type.NUMBER },
      i: { type: Type.INTEGER },
      b: { type: Type.BOOLEAN },
      list: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { deep: { type: Type.OBJECT, properties: { deeper: { type: Type.OBJECT, properties: { x: { type: Type.STRING } } } } } } } },
      empty: { type: Type.OBJECT },
    },
  } as any;

  test('no provider', async () => {
    await expect(geminiStructured({ prompt: 'p' })).rejects.toMatchObject({ kind: 'no-provider', tried: [] });
  });

  test('gemini answers with fenced JSON', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    g.generateContent.mockResolvedValue({ text: '```json\n{"a":1}\n```' });
    expect(await geminiStructured({ prompt: 'p' })).toEqual({ data: { a: 1 }, model: 'gemini:gemini-4-hydrogen' });
    expect(g.generateContent.mock.calls[0][0].config.temperature).toBe(0.45);
    g.generateContent.mockResolvedValue({ text: '<think>x</think> sure: {"b":2} done' });
    expect((await geminiJson('p')).data).toEqual({ b: 2 });
    expect(g.generateContent.mock.calls.at(-1)![0].config.temperature).toBe(0.5);
  });

  test('openai-compatible providers with schema description', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    vi.stubEnv('GROQ_MODEL', 'llama');
    fetchMock.mockResolvedValue(ok({ choices: [{ message: { content: '[1,2]' } }] }));
    expect(await geminiStructured({ prompt: 'p', responseSchema: schema, systemInstruction: 'sys', temperature: 0.1 })).toEqual({ data: [1, 2], model: 'groq:llama' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(fetchMock.mock.calls[0][0]).toContain('groq.com');
    expect(body.temperature).toBe(0.1);
    expect(body.messages[0].content).toContain('"a": string (hint)');
    expect(body.messages[0].content).toContain('"list": [{ "deep": { "deeper": unknown } }]');
    expect(body.messages[0].content).toContain('"b": boolean');
    expect(body.messages[0].content).toContain('"empty": string');
  });

  test('openrouter and openai, without schema', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'k');
    vi.stubEnv('OPENROUTER_MODEL', 'or');
    fetchMock.mockResolvedValue(ok({ choices: [{ message: { content: '{"x":1}' } }] }));
    await geminiStructured({ prompt: 'p' });
    expect(fetchMock.mock.calls[0][1].headers['X-Title']).toBe('Geurlab Pro');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content).not.toContain('schema');
    vi.stubEnv('OPENROUTER_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', 'k');
    vi.stubEnv('OPENAI_MODEL', 'gpt');
    await geminiStructured({ prompt: 'p' });
    expect(fetchMock.mock.calls[1][0]).toContain('openai.com');
  });

  test('anthropic, with and without a text block', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    fetchMock.mockResolvedValueOnce(ok({ content: [{ type: 'tool' }, { type: 'text', text: '{"y":2}' }] }));
    expect((await geminiStructured({ prompt: 'p', responseSchema: schema })).data).toEqual({ y: 2 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).system).toContain('Required JSON schema');
    fetchMock.mockResolvedValue(ok({}));
    await expect(geminiStructured({ prompt: 'p' })).rejects.toMatchObject({ kind: 'unavailable' });
  });

  test('error classification across the chain', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    g.generateContent.mockRejectedValue(new Error('429 RESOURCE_EXHAUSTED'));
    fetchMock.mockResolvedValue(fail(401, 'bad key'));
    const err = await geminiStructured({ prompt: 'p' }).catch((e) => e);
    expect(err).toBeInstanceOf(AiServiceError);
    expect(err.kind).toBe('quota');
    expect(err.tried).toContain('anthropic:claude-sonnet-4-5');

    g.generateContent.mockRejectedValue(new Error('404 not found'));
    expect((await geminiStructured({ prompt: 'p' }).catch((e) => e)).kind).toBe('auth');

    g.generateContent.mockRejectedValue('plain string failure');
    fetchMock.mockReset().mockResolvedValue({ ok: false, status: 418, text: () => Promise.reject(new Error('x')) });
    expect((await geminiStructured({ prompt: 'p' }).catch((e) => e)).kind).toBe('unavailable');
  });

  test('retries once on bad JSON and on retryable errors', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.stubEnv('GEMINI_MODEL', 'only');
    g.generateContent
      .mockResolvedValueOnce({ text: '{bad' })
      .mockResolvedValueOnce({ text: '{"ok":1}' });
    expect((await geminiStructured({ prompt: 'p' })).data).toEqual({ ok: 1 });
    g.generateContent.mockReset()
      .mockRejectedValueOnce(new Error('503 UNAVAILABLE'))
      .mockResolvedValueOnce({ text: undefined })
      .mockResolvedValue({ text: '{"z":1}' });
    expect((await geminiStructured({ prompt: 'p' })).data).toEqual({ z: 1 });
  }, 10_000);

  test('openai-compatible errors and empty choices', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    vi.stubEnv('GROQ_MODEL', 'm');
    fetchMock.mockResolvedValue({ ok: false, status: 404, text: () => Promise.reject(new Error('x')) });
    const e1 = await geminiStructured({ prompt: 'p' }).catch((e) => e);
    expect(e1.detail).toBe('HTTP 404: ');
    fetchMock.mockResolvedValue(ok({}));
    expect((await geminiStructured({ prompt: 'p' }).catch((e) => e)).detail).toBe('empty-response');
  });

  test.each([
    ['GROQ', 'groq:m'],
    ['ANTHROPIC', 'anthropic:m'],
  ])('%s requests time out after 32 seconds', async (prov) => {
    vi.useFakeTimers();
    vi.stubEnv(`${prov}_API_KEY`, 'k');
    vi.stubEnv(`${prov}_MODEL`, 'm');
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abort')))));
    const p = geminiStructured({ prompt: 'p' }).catch((e) => e);
    for (let i = 0; i < 30; i++) await vi.advanceTimersByTimeAsync(33_000);
    const err = await p;
    expect(err.kind).toBe('unavailable');
    expect(err.detail).toBe('abort');
    vi.useRealTimers();
  });
});

describe('AI limits', () => {
  test('interpretTake and missing function', () => {
    expect(isMissingFunction(null)).toBe(false);
    expect(isMissingFunction({ code: 'PGRST202' })).toBe(true);
    expect(interpretTake(null, { code: '42883' })).toEqual({ ok: true });
    expect(interpretTake(null, { code: 'x' })).toEqual({ ok: false, scope: 'minute', retryAfter: 30 });
    expect(interpretTake(null, null)).toEqual({ ok: false, scope: 'minute', retryAfter: 30 });
    expect(interpretTake({ ok: true }, null)).toEqual({ ok: true });
    expect(interpretTake({ scope: 'day' }, null)).toEqual({ ok: false, scope: 'day', retryAfter: 3600 });
    expect(interpretTake({ scope: 'minute', retry_after: 4.2 }, null)).toEqual({ ok: false, scope: 'minute', retryAfter: 5 });
  });
  test('takeAi passes limits and blocks on network errors', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    expect(await takeAi({ rpc }, 'atelier')).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith('ai_take', { p_route: 'atelier', p_per_min: 6, p_per_day: 60 });
    rpc.mockRejectedValue(new Error('net'));
    expect(await takeAi({ rpc }, 'lookup', 1, 2)).toEqual({ ok: false, scope: 'minute', retryAfter: 30 });
  });
  test.each(['minute', 'day'] as const)('limitResponse (%s)', async (scope) => {
    const res = limitResponse({ ok: false, scope, retryAfter: 12 });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('12');
    expect(await res.json()).toEqual({ error: scope === 'minute' ? 'local-rate-limit' : 'daily-limit', scope, retryAfter: 12, retryAfterSec: 12 });
  });
  test('aiAllowed respects the profile switch', async () => {
    const db = createDb();
    db.on('profiles', 'select', { data: { ai_enabled: false } }, { data: { ai_enabled: true } }, { data: null }, () => { throw new Error('boom'); });
    db.on('rpc:ai_take', 'rpc', { data: { ok: true }, error: null });
    expect(await aiAllowed(db.client, 'u', 'jarvis')).toEqual({ ok: false, scope: 'off', retryAfter: 0 });
    expect(await aiAllowed(db.client, 'u', 'jarvis')).toEqual({ ok: true });
    expect(await aiAllowed(db.client, 'u', 'jarvis')).toEqual({ ok: true });
    expect(await aiAllowed(db.client, 'u', 'jarvis')).toEqual({ ok: true });
  });
});

describe('PubChem', () => {
  test('parse hits and densities', () => {
    expect(parsePubChemHit(null, null)).toBeNull();
    expect(parsePubChemHit({ PropertyTable: { Properties: [{ CID: 'x' }] } }, null)).toBeNull();
    expect(parsePubChemHit({ PropertyTable: { Properties: [{ CID: 1, MolecularWeight: 'abc' }] } }, null)).toEqual({ cid: 1, cas: null, formula: null, molWeight: null, iupac: null, displayName: null });
    expect(parsePubChemHit(
      { PropertyTable: { Properties: [{ CID: 6549, MolecularFormula: 'C10H18O', MolecularWeight: '154.25', IUPACName: 'linalool-ish' }] } },
      { InformationList: { Information: [{ Synonym: ['12', '1-ab', 'x;y', 'Linalool', '78-70-6'] }] } },
    )).toEqual({ cid: 6549, cas: '78-70-6', formula: 'C10H18O', molWeight: 154.25, iupac: 'linalool-ish', displayName: 'Linalool' });
    expect(parsePubChemDensity({ v: '0,862 g/cm3' })).toBe(0.862);
    expect(parsePubChemDensity({ v: '9 g/mL' })).toBeNull();
    expect(parsePubChemDensity({ v: 'none' })).toBeNull();
    const loop: any = {};
    loop.self = loop;
    expect(parsePubChemDensity(loop)).toBeNull();
  });
  test('lookup chain', async () => {
    expect(await lookupPubChem('  ')).toBeNull();
    fetchMock.mockResolvedValueOnce(fail(404));
    expect(await lookupPubChem('nothing')).toBeNull();
    fetchMock
      .mockResolvedValueOnce(ok({ IdentifierList: { CID: [6549] } }))
      .mockResolvedValueOnce(ok({ PropertyTable: { Properties: [{ CID: 6549 }] } }))
      .mockRejectedValueOnce(new Error('syn down'))
      .mockRejectedValueOnce(new Error('density down'));
    expect(await lookupPubChem('linalool')).toMatchObject({ cid: 6549, cas: null, density: null });
    fetchMock
      .mockResolvedValueOnce(ok({ IdentifierList: { CID: [1] } }))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({}));
    expect(await lookupPubChem('x')).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await lookupPubChem('x')).toBeNull();
  });
});

describe('Mixlab Lumen actions', () => {
  const ids = new Set(['a', 'b']);
  test('only safe actions pass', () => {
    expect(sanitizeActions('x', ids)).toEqual([]);
    expect(sanitizeActions([null, 'str'], ids)).toEqual([]);
    expect(sanitizeActions([
      { t: 'mix', mix: { a: 2, b: 0, z: 3 } },
      { t: 'mix', mix: { a: 20 } },
      { t: 'mix' },
      { t: 'clear' },
      { t: 'save' },
      { t: 'save', name: ' Mine ' },
    ], ids)).toEqual([
      { t: 'mix', mix: { a: 2 } },
      { t: 'clear' },
      { t: 'save', name: '' },
      { t: 'save', name: 'Mine' },
    ]);
  });
  test('edits are clamped', () => {
    expect(sanitizeActions([
      { t: 'edit', id: 'a', patch: { name: ' N ', house: ' H ', profile: [9, -1, 2.4, 3, 4, 5], projection: 9, longevity: 0, pyramid: { top: [' lemon ', ''], heart: 'x', base: Array(10).fill('m') } } },
      { t: 'edit', id: 'b', patch: { name: ' ', house: '', profile: [1], projection: null } },
      { t: 'edit', id: 'z', patch: { name: 'x' } },
      { t: 'edit', id: 'a' },
      { t: 'edit', id: 1, patch: {} },
    ], ids)).toEqual([
      { t: 'edit', id: 'a', patch: { name: 'N', house: 'H', profile: [5, 0, 2, 3, 4, 5], projection: 5, longevity: 1, pyramid: { top: ['lemon'], heart: [], base: Array(8).fill('m') } } },
    ]);
  });
});
