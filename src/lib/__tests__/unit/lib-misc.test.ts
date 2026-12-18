import { describe, expect, test } from 'vitest';
import { choicesFor, familyScores, isRight, nextCodes, weightFor } from '@/lib/training/pick';
import { makeFormat } from '@/lib/utils/format';
import { perfumeDraftFromBatch } from '@/lib/perfumes/fromBatch';
import { COLORS } from '@/lib/types';
import { createDb } from '@/test/supabase';

describe('training picks', () => {
  test('three-character codes once many are taken', () => {
    const taken = Array.from({ length: 151 }, (_, i) => `T${i}`);
    expect(nextCodes(taken, 1, () => 0.5)[0]).toHaveLength(3);
    /* A taken code is skipped; when nothing new comes up, the guard stops the loop. */
    expect(nextCodes([], 2, () => 0)).toEqual(['A2']);
  });
  test('rest factor by hours since the last answer', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    const at = (h: number) => [{ material_id: 'a', correct: true, created_at: new Date(now - h * 36e5).toISOString() }];
    expect(weightFor('a', at(0.5), now)).toBeCloseTo(0.15 * Math.max(0.2, 1 / 1.7));
    expect(weightFor('a', at(5), now)).toBeCloseTo(0.6 * (1 / 1.7));
  });
  test('family choices without a family, typed answers and scores', () => {
    const t = { id: 't', name: 'Linalool', family: null, code: 'A2' };
    expect(choicesFor(t, [t], 'family', () => 0)).toEqual(['']);
    expect(isRight('', t, 'name')).toBe(false);
    expect(isRight('x', t, 'family')).toBe(false);
    expect(isRight('nalool', t, 'name')).toBe(true);
    expect(familyScores([t], [{ material_id: 't', correct: true, created_at: '' }, { material_id: 'gone', correct: false, created_at: '' }])).toEqual([
      { family: '—', right: 1, total: 1 },
    ]);
  });
});

describe.each(['en', 'nl'] as const)('makeFormat (%s)', (locale) => {
  const f = makeFormat(locale);
  const nl = locale === 'nl';
  test('is cached', () => {
    expect(makeFormat(locale)).toBe(f);
  });
  test('numbers, weights, percentages and signs', () => {
    expect(f.num(1234.567)).toBe(nl ? '1234,57' : '1234.57');
    expect(f.num(NaN)).toBe('0');
    expect(f.g(1.23456)).toBe(nl ? '1,235 g' : '1.235 g');
    expect(f.g(123.456)).toBe(nl ? '123,46 g' : '123.46 g');
    expect(f.g(12345.67)).toBe(nl ? '12.345,7 g' : '12,345.7 g');
    expect(f.g(2, { dp: 1, fixed: true })).toBe(nl ? '2,0 g' : '2.0 g');
    expect(f.pct(12.345)).toBe(nl ? '12,35%' : '12.35%');
    expect(f.signed(1.5, 'g')).toBe(nl ? '+1,5 g' : '+1.5 g');
    expect(f.signed(-2, '%')).toBe('−2%');
    expect(f.signed(0, '%', 1)).toBe('±0%');
  });
  test('money and dates', () => {
    expect(f.money(null)).toBe('–');
    expect(f.money(Infinity)).toBe('–');
    expect(f.money(3.84)).toContain(nl ? '3,84' : '3.84');
    expect(f.money(3, 'usd')).toMatch(/\$|USD/);
    expect(f.money(3, 'bogus')).toContain('€');
    expect(f.date('2026-12-27')).toBe(nl ? '27 dec 2026' : '27 Dec 2026');
    expect(f.dateTime(new Date('2026-12-27T14:05:00'))).toContain('2026');
    expect(f.dayMonth('2026-12-27')).toBe(nl ? '27 dec' : '27 Dec');
    expect(f.weekday('2026-12-28')).toMatch(nl ? /maandag/ : /Monday/);
    expect(f.time('2026-12-27T14:05:00Z', 'UTC')).toBe('14:05');
    expect(f.time('2026-12-27T14:05:00Z', 'UTC')).toBe('14:05');
    expect(f.time(new Date())).toMatch(/\d\d:\d\d/);
  });
});

test('an unknown locale falls back to English formats', () => {
  expect(makeFormat('fr' as any).num(1.5)).toBe('1.5');
});

describe('perfumeDraftFromBatch', () => {
  const ID = '00000000-0000-0000-0000-000000000001';
  test('bad id and missing batch', async () => {
    const db = createDb();
    expect(await perfumeDraftFromBatch(db.client, 'nope', 'House')).toBeNull();
    db.on('batches', 'select', { data: null });
    db.on('batch_items', 'select', { data: null });
    db.on('profiles', 'select', { data: null });
    expect(await perfumeDraftFromBatch(db.client, ID, 'House')).toBeNull();
  });
  test('computed from the items', async () => {
    const db = createDb();
    db.on('batches', 'select', { data: { id: ID, number: 'B-1', product_name: null, snapshot: null, label: null } });
    db.on('batch_items', 'select', { data: [
      { planned_g: 2, actual_g: null, materials: { name: 'Lemon', inci: null, dilution_pct: null, is_solvent: false, note_position: 'top', strength: 3, tenacity_hours: 2 } },
      { planned_g: null, actual_g: 1, materials: { name: 'Musk', inci: null, dilution_pct: 100, is_solvent: false, note_position: 'base', strength: null, tenacity_hours: null } },
      { planned_g: 7, actual_g: 7, materials: { name: 'Eth', inci: 'ALCOHOL', dilution_pct: 100, is_solvent: true, note_position: null, strength: null, tenacity_hours: null } },
    ] });
    db.on('profiles', 'select', { data: { display_name: '  ' } });
    const p = (await perfumeDraftFromBatch(db.client, ID, 'House'))!;
    expect(p).toMatchObject({ id: '', name: 'B-1', house: 'House', color: COLORS[0], pyramid_src: 'user', is_tester: false });
    expect(p.pyramid!.top).toContain('Lemon');
    expect(p.projection).toBeGreaterThanOrEqual(1);
  });
  test('the label wins and long longevity is capped', async () => {
    const db = createDb();
    db.on('batches', 'select', { data: { id: ID, number: 'B-2', product_name: null, snapshot: { formula_name: 'Formula' }, label: { pyramid: { top: ['a'] }, projection: 9, longevity_hours: 99 } } });
    db.on('batch_items', 'select', { data: [] });
    db.on('profiles', 'select', { data: { display_name: ' Me ' } });
    expect(await perfumeDraftFromBatch(db.client, ID, 'House')).toMatchObject({
      name: 'Formula', house: 'Me', projection: 5, longevity: 5, pyramid: { top: ['a'], heart: [], base: [] },
    });
    db.reset();
    db.on('batches', 'select', { data: { id: ID, number: 'B-3', product_name: 'Prod', snapshot: null, label: { pyramid: { heart: ['h'] }, projection: null, longevity_hours: null } } });
    db.on('batch_items', 'select', { data: null });
    db.on('profiles', 'select', { data: null });
    expect(await perfumeDraftFromBatch(db.client, ID, 'House')).toMatchObject({ name: 'Prod', projection: 3, longevity: 3, pyramid: { top: [], heart: ['h'], base: [] } });
    db.reset();
    db.on('batches', 'select', { data: { id: ID, number: 'B-4', product_name: null, snapshot: null, label: null } });
    db.on('batch_items', 'select', { data: [{ planned_g: null, actual_g: null, materials: { name: 'X', inci: null, dilution_pct: 100, is_solvent: false, note_position: null, strength: null, tenacity_hours: null } }] });
    db.on('profiles', 'select', { data: null });
    expect((await perfumeDraftFromBatch(db.client, ID, 'House'))!.name).toBe('B-4');
  });
});
