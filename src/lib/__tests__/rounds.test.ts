import { test } from 'vitest';
import assert from 'node:assert/strict';
import { applyChange, describeChange, momentState, readRound, suggestChanges, type RoundLine } from '../rounds';

const lines: RoundLine[] = [
  { material_id: 'a', name: 'Bergamot', grams: 1, tier: 'top' },
  { material_id: 'b', name: 'Hedione', grams: 3, tier: 'heart' },
  { material_id: 'c', name: 'Iso E Super', grams: 4, tier: 'base' },
  { material_id: 'd', name: 'Ambroxan', grams: 1.8, tier: 'base' },
  { material_id: 'e', name: 'Calone', grams: 0.2, tier: 'top' },
];

test('scale changes one material only', () => {
  const out = applyChange(lines, { kind: 'scale', material_id: 'c', factor: 1.25 });
  assert.equal(out.find((l) => l.material_id === 'c')?.grams, 5);
  assert.equal(out.find((l) => l.material_id === 'b')?.grams, 3);
});

test('remove drops the line and tier scales a whole layer', () => {
  assert.equal(applyChange(lines, { kind: 'remove', material_id: 'e' }).length, 4);
  const out = applyChange(lines, { kind: 'tier', tier: 'base', factor: 0.5 });
  assert.equal(out.find((l) => l.material_id === 'c')?.grams, 2);
  assert.equal(out.find((l) => l.material_id === 'd')?.grams, 0.9);
  assert.equal(out.find((l) => l.material_id === 'a')?.grams, 1);
});

test('add appends a new material or tops up an existing one', () => {
  assert.equal(applyChange(lines, { kind: 'add', material_id: 'z', grams: 0.4 }).length, 6);
  assert.equal(applyChange(lines, { kind: 'add', material_id: 'a', grams: 0.5 }).find((l) => l.material_id === 'a')?.grams, 1.5);
});

test('describeChange reads like a label', () => {
  const name = (id: string) => lines.find((l) => l.material_id === id)?.name ?? id;
  assert.equal(describeChange({ kind: 'scale', material_id: 'c', factor: 1.25 }, name, true), 'Iso E Super +25%');
  assert.equal(describeChange({ kind: 'scale', material_id: 'c', factor: 0.75 }, name, true), 'Iso E Super −25%');
  assert.equal(describeChange({ kind: 'remove', material_id: 'e' }, name, true), 'Zonder Calone');
  assert.equal(describeChange({ kind: 'tier', tier: 'top', factor: 1.3 }, name, false), 'Top notes +30%');
});

test('suggestions come from the formula itself', () => {
  const out = suggestChanges(lines);
  assert.ok(out.length >= 6);
  assert.deepEqual(out[0].change, { kind: 'scale', material_id: 'c', factor: 1.25 });
  assert.ok(out.some((s) => s.change.kind === 'remove' && s.change.material_id === 'e'));
  assert.deepEqual(suggestChanges([]), []);
});

test('readRound ignores junk and momentState walks the moments', () => {
  assert.equal(readRound({}), null);
  assert.equal(readRound({ round: { id: 'x', mod: 'E' } }), null);
  assert.equal(readRound({ round: { id: 'x', mod: 'D', change: '' } })?.mod, 'D');
  assert.equal(readRound({ round: { id: 'x', mod: 'B', change: 'Iso +25%' } })?.mod, 'B');
  assert.deepEqual({ split: readRound({ round: { id: 'x', mod: 'A', split: true, solo: true } })?.split, solo: readRound({ round: { id: 'x', mod: 'A', solo: true } })?.solo }, { split: true, solo: true });
  const t0 = Date.parse('2026-01-01T10:00:00Z');
  assert.equal(momentState(null, t0).due, 0);
  const after90 = momentState('2026-01-01T10:00:00Z', t0 + 90 * 60000);
  assert.equal(after90.due, 1);
  assert.equal(after90.next?.min, 240);
  assert.equal(momentState('2026-01-01T10:00:00Z', t0 + 2000 * 60000).next, null);
});
