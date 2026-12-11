import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowStock, stockOverview, stockStatus } from '../formulas/stock';
import { nextIdeaStep } from '../formulas/ideaProgress';
import { activityDays, bestStreak, type ActivityEvent } from '../activity';
import { dayIn, isDateOnly } from '../utils/tz';

/* ---------- Voorraad: één regel voor “bijna op” ---------- */

test('voorraad: dezelfde status op elk scherm', () => {
  assert.equal(stockStatus(undefined, 0, 5), 'untracked');
  assert.equal(stockStatus(0, 0, 5), 'out');
  assert.equal(stockStatus(3, 4, 1), 'short');
  assert.equal(stockStatus(2, 0, 5), 'low');
  assert.equal(stockStatus(9, 0, 5), 'ok');
});

test('voorraad: inkooplijst neemt ook bijna op en op mee, met een verpakking als voorstel', () => {
  const lines = [
    { id: 'a', name: 'Ambroxan', pricePerG: 2, packG: 10 },
    { id: 'b', name: 'Bergamot', pricePerG: 0.5, packG: null },
    { id: 'c', name: 'Cedar', pricePerG: 1, limit: 1 },
    { id: 'd', name: 'Dihydro', pricePerG: 1 },
  ];
  const s = stockOverview(lines, { a: 2, b: 0, c: 2, d: 3 }, [{ material_id: 'd', grams: 5 }], 5);
  const by = Object.fromEntries(s.rows.map((r) => [r.id, r]));
  assert.equal(by.a.status, 'low');
  assert.equal(by.a.buy, 10);
  assert.equal(by.a.cost, 20);
  assert.equal(by.b.status, 'out');
  assert.equal(by.b.buy, null);
  assert.equal(by.c.status, 'ok', 'eigen drempel van 1 g');
  assert.equal(by.d.status, 'short');
  assert.equal(by.d.buy, 2);
  /* Tekorten eerst, daarna wat op is, daarna bijna op. */
  assert.deepEqual(s.shopping.map((r) => r.id), ['d', 'b', 'a']);
  assert.equal(s.unknownPrice, true);
  /* Dashboard en meldingen zeggen hetzelfde. */
  assert.deepEqual(lowStock(lines, { a: 2, b: 0, c: 2, d: 3 }, [{ material_id: 'd', grams: 5 }], 5).map((r) => [r.id, r.reason]), [['b', 'out'], ['d', 'short'], ['a', 'low']]);
});

/* ---------- Ideeën: de volgende stap ---------- */

test('idee: volgende stap volgt de reis', () => {
  const base = { hasIdea: false, notes: 0, lines: 0, batchStatuses: [] as string[], evaluations: 0, status: 'draft' };
  assert.equal(nextIdeaStep(base), 'idea');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true }), 'notes');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3 }), 'formula');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['planned'] }), 'batch');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['rejected', 'weighed'] }), 'mature');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['released'] }), 'evaluate');
  assert.equal(nextIdeaStep({ ...base, hasIdea: true, notes: 3, lines: 4, batchStatuses: ['released'], evaluations: 1 }), 'done');
  assert.equal(nextIdeaStep({ ...base, status: 'approved' }), null);
});

/* ---------- Logboek: tijdzone en reeks ---------- */

test('logboek: dagen in de tijdzone van de gebruiker en beste reeks', () => {
  assert.equal(dayIn('2026-12-10T23:30:00Z', 'Europe/Brussels'), '2026-12-11');
  assert.equal(dayIn('2026-12-10T23:30:00Z', 'UTC'), '2026-12-10');
  assert.equal(isDateOnly('2026-12-10'), true);
  assert.equal(isDateOnly('2026-12-10T00:00:00+00:00'), true);
  assert.equal(isDateOnly('2026-12-10T14:03:11.120Z'), false);
  const ev = (at: string): ActivityEvent => ({ id: at, kind: 'idea', at, title: 'x' });
  const days = activityDays([ev('2026-12-01T10:00:00Z'), ev('2026-12-02T10:00:00Z'), ev('2026-12-03T10:00:00Z'), ev('2026-12-10T23:30:00Z')], 14, new Date('2026-12-11T08:00:00Z'), (iso) => dayIn(iso, 'Europe/Brussels'));
  assert.equal(days[days.length - 1].count, 1, 'late avond in UTC is vandaag in Brussel');
  assert.equal(bestStreak(days), 3);
});

/* ---------- Verdunningen ---------- */

import { dilutionName, planDilution, takePlan } from '../stock/dilution';

test('verdunning: afwegen, naam en voorraad afnemen per lot', () => {
  assert.deepEqual(planDilution(10, 10), { pureG: 1, solventG: 9 });
  assert.deepEqual(planDilution(25, 1), { pureG: 0.25, solventG: 24.75 });
  assert.equal(planDilution(10, 100), null);
  assert.equal(planDilution(0, 10), null);
  assert.equal(dilutionName('Ambroxan', 10, 'ethanol'), 'Ambroxan 10% in ethanol');
  assert.equal(dilutionName('Ambroxan', 0.5, 'DPG'), 'Ambroxan 0.5% in DPG');
  const plan = takePlan([{ id: 'a', qty_g: 0.4 }, { id: 'b', qty_g: 2 }, { id: 'c', qty_g: 5 }], 1);
  assert.deepEqual(plan.updates, [{ id: 'a', qty_g: 0 }, { id: 'b', qty_g: 1.4 }]);
  assert.equal(plan.short, 0);
  assert.equal(takePlan([{ id: 'a', qty_g: 0.5 }], 2).short, 1.5);
});
