import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
import { useTables } from '@/test/tables';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const h = vi.hoisted(() => ({ db: null as Any, take: { ok: true } as Any, gemini: vi.fn(), checks: vi.fn() }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('@/lib/ai/limit', async (orig) => ({ ...(await orig<object>()), takeAi: async () => h.take }));
vi.mock('@/lib/ai/gemini', async (orig) => ({ ...(await orig<object>()), geminiStructured: h.gemini }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => ({ notes: true, position: true, lotCode: true, maturationDays: true }) }));
vi.mock('@/lib/batches/mixServer', async (orig) => ({ ...(await orig<object>()), glassChecks: h.checks }));

import { POST } from '@/app/api/lumen/tune/route';
import { AiServiceError } from '@/lib/ai/gemini';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ISO, VAN, ALC, BATCH] = [1, 2, 3, 10].map(U);
const material = (id: string, name: string, o: Any = {}) => ({ id, name, inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, ifra_amendment: null, allergens: [], low_stock_g: null, ...o });
let db: Db;
let tables: Any;
function seed(profile: Any = { ai_enabled: true, layout: null, weigh_mode: 'g3' }) {
  db = h.db = createDb();
  const snapshot = {
    formula_name: 'Fig', inci_list: ['X'], public: {},
    items: [{ item_id: 'r1', material_id: ISO, name: 'Iso', planned_g: 3 }, { item_id: 'r2', material_id: ALC, name: 'Alcohol', planned_g: 1, carrier: true }],
    adds: [{ id: 'x', at: 't', why: 'warmer', item_ids: ['r1'], mixed_ids: [] }],
  };
  tables = useTables(db, {
    batches: [{ id: BATCH, number: 'B-1', status: 'weighed', locked: false, ifra_category: '4', label: null, snapshot }],
    batch_items: [{ id: 'r1', batch_id: BATCH, material_id: ISO, planned_g: 3, actual_g: 3, position: 0 }, { id: 'r2', batch_id: BATCH, material_id: ALC, planned_g: 1, actual_g: 1, position: 1 }],
    materials: [material(ISO, 'Iso', { dilution_pct: null }), material(VAN, 'Vanillin', { odor_desc: 'sweet', note_position: 'base' }), material(ALC, 'Alcohol', { is_solvent: true })],
    material_lots: [],
    allergen_refs: [],
    evaluations: [{ batch_id: BATCH, notes: 'a bit sharp', created_at: '2' }, { batch_id: BATCH, notes: null, created_at: '1' }],
    profiles: profile ? [{ id: 'user-1', ...profile }] : [],
  }).tables;
  db.setUser({ id: 'user-1' });
}
const post = (body: Any) => POST(new Request('https://app.test/api/lumen/tune', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
const ask = (question: Any = { kind: 'adjust', wish: 'sweeter' }, over: Any = {}) => post({ batchId: BATCH, locale: 'en', ask: question, ...over });
const answer = (g = 0.04, material = 'm2') => ({ data: { say: 'Go.', options: [{ title: 'Sweet', why: 'Soft.', lines: [{ material, g }] }] } });

beforeEach(() => {
  seed();
  h.take = { ok: true };
  h.checks.mockReset().mockReturnValue([]);
  h.gemini.mockReset().mockResolvedValue(answer());
  vi.stubEnv('GEMINI_API_KEY', 'k');
});
afterEach(() => vi.unstubAllEnvs());

test('a wish becomes grams of your own materials', async () => {
  expect(await (await ask(undefined, { locale: 'nl' })).json()).toEqual({ say: 'Go.', dropped: 0, options: [{ title: 'Sweet', why: 'Soft.', lines: [{ materialId: VAN, name: 'Vanillin', g: 0.04 }] }] });
  const { prompt, systemInstruction } = h.gemini.mock.calls[0][0];
  expect(systemInstruction).toContain('Answer in Dutch');
  expect(prompt).toContain('3 g of oil and 1 g of alcohol');
  expect(prompt).toContain('Adjusted before: warmer: 3 g Iso');
  expect(prompt).toContain('Smelled before: a bit sharp');
  expect(prompt).not.toContain('Alcohol,');
  /* Nothing is written. */
  expect(db.find('batches', 'update')).toHaveLength(0);
});

test('for a part of the glass the amounts go down with it; a coarser scale rounds coarser', async () => {
  seed({ ai_enabled: null, layout: null, weigh_mode: 'g2' });
  h.gemini.mockResolvedValue(answer(0.014));
  const out = await (await ask({ kind: 'adjust', wish: 'sweeter', g: 2 })).json();
  expect(h.gemini.mock.calls[0][0].prompt).toContain('1.5 g of oil and 0.5 g of alcohol');
  expect(out.options[0].lines[0].g).toBe(0.01);
});

test('an option over an IFRA limit is left out; a glass that was over already does not count', async () => {
  const over = (materialId: string) => ({ code: 'ifra_over', level: 'warn', materialId });
  const options = async () => (await (await ask()).json()).options.length;
  h.checks.mockImplementation((_c: Any, _b: Any, input: Any) => (input.added.length ? [over(VAN)] : []));
  expect(await options()).toBe(0);
  h.checks.mockReturnValue([over(ISO), { code: 'inci', level: 'warn' }]);
  expect(await options()).toBe(1);
  h.checks.mockReturnValue([over(VAN)]);
  expect(await options()).toBe(0);
});

test('how long to macerate, also without alcohol', async () => {
  tables.batches[0].snapshot = { ...tables.batches[0].snapshot, items: [], adds: [] };
  tables.batch_items.pop();
  db.on('evaluations', 'select', { data: null });
  h.gemini.mockResolvedValue({ data: { say: 'Woods.', days: 35 } });
  /* The second time there are no notes at all. */
  for (let i = 0; i < 2; i++) expect(await (await ask({ kind: 'rest' })).json()).toEqual({ say: 'Woods.', days: 35 });
  expect(h.gemini.mock.calls[0][0].prompt).toContain('no alcohol yet');
});

test('refuses without a session, a valid body, AI on, a mixed batch, room in the limit or a key', async () => {
  db.setUser(null);
  expect((await ask()).status).toBe(401);
  db.setUser({ id: 'user-1' });
  for (const bad of ['{', { batchId: 'x' }, { batchId: BATCH, locale: 'en', ask: { kind: 'adjust', wish: ' ' } }]) expect((await post(bad)).status).toBe(400);
  h.take = { ok: false, scope: 'minute', retryAfter: 9 };
  expect((await ask()).status).toBe(429);
  tables.batch_items[0].actual_g = null;
  expect((await ask()).status).toBe(404);
  expect((await ask(undefined, { batchId: U(99) })).status).toBe(404);
  seed(null);
  tables.batch_items.length = 0;
  expect((await ask()).status).toBe(404);
  seed({ ai_enabled: false });
  expect((await ask()).status).toBe(403);
  seed();
  for (const key of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) vi.stubEnv(key, '');
  expect((await ask()).status).toBe(503);
  expect(h.gemini).not.toHaveBeenCalled();
});

test('provider problems become clear statuses', async () => {
  const fail = async (e: unknown) => {
    h.gemini.mockRejectedValueOnce(e);
    const res = await ask();
    return [res.status, (await res.json()).error];
  };
  expect(await fail(new AiServiceError('no-provider', []))).toEqual([503, 'no-key']);
  expect(await fail(new AiServiceError('quota', []))).toEqual([503, 'provider-quota']);
  expect(await fail(new AiServiceError('auth', []))).toEqual([502, 'provider-auth']);
  expect(await fail(new AiServiceError('unavailable' as Any, []))).toEqual([502, 'unavailable']);
  expect(await fail(new Error('x'))).toEqual([502, 'unavailable']);
});
