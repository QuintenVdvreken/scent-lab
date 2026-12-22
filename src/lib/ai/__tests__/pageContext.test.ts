import { beforeEach, describe, expect, test } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
import { MAX_FACTS, pageFacts } from '@/lib/ai/pageContext';

const ID = '11111111-1111-4111-8111-111111111111';
let db: Db;
beforeEach(() => {
  db = createDb();
});
const facts = (path: string) => pageFacts(db.client, path);
const own = () => {
  db.on('materials', 'select', { data: [{ id: 'mb', name: 'Bergamot', note_position: 'top', dilution_pct: 10 }, { id: 'me', name: 'Ethanol', dilution_pct: 100, is_solvent: true }] });
  db.on('material_lots', 'select', { data: [{ material_id: 'mb', qty_g: 2 }, { material_id: 'mb', qty_g: 1.5 }, { material_id: 'me', qty_g: null }] });
};

test('nothing for settings, unknown pages, odd ids or things that are not yours', async () => {
  for (const path of ['/app/settings', '/login', '/app/batches/not-an-id', '/app/nose', '/app/materials/edit/new']) expect(await facts(path)).toBeNull();
  expect(db.queries).toHaveLength(0);
  for (const page of ['atelier', 'batches', 'materials/edit', 'rounds']) expect(await facts(`/app/${page}/${ID}`)).toBeNull();
});

describe('atelier', () => {
  test('the open version with shares, limits, batches and your materials', async () => {
    own();
    db.on('formulas', 'select', { data: { id: ID, name: 'Fig', status: 'draft' } });
    db.on('formula_versions', 'select', { data: [{ id: 'v2', version: 2, notes: 'newest' }, { id: 'v1', version: 1, notes: 'Green\nfig', ifra_category: '4', target_concentrate_pct: 18 }] });
    db.on('formula_items', 'select', { data: [
      { material_id: 'mb', grams: 3, flag: 'strong', materials: { name: 'Bergamot', note_position: 'top', dilution_pct: 10, ifra: { '4': 0.4 } } },
      { material_id: 'x', grams: 1, materials: null },
    ] });
    db.on('batches', 'select', { data: [{ id: 'bb', number: 'B-1', status: 'planned', target_g: 20 }] });
    const f = (await facts(`/app/atelier/${ID}?v=1`))!;
    expect(f).toMatchObject({ kind: 'atelier', label: 'Fig', trimmed: false });
    expect(f.text).toContain('Notes: Green fig');
    expect(f.text).toContain('Open version v1, IFRA category 4, planned strength 18%, oil total 4 g');
    expect(f.text).toContain('Bergamot: 3 g (75%), top, 10% dilution, IFRA cat. 4 max 0.4%, marked strong');
    expect(f.text).toContain('Batches: [b1] B-1 planned 20 g');
    expect(f.text).toContain('[m1] Bergamot, top, 10% dilution, stock 3.5 g');
    expect(f.text).toContain('Ethanol, solvent, stock 0 g');
    expect(f.refs.get('m1')).toEqual({ kind: 'material', id: 'mb' });
    expect(f.refs.get('f1')).toEqual({ kind: 'formula', id: ID });
    expect(f.text).not.toContain(ID);
  });
  test('an idea without a version or lines', async () => {
    db.on('formulas', 'select', { data: { id: ID, name: 'New', status: 'draft' } });
    const f = (await facts(`/app/atelier/${ID}`))!;
    expect(f.text).toContain('Open version v?, IFRA category ?, planned strength not set%, oil total 0 g');
    expect(f.text).toContain('Notes: (none)');
    expect(f.text).toContain('Batches: none');
    db.on('formula_versions', 'select', { data: [{ id: 'v1', version: 1 }] });
    db.on('formula_items', 'select', { data: [{ material_id: 'mb', grams: 0, materials: { name: 'Bergamot' } }] });
    expect((await facts(`/app/atelier/${ID}`))!.text).toContain('Bergamot: 0 g (?)');
  });
});

describe('batch', () => {
  test('lines, next step, notes, evaluations and parts, but no outside testers', async () => {
    own();
    db.on('batches', 'select',
      { data: { id: ID, number: 'B-1', product_name: 'Fig', status: 'planned', locked: true, created_at: '2026-12-01T00:00:00Z', maturation_until: '2027-01-01', bottles: 2, bottle_ml: 30, notes: 'Smells green', snapshot: { product: { kind: 'spray', pct: 18 }, base: { number: 'B-0', taken_g: 1.25 }, adds: [{ id: 'x', why: 'fresher', item_ids: ['i1', 'i2'] }] } } },
      { data: [{ id: 'bp', number: 'B-2', status: 'weighed' }] });
    db.on('batch_items', 'select', { data: [
      { id: 'i1', material_id: 'mb', planned_g: 1, actual_g: 1.01, materials: { name: 'Bergamot' } },
      { id: 'i2', material_id: 'me', planned_g: 9, actual_g: null, materials: { name: 'Ethanol', is_solvent: true } },
      { material_id: 'x', planned_g: 1, actual_g: null, materials: null },
    ] });
    db.on('evaluations', 'select', { data: [{ timepoint_min: 120, intensity: 3, notes: 'soft' }, { timepoint_min: 60, notes: null }] });
    const f = (await facts(`/app/batches/${ID}`))!;
    expect(f.label).toBe('Batch B-1');
    expect(f.text).toContain('status planned, locked, made 2026-12-01');
    expect(f.text).toContain('Next step: weigh the open lines (2 of 3 open)');
    expect(f.text).toContain('Product: spray, 18% oil');
    expect(f.text).toContain('Poured from batch B-0: 1.25 g');
    expect(f.text).toContain('Bergamot: 1 g / 1.01 g');
    expect(f.text).toContain('Added later: fresher: 1.01 g Bergamot, 9 g Ethanol');
    expect(f.text).toContain('Ethanol: 9 g / open, solvent');
    expect(f.text).toContain('Smelled after 2 h, intensity 3: soft');
    expect(f.text).toContain('Smelled after 1 h, intensity ?:');
    expect(f.text).toMatch(/Variant made from this batch: \[b2\] B-2, weighed/);
    expect(db.find('batch_feedback')).toHaveLength(0);
  });
  test('only oil, unknown status', async () => {
    db.on('batches', 'select', { data: { id: ID, number: 'B-1', status: 'odd', snapshot: null } }, { data: [] });
    const f = (await facts(`/app/batches/${ID}`))!;
    expect(f.text).toContain('Next step: unknown\nOnly oil mixed, no alcohol yet\nLines');
    expect(f.text).toContain('Notes: (none)');
  });
});

describe('material', () => {
  test('identity, dilutions and use', async () => {
    db.on('materials', 'select', { data: { id: ID, name: 'Bergamot', dilution_pct: 100, cas: '8007-75-8', inci: 'X', family: 'citrus', strength: 3, tenacity_hours: 2, odor_desc: 'fresh', ifra: { '4': 0.4 }, ifra_amendment: '51', allergens: [], price: 10, pack_g: 10 } }, { data: [{ id: 'k', name: 'Bergamot 10%', dilution_pct: 10 }] });
    db.on('formula_items', 'select', { data: [{ grams: 1, formula_versions: { version: 2, formulas: { id: 'f', name: 'Fig' } } }, { grams: 2, formula_versions: null }, { grams: 2, formula_versions: { version: 1 } }] });
    const f = (await facts(`/app/materials/edit/${ID}`))!;
    expect(f).toMatchObject({ kind: 'material', label: 'Bergamot' });
    expect(f.text).toContain('IFRA (51): {"4":0.4}');
    expect(f.text).toContain('[m2] Bergamot 10%, 10% dilution');
    expect(f.text).toContain('[f1] Fig v2: 1 g');
  });
  test('says what is unknown', async () => {
    db.on('materials', 'select', { data: { id: ID, name: 'Mystery' } }, { data: null });
    const { text } = (await facts(`/app/materials/edit/${ID}`))!;
    expect(text).toContain('CAS ?, INCI ?, family ?, odour strength ?/4, lasts ? h');
    expect(text).toContain('Smells like: ?\nIFRA (own): "not filled in"\nAllergens: "not filled in"\nPrice: ? per ? g');
  });
});

test('a round puts the variants next to each other', async () => {
  const round = { mod: 'A' };
  db.on('batches', 'select', { data: [
    { id: 'a', number: 'B-1', status: 'weighed', snapshot: { round } },
    { id: 'b', number: 'B-2', status: 'weighed', snapshot: { round: { mod: 'B', change: '+ musk', winner: 'b' } } },
  ] });
  db.on('evaluations', 'select', { data: [{ batch_id: 'b', timepoint_min: 10, intensity: 2, notes: 'warm' }, { batch_id: 'b', timepoint_min: 60, notes: '' }] });
  const { text } = (await facts(`/app/rounds/${ID}`))!;
  expect(text).toContain('Variant A [b1] B-1, weighed: unchanged\nVariant B [b2] B-2, weighed: + musk, chosen as winner\n  after 10 min, intensity 2: warm\n  after 60 min, intensity ?:');
});

describe('lists and dashboard', () => {
  test('forty rows, then how many more', async () => {
    const rows = Array.from({ length: 45 }, (_, i) => ({ id: `m${i}`, name: `Material ${i}` }));
    db.on('materials', 'select', { data: rows });
    const f = (await facts('/app/materials'))!;
    expect(f).toMatchObject({ kind: 'list', label: 'Materials', trimmed: true });
    expect(f.text).toContain('Materials: 45');
    expect(f.text).toContain('(5 more rows not shown)');
    expect((await facts('/app/stock'))!.label).toBe('Stock');
    db.on('batches', 'select', { data: [{ id: 'b', number: 'B-1', product_name: 'Fig', status: 'planned', target_g: null, created_at: '2026-12-01' }] });
    expect((await facts('/app/batches'))!.text).toBe('Batches: 1\n[b1] B-1 Fig, planned, ?, 2026-12-01');
    db.on('formulas', 'select', { data: [{ id: 'f', name: 'Fig', status: 'draft' }] });
    expect((await facts('/app/atelier'))!.text).toBe('Ideas: 1\n[f1] Fig, draft');
  });
  test('dashboard: open batches, ideas and low stock', async () => {
    db.on('batches', 'select', { data: [{ id: 'b', number: 'B-1', product_name: 'Fig', status: 'maturing', maturation_until: '2027-01-01' }, { id: 'c', number: 'B-2', product_name: 'Fig', status: 'planned' }] });
    db.on('formulas', 'select', { data: [{ id: 'f', name: 'Fig', status: 'draft' }] });
    db.on('materials', 'select', { data: [{ id: 'low', name: 'Low one', low_stock_g: 5 }, { id: 'ok', name: 'Fine one', low_stock_g: 1 }] });
    db.on('material_lots', 'select', { data: [{ material_id: 'ok', qty_g: 4 }] });
    const { text, kind } = (await facts('/app'))!;
    expect(kind).toBe('dashboard');
    expect(text).toContain('(until 2027-01-01)');
    expect(text).toContain('B-2 Fig, planned: weigh the open lines\n');
    expect(text).toContain('Low one');
    expect(text).not.toContain('Fine one');
  });
  test('never longer than the budget', async () => {
    db.on('formulas', 'select', { data: { id: ID, name: 'Big', status: 'draft' } });
    db.on('materials', 'select', { data: Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, name: 'x'.repeat(80) })) });
    const f = (await facts(`/app/atelier/${ID}`))!;
    expect(f.trimmed).toBe(true);
    expect(f.text.length).toBeLessThan(MAX_FACTS + 40);
  });
});
