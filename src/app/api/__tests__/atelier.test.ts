import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';

const h = vi.hoisted(() => ({ db: null as any, take: { ok: true } as any, out: null as any, args: [] as any[] }));
vi.mock('@/lib/db/server', () => ({ createClient: async () => h.db.client }));
vi.mock('@/lib/ai/limit', async (orig) => ({ ...(await orig<typeof import('@/lib/ai/limit')>()), takeAi: async () => h.take }));
vi.mock('@/lib/ai/gemini', async (orig) => ({
  ...(await orig<typeof import('@/lib/ai/gemini')>()),
  geminiStructured: async (a: unknown) => { h.args.push(a); if (h.out instanceof Error) throw h.out; return h.out; },
}));

import { POST } from '@/app/api/ai/atelier/route';
import { AiServiceError } from '@/lib/ai/gemini';

const KEYS = ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
const M1 = '00000000-0000-4000-8000-000000000001';
const M2 = '00000000-0000-4000-8000-000000000002';
const M3 = '00000000-0000-4000-8000-000000000003';
const B = '00000000-0000-4000-8000-0000000000b1';
let db: Db;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.take = { ok: true };
  h.out = { data: {}, model: 'm' };
  h.args = [];
  for (const k of KEYS) vi.stubEnv(k, '');
  vi.stubEnv('GEMINI_API_KEY', 'k');
});
afterEach(() => { vi.unstubAllEnvs(); });

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('https://app.test/api/ai/atelier', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
const json = async (body: unknown) => { const r = await post(body); return { status: r.status, body: await r.json() }; };

describe('guards', () => {
  test('origin, user, body, AI off, keys, nothing yet, limit', async () => {
    expect((await post({}, { origin: 'https://evil.test', host: 'app.test' })).status).toBe(403);
    expect((await post({}, { origin: '::', host: 'app.test' })).status).toBe(403);
    db.setUser(null);
    expect((await post({}, { origin: 'https://app.test', 'x-forwarded-host': 'app.test' })).status).toBe(401);
    db.setUser({ id: 'u' });
    expect((await post('nope', { origin: 'https://x.test' })).status).toBe(400);
    expect((await post({ task: 'bad' })).status).toBe(400);
    db.on('profiles', 'select', { data: { ai_enabled: false } }, { data: null });
    expect((await json({ task: 'brief' })).body).toEqual({ error: 'ai-off' });
    vi.stubEnv('GEMINI_API_KEY', '');
    expect((await json({ task: 'brief' })).body).toEqual({ error: 'no-key' });
    vi.stubEnv('GEMINI_API_KEY', 'k');
    expect((await json({ task: 'brief', brief: '  ' })).body).toEqual({ error: 'nothing-yet' });
    expect((await json({ task: 'followup' })).body).toEqual({ error: 'nothing-yet' });
    expect((await json({ task: 'scent_tree', instruction: ' ' })).body).toEqual({ error: 'nothing-yet' });
    h.take = { ok: false, scope: 'minute', retryAfter: 5 };
    expect((await post({ task: 'new_concept' })).status).toBe(429);
  });

  test.each([
    [new AiServiceError('no-provider', []), 503, { error: 'no-key' }],
    [new AiServiceError('quota', ['a']), 503, { error: 'provider-quota', tried: ['a'] }],
    [new AiServiceError('auth', ['b']), 502, { error: 'provider-auth', tried: ['b'] }],
    [new AiServiceError('bad-output' as any, ['c']), 502, { error: 'unavailable', tried: ['c'] }],
    [new Error('x'), 502, { error: 'unavailable' }],
  ])('provider failure %#', async (e, status, body) => {
    h.out = e;
    expect(await json({ task: 'new_concept' })).toEqual({ status, body });
  });
});

describe('scent_tree', () => {
  const mats = [
    { id: M1, name: 'Bergamot', note_position: 'top', family: 'citrus', odor_desc: 'x'.repeat(80) },
    { id: M2, name: 'Iso E', note_position: null, family: 'Unknown fam', odor_desc: null },
    { id: M3, name: 'Ambrox', note_position: 'odd', family: null, odor_desc: null },
    { id: 'm4', name: 'Aldehyde', note_position: null, family: null, odor_desc: null },
  ];
  test('empty collection', async () => {
    db.on('materials', 'select', { data: null });
    expect((await json({ task: 'scent_tree', brief: 'sea' })).body).toEqual({ error: 'empty-collection' });
  });

  test('build mode: stock first, matching by id or name, positions and families, Dutch context', async () => {
    db.on('profiles', 'select', { data: { locale: 'nl', layout: { prefs: { lumen: { style: 'poetic' } } } } });
    db.on('materials', 'select', { data: mats });
    db.on('material_lots', 'select', { data: [{ material_id: M3, qty_g: 5 }, { material_id: M3, qty_g: null }, { material_id: 'm4', qty_g: 2 }] });
    h.out = { model: 'm1', data: { say: ' Klaar ', reasoning: ' r ', notes: [
      { material_id: M1, name: 'x', position: 'TOP', reason: ' because ' },
      { material_id: M1, name: 'dupe' },
      { material_id: 'nope', name: ' iso e ', position: 'weird' },
      { material_id: 7, name: 'ambrox' },
      { name: 'unknown' },
      null,
    ] } };
    const { body } = await json({ task: 'scent_tree', brief: 'sea', moodboardNotes: ['salt'], currentTree: [{ name: 'x', position: 'top' }], instruction: ' fresh ', formulaName: 'Sea' });
    expect(body).toEqual({
      say: 'Klaar', reasoning: 'r', model: 'm1',
      contextUsed: ['Collectie (4 eigen grondstoffen)', 'Geschreven idee', 'Vragen (1)', 'Huidige boom (1)', 'Eigen richting'],
      notes: [
        { material_id: M1, name: 'Bergamot', position: 'top', family: 'citrus', reason: 'because' },
        { material_id: M2, name: 'Iso E', position: 'heart', family: null, reason: '' },
        { material_id: M3, name: 'Ambrox', position: 'heart', family: null, reason: '' },
      ],
    });
    const a = h.args[0];
    expect(a.prompt).toContain('Naam formule/idee: Sea');
    const cabinet = JSON.parse(a.prompt.split('items): ')[1]);
    expect(cabinet.map((c: any) => c.n)).toEqual(['Aldehyde', 'Ambrox', 'Bergamot', 'Iso E']);
    expect(cabinet[2]).toMatchObject({ pos: 'top', fam: 'citrus', odor: 'x'.repeat(50) });
    expect(cabinet[1].stk).toBe(5);
    expect(a.systemInstruction).toContain('Nederlands');
    expect(a.systemInstruction).toContain('complete, gebalanceerde');
  });

  test('suggest mode in English, defaults, at most 12 notes', async () => {
    db.on('profiles', 'select', { data: { locale: 'en', layout: { ai_model: 'auto' } } });
    const many = Array.from({ length: 14 }, (_, i) => ({ id: `id${i}`, name: `M${i}`, note_position: 'base', family: 'citrus' }));
    db.on('materials', 'select', { data: many });
    db.on('material_lots', 'select', { data: null });
    h.out = { model: 'm', data: { notes: many.map((m) => ({ material_id: m.id, position: 'base' })) } };
    const { body } = await json({ task: 'scent_tree', mode: 'suggest', currentTree: [{ name: 'x', position: 'base' }] });
    expect(body.notes).toHaveLength(12);
    expect(body.say).toBe('Collection selection ready.');
    expect(body.contextUsed).toEqual(['Collection (14 materials)', 'Current tree (1)']);
    expect(h.args[0].prompt).toContain('(naamloos)');
    expect(h.args[0].prompt).toContain('(nog leeg)');
    expect(h.args[0].systemInstruction).toContain('5 tot 8');
    h.out = { model: 'm', data: null };
    const second = await json({ task: 'scent_tree', instruction: 'go', model: 'auto' });
    expect(second.body).toMatchObject({ notes: [], reasoning: '', contextUsed: ['Collection (14 materials)', 'Custom instruction'] });
  });

  test('Dutch default say and English contexts', async () => {
    db.on('materials', 'select', { data: mats });
    db.on('material_lots', 'select', { data: [{ material_id: M1, qty_g: 1 }] });
    h.out = { model: 'm', data: { notes: 'nope' } };
    expect((await json({ task: 'scent_tree', moodboardNotes: ['a'] })).body.say).toBe('Selectie uit jouw collectie klaar.');
    db.on('profiles', 'select', { data: { locale: 'en' } });
    const { body } = await json({ task: 'scent_tree', brief: 'b', moodboardNotes: ['a'], instruction: 'i' });
    expect(body.contextUsed).toEqual(['Collection (4 materials)', 'Written brief', 'Questions (1)', 'Custom instruction']);
  });
});

describe('brief and new_concept', () => {
  test('brief with board context in English', async () => {
    db.on('profiles', 'select', { data: { locale: 'en' } });
    db.on('materials', 'select', { data: [{ name: 'Rose', family: 'floral', note_position: 'heart' }] });
    h.out = { model: 'm', data: { say: ' ok ', reasoning: ' words ', brief: ` ${'b'.repeat(700)} ` } };
    const { body } = await json({ task: 'brief', formulaName: 'Sun', brief: 'warm', moodboardNotes: ['sand'], currentTree: [{ name: 'Rose', position: 'heart' }], instruction: ' shorter ' });
    expect(body).toEqual({ say: 'ok', reasoning: 'words', brief: 'b'.repeat(600), model: 'm', contextUsed: ['Title', 'Existing draft', 'Scent tree (1)', 'Questions (1)', 'Collection (1)'] });
    expect(h.args[0].prompt).toContain('Extra richting: shorter');
    expect(h.args[0].prompt).toContain('Geurpiramide tot nu toe');
    expect(h.args[0].systemInstruction).toContain('2 tot 5 korte regels');
  });

  test('brief with only answers, Dutch defaults', async () => {
    db.on('materials', 'select', { data: null });
    h.out = { model: 'm', data: null };
    const { body } = await json({ task: 'brief', moodboardNotes: ['sand'], model: 'auto' });
    expect(body).toEqual({ say: 'Brief bijgewerkt.', reasoning: '', brief: '', model: 'm', contextUsed: ['Vragen (1)'] });
    db.on('materials', 'select', { data: [{ name: 'Rose' }] });
    const nl = await json({ task: 'brief', moodboardNotes: ['sand'], currentTree: [{ name: 'Rose', position: 'top' }] });
    expect(nl.body.contextUsed).toEqual(['Geurpiramide (1)', 'Vragen (1)', 'Collectie (1)']);
    expect(h.args[0].prompt).toContain('(nieuw idee)');
  });

  test('new concept uses the collection', async () => {
    db.on('profiles', 'select', { data: { locale: 'en' } });
    db.on('materials', 'select', { data: [{ name: 'Rose', family: 'floral', note_position: 'heart' }] });
    h.out = { model: 'm', data: { brief: 'c'.repeat(2000) } };
    const { body } = await json({ task: 'new_concept', formulaName: ' ', model: 'auto' });
    expect(body.brief).toHaveLength(1900);
    expect(body.say).toBe('Brief updated.');
    expect(body.contextUsed).toEqual(['Collection (1)']);
    expect(h.args[0].prompt).toContain('Beschikbare collectie (1 grondstoffen)');
    expect(h.args[0].systemInstruction).toContain('creatieve parfumeur');
    db.on('profiles', 'select', { data: { locale: 'nl' } });
    db.on('materials', 'select', { data: [] });
    expect((await json({ task: 'new_concept', formulaName: 'X', brief: 'y' })).body.contextUsed).toEqual(['Titel', 'Bestaande tekst']);
  });
});

describe('followup', () => {
  test.each([['quiet', 1, 'precies één vraag'], ['normal', 2, '2 korte vragen'], ['active', 3, '3 korte vragen']] as const)('initiative %s', async (initiative, count, text) => {
    db.on('profiles', 'select', { data: { locale: 'nl', layout: { prefs: { lumen: { initiative } } } } });
    h.out = { model: 'm', data: { say: ' Hm ', questions: ['  Is "zon"   warm? ', 'asked before?', '', null, 'Is "zon" warm?', 'Two?', 'Three?', 'Four?'] } };
    const { body } = await json({ task: 'followup', brief: 'zon', asked: ['Asked before?'], currentTree: [{ name: 'Rose', position: 'top' }] });
    expect(body.questions).toEqual(['Is "zon" warm?', 'Two?', 'Three?'].slice(0, count));
    expect(body.say).toBe('Hm');
    expect(h.args[0].systemInstruction).toContain(text);
    expect(h.args[0].prompt).toContain('["Rose"]');
  });

  test('defaults', async () => {
    h.out = { model: 'm', data: null };
    const { body } = await json({ task: 'followup', moodboardNotes: ['a'], model: 'auto' });
    expect(body).toEqual({ say: '', questions: [], model: 'm' });
    expect(h.args[0].prompt).toContain('(nog geen)');
    expect(h.args[0].prompt).toContain('Al gestelde vragen: (geen)');
  });
});

describe('batch_review', () => {
  test('not found', async () => {
    db.on('batches', 'select', { data: null });
    expect((await json({ task: 'batch_review', batchId: B })).body).toEqual({ error: 'not-found' });
  });

  test('summary, evaluations, review flags and cleaned changes', async () => {
    db.on('profiles', 'select', { data: { locale: 'en', weigh_mode: 'g2' } });
    db.on('batches', 'select', { data: { id: B, number: 'N1', product_name: 'Rose', status: 'released', target_g: 10, formula_version_id: 'v1', label: { review: { verdict: 'adjust', summary: 'sweet', items: { [M1]: { balance: 'too_strong', note: 'loud' }, i2: { balance: 'too_weak' } } } } } });
    db.on('batch_items', 'select', { data: [
      { id: 'i1', material_id: M1, planned_g: 1, actual_g: 1.2345, materials: { name: 'Bergamot', dilution_pct: 100, is_solvent: false, note_position: 'top' } },
      { id: 'i2', material_id: M2, planned_g: 2, actual_g: null, materials: { name: 'Iso E', dilution_pct: 100, is_solvent: false, note_position: null } },
      { id: 'i3', material_id: 'm9', planned_g: null, actual_g: null, materials: { name: 'Zero', dilution_pct: 100, is_solvent: true, note_position: null } },
    ] });
    db.on('evaluations', 'select', { data: [{ timepoint_min: 0, intensity: 3 }] });
    db.on('formula_versions', 'select', { data: { version: 2, notes: 'n'.repeat(700) } });
    db.on('materials', 'select', { data: [{ id: M3, name: 'Ambrox' }] });
    h.out = { model: 'm', data: { say: ' s ', analysis: ' a ', changes: [
      { material_id: M1, action: 'decrease', suggested_grams: 0.987654, reason: ' less ' },
      { material_id: M2, action: 'remove', suggested_grams: 5 },
      { material_id: M3, action: 'add', suggested_grams: '1' },
      { material_id: 'nope', action: 'add', suggested_grams: 1 },
      { material_id: M1, action: 'explode', suggested_grams: 1 },
      { material_id: M1, action: 'keep', suggested_grams: 'x' },
      { material_id: M1, action: 'keep', suggested_grams: -1 },
      { material_id: M1, action: 'keep', suggested_grams: 200000 },
      { material_id: M1, suggested_grams: 1 },
      null,
    ] } };
    const { body } = await json({ task: 'batch_review', batchId: B, instruction: ' focus ' });
    expect(body).toEqual({ say: 's', analysis: 'a', model: 'm', changes: [
      { material_id: M1, name: 'Bergamot', action: 'decrease', suggested_grams: 0.99, reason: 'less' },
      { material_id: M2, name: 'Iso E', action: 'remove', suggested_grams: 0, reason: '' },
      { material_id: M3, name: 'Ambrox', action: 'add', suggested_grams: 1, reason: '' },
      { material_id: M1, name: 'Bergamot', action: 'keep', suggested_grams: 1, reason: '' },
    ] });
    const a = h.args[0];
    expect(a.systemInstruction).toContain('(v3)');
    expect(a.prompt).toContain('Batch-review oordeel: adjust · samenvatting: sweet');
    expect(a.prompt).toContain('Extra vraag/focus: focus');
    const summary = JSON.parse(a.prompt.split('Afgewogen samenstelling: ')[1].split('\n')[0]);
    expect(summary.map((x: any) => [x.grams, x.flag, x.note])).toEqual([[1.23, 'too_strong', 'loud'], [2, 'too_weak', null], [0, null, null]]);
  });

  test('without version, review or label; Dutch defaults; 3 decimals', async () => {
    db.on('batches', 'select', { data: { id: B, number: 'N1', product_name: null, status: 'planned', target_g: null, formula_version_id: null, label: null } });
    db.on('batch_items', 'select', { data: null });
    db.on('evaluations', 'select', { data: null });
    db.on('materials', 'select', { data: null });
    h.out = { model: 'm', data: null };
    const { body } = await json({ task: 'batch_review', batchId: B });
    expect(body).toEqual({ say: 'Analyse klaar.', analysis: '', changes: [], model: 'm' });
    expect(h.args[0].systemInstruction).toContain('(v2)');
    expect(h.args[0].prompt).toContain('doelgewicht: autog');
    expect(h.args[0].prompt).toContain('Oorspronkelijke idee-brief: (geen)');
    expect(h.args[0].prompt).toContain('Batch-review oordeel: (geen) · samenvatting: (geen)');
    db.on('batches', 'select', { data: { id: B, formula_version_id: 'v', label: { review: {} } } });
    db.on('formula_versions', 'select', { data: { notes: null } });
    db.on('batch_items', 'select', { data: [{ id: 'i1', material_id: M1, planned_g: 1.23456, actual_g: null, materials: { name: 'B' } }] });
    h.out = { model: 'm', data: { changes: [{ material_id: M1, action: 'keep', suggested_grams: 1.23456 }] } };
    db.on('profiles', 'select', { data: { locale: 'en' } });
    const second = await json({ task: 'batch_review', batchId: B, model: 'auto' });
    expect(second.body.changes[0].suggested_grams).toBe(1.235);
    expect(second.body.say).toBe('Analysis ready.');
  });
});
