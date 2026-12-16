import { test } from 'vitest';
import assert from 'node:assert/strict';
import { blendMix, type Perfume } from '@/lib/perfumes/blend';
import { scaleFormula, totals, type FormulaLine } from '@/lib/formulas/calc';
import { checkIfra } from '@/lib/ifra/check';
import { allergenDeclaration } from '@/lib/formulas/allergens';
import { formatBatchNumber, nextBatchNumber } from '@/lib/batches/batch';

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
  assert.equal(formatBatchNumber('{CODE}-{YY}{MM}{DD}-{NN}', { date: d, code: 'orch', seq: 1 }), 'ORCH-261120-01');
  assert.equal(nextBatchNumber('{CODE}-{YY}{MM}{DD}-{NN}', d, 'ORCH', ['ORCH-261120-01', 'ORCH-261120-02']), 'ORCH-261120-03');
  /* Een eigen formaat met het oude voorvoegsel blijft gewoon werken. */
  assert.equal(nextBatchNumber('GL-{YY}{MM}{DD}-{CODE}-{NN}', d, 'ORCH', ['GL-261120-ORCH-01']), 'GL-261120-ORCH-02');
  assert.equal(formatBatchNumber('{YYYY}/{CODE}/{NNN}', { date: d, code: 'a-b!', seq: 7 }), '2026/AB/007');
});
import { sanitizeActions } from '@/lib/ai/jarvis';
import { profileFromDb } from '@/lib/formulas/profile';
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
import { resolveMaterials, analyse } from '@/lib/formulas/atelier';
import type { MaterialRow } from '@/lib/types/materials';
import { parseCsv, parseIfra, parseAllergens, materialFromRow, num } from '@/lib/materials';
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
  assert.ok(a.projection! > 2 && a.projection! < 5); assert.ok(a.longevityHours! >= 2 && a.longevityHours! <= 5);
  assert.equal(a.ifra.worst, 'over');                                              // Aroma A: 2% tegenover limiet 1%
  assert.equal(a.allergens.declared[0].inci, 'Linalool'); assert.equal(a.allergens.missing[0], 'Aroma B');
  assert.equal(Math.round(a.cost.total * 100) / 100, 1.56); assert.deepEqual(a.cost.missingPrice, []);
  const heavyEdp = analyse([
    { key: '1', material: by.a, grams: 4 },
    { key: '2', material: { ...by.b, tenacityHours: 360 }, grams: 14 },
    { key: '3', material: by.s, grams: 82 },
  ], '4', []);
  assert.ok(heavyEdp.longevityHours! >= 6 && heavyEdp.longevityHours! <= 14);
});
test('csv: scheidingsteken, aanhalingstekens en kolommen', () => {
  const rows = parseCsv('name;cas;price;pack_g;note_position;strength;ifra_4;is_solvent\n"Bergamot; oil";8007-75-8;12,5;50;Top;3;0,5;nee\nEthanol;64-17-5;;;;;;ja\n');
  assert.equal(rows.length, 2); assert.equal(rows[0].name, 'Bergamot; oil');
  const m = materialFromRow(rows[0])!; assert.equal(m.price, 12.5); assert.equal(m.note_position, 'top'); assert.deepEqual(m.ifra, { '4': 0.5 }); assert.equal(m.is_solvent, false);
  assert.equal(materialFromRow(rows[1])!.is_solvent, true); assert.equal(materialFromRow({ name: '' }), null); assert.equal(num('x'), null);
});
import { parseFlexibleTable, parseMaterialEntries, suggestColumnMapping } from '@/lib/materials/csv';
import { withDefaultAllergenRefs } from '@/lib/materials/catalog';
test('csv-flex: herkent willekeurige NL/EN-kolommen, tab/Excel, prijzen, verdunning en voorraad', () => {
  const tsv = [
    'Mijn Geurvoorraad',
    'Geurstof\tCAS nr.\tPiramide\tVerdunning\tPrijs (€)\tVoorraad\tIFRA Cat 4\tAllergenen',
    'Eikenmos Absoluut\t90028-68-5\tBasis\t10% in DPG\t€ 18,50\t25 g\t0,1%\tAtranol',
    'Iso E Super\t54464-57-2\tHart\t100%\t$12.00\t0.5 kg\t21.4\tTetramethyl acetyloctahydronaphthalenes 100%',
  ].join('\n');
  const table = parseFlexibleTable(tsv);
  assert.equal(table.delimiter, '\t');
  assert.equal(table.rows.length, 2);
  const mapping = suggestColumnMapping(table.headers, table.rows);
  assert.equal(mapping[0], 'name');
  assert.equal(mapping[1], 'cas');
  assert.equal(mapping[2], 'note_position');
  assert.equal(mapping[3], 'dilution_pct');
  assert.equal(mapping[4], 'price');
  assert.equal(mapping[5], 'stock_g');
  const entries = parseMaterialEntries(tsv);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].material.name, 'Eikenmos Absoluut');
  assert.equal(entries[0].material.note_position, 'base');
  assert.equal(entries[0].material.dilution_pct, 10);
  assert.equal(entries[0].material.solvent, 'DPG');
  assert.equal(entries[0].material.price, 18.5);
  assert.equal(entries[0].stockG, 25);
  assert.deepEqual(entries[0].material.ifra, { '4': 0.1 });
  assert.equal(entries[1].stockG, 500);
  assert.equal(entries[1].material.allergens?.[0]?.cas, '54464-57-2');
  assert.ok(withDefaultAllergenRefs([]).length >= 50);
});
test('csv-enrich: verrijkt NL/leveranciersnamen, zet ml om naar g en vlagt FCR/Schiff/onbekende specialty', () => {
  const csv = [
    'naam,type,hoeveelheid,eenheid,verdunning,leverancier_set',
    'Bergamot FCR,Etherische olie,10,ml,,Test Set',
    'Iso E Super (IFF),Aromachemicalie,10,ml,,Test Set',
    'Benzoë Siam,Hars,10,ml,50% in DPG,Test Set',
    'Aurantiol,Aromachemicalie,10,ml,50% in DPG,Test Set',
    'Aldehyde C12 Lauryl,Aromachemicalie,10,ml,,Test Set',
    'Eikenmos absolue,Absolue,5,g,,Test Set',
    'Dorinia SA E (Firmenich),Aromachemicalie,10,ml,,Test Set',
  ].join('\n');
  const table = parseFlexibleTable(csv);
  const mapping = suggestColumnMapping(table.headers, table.rows);
  assert.deepEqual(mapping, ['name', 'material_type', 'stock_g', 'unit', 'dilution_pct', 'supplier_name']);
  const entries = parseMaterialEntries(csv);
  assert.equal(entries[0].material.cas, '8007-75-8');
  assert.equal(entries[0].stockG, 8.78);
  assert.ok(entries[0].warnings.includes('fcr_check_ifra'));
  assert.equal(entries[1].material.cas, '54464-57-2');
  assert.equal(entries[1].material.note_position, 'base');
  assert.equal(entries[2].material.cas, '9000-72-0');
  assert.equal(entries[2].material.dilution_pct, 50);
  assert.equal(entries[2].material.solvent, 'DPG');
  assert.equal(entries[2].stockG, 10.57);
  assert.equal(entries[3].material.cas, '89-43-0');
  assert.ok(entries[3].warnings.includes('schiff_check_ifra'));
  assert.equal(entries[4].material.cas, '112-54-9');
  assert.equal(entries[5].stockG, 5);
  assert.equal(entries[5].stockEstimated, false);
  assert.equal(entries[6].material.cas, null);
  assert.ok(entries[6].warnings.includes('unmatched'));
  assert.ok(entries[6].warnings.includes('ml_default_density'));
});
test('formulier: IFRA en allergenen tekst', () => {
  assert.deepEqual(parseIfra('4=0.5, 1=0.1, 99=2, x=3'), { '4': 0.5, '1': 0.1 }); assert.equal(parseIfra(''), null);
  assert.deepEqual(parseAllergens('Linalool|78-70-6|12.5\nkapot'), [{ name: 'Linalool', cas: '78-70-6', pct: 12.5 }]);
});
import { STARTER, EXAMPLE, EXAMPLE_SOLVENT, isValidCas, starterRows } from '@/lib/materials/starter';
import { STARTER_ALLERGENS } from '@/lib/materials';
import { EU_ALLERGENS } from '@/lib/materials/catalog';
test('startbibliotheek: CAS-controlecijfers kloppen en zijn uniek', () => {
  const bad = STARTER.filter((s) => !isValidCas(s.cas)).map((s) => `${s.name} ${s.cas}`);
  assert.deepEqual(bad, []);
  assert.deepEqual(STARTER_ALLERGENS.filter(([, c]) => !isValidCas(c)), []);
  assert.equal(new Set(STARTER.map((s) => s.cas)).size, STARTER.length);
  assert.equal(isValidCas('64-17-5'), true); assert.equal(isValidCas('64-17-6'), false);
});
test('startbibliotheek: allergenen horen in de allergenenlijst en het voorbeeld verwijst naar bestaande stoffen', () => {
  const list = new Set(EU_ALLERGENS.map(([, c]) => c));
  for (const r of starterRows()) if (r.allergens?.length) assert.ok(list.has(r.allergens[0].cas), r.name);
  const cas = new Set(STARTER.map((s) => s.cas));
  for (const e of EXAMPLE) assert.ok(cas.has(e.cas), e.cas); assert.ok(cas.has(EXAMPLE_SOLVENT));
  assert.ok(starterRows().every((r) => r.ifra === null && r.price === null));
});
import { STAGES, DB_STATUS, DEFAULT_STAGE_MODULES, nextActiveStage, parseBoard, parseIdeaConfig, parseStageModules, resolveBatchWorkflow, stageIndex, stageOf, deviationPct, devLevel, suggestLabel } from '@/lib/batches/calc';
import { buildIcs } from '@/lib/ics';
test('batch: zes fasen, oude statussen, eigen modules en instelbaar bord', () => {
  assert.deepEqual([...STAGES], ['planned', 'weighed', 'bottled', 'macerating', 'review', 'finished']);
  assert.equal(stageOf('maturing'), 'macerating');
  assert.equal(stageOf('filtered'), 'bottled');
  assert.equal(stageOf('released'), 'review');
  assert.equal(stageOf('released', { finished_at: '2026-12-01T12:00:00Z' }), 'finished');
  assert.equal(stageOf('rejected'), null);
  assert.equal(stageIndex('released'), 4);
  assert.equal(stageIndex('released', { finished_at: '2026-12-01T12:00:00Z' }), 5);
  assert.equal(DB_STATUS.review, 'released');
  assert.equal(DB_STATUS.finished, 'released');
  assert.deepEqual(parseBoard(null).map((s) => s.key), [...STAGES]);
  const b = parseBoard({ board: [{ key: 'review' }, { key: 'planned', label: '  Idee  ' }, { key: 'macerating', hidden: true }] });
  assert.equal(b[0].key, 'review'); assert.equal(b[1].label, 'Idee'); assert.equal(b.length, 6); assert.equal(b.find((s) => s.key === 'macerating')?.hidden, true);
  assert.equal(parseBoard({ board: STAGES.map((key) => ({ key, hidden: true })) }).filter((s) => !s.hidden).length, 1);
  assert.equal(nextActiveStage('bottled', [{ key: 'planned' }, { key: 'bottled' }, { key: 'macerating', hidden: true }, { key: 'review' }]), 'review');
  const mods = parseStageModules({ batch_modules: { bottled: ['composition', 'invalidModule'], review: ['batchReview', 'evaluations'] } });
  assert.deepEqual(mods.bottled, ['composition']);
  assert.deepEqual(mods.review, ['batchReview', 'evaluations']);
  assert.equal(DEFAULT_STAGE_MODULES.review.includes('batchReview'), true);
  assert.equal(DEFAULT_STAGE_MODULES.finished.includes('batchReview'), true);
  assert.deepEqual(mods.planned, DEFAULT_STAGE_MODULES.planned);
  assert.equal(deviationPct(10, 10.1)! > 0.99 && deviationPct(10, 10.1)! < 1.01, true); assert.equal(deviationPct(10, null), null);
  assert.deepEqual([0.5, 2, 5].map((p) => devLevel(p)), ['ok', 'warn', 'over']);
});
test('workflow-hiërarchie: batch > idee > accountstandaard', () => {
  const legacy = parseIdeaConfig([{ key: 'planned', label: 'Start' }]);
  assert.equal(legacy.inheritWorkflow, false);
  assert.equal(legacy.stages?.[0].label, 'Start');

  const ideaCfg = {
    inheritWorkflow: false,
    stages: [{ key: 'planned', label: 'Idee-start' }],
    modules: { bottled: ['composition'] },
    prefs: { defaultTargetG: 50, tolerancePct: 0.5 },
  };
  const parsedIdea = parseIdeaConfig(ideaCfg);
  assert.equal(parsedIdea.prefs.defaultTargetG, 50);
  assert.equal(parsedIdea.prefs.tolerancePct, 0.5);

  const fromIdea = resolveBatchWorkflow({ profileLayout: null, formulaBoardStages: ideaCfg, batchLabel: null });
  assert.equal(fromIdea.source, 'idea');
  assert.equal(fromIdea.stages[0].label, 'Idee-start');
  assert.deepEqual(fromIdea.modules.bottled, ['composition']);

  const fromBatch = resolveBatchWorkflow({
    profileLayout: null,
    formulaBoardStages: ideaCfg,
    batchLabel: { workflow: { stages: [{ key: 'planned', label: 'Enkel deze batch' }], modules: { bottled: ['scentProfile'] } } },
  });
  assert.equal(fromBatch.source, 'batch');
  assert.equal(fromBatch.stages[0].label, 'Enkel deze batch');
  assert.deepEqual(fromBatch.modules.bottled, ['scentProfile']);
});
test('batch: etiketvoorstel', () => {
  const refs = [{ cas: '78-70-6', inci: 'LINALOOL', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }];
  const l = suggestLabel([{ name: 'Ethanol', inci: 'ALCOHOL DENAT.', dilutionPct: 100, isSolvent: true, grams: 90, composition: null }, { name: 'Linalool', inci: null, dilutionPct: 100, isSolvent: false, grams: 10, composition: [{ cas: '78-70-6', pct: 100 }] }, { name: 'Onbekend', inci: null, dilutionPct: 100, isSolvent: false, grams: 1, composition: null }], refs);
  assert.deepEqual(l.ingredients, ['ALCOHOL DENAT.', 'PARFUM', 'LINALOOL']); assert.deepEqual(l.missing, ['Onbekend']);
});
import { diffItems } from '@/lib/formulas/calc';
import { ifraMatrix, type IfraLine } from '@/lib/ifra/check';
import { stockOverview } from '@/lib/formulas/stock';
import { parseIfraStandardsCsv } from '@/lib/materials';
test('versies: verschil per grondstof en totaal', () => {
  const d = diffItems([{ id: 'a', grams: 10 }, { id: 'b', grams: 90 }], [{ id: 'a', grams: 20 }, { id: 'b', grams: 80 }]);
  assert.equal(d.totalA, 100); assert.equal(d.totalB, 100);
  assert.equal(d.rows[0].id, 'a'); assert.equal(d.rows[0].delta, 10);
  assert.equal(Math.round(d.rows[0].pctA), 10); assert.equal(Math.round(d.rows[0].pctB), 20);
  assert.equal(d.rows[1].delta, -10);
  assert.equal(diffItems([], [{ id: 'a', grams: 1 }]).rows[0].delta, 1);
});
test('ifra: matrix over alle categorieen', () => {
  const l: IfraLine[] = [{ ...lines[0], name: 'x', limits: { '4': 0.5, '1': 5 } }, { ...lines[1], name: 'y', limits: { '4': 4 } }, { ...lines[2], name: 's', limits: null }];
  const m = ifraMatrix(l, ['4', '1', '2']);
  assert.equal(m[0].worst, 'over'); assert.equal(m[0].over, 2);
  assert.equal(m[1].worst, 'unknown'); assert.equal(m[1].unknown, 1); assert.equal(m[1].over, 0);
  assert.equal(m[2].worst, 'unknown'); assert.equal(m[2].unknown, 2);
  assert.deepEqual(ifraMatrix([], ['4']), [{ category: '4', worst: 'ok', over: 0, warn: 0, unknown: 0, none: 0 }]);
  /* Een stof zonder IFRA-standaard is neutraal, geen onbekende. */
  assert.equal(checkIfra([{ id: 'x', grams: 1, dilutionPct: 100, name: 'Limoneen', limits: null, noStandard: true }], '4').worst, 'ok');
  assert.equal(checkIfra([{ id: 'x', grams: 1, dilutionPct: 100, name: 'X', limits: null }], '4').results[0].status, 'unknown');
});
test('voorraad: tekort, waarde en onbekende prijs', () => {
  const s = stockOverview(
    [{ id: 'a', name: 'A', pricePerG: 0.1 }, { id: 'b', name: 'B', pricePerG: null }, { id: 'c', name: 'C', pricePerG: 1 }],
    { a: 5, c: 0 },
    [{ material_id: 'a', grams: 8 }, { material_id: 'b', grams: 100 }, { material_id: 'c', grams: 2 }],
  );
  const by = Object.fromEntries(s.rows.map((r) => [r.id, r]));
  assert.equal(by.a.short, 3); assert.equal(by.a.tracked, true); assert.equal(Math.round(by.a.cost! * 100) / 100, 0.3); assert.equal(by.a.value, 0.5);
  assert.equal(by.b.tracked, false); assert.equal(by.b.short, 0); assert.equal(by.b.cost, null);
  assert.equal(by.c.short, 2); assert.equal(by.c.value, 0);
  assert.deepEqual(s.shopping.map((r) => r.id), ['a', 'c']);
  assert.equal(Math.round(s.totalCost * 100) / 100, 2.3); assert.equal(s.unknownPrice, false);
});
test('ifra-referentie: CSV in lang formaat, per CAS samengevoegd', () => {
  const rows = parseIfraStandardsCsv('cas;name;amendment;category;limit\n78-70-6;Linalool;51;4;1.5\n78-70-6;Linalool;51;5a;2\n64-17-5;Ethanol;51;4;100\nkapot;;;;\n');
  assert.equal(rows.length, 2);
  const l = rows.find((r) => r.cas === '78-70-6')!;
  assert.deepEqual(l.limits, { '4': 1.5, '5A': 2 }); assert.equal(l.amendment, '51'); assert.equal(l.name, 'Linalool');
  assert.deepEqual(parseIfraStandardsCsv('cas,category,limit\n78-70-6,99,1\n'), []);
});
test('ics: hele-dag-afspraak met tekst-escapes', () => {
  const s = buildIcs([{ uid: 'a1', date: '2026-12-31', summary: 'Rijping klaar, GL-1; test', description: 'regel1\nregel2' }], 'Geurlab', new Date('2026-11-28T10:00:00Z'));
  assert.ok(s.includes('DTSTART;VALUE=DATE:20261231') && s.includes('DTEND;VALUE=DATE:20270101')); assert.ok(s.includes('SUMMARY:Rijping klaar\\, GL-1\\; test')); assert.ok(s.includes('DTSTAMP:20261128T100000Z')); assert.ok(s.endsWith('END:VCALENDAR\r\n'));
});
