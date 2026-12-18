import { describe, expect, test } from 'vitest';
import {
  appendEvent, cumulativeTarget, devStatus, effectiveTargets, emptyWeigh, firstOpen, lastEventTime, lineFromReading, lineTol,
  mgHint, nextOpen, parseAmount, parseWeighLabel, pendingTopUps, plannedShare, previousTotal, projectedTotal, promptFor, ratioTargets,
  rescaleFactor, storedTare, stripScaleInput, sumTopUps, undoFromEvents, weighTotals, type WeighLabel, type WeighLine,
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
  test('sumTopUps adds the pending grams', () => {
    expect(sumTopUps({})).toBe(0);
    expect(sumTopUps({ a: 0.2, b: 0.3 })).toBeCloseTo(0.5);
  });

  test('pendingTopUps: target − weighed for lines before a rescale; what was added already counts (G1)', () => {
    const w = { rescales: [{ after: 'b', factor: 1.1, at: '' }], skips: {} };
    expect(pendingTopUps(L3, { a: 2, b: 1.1, c: null }, w)).toEqual({ a: expect.closeTo(0.2, 9) });
    /* Topped up in full (the value holds the top-up): nothing left. */
    expect(pendingTopUps(L3, { a: 2.2, b: 1.1, c: null }, w)).toEqual({});
    /* Two rescales: every earlier line goes to plan × both factors; the carrier is never before a rescale here. */
    expect(pendingTopUps(L3, { a: 2, b: 1.1, c: 7 }, { ...w, rescales: [...w.rescales, { after: 'c', factor: 2, at: '' }] })).toEqual({
      a: expect.closeTo(2.4, 9),
      b: expect.closeTo(1.1, 9),
    });
    expect(pendingTopUps(L3, { a: 2, b: 0, c: 7 }, { ...w, skips: { b: 'omit' } })).toEqual({ a: expect.closeTo(0.2, 9) });
    expect(pendingTopUps(L3, { a: 2 }, { rescales: [{ after: 'zz', factor: 2, at: '' }], skips: {} })).toEqual({});
    /* Already above the new target: no top-up (the deviation stays honest in the record). */
    expect(pendingTopUps(L3, { a: 2.3, b: 1.1 }, w)).toEqual({});
    /* A line weighed after the rescale gets no top-up step. */
    expect(pendingTopUps(L3, { a: 2.2, b: 1.1, c: 7 }, w)).toEqual({});
  });

  test('projectedTotal: weighed + top-ups, open concentrate at target, open carrier at the planned strength', () => {
    const w = { rescales: [{ after: 'a', factor: 1.1, at: '' }], skips: {} };
    expect(projectedTotal(L3, { a: 2.2 }, w)).toBeCloseTo(11, 9);
    expect(projectedTotal(L3, { a: 2.2, b: 1.1, c: 7.5 }, w)).toBeCloseTo(10.8, 9);
    /* Without a rescale: the plan. */
    expect(projectedTotal(L3, {}, { rescales: [], skips: {} })).toBeCloseTo(10, 9);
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

describe('C1: targets that hold the ratios', () => {
  /* The reviewer's batch in small: two concentrate lines and a carrier, planned 18 % concentrate. */
  const P: WeighLine[] = [
    { id: 'h', planned: 2.88, res: 0.001 },
    { id: 'i', planned: 2.16, res: 0.001 },
    { id: 'x', planned: 3.96, res: 0.001 },
    { id: 'e', planned: 41, res: 0.001, isSolvent: true },
  ];
  const rescale = { after: 'i', factor: 2.4 / 2.16, at: '' };

  test('rescaleFactor multiplies known rescales only; plannedShare comes from the plan', () => {
    expect(rescaleFactor(P, { rescales: [] })).toBe(1);
    expect(rescaleFactor(P, { rescales: [rescale, { after: 'zz', factor: 2, at: '' }] })).toBeCloseTo(1.1111, 4);
    expect(plannedShare(P)).toBeCloseTo(0.18, 9);
    expect(plannedShare([{ id: 'a', planned: 0, res: 0.001 }])).toBe(1);
  });

  test('without a rescale ratioTargets is the plan (effectiveTargets)', () => {
    const values = { h: 2.88, i: 2.16, x: 3.96 };
    expect(ratioTargets(P, values, { rescales: [] })).toEqual(effectiveTargets(P, { rescales: [] }));
    expect(ratioTargets(P, values, { rescales: [{ after: 'zz', factor: 2, at: '' }] })).toEqual(effectiveTargets(P, { rescales: [] }));
  });

  test('after a rescale every line is plan × factor: an earlier line that was not topped up shows its shortfall', () => {
    const t = ratioTargets(P, { h: 2.88, i: 2.4 }, { rescales: [rescale] });
    expect(t.h).toBeCloseTo(3.2, 9);
    expect(t.i).toBeCloseTo(2.4, 9);
    expect(t.x).toBeCloseTo(4.4, 9);
    /* The carrier is still plan × factor while concentrate is open. */
    expect(t.e).toBeCloseTo(41 * (2.4 / 2.16), 9);
    expect(devStatus(t.h, 2.88, 1, 0.001).dpct).toBeCloseTo(-10, 6);
    /* Two rescales: every line gets both factors. */
    const two = ratioTargets(P, { h: 2.88, i: 2.4, x: 4.62 }, { rescales: [rescale, { after: 'x', factor: 1.05, at: '' }] });
    expect(two.h).toBeCloseTo(3.36, 9);
  });

  test('topped up in full and weighed at target, the carrier target gives the planned strength', () => {
    const w = { rescales: [rescale], skips: {}, topups: [] };
    const values: Record<string, number> = { h: 2.88, i: 2.4 };
    values.x = ratioTargets(P, values, w).x;
    values.h += pendingTopUps(P, values, w).h;
    const t = ratioTargets(P, values, w);
    const conc = values.h + values.i + values.x;
    expect(conc / (conc + t.e)).toBeCloseTo(0.18, 9);
    expect(t.e).toBeCloseTo(45.556, 3);
  });

  test('a skipped top-up or a skipped line lowers the carrier so the strength stays as planned', () => {
    const values = { h: 2.88, i: 2.4, x: 4.4 };
    const t = ratioTargets(P, values, { rescales: [rescale] });
    const conc = 2.88 + 2.4 + 4.4;
    expect(t.e).toBeCloseTo(conc / 0.18 - conc, 9);
    /* Two carrier lines share it by plan; a carrier with no plan gets nothing. */
    const split = ratioTargets([...P.slice(0, 3), { id: 'e1', planned: 30, res: 0.001, isSolvent: true }, { id: 'e2', planned: 10, res: 0.001, isSolvent: true }], values, { rescales: [rescale] });
    expect(split.e1 / split.e2).toBeCloseTo(3, 9);
    const zero = ratioTargets([...P.slice(0, 3), { id: 'e0', planned: 0, res: 0.001, isSolvent: true }], values, { rescales: [rescale] });
    expect(zero.e0).toBe(0);
    /* More concentrate than the plan allows can never ask for negative carrier. */
    expect(ratioTargets([{ id: 'c', planned: 1, res: 0.001 }, { id: 's', planned: 0, res: 0.001, isSolvent: true }], { c: 2 }, { rescales: [{ after: 'c', factor: 2, at: '' }] }).s).toBe(0);
  });
});

describe('G1: a top-up brings a kept off-target line back to the formula', () => {
  /* The seeded P2 in small: Iso E (i) was kept at +6 %, then a later line is poured +12 % and rescaled. */
  const P: WeighLine[] = [
    { id: 'h', planned: 2.88, res: 0.001 },
    { id: 'i', planned: 2.16, res: 0.001 },
    { id: 'x', planned: 3.96, res: 0.001 },
    { id: 'e', planned: 41, res: 0.001, isSolvent: true },
  ];
  const w = { rescales: [{ after: 'x', factor: 1.12, at: '' }], skips: {} as Record<string, 'stock' | 'omit'> };
  const kept = { h: 2.88, i: 2.2896, x: 3.96 * 1.12 };

  test('top-up = ratio target − weighed, the same number the record uses as target', () => {
    const ups = pendingTopUps(P, kept, w);
    const t = ratioTargets(P, kept, w);
    expect(t.i).toBeCloseTo(2.4192, 9);
    expect(ups.i).toBeCloseTo(2.4192 - 2.2896, 9);
    expect(ups.h).toBeCloseTo(2.88 * 0.12, 9);
    /* The step's "needs" (weighed + top-up) is the record's target. */
    expect(kept.i + ups.i).toBeCloseTo(t.i, 9);
    expect(ups.x).toBeUndefined();
  });

  test('obeying every instruction gives ✓ on every line and ends at "Batch becomes"', () => {
    const becomes = projectedTotal(P, kept, w);
    const ups = pendingTopUps(P, kept, w);
    const after: Record<string, number> = { ...kept, h: kept.h + ups.h, i: kept.i + ups.i };
    expect(pendingTopUps(P, after, w)).toEqual({});
    after.e = ratioTargets(P, after, w).e;
    const t = ratioTargets(P, after, w);
    for (const line of P) expect(devStatus(t[line.id], after[line.id], 1, line.res).band, line.id).toBe('ok');
    expect(Object.values(after).reduce((a, b) => a + b, 0)).toBeCloseTo(becomes, 9);
    /* And the strength is the plan's. */
    const conc = after.h + after.i + after.x;
    expect(conc / (conc + after.e)).toBeCloseTo(0.18, 9);
  });

  test('a skipped top-up keeps its shortfall equal to the top-up that was asked; the carrier follows what was weighed', () => {
    const ups = pendingTopUps(P, kept, w);
    const t = ratioTargets(P, kept, w);
    expect(devStatus(t.i, kept.i, 1, 0.001).dg).toBeCloseTo(-ups.i, 9);
    const conc = kept.h + kept.i + kept.x;
    expect(t.e).toBeCloseTo(conc / 0.18 - conc, 9);
  });
});

describe('C3: undo rebuilt from the weigh log', () => {
  const W = (o: Partial<WeighLabel>): WeighLabel => ({ ...emptyWeigh(), ...o });
  test('nothing to undo: no events, an undo, an unknown event, an unknown line or no value', () => {
    expect(undoFromEvents(L3, {}, W({}))).toBeNull();
    expect(undoFromEvents(L3, { a: 2 }, W({ events: [{ type: 'confirm', id: 'a', at: 't', g: 2 }, { type: 'undo', id: 'a', at: 't2' }] }))).toBeNull();
    expect(undoFromEvents(L3, { a: 2 }, W({ events: [{ type: 'tare', at: 't' }] }))).toBeNull();
    expect(undoFromEvents(L3, { zz: 2 }, W({ events: [{ type: 'confirm', id: 'zz', at: 't', g: 2 }] }))).toBeNull();
    expect(undoFromEvents(L3, { a: null }, W({ events: [{ type: 'confirm', id: 'a', at: 't', g: 2 }] }))).toBeNull();
  });

  test('confirm and kept give the line with no earlier value; a mismatch or a re-weigh gives nothing', () => {
    expect(undoFromEvents(L3, { a: 2 }, W({ events: [{ type: 'confirm', id: 'a', at: 't', g: 2 }] }))).toEqual({ id: 'a', prev: null });
    expect(undoFromEvents(L3, { a: 2.1 }, W({ events: [{ type: 'kept', id: 'a', at: 't', g: 2.1 }] }))).toEqual({ id: 'a', prev: null });
    expect(undoFromEvents(L3, { a: 2.5 }, W({ events: [{ type: 'confirm', id: 'a', at: 't', g: 2 }] }))).toBeNull();
    expect(undoFromEvents(L3, { a: 2 }, W({ events: [{ type: 'confirm', id: 'a', at: 't' }] }))).toBeNull();
    const reweigh = [{ type: 'confirm', id: 'a', at: 't1', g: 1.9 }, { type: 'confirm', id: 'b', at: 't2', g: 1 }, { type: 'confirm', id: 'a', at: 't3', g: 2 }];
    expect(undoFromEvents(L3, { a: 2 }, W({ events: reweigh }))).toBeNull();
    /* An earlier weighing that was undone, or a skipped top-up, does not count. */
    const undone = [{ type: 'confirm', id: 'a', at: 't1', g: 1.9 }, { type: 'undo', id: 'a', at: 't2' }, { type: 'topup-skip', id: 'a', at: 't3' }, { type: 'confirm', id: 'a', at: 't4', g: 2 }];
    expect(undoFromEvents(L3, { a: 2 }, W({ events: undone }))).toEqual({ id: 'a', prev: null });
  });

  test('skip, rescale, top-up and skipped top-up', () => {
    expect(undoFromEvents(L3, { b: 0 }, W({ skips: { b: 'stock' }, events: [{ type: 'skip', id: 'b', at: 't', g: 0 }] }))).toEqual({ id: 'b', prev: null, skip: true });
    expect(undoFromEvents(L3, { b: 0 }, W({ events: [{ type: 'skip', id: 'b', at: 't', g: 0 }] }))).toBeNull();
    const r = { after: 'b', factor: 1.2, at: 'r' };
    expect(undoFromEvents(L3, { b: 1.2 }, W({ rescales: [r], events: [{ type: 'rescale', id: 'b', at: 't', g: 1.2 }] }))).toEqual({ id: 'b', prev: null, rescale: r });
    expect(undoFromEvents(L3, { b: 1.2 }, W({ events: [{ type: 'rescale', id: 'b', at: 't', g: 1.2 }] }))).toBeNull();
    const up = { id: 'a', g: 0.4, at: 'u' };
    expect(undoFromEvents(L3, { a: 2.4 }, W({ topups: [up], events: [{ type: 'topup', id: 'a', at: 'u', g: 0.4 }] }))).toEqual({ id: 'a', prev: 2, topup: up });
    expect(undoFromEvents(L3, { a: 2.4 }, W({ topups: [], events: [{ type: 'topup', id: 'a', at: 'u', g: 0.4 }] }))).toBeNull();
    expect(undoFromEvents(L3, { a: 2 }, W({ events: [{ type: 'topup-skip', id: 'a', at: 'u' }] }))).toEqual({ id: 'a', prev: 2, topupSkip: true });
  });
});
