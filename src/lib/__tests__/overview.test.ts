import { describe, expect, test } from 'vitest';
import { batchNext, maturationDay, primaryText, weighCounts } from '../batches/overview';
import { loadSmellMany } from '../smell';
import { dict } from '@/lib/i18n/dict';

const L = dict.en as unknown as Record<string, string>;

describe('overview (B6): the same words and counts as the batch page', () => {
  test('weighCounts only counts lines with a planned amount, in batch order', () => {
    expect(weighCounts([])).toEqual({ done: 0, total: 0, next: null });
    expect(
      weighCounts([
        { planned_g: null, actual_g: null },
        { planned_g: 1, actual_g: 1 },
        { planned_g: 0, actual_g: null },
        { planned_g: 2, actual_g: null },
      ]),
    ).toEqual({ done: 1, total: 2, next: 2 });
    expect(weighCounts([{ planned_g: 1, actual_g: 1 }])).toEqual({ done: 1, total: 1, next: null });
  });

  test('maturationDay counts from the start of maturation and stays within 0..N', () => {
    expect(maturationDay('2026-12-29', 14, '2026-12-20')).toEqual({ n: 5, total: 14, until: '2026-12-29' });
    expect(maturationDay('2026-12-29', 14, '2026-12-01')).toMatchObject({ n: 0 });
    expect(maturationDay('2026-12-29', 14, '2027-02-01')).toMatchObject({ n: 14 });
    expect(maturationDay('2026-12-29', null, '2026-12-29', 7)).toMatchObject({ n: 7, total: 7 });
  });

  test('batchNext: weigh, maturing with a due smell, and finished', () => {
    const base = { today: '2026-12-22', maturationDays: 14, evals: [], weigh: { done: 1, total: 3, next: 2 }, now: new Date('2026-12-22T12:00:00') };
    expect(batchNext({ status: 'planned', maturation_until: null }, base)).toEqual({
      stage: 'planned',
      primary: { kind: 'weigh', done: 1, total: 3, next: 2 },
      dayOf: null,
      smellDue: null,
    });
    const maturing = batchNext({ status: 'maturing', maturation_until: '2026-12-29' }, base);
    expect(maturing.stage).toBe('macerating');
    expect(maturing.dayOf).toEqual({ n: 7, total: 14, until: '2026-12-29' });
    expect(maturing.smellDue).toBe(7);
    expect(maturing.primary).toEqual({ kind: 'logSmell', day: maturing.smellDue });
    expect(batchNext({ status: 'rejected', maturation_until: null }, base).primary).toBeNull();
    expect(batchNext({ status: 'released', label: { finished_at: '2026-12-01' }, maturation_until: '2026-12-01' }, { ...base, now: undefined }).dayOf).toBeNull();
  });

  test('primaryText names every action like the Now panel', () => {
    expect(primaryText({ kind: 'weigh', done: 0, total: 8, next: 1 }, L)).toBe('Weigh · 8 lines');
    expect(primaryText({ kind: 'weigh', done: 3, total: 8, next: 4 }, L)).toBe('Resume · line 4 of 8');
    expect(primaryText({ kind: 'weigh', done: 8, total: 8, next: null }, L)).toBe(L.bWeighN.replace('{done}', '8').replace('{total}', '8'));
    expect(primaryText({ kind: 'bottle' }, L)).toBe(L.actBottle);
    expect(primaryText({ kind: 'mature' }, L)).toBe(L.actMature);
    expect(primaryText({ kind: 'logSmell', day: 7 }, L)).toBe(L.fLogSmell);
    expect(primaryText({ kind: 'evaluate', move: true }, L)).toBe(L.actEvaluate);
    expect(primaryText({ kind: 'finish' }, L)).toBe(L.actFinish);
    expect(primaryText({ kind: 'collection' }, L)).toBe(L.bSaveToCollection);
    expect(primaryText({ kind: 'openEditor' }, L)).toBe(L.openEditor);
  });
});

describe('loadSmellMany', () => {
  type R = { data?: unknown[] | null; error?: { message: string } | null };
  const client = (batches: R, evals: (cols: string) => R) =>
    ({
      from: (table: string) => ({
        select: (cols: string) => ({ in: async () => (table === 'batches' ? batches : evals(cols)) }),
      }),
    }) as never;

  test('no ids asks nothing', async () => {
    expect(await loadSmellMany(client({ error: { message: 'x' } }, () => ({ error: { message: 'x' } })), [])).toEqual({ maturationDays: {}, evals: {} });
  });

  test('maturation days and evaluations per batch, drydown parsed; unlinked rows skipped', async () => {
    const out = await loadSmellMany(
      client({ data: [{ id: 'b1', maturation_days: '14' }, { id: 'b2', maturation_days: null }] }, () => ({
        data: [
          { batch_id: 'b1', created_at: '2026-12-01', drydown: null },
          { batch_id: null, created_at: '2026-12-01', drydown: null },
        ],
      })),
      ['b1', 'b2'],
    );
    expect(out).toEqual({ maturationDays: { b1: 14, b2: null }, evals: { b1: [{ created_at: '2026-12-01', drydown: null }] } });
  });

  test('without the drydown column it asks again without it; without maturation_days the days stay unknown', async () => {
    const asked: string[] = [];
    const out = await loadSmellMany(
      client({ data: null, error: { message: 'no column' } }, (cols) => {
        asked.push(cols);
        return cols.includes('drydown') ? { data: null, error: { message: 'no column' } } : { data: [{ batch_id: 'b1', timepoint_min: 60, created_at: '2026-12-02' }, { batch_id: 'b1', timepoint_min: 0, created_at: '2026-12-01' }] };
      }),
      ['b1'],
    );
    expect(asked).toEqual(['batch_id,timepoint_min,created_at,drydown', 'batch_id,timepoint_min,created_at']);
    /* No rows at all: nothing known, nothing to smell. */
    expect(await loadSmellMany(client({ data: null }, () => ({ data: null })), ['b1'])).toEqual({ maturationDays: {}, evals: {} });
    expect(out).toEqual({ maturationDays: {}, evals: { b1: [{ created_at: '2026-12-02', drydown: null }] } });
  });
});
