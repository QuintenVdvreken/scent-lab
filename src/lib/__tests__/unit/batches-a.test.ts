import { describe, expect, test, vi } from 'vitest';
import { nextBatchNumber, addDays } from '@/lib/batches/batch';
import { stageOf, stageIndex, nextStage, nextActiveStage, parseStages, parseIdeaConfig, parseBatchWorkflow, resolveBatchWorkflow, weighRes, suggestLabel } from '@/lib/batches/calc';
import { defaultBottleSplitFromGrams, concentrationFor, concentrationClass, buildBatchLabelSummary } from '@/lib/batches/label';
import { primaryFor, todayIso } from '@/lib/batches/primary';
import { batchSchema } from '@/lib/batches/schema';
import { createDb } from '@/test/supabase';

test('batch numbers', () => {
  const taken = Array.from({ length: 999 }, (_, i) => `B-${String(i + 1).padStart(3, '0')}`);
  expect(() => nextBatchNumber('B-{NNN}', new Date(), 'x', taken)).toThrow('Geen vrij');
  expect(addDays(new Date('2026-01-01T12:00:00'), 2).getDate()).toBe(3);
});

describe('calc stages', () => {
  test('stageOf, nextStage, nextActiveStage', () => {
    expect(['weighed', 'bottled', 'finished', 'rejected'].map((s) => stageOf(s))).toEqual(['weighed', 'bottled', 'finished', null]);
    expect(stageIndex('rejected')).toBe(-1);
    expect(nextStage('planned')).toBe('weighed');
    expect(nextStage('finished')).toBeNull();
    expect(nextStage('rejected')).toBeNull();
    expect(nextActiveStage('finished', [])).toBeNull();
    expect(nextActiveStage('bottled', [])).toBe('macerating');
    expect(nextActiveStage('review', [{ key: 'review' }, { key: 'finished', hidden: true }])).toBeNull();
  });
  test('parseStages skips junk and unhides planned', () => {
    const out = parseStages([null, 'x', { key: 'bogus' }, { key: 'planned', hidden: true, label: ' Start ' }, { key: 'planned' }, ...['weighed', 'bottled', 'macerating', 'review', 'finished'].map((key) => ({ key, hidden: true }))]);
    expect(out[0]).toEqual({ key: 'planned', label: 'Start', hidden: false });
  });
  test('idea config and batch workflow', () => {
    expect(parseIdeaConfig([{ key: 'planned' }]).inheritWorkflow).toBe(false);
    expect(parseIdeaConfig(null)).toEqual({ inheritWorkflow: true, stages: null, modules: null, prefs: {} });
    const cfg = parseIdeaConfig({ inheritWorkflow: false, modules: 'x', prefs: 'y', stages: 'z' });
    expect(cfg).toMatchObject({ inheritWorkflow: false, stages: null, modules: null });
    expect(cfg.prefs.defaultTargetG).toBeNull();
    expect(parseIdeaConfig({ prefs: { defaultTargetG: 0.1, tolerancePct: 'x' } }).prefs).toMatchObject({ defaultTargetG: null, tolerancePct: null });
    expect(parseBatchWorkflow(null)).toBeNull();
    expect(parseBatchWorkflow({ workflow: null })).toBeNull();
    expect(parseBatchWorkflow({ workflow: {} })).toBeNull();
    expect(parseBatchWorkflow({ workflow: { modules: 'x' } })).toBeNull();
    expect(parseBatchWorkflow({ workflow: { modules: {} } })!.stages).toHaveLength(6);
    expect(parseBatchWorkflow({ workflow: { stages: [] } })!.modules).toBeTruthy();
  });
  test('resolve workflow', () => {
    expect(resolveBatchWorkflow({ formulaBoardStages: { inheritWorkflow: false, modules: {} } }).source).toBe('idea');
    expect(resolveBatchWorkflow({ formulaBoardStages: { inheritWorkflow: false, stages: [] } }).source).toBe('idea');
    expect(resolveBatchWorkflow({ formulaBoardStages: { inheritWorkflow: false } }).source).toBe('account');
  });
  test('weigh resolution', () => {
    expect(weighRes('drops', 1, 25)).toBe(0.04);
    expect(weighRes('drops', null, null)).toBe(0.045);
    expect(weighRes('drops', 0, 0)).toBe(0.045);
  });
  test('label suggestion: inci fallback and PARFUM ties', () => {
    const r = suggestLabel([
      { name: 'Eth', inci: null, dilutionPct: 100, isSolvent: true, grams: 5, composition: null, carrier: true },
      { name: 'A', inci: 'A', dilutionPct: 100, isSolvent: false, grams: 5, composition: [] },
    ], []);
    expect(r.ingredients).toEqual(['PARFUM', 'Eth']);
    const s = suggestLabel([
      { name: 'A', inci: 'A', dilutionPct: 100, isSolvent: false, grams: 5, composition: [] },
      { name: 'Eth', inci: 'ALCOHOL', dilutionPct: 100, isSolvent: true, grams: 5, composition: null, carrier: true },
      { name: 'W', inci: 'AQUA', dilutionPct: 100, isSolvent: true, grams: 5, composition: null, carrier: true },
    ], []);
    expect(s.ingredients[0]).toBe('PARFUM');
  });
});

describe('label', () => {
  test('bottle split, concentration', () => {
    expect(defaultBottleSplitFromGrams(45)).toEqual({ bottles: 1, bottle_ml: 50 });
    expect(defaultBottleSplitFromGrams(0)).toEqual({ bottles: 1, bottle_ml: 1 });
    expect(concentrationFor({ kind: 'spray', pct: null })).toEqual({ kind: 'spray', cls: null, pct: null, concentrate: false });
    expect(concentrationFor({ kind: 'spray', pct: 0 }).pct).toBeNull();
    expect(concentrationFor({ kind: 'weird', pct: 5 })).toEqual({ kind: null, cls: null, pct: null, concentrate: true });
    expect(concentrationFor({ kind: null })).toMatchObject({ kind: null });
    expect([6, 3, 1].map(concentrationClass)).toEqual(['Eau de Toilette', 'Eau de Cologne', 'Eau Fraîche']);
  });
  test('summary with strength, tenacity, duplicates and meta', () => {
    const it = (over: any) => ({ name: 'A', inci: 'A', dilutionPct: 100, isSolvent: false, grams: 1, composition: [], notePosition: 'top', strength: null, tenacityHours: null, ...over });
    const r = buildBatchLabelSummary([
      it({ name: 'Rose', strength: 3, tenacityHours: 10, grams: 2 }),
      it({ name: 'rose ', grams: 1 }),
      it({ name: 'Lemon', grams: 3 }),
      it({ name: 'Diluted', dilutionPct: undefined, notePosition: null }),
      it({ name: 'Eth', isSolvent: true }),
      it({ name: 'Zero', grams: 0 }),
    ], [], { inspiration: null, created_on: '2026-01-01', version: 2 });
    expect(r.pyramid.top).toEqual(['Lemon', 'Rose']);
    expect(r.projection).not.toBeNull();
    expect(r.longevityHours).not.toBeNull();
    expect(r.payload).toMatchObject({ inspiration: null, created_on: '2026-01-01', version: 2 });
    const bare = buildBatchLabelSummary([it({ isSolvent: true })], []);
    expect(bare).toMatchObject({ projection: null, longevityHours: null });
    expect('inspiration' in bare.payload).toBe(false);
  });
});

test('primary action', () => {
  const ctx = { rejected: true, done: 0, total: 0, maturationUntil: null, today: '2026-01-01', evalCount: 0, collectionOn: false, hasFormula: false };
  expect(primaryFor('planned', ctx)).toBeNull();
  expect(primaryFor('finished', { ...ctx, rejected: false })).toBeNull();
  expect(primaryFor(null, { ...ctx, rejected: false })).toBeNull();
  expect(todayIso(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  expect(todayIso()).toMatch(/^\d{4}-/);
});

test('batch schema is probed once and cached', async () => {
  const db = createDb();
  db.on('batches', 'select', { error: null }, { error: { message: 'no column' } });
  db.on('batch_items', 'select', { error: null });
  const a = await batchSchema(db.client);
  expect(a).toEqual({ notes: true, position: true, lotCode: true, maturationDays: false });
  expect(await batchSchema(db.client)).toBe(a);
  expect(db.queries).toHaveLength(4);
});
