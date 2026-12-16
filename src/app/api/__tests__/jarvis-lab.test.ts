import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';

const h = vi.hoisted(() => ({
  db: null as any, take: { ok: true } as any, out: null as any, args: [] as any[],
  maps: { constituents: {}, annexByMaterial: {} } as any, cum: { rows: [] } as any, cumArgs: [] as any[],
}));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('@/lib/ai/limit', async (orig) => ({ ...(await orig<typeof import('@/lib/ai/limit')>()), takeAi: async () => h.take }));
vi.mock('@/lib/ai/gemini', async (orig) => ({
  ...(await orig<typeof import('@/lib/ai/gemini')>()),
  geminiStructured: async (a: unknown) => { h.args.push(a); if (h.out instanceof Error) throw h.out; return h.out; },
}));
vi.mock('@/lib/ifra/effective', () => ({ withEffectiveIfra: <T,>(rows: T[]) => rows }));
vi.mock('@/lib/ifra', async (orig) => ({ ...(await orig<typeof import('@/lib/ifra')>()), buildFormulaIfraMaps: () => h.maps }));
vi.mock('@/lib/formulas/constituents', async (orig) => ({
  ...(await orig<typeof import('@/lib/formulas/constituents')>()),
  cumulativeIfra: (...a: unknown[]) => { h.cumArgs.push(a); return h.cum; },
}));

import { POST } from '@/app/api/jarvis/lab/route';
import { AiServiceError } from '@/lib/ai/gemini';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const F = id(900), V1 = id(901), V2 = id(902);
const [BERG, ETH, DPG, DIL, PARENT, CHILD, TRACE] = [1, 2, 3, 4, 5, 6, 7].map(id);
const mat = (o: Record<string, unknown>) => ({ inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, ifra_amendment: null, allergens: null, ...o });
const MATS = [
  mat({ id: BERG, name: 'Bergamot', ifra: { '4': 0.1 }, odor_desc: 'citrus zest', note_position: 'top', family: 'citrus', strength: 2, cas: '8007-75-8' }),
  mat({ id: ETH, name: 'Ethanol', is_solvent: true }),
  mat({ id: DPG, name: 'DPG' }),
  mat({ id: DIL, name: 'Vanillin 10%', dilution_pct: 10, ifra_amendment: 'none', allergens: [{ name: 'x', cas: '1-1-1', pct: 1 }] }),
  mat({ id: PARENT, name: 'Iso E' }),
  mat({ id: CHILD, name: 'Iso E 10%', parent_id: PARENT, dilution_pct: 10 }),
  mat({ id: TRACE, name: 'Zzz trace' }),
];
let db: Db;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.take = { ok: true };
  h.out = { data: {}, model: 'm' };
  h.args = [];
  h.maps = { constituents: {}, annexByMaterial: {} };
  h.cum = { rows: [] };
  h.cumArgs = [];
  for (const k of KEYS) vi.stubEnv(k, '');
  vi.stubEnv('GEMINI_API_KEY', 'k');
});
afterEach(() => { vi.unstubAllEnvs(); });

const base = { formulaId: F, versionId: V2, message: 'make it fresher', category: '4' };
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('https://app.test/api/jarvis/lab', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const json = async (body: unknown) => { const r = await post(body); return { status: r.status, body: await r.json() }; };
function world(o: { prof?: unknown; formula?: unknown; versions?: unknown; mats?: unknown; lots?: unknown; evals?: unknown } = {}) {
  db.on('profiles', 'select', { data: o.prof === undefined ? { locale: 'en' } : o.prof });
  db.on('formulas', 'select', { data: o.formula === undefined ? { id: F, code: 'SEA', name: 'Sea', scent_ideas: { items: [{ name: 'salt', position: 'top' }] } } : o.formula });
  db.on('formula_versions', 'select', { data: o.versions === undefined ? [{ id: V1, version: 1, notes: null }, { id: V2, version: 2, notes: ' a brief ' }] : o.versions });
  db.on('materials', 'select', { data: o.mats === undefined ? MATS : o.mats });
  db.on('material_lots', 'select', { data: o.lots === undefined ? [{ material_id: BERG, qty_g: 1 }, { material_id: DPG, qty_g: null }, { material_id: BERG, qty_g: 0.5 }] : o.lots });
  db.on('evaluations', 'select', { data: o.evals === undefined ? [{ formula_version_id: V1, timepoint_min: 0, intensity: 3, notes: 'n'.repeat(200) }, { formula_version_id: 'gone', timepoint_min: 30, intensity: 2, notes: null }] : o.evals });
}

describe('guards', () => {
  test('origin, user, body, AI off, rate limits, keys, missing formula', async () => {
    expect((await post(base, { origin: 'https://evil.test', host: 'app.test' })).status).toBe(403);
    expect((await post(base, { origin: '::', host: 'app.test' })).status).toBe(403);
    db.setUser(null);
    expect((await post(base, { origin: 'https://app.test', 'x-forwarded-host': 'app.test' })).status).toBe(401);
    db.setUser({ id: 'u' });
    expect((await post('x', { origin: 'https://x.test' })).status).toBe(400);
    expect((await post({ ...base, category: 'zz' })).status).toBe(400);
    db.on('profiles', 'select', { data: { ai_enabled: false } }, { data: null });
    expect((await json(base)).body).toEqual({ error: 'ai-off' });
    db.on('chat_messages', 'select', { count: 30 }, { count: null });
    expect((await json(base)).body).toEqual({ error: 'local-rate-limit', retryAfterSec: 20 });
    h.take = { ok: false, scope: 'minute', retryAfter: 9 };
    expect((await post(base)).status).toBe(429);
    h.take = { ok: true };
    vi.stubEnv('GEMINI_API_KEY', '');
    expect((await json(base)).body).toEqual({ error: 'no-key' });
    vi.stubEnv('GEMINI_API_KEY', 'k');
    expect((await json(base)).body).toEqual({ error: 'not-found' });
  });

  test.each([
    [new AiServiceError('no-provider', []), 503, { error: 'no-key' }],
    [new AiServiceError('quota', ['a']), 503, { error: 'provider-quota', tried: ['a'] }],
    [new AiServiceError('auth', ['b']), 502, { error: 'provider-auth', tried: ['b'] }],
    [new AiServiceError('bad-output' as any, ['c']), 502, { error: 'unavailable', tried: ['c'] }],
    [new Error('x'), 502, { error: 'unavailable' }],
  ])('provider failure %#', async (e, status, body) => {
    world();
    h.out = e;
    expect(await json(base)).toEqual({ status, body });
  });
});

describe('lab assistant', () => {
  test('context, cabinet and scale summary; IFRA, cumulative and stock warnings', async () => {
    world({ prof: { locale: 'en', weigh_mode: 'g2', layout: { ai_model: 'auto' } } });
    h.maps = { constituents: { '1-1-1': { name: 'x', limits: {} } }, annexByMaterial: { [PARENT]: [{ cas: '1-1-1', pct: 5 }] } };
    h.cum = { rows: [{ status: 'over', label: 'Citral', pct: 1.23456, limitPct: 0.5 }, { status: 'ok', label: 'y', pct: 0, limitPct: 1 }] };
    h.out = { model: 'm1', data: { say: ' Done ', reasoning: ' because ', actions: [
      { t: 'upsert_line', material_id: BERG, grams: 3 },
      { t: 'upsert_line', material_id: CHILD, grams: 1 },
      { t: 'upsert_line', material_id: DIL, grams: 2 },
      { t: 'update_material', material_id: BERG, patch: { family: 'citrus' } },
    ] } };
    const { body } = await json({
      ...base, targetGrams: 20, model: 'auto',
      items: [{ material_id: BERG, grams: 2, flag: 'strong' }, { material_id: ETH, grams: 5 }, { material_id: DIL, grams: 1, muted: true }, { material_id: id(999), grams: 1 }],
      history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }],
    });
    expect(body.say).toBe('Done');
    expect(body.reasoning).toBe('because');
    expect(body.model).toBe('m1');
    expect(body.contextUsed).toEqual(['Scale (3 materials)', 'Collection (7 materials)', 'Idea brief', 'Scent pyramid (1)', 'Evaluations (2)', 'IFRA cat. 4']);
    expect(body.actions).toHaveLength(4);
    expect(body.warnings).toEqual([
      expect.stringMatching(/^IFRA 4: Bergamot is at [\d.]+% \(limit 0.1%\)\.$/),
      'Cumulative Citral: 1.235% > 0.5%.',
      '1 material exceeds your current stock.',
    ]);
    const a = h.args[0];
    expect(a.preferredModel).toBe('auto');
    expect(a.systemInstruction).toContain('English');
    expect(a.systemInstruction).toContain('fill_solvent');
    expect(a.prompt).toContain('Formule: Sea (SEA) · v2');
    expect(a.prompt).toContain('Brief / notities:  a brief');
    expect(a.prompt).toContain('Doelgewicht: 20 g');
    expect(a.prompt).toContain('Eerder gesprek:\nGebruiker: hi\nLumen: yo\n');
    const scale = JSON.parse(a.prompt.split('("scale"): ')[1].split('\n')[0]);
    expect(scale.map((s: any) => [s.n, s.g, s.flag, s.muted])).toEqual([['Bergamot', 2, 'strong', undefined], ['Ethanol', 5, null, undefined], ['Vanillin 10%', 1, null, true]]);
    expect(scale[1].pct_conc).toBe(0);
    const cabinet = JSON.parse(a.prompt.split('items): ')[1].split('\n')[0]);
    const byName = Object.fromEntries(cabinet.map((c: any) => [c.n, c]));
    expect(cabinet.slice(0, 3).map((c: any) => c.n)).toEqual(['Bergamot', 'Ethanol', 'Vanillin 10%']);
    expect(byName.Bergamot).toMatchObject({ pos: 'top', fam: 'citrus', odor: 'citrus zest', str: 2, stk: 1.5, ifra: 0.1 });
    expect(byName.DPG).toMatchObject({ solv: true, stk: 0 });
    expect(byName['Vanillin 10%']).toMatchObject({ dil: 10, ifra: 'none' });
    const evals = JSON.parse(a.prompt.split('Recente evaluaties: ')[1].split('\n')[0]);
    expect(evals.map((e: any) => [e.v, e.notes?.length ?? null])).toEqual([[1, 140], ['?', null]]);
    const cumLines = h.cumArgs[0][0];
    expect(cumLines.find((l: any) => l.name === 'Iso E 10%').composition).toEqual([{ cas: '1-1-1', pct: 5 }]);
    const insert = db.find('chat_messages', 'insert')[0].payload as any[];
    expect(insert[0]).toMatchObject({ role: 'user', content: '[lab:SEA] make it fresher', before_snapshot: { formulaId: F, versionId: V2, category: '4', targetGrams: 20 } });
    expect(insert[1]).toMatchObject({ role: 'assistant', content: 'Done' });
  });

  test('product mode: concentrate actions and fill_solvent are not simulated, carrier is added', async () => {
    world({ prof: { locale: 'nl' } });
    h.maps = { constituents: { '1-1-1': {} }, annexByMaterial: {} };
    h.out = { model: 'm', data: { actions: [
      { t: 'set_concentrate', concentrate_pct: 20 },
      { t: 'fill_solvent', target_g: 10, solvent_id: ETH },
      { t: 'upsert_line', material_id: BERG, grams: 4 },
      { t: 'set_concentrate', concentrate_pct: 25 },
    ] } };
    const { body } = await json({ ...base, productPct: 18, items: [{ material_id: BERG, grams: 1 }] });
    expect(body.say).toBe('Aangepast.');
    expect(body.actions.map((x: any) => x.t)).toEqual(['set_concentrate', 'upsert_line', 'set_concentrate']);
    expect(body.contextUsed[0]).toBe('Weegschaal (1 stoffen)');
    expect(body.warnings.some((w: string) => w.startsWith('IFRA 4: Bergamot zit op'))).toBe(true);
    expect(body.warnings.at(-1)).toBe('1 grondstof overschrijdt je huidige voorraad.');
    const carrier = h.cumArgs[0][0].find((l: any) => l.id === 'carrier');
    expect(carrier).toMatchObject({ isSolvent: true, composition: null });
    const a = h.args[0];
    expect(a.systemInstruction).toContain('Nederlands');
    expect(a.systemInstruction).toContain('parfum van 18%');
    expect(a.prompt).toContain('Eindproduct: 18% concentraat in de drager');
    const scale = JSON.parse(a.prompt.split('("scale"): ')[1].split('\n')[0]);
    expect(scale[0].pct_total).toBe(100);
  });

  test('product mode with an empty scale and no concentrate action', async () => {
    world();
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: BERG, grams: 0.01 }] } };
    await json({ ...base, productPct: 20, items: [{ material_id: BERG, grams: 0 }] });
    const scale = JSON.parse(h.args[0].prompt.split('("scale"): ')[1].split('\n')[0]);
    expect(scale[0].pct_total).toBe(0);
    expect(h.cumArgs).toHaveLength(0);
  });

  test('only concentrate in product mode means nothing to simulate; clear empties', async () => {
    world();
    h.out = { model: 'm', data: { actions: [{ t: 'set_concentrate', concentrate_pct: 20 }] } };
    expect((await json({ ...base, productPct: 20 })).body.warnings).toEqual([]);
    world();
    h.out = { model: 'm', data: { actions: [{ t: 'clear' }] } };
    expect((await json({ ...base, productPct: 20, items: [{ material_id: BERG, grams: 1 }] })).body.warnings).toEqual([]);
  });

  test('several stock shortages, Dutch plural', async () => {
    world({ prof: { locale: 'nl' }, lots: [{ material_id: BERG, qty_g: 0 }, { material_id: DPG, qty_g: 0 }] });
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: BERG, grams: 0.001 }, { t: 'upsert_line', material_id: DPG, grams: 1 }] } };
    const { body } = await json(base);
    expect(body.warnings.at(-1)).toBe('2 grondstoffen overschrijden je huidige voorraad.');
    world({ lots: [{ material_id: BERG, qty_g: 0 }, { material_id: DPG, qty_g: 0 }] });
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: BERG, grams: 0.001 }, { t: 'upsert_line', material_id: DPG, grams: 1 }] } };
    expect((await json(base)).body.warnings.at(-1)).toBe('2 materials exceed your current stock.');
  });

  test('rejected actions give a warning; Dutch cumulative text', async () => {
    world({ prof: { locale: 'nl' } });
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: 'nope', grams: 1 }] } };
    expect((await json(base)).body.warnings).toEqual(['Lumen stelde een wijziging voor buiten je eigen collectie of zonder geldig ID; daarom is de weegschaal niet gewijzigd.']);
    world();
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: 'nope', grams: 1 }] } };
    expect((await json(base)).body.warnings[0]).toMatch(/^Lumen proposed a change outside/);
    world({ prof: { locale: 'nl' }, lots: [{ material_id: TRACE, qty_g: 5 }, { material_id: DPG, qty_g: 2 }] });
    h.maps = { constituents: { a: {} }, annexByMaterial: {} };
    h.cum = { rows: [{ status: 'over', label: 'L', pct: 2, limitPct: 1 }] };
    h.out = { model: 'm', data: { actions: [{ t: 'upsert_line', material_id: TRACE, grams: 1 }] } };
    expect((await json(base)).body.warnings).toEqual(['Cumulatief L: 2% > 1%.']);
  });

  test('sparse world: no versions, no lots, no evaluations, no scent ideas, big cabinet', async () => {
    const many = Array.from({ length: 95 }, (_, i) => mat({ id: id(100 + i), name: `M${String(i).padStart(2, '0')}`, odor_desc: 'smell', ifra: { '4': 1 } }));
    world({ versions: null, mats: [...many, MATS[0]], lots: null, formula: { id: F, code: 'X', name: 'X', scent_ideas: null } });
    h.out = { model: 'm', data: null };
    const { body } = await json({ ...base, items: [{ material_id: BERG, grams: 1 }] });
    expect(body).toMatchObject({ say: 'Updated.', reasoning: '', actions: [], warnings: [] });
    expect(body.contextUsed).toEqual(['Scale (1 materials)', 'Collection (96 materials)', 'IFRA cat. 4']);
    const a = h.args[0];
    expect(a.prompt).toContain('· v1');
    expect(a.prompt).toContain('Brief / notities: (geen)');
    expect(a.prompt).toContain('Geurideeën (uit inspiratie-tab): (geen)');
    expect(a.prompt).toContain('Recente evaluaties: (geen)');
    expect(a.prompt).toContain('Doelgewicht: auto g');
    expect(a.prompt).not.toContain('Eerder gesprek');
    const cabinet = JSON.parse(a.prompt.split('items): ')[1].split('\n')[0]);
    expect(cabinet[0]).toMatchObject({ n: 'Bergamot', odor: 'citrus zest' });
    expect(cabinet[1].odor).toBeUndefined();
    expect(db.find('evaluations')).toHaveLength(0);
  });

  test('unknown version id falls back to the latest; empty scale uses 10 g', async () => {
    world({ versions: [{ id: V1, version: 1, notes: '  ' }], evals: null, mats: null });
    h.out = { model: 'm', data: { say: 'x' } };
    const { body } = await json({ ...base, items: [{ material_id: BERG, grams: 1 }] });
    expect(body.contextUsed).toEqual(['Collection (0 materials)', 'Scent pyramid (1)', 'IFRA cat. 4']);
    world({ versions: [{ id: V1, version: 1, notes: null }] });
    h.out = { model: 'm', data: { say: 'x' } };
    await json({ ...base, items: [{ material_id: BERG, grams: 0 }] });
    const scale = JSON.parse(h.args[1].prompt.split('("scale"): ')[1].split('\n')[0]);
    expect(scale[0]).toMatchObject({ pct_total: 0, pct_conc: 0 });
  });
});
