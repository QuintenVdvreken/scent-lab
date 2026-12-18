import { describe, expect, test } from 'vitest';
import {
  appendEvent, cumulativeTarget, devStatus, effectiveTargets, emptyWeigh, firstOpen, lastEventTime, lineFromReading, lineTol,
  mgHint, nextOpen, parseAmount, parseWeighLabel, pendingTopUps, previousTotal, projectedTotal, promptFor, storedTare,
  stripScaleInput, topUps, weighTotals, type WeighLine,
} from '@/lib/batches/weigh';

const L3: WeighLine[] = [
  { id: 'a', planned: 2, res: 0.001 },
  { id: 'b', planned: 1, res: 0.001 },
  { id: 'c', planned: 7, res: 0.001, isSolvent: true },
];

describe('parseWeighLabel', () => {
  test('defaults for missing or malformed JSON', () => {
    for (const raw of [null, undefined, 'x', 3, [], {}, { weigh: null }, { weigh: [] }, { weigh: 'x' }]) {
      expect(parseWeighLabel(raw)).toEqual(emptyWeigh());
    }
    expect(parseWeighLabel({ weigh: { tare: 'nope', rescales: 'x', skips: [], tol: 4, topups: {}, events: null } })).toEqual(emptyWeigh());
  });

  test('keeps valid entries, drops bad ones and caps the lists', () => {
    const w = parseWeighLabel({
      weigh: {
        tare: 'cumulative',
        rescales: [
          { after: 'a', factor: 1.2, at: 't1' },
          { after: 'b', factor: 0.2, at: 't' },
          { after: 'b', factor: 5, at: 't' },
          { after: 'b', factor: 'x' },
          { after: 3, factor: 1.1 },
          { after: 'b', factor: 1.1 },
          null,
        ],
        skips: { a: 'stock', b: 'omit', c: 'other' },
        tol: { a: 2, b: 0.05, c: 60, d: 'x' },
        topups: [{ id: 'a', g: 0.1, at: 't' }, { id: 'a', g: 0 }, { id: 'b', g: 0.2 }, 'x'],
        events: [{ type: 'confirm', at: 't', id: 'a', g: 1, dpct: 2 }, { type: 'undo', at: 't2', id: 4, g: 'x' }, { type: 3, at: 't' }, { type: 'x' }],
      },
    });
    expect(w.tare).toBe('cumulative');
    expect(w.rescales).toEqual([{ after: 'a', factor: 1.2, at: 't1' }, { after: 'b', factor: 1.1, at: '' }]);
    expect(w.skips).toEqual({ a: 'stock', b: 'omit' });
    expect(w.tol).toEqual({ a: 2 });
    expect(w.topups).toEqual([{ id: 'a', g: 0.1, at: 't' }, { id: 'b', g: 0.2, at: '' }]);
    expect(w.events).toEqual([{ type: 'confirm', at: 't', id: 'a', g: 1, dpct: 2 }, { type: 'undo', at: 't2' }]);
    const many = parseWeighLabel({
      weigh: {
        rescales: Array.from({ length: 90 }, (_, i) => ({ after: `r${i}`, factor: 1.01, at: '' })),
        events: Array.from({ length: 250 }, (_, i) => ({ type: 'confirm', at: `e${i}` })),
        topups: Array.from({ length: 210 }, (_, i) => ({ id: `t${i}`, g: 1, at: '' })),
      },
    });
    expect(many.rescales).toHaveLength(80);
    expect(many.rescales[0].after).toBe('r0');
    expect(many.events).toHaveLength(200);
    expect(many.events[0].at).toBe('e50');
    expect(many.topups).toHaveLength(200);
    expect(many.topups[0].id).toBe('t10');
  });

  test('storedTare only knows an explicit choice', () => {
    expect(storedTare(null)).toBeNull();
    expect(storedTare({ weigh: {} })).toBeNull();
    expect(storedTare({ weigh: { tare: 'line' } })).toBe('line');
    expect(storedTare({ weigh: { tare: 'cumulative' } })).toBe('cumulative');
  });
});

describe('targets', () => {
  test('rescales apply to later lines only, compound, and ignore unknown lines', () => {
    expect(effectiveTargets(L3, { rescales: [] })).toEqual({ a: 2, b: 1, c: 7 });
    const t = effectiveTargets(L3, { rescales: [{ after: 'a', factor: 1.1, at: '' }, { after: 'b', factor: 1.2, at: '' }, { after: 'zz', factor: 3, at: '' }] });
    expect(t.a).toBe(2);
    expect(t.b).toBeCloseTo(1.1, 12);
    expect(t.c).toBeCloseTo(7 * 1.1 * 1.2, 12);
    const twice = effectiveTargets(L3, { rescales: [{ after: 'a', factor: 1.5, at: '' }, { after: 'a', factor: 2, at: '' }] });
    expect(twice.b).toBe(3);
  });

  test('round-trip precision: ×N then ÷N gives the stored plan back (N7)', () => {
    for (const n of [1.03, 1.1, 0.97, 3.3, 0.21]) {
      const t = effectiveTargets(L3, { rescales: [{ after: 'a', factor: n, at: '' }] });
      expect(Math.round((t.c / n) * 1000) / 1000).toBe(7);
      expect(Math.abs(t.b / n - 1)).toBeLessThan(1e-12);
    }
  });

  test('100 lines in well under 20 ms', () => {
    const lines = Array.from({ length: 100 }, (_, i) => ({ id: `l${i}`, planned: 1 + i / 10, res: 0.001 }));
    const rescales = Array.from({ length: 80 }, (_, i) => ({ after: `l${i}`, factor: 1.001, at: '' }));
    const start = performance.now();
    const t = effectiveTargets(lines, { rescales });
    expect(performance.now() - start).toBeLessThan(20);
    expect(Object.keys(t)).toHaveLength(100);
  });
});

describe('deviation', () => {
  test('bands, direction and the prompt rule (only over prompts)', () => {
    expect(devStatus(2, 2.01, 1, 0.001)).toMatchObject({ band: 'ok', dir: 'ok' });
    const warn = devStatus(2, 2.05, 1, 0.001);
    expect(warn).toMatchObject({ band: 'warn', dir: 'over' });
    expect(warn.dg).toBeCloseTo(0.05);
    expect(warn.dpct).toBeCloseTo(2.5);
    expect(promptFor(warn)).toBe('none');
    expect(promptFor(devStatus(2, 2.01, 1, 0.001))).toBe('none');
    const over = devStatus(2, 2.3, 1, 0.001);
    expect(over).toMatchObject({ band: 'over', dir: 'over' });
    expect(promptFor(over)).toBe('over');
    const under = devStatus(2, 1.5, 1, 0.001);
    expect(under).toMatchObject({ band: 'over', dir: 'under' });
    expect(promptFor(under)).toBe('under');
    expect(devStatus(0, 0.5, 1, 0.001).dpct).toBe(0);
    expect(devStatus(2, 1.97, 1, 0.001).dir).toBe('under');
  });

  test('line tolerance uses the per-line override', () => {
    expect(lineTol(2, L3[0], { tol: {} }, 1)).toBeCloseTo(0.02);
    expect(lineTol(2, L3[0], { tol: { a: 5 } }, 1)).toBeCloseTo(0.1);
  });
});

describe('top-ups and totals', () => {
  test('topUps for earlier weighed, non-skipped lines (F2)', () => {
    const values = { a: 2, b: 0, c: null };
    expect(topUps(L3, values, 2, 1.1)).toEqual([{ id: 'a', g: expect.closeTo(0.2, 9) }]);
    expect(topUps(L3, { a: 2, b: 1 }, 2, 1.1, { b: 'stock' })).toHaveLength(1);
    expect(topUps(L3, { a: 2, b: 1 }, 2, 1.1)).toHaveLength(2);
    expect(topUps(L3, values, 0, 1.1)).toEqual([]);
    expect(topUps(L3, values, -1, 1.1)).toEqual([]);
  });

  test('pendingTopUps follow every later rescale and count what was added', () => {
    const w = { rescales: [{ after: 'b', factor: 1.1, at: '' }], skips: {}, topups: [] };
    expect(pendingTopUps(L3, { a: 2, b: 1, c: null }, w)).toEqual({ a: expect.closeTo(0.2, 9) });
    expect(pendingTopUps(L3, { a: 2.2, b: 1, c: null }, { ...w, topups: [{ id: 'a', g: 0.2, at: '' }, { id: 'b', g: 1, at: '' }] })).toEqual({});
    expect(pendingTopUps(L3, { a: 2, b: 1, c: 7 }, { ...w, rescales: [...w.rescales, { after: 'c', factor: 2, at: '' }] })).toEqual({ a: expect.closeTo(2.4, 9), b: 1 });
    expect(pendingTopUps(L3, { a: 2, b: 0, c: 7 }, { ...w, skips: { b: 'omit' } })).toEqual({ a: expect.closeTo(0.2, 9) });
    expect(pendingTopUps(L3, { a: 2 }, { rescales: [{ after: 'zz', factor: 2, at: '' }], skips: {}, topups: [] })).toEqual({});
  });

  test('projected total, running totals and cumulative targets (skips add 0)', () => {
    const targets = effectiveTargets(L3, { rescales: [{ after: 'a', factor: 1.1, at: '' }] });
    expect(projectedTotal(L3, { a: 2.2 }, targets)).toBeCloseTo(2.2 + 1.1 + 7.7, 9);
    expect(previousTotal(2, L3, { a: 2, b: 0 })).toBe(2);
    expect(previousTotal(2, L3, { b: 1 })).toBe(1);
    expect(cumulativeTarget(2, L3, { a: 2, b: 0 }, { a: 2, b: 1, c: 7 })).toBe(9);
    expect(cumulativeTarget(0, L3, {}, { a: 2, b: 1, c: 7 })).toBe(2);
    expect(lineFromReading(3.2346, 2)).toBe(1.235);
    expect(lineFromReading(1.9, 2)).toBeNull();
    expect(lineFromReading(2, 2)).toBe(0);
  });

  test('first and next open lines; next never names a weighed line (F21)', () => {
    expect(firstOpen(L3, { a: 1 })).toBe(1);
    expect(firstOpen(L3, { a: 1, b: 1, c: 1 })).toBe(-1);
    expect(nextOpen(L3, { a: null, b: 1, c: null }, 0)).toBe(2);
    expect(nextOpen(L3, { a: null, b: 1, c: 1 }, 2)).toBe(0);
    expect(nextOpen(L3, { a: null, b: 1, c: 1 }, 0)).toBe(-1);
    expect(nextOpen([L3[0]], {}, 0)).toBe(-1);
  });

  test('weighTotals: done, grams, target and Δ of done lines', () => {
    const t = weighTotals(L3, { a: 2.2, b: 0 }, { a: 2, b: 1, c: 7 }, { b: 'stock' });
    expect(t).toMatchObject({ done: 2, total: 3, target: 9 });
    expect(t.grams).toBeCloseTo(2.2);
    expect(t.deltaPct).toBeCloseTo(10);
    expect(weighTotals(L3, {}, { a: 2, b: 1, c: 7 })).toMatchObject({ done: 0, grams: 0, target: 10, deltaPct: 0 });
  });
});

describe('input', () => {
  test('parseAmount takes comma and point; negatives and junk are null', () => {
    expect(parseAmount('1,5')).toBe(1.5);
    expect(parseAmount('2.25')).toBe(2.25);
    expect(parseAmount('-1')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });

  test('stripScaleInput keeps the number of a scale wedge (F3)', () => {
    expect(stripScaleInput('ST,+00006.300 g')).toBe('6.300');
    expect(stripScaleInput('12.346 g')).toBe('12.346');
    expect(stripScaleInput('  0,412g')).toBe('0,412');
    expect(stripScaleInput('-0003')).toBe('3');
    expect(stripScaleInput('g')).toBe('');
  });

  test('mg hint below 1 g only', () => {
    expect(mgHint(0.412)).toBe('≈ 412 mg');
    expect(mgHint(0.0004)).toBe('≈ 0 mg');
    expect(mgHint(0.9995)).toBe('≈ 1000 mg');
    expect(mgHint(1)).toBeNull();
    expect(mgHint(0)).toBeNull();
  });
});

describe('events', () => {
  test('append keeps the last 200; last time', () => {
    let w = emptyWeigh();
    expect(lastEventTime(w)).toBeNull();
    for (let i = 0; i < 205; i++) w = appendEvent(w, { type: 'confirm', at: `t${i}` });
    expect(w.events).toHaveLength(200);
    expect(w.events[0].at).toBe('t5');
    expect(lastEventTime(w)).toBe('t204');
    expect(lastEventTime({ events: [{ type: 'x', at: '' }] })).toBeNull();
  });
});
