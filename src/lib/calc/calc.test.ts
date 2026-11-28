import test from 'node:test';
import assert from 'node:assert/strict';
import { blendMix, type Perfume } from './blend';
import { scaleFormula, totals, type FormulaLine } from './formula';
import { checkIfra } from './ifra';
import { allergenDeclaration } from './allergens';
import { formatBatchNumber, nextBatchNumber } from './batch';

const p = (id: string, profile: number[], projection: number, pyr?: Perfume['pyramid']): Perfume => ({ id, name: id, house: '', color: '#000', profile, projection, longevity: 3, pyramid: pyr });

test('blend: gewogen profiel, dominantie en noten', () => {
  const b = blendMix([{ perfume: p('a', [5, 0, 0, 0, 0, 0], 4, { top: ['lemon'], heart: [], base: [] }), sprays: 2 }, { perfume: p('b', [0, 0, 0, 5, 0, 0], 2, { top: ['lemon', 'mint'], heart: [], base: [] }), sprays: 2 }])!;
  assert.deepEqual(b.profile.slice(0, 4), [2.5, 0, 0, 2.5]);
  assert.equal(Math.round(b.lines[0].dominance * 100), 67);
  assert.equal(b.notes.top[0].note, 'lemon'); assert.equal(b.notes.top[0].perfumeIds.length, 2);
  assert.equal(blendMix([{ perfume: p('a', [1, 1, 1, 1, 1, 1], 3), sprays: 0 }]), null);
});

const lines: FormulaLine[] = [{ id: 'x', grams: 10, dilutionPct: 10 }, { id: 'y', grams: 5, dilutionPct: 100 }, { id: 's', grams: 85, dilutionPct: 100, isSolvent: true }];
test('formule: verdunning en concentratie', () => {
  const t = totals(lines);
  assert.equal(t.totalGrams, 100); assert.equal(t.concentratePct, 15);
  assert.equal(t.perLine[0].pureGrams, 1);
});
test('formule: schalen op factor, totaal en doelconcentratie', () => {
  assert.equal(scaleFormula(lines, { factor: 2 })[1].grams, 10);
  assert.equal(totals(scaleFormula(lines, { totalGrams: 50 })).totalGrams, 50);
  const c = scaleFormula(lines, { concentratePct: 20 });
  assert.equal(totals(c).totalGrams, 100); assert.equal(totals(c).concentratePct, 20);
  assert.throws(() => scaleFormula(lines.slice(0, 2), { concentratePct: 20 }));
});
test('ifra: ok, over, en onbekend is nooit ok', () => {
  const r = checkIfra([{ ...lines[0], name: 'x', limits: { '4': 0.5 } }, { ...lines[1], name: 'y', limits: { '4': 4 } }, { ...lines[2], name: 's', limits: null }], '4');
  assert.equal(r.results[0].status, 'over'); assert.equal(r.results[1].status, 'over'); assert.equal(r.worst, 'over');
  const u = checkIfra([{ ...lines[0], name: 'x', limits: null }], '4');
  assert.equal(u.results[0].status, 'unknown'); assert.equal(u.worst, 'unknown');
  assert.equal(checkIfra([{ id: 'x', grams: 1, dilutionPct: 100, name: 'x', limits: { '4': 5 } }, { id: 's', grams: 99, dilutionPct: 100, isSolvent: true, name: 's', limits: null }], '4').worst, 'ok');
});
test('allergenen: drempel op het eindproduct en ontbrekende data', () => {
  const refs = [{ cas: '78-70-6', inci: 'Linalool', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }];
  const a = allergenDeclaration([{ ...lines[0], name: 'x', composition: [{ cas: '78-70-6', pct: 50 }] }, { ...lines[1], name: 'y', composition: null }, { ...lines[2], name: 's', composition: null }], refs);
  assert.equal(a.declared[0].inci, 'Linalool'); assert.equal(Math.round(a.declared[0].pct * 1000) / 1000, 0.5);
  assert.deepEqual(a.missing, ['y']);
  assert.equal(allergenDeclaration([{ id: 'x', grams: 1, dilutionPct: 100, name: 'x', composition: [{ cas: '78-70-6', pct: 0.00001 }] }, { id: 's', grams: 99, dilutionPct: 100, isSolvent: true, name: 's', composition: null }], refs).declared.length, 0);
});
test('batchnummer: formaat en volgnummer', () => {
  const d = new Date(2026, 10, 20);
  assert.equal(formatBatchNumber('GL-{YY}{MM}{DD}-{CODE}-{NN}', { date: d, code: 'orch', seq: 1 }), 'GL-261120-ORCH-01');
  assert.equal(nextBatchNumber('GL-{YY}{MM}{DD}-{CODE}-{NN}', d, 'ORCH', ['GL-261120-ORCH-01', 'GL-261120-ORCH-02']), 'GL-261120-ORCH-03');
  assert.equal(formatBatchNumber('{YYYY}/{CODE}/{NNN}', { date: d, code: 'a-b!', seq: 7 }), '2026/AB/007');
});
import { sanitizeActions } from '../jarvis';
import { profileFromDb } from './profile';
test('jarvis: acties worden gecontroleerd', () => {
  const ids = new Set(['a', 'b']);
  assert.deepEqual(sanitizeActions([{ t: 'mix', mix: { a: 3, zzz: 5, b: 0 } }], ids), [{ t: 'mix', mix: { a: 3 } }]);
  assert.deepEqual(sanitizeActions([{ t: 'mix', mix: { a: 20 } }], ids), []);
  assert.deepEqual(sanitizeActions([{ t: 'edit', id: 'nope', patch: { name: 'x' } }], ids), []);
  const e = sanitizeActions([{ t: 'edit', id: 'a', patch: { profile: [9, -2, 1, 1, 1, 1], projection: 0, name: ' Nieuw ' } }, { t: 'drop table' }, null], ids);
  assert.deepEqual(e, [{ t: 'edit', id: 'a', patch: { name: 'Nieuw', profile: [5, 0, 1, 1, 1, 1], projection: 1 } }]);
  assert.deepEqual(sanitizeActions('x', ids), []);
});
test('profiel uit databank', () => {
  const p = profileFromDb({ accords: ['woody', 'fresh'], key_notes: ['cedar', 'bergamot'] });
  assert.equal(p.length, 6); assert.ok(p[3] >= 2 && p[0] >= 2 && p[2] === 0);
});
import { resolveMaterials, analyse, type MaterialRow } from './atelier';
import { parseCsv, parseIfra, parseAllergens, materialFromRow, num } from '../materials';
const row = (o: Partial<MaterialRow>): MaterialRow => ({ id: 'x', name: 'x', inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, allergens: null, ...o });
test('atelier: verdunning erft eigenschappen van het moedermateriaal', () => {
  const m = resolveMaterials([row({ id: 'p', name: 'Citral', price: 10, pack_g: 100, note_position: 'top', strength: 3, ifra: { '4': 0.6 } }), row({ id: 'c', name: 'Citral 10%', parent_id: 'p', dilution_pct: 10 })]);
  assert.equal(m[1].notePosition, 'top'); assert.deepEqual(m[1].ifra, { '4': 0.6 }); assert.ok(Math.abs((m[1].pricePerG ?? 0) - 0.01) < 1e-9);
});
test('atelier: analyse van een formule', () => {
  const ms = resolveMaterials([
    row({ id: 'a', name: 'Aroma A', price: 20, pack_g: 100, note_position: 'top', strength: 4, tenacity_hours: 2, ifra: { '4': 1 }, allergens: [{ cas: '78-70-6', name: 'Linalool', pct: 50 }] }),
    row({ id: 'b', name: 'Aroma B', price: 10, pack_g: 100, note_position: 'base', strength: 1, tenacity_hours: 20, ifra: { '4': 5 } }),
    row({ id: 's', name: 'Ethanol', is_solvent: true, price: 0.01, pack_g: 1 }),
  ]);
  const by = Object.fromEntries(ms.map((m) => [m.id, m]));
  const a = analyse([{ key: '1', material: by.a, grams: 2 }, { key: '2', material: by.b, grams: 2 }, { key: '3', material: by.s, grams: 96 }], '4', [{ cas: '78-70-6', inci: 'Linalool', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }]);
  assert.equal(a.totals.concentratePct, 4); assert.equal(a.pyramid.top[0].name, 'Aroma A'); assert.equal(a.pyramid.base[0].name, 'Aroma B');
  assert.equal(Math.round(a.influence[0].share * 100), 89);                       // 2*8 tegenover 2*1
  assert.ok(a.projection! > 2 && a.projection! < 5); assert.equal(Math.round(a.longevityHours!), 11);
  assert.equal(a.ifra.worst, 'over');                                              // Aroma A: 2% tegenover limiet 1%
  assert.equal(a.allergens.declared[0].inci, 'Linalool'); assert.equal(a.allergens.missing[0], 'Aroma B');
  assert.equal(Math.round(a.cost.total * 100) / 100, 1.56); assert.deepEqual(a.cost.missingPrice, []);
});
test('csv: scheidingsteken, aanhalingstekens en kolommen', () => {
  const rows = parseCsv('name;cas;price;pack_g;note_position;strength;ifra_4;is_solvent\n"Bergamot; oil";8007-75-8;12,5;50;Top;3;0,5;nee\nEthanol;64-17-5;;;;;;ja\n');
  assert.equal(rows.length, 2); assert.equal(rows[0].name, 'Bergamot; oil');
  const m = materialFromRow(rows[0])!; assert.equal(m.price, 12.5); assert.equal(m.note_position, 'top'); assert.deepEqual(m.ifra, { '4': 0.5 }); assert.equal(m.is_solvent, false);
  assert.equal(materialFromRow(rows[1])!.is_solvent, true); assert.equal(materialFromRow({ name: '' }), null); assert.equal(num('x'), null);
});
test('formulier: IFRA en allergenen tekst', () => {
  assert.deepEqual(parseIfra('4=0.5, 1=0.1, 99=2, x=3'), { '4': 0.5, '1': 0.1 }); assert.equal(parseIfra(''), null);
  assert.deepEqual(parseAllergens('Linalool|78-70-6|12.5\nkapot'), [{ name: 'Linalool', cas: '78-70-6', pct: 12.5 }]);
});
