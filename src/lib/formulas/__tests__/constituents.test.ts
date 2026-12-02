import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cumulativeIfra, type ConstituentLine, type ConstituentLimit } from '@/lib/formulas/constituents';

const line = (o: Partial<ConstituentLine> & { id: string; grams: number }): ConstituentLine => ({ name: o.id, dilutionPct: 100, isSolvent: false, composition: null, ...o });

test('telt hetzelfde bestanddeel uit meerdere grondstoffen op', () => {
  const lines = [
    line({ id: 'Bergamot', grams: 10, composition: [{ cas: '78-70-6', pct: 40 }] }),
    line({ id: 'Lavender', grams: 5, composition: [{ cas: '78-70-6', pct: 20 }] }),
    line({ id: 'Ethanol', grams: 85, isSolvent: true }),
  ];
  const byCas: Record<string, ConstituentLimit> = { '78-70-6': { label: 'Linalool', limits: { '3': 1.5 } } };
  const r = cumulativeIfra(lines, byCas, '3');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].pct.toFixed(3), '5.000');
  assert.equal(r.rows[0].status, 'over');
  assert.equal(r.rows[0].from.length, 2);
});

test('meldt bestanddelen zonder bekende limiet als ongecontroleerd', () => {
  const lines = [line({ id: 'Oil', grams: 10, composition: [{ cas: '999-99-9', pct: 5 }] }), line({ id: 'Ethanol', grams: 90, isSolvent: true })];
  const r = cumulativeIfra(lines, {}, '4');
  assert.equal(r.rows.length, 0);
  assert.equal(r.unchecked, 1);
});

test('telt groepsstandaarden met hetzelfde label bij elkaar', () => {
  const lines = [
    line({ id: 'A', grams: 10, composition: [{ cas: '111-11-1', pct: 3 }] }),
    line({ id: 'B', grams: 10, composition: [{ cas: '222-22-2', pct: 3 }] }),
    line({ id: 'Ethanol', grams: 80, isSolvent: true }),
  ];
  const byCas: Record<string, ConstituentLimit> = {
    '111-11-1': { label: 'Rose ketones', limits: { '4': 0.5 } },
    '222-22-2': { label: 'Rose ketones', limits: { '4': 0.5 } },
  };
  const r = cumulativeIfra(lines, byCas, '4');
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].pct.toFixed(3), '0.600');
  assert.equal(r.groups[0].status, 'over');
});
