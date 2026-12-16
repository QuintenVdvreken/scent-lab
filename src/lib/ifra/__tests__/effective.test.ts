import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveComposition, effectiveIfra, ifraCoverage, withEffectiveIfra, type IfraInput } from '@/lib/ifra/effective';
import { IFRA_RANK, ifraSourceChip, ifraStatusCopy, ifraStatusFor, worstIfra } from '@/lib/ifra/effectiveTypes';
import { getIfraDataset, resolveUnifiedIfra } from '@/lib/ifra';
import { checkIfra } from '@/lib/ifra/check';
import { resolveMaterials } from '@/lib/formulas/atelier';
import { ifraCheckAll } from '@/lib/formulas/constituents';
import { DEFAULT_ALLERGEN_REF_ROWS, withDefaultAllergenRefs } from '@/lib/materials/catalog';
import { STARTER, isValidCas, starterRows } from '@/lib/materials/starter';
import { makeFormat } from '@/lib/utils/format';
import type { MaterialRow } from '@/lib/types/materials';

const f = makeFormat('en');
const mat = (over: Partial<IfraInput> & { name: string }): IfraInput => ({ cas: null, ifra: null, is_solvent: false, ifra_amendment: null, ...over });
const row = (id: string, over: Partial<MaterialRow> & { name: string }): MaterialRow => ({
  id, inci: null, cas: null, supplier_name: null, parent_id: null, dilution_pct: 100, solvent: null, is_solvent: false, price: null, pack_g: null,
  density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, ifra_amendment: null, allergens: null, ...over,
});
/** Maakt een geldig CAS-nummer (juist controlecijfer) uit de eerste twee delen. */
const withCheck = (head: string) => {
  const digits = head.replace('-', '').split('').reverse();
  return `${head}-${digits.reduce((s, d, i) => s + (i + 1) * Number(d), 0) % 10}`;
};

test('effectiveIfra: IFRA 51 op CAS, jouw waarde is strenger of wordt genegeerd als ze ruimer is', () => {
  const plain = effectiveIfra(mat({ name: 'Coumarin', cas: '91-64-5' }));
  assert.equal(plain.basis, 'ifra51');
  assert.equal(plain.limits?.['4'], 1.5);
  assert.equal(ifraSourceChip(plain, 'en'), 'IFRA 51');

  const stricter = effectiveIfra(mat({ name: 'Coumarin', cas: '91-64-5', ifra: { '4': 1 } }));
  assert.equal(stricter.basis, 'yours');
  assert.equal(stricter.limits?.['4'], 1);
  assert.equal(ifraSourceChip(stricter, 'en'), 'Your value');

  const looser = effectiveIfra(mat({ name: 'Coumarin', cas: '91-64-5', ifra: { '4': 5 } }));
  assert.equal(looser.basis, 'ifra51');
  assert.equal(looser.limits?.['4'], 1.5, 'een eigen waarde maakt een directe standaard nooit ruimer');
  assert.equal(looser.userAboveIfra, true);

  /* Naam als er geen CAS is. */
  assert.equal(effectiveIfra(mat({ name: 'Isoeugenol' })).limits?.['4'], 0.11);
});

test('effectiveIfra: jouw waarde vervangt een annexschatting, een opgeslagen annexkopie niet', () => {
  const annex = effectiveIfra(mat({ name: 'Lavender oil', cas: '8000-28-0' }));
  assert.equal(annex.basis, 'ifra51_annex');
  assert.equal(annex.indicative, true);
  assert.equal(ifraSourceChip(annex, 'en'), 'IFRA 51 Annex (est.)');

  const own = effectiveIfra(mat({ name: 'Lavender oil', cas: '8000-28-0', ifra: { '4': 50 }, ifra_amendment: 'PDF' }));
  assert.equal(own.basis, 'yours');
  assert.equal(own.limits?.['4'], 50);
  assert.equal(own.indicative, false);

  const copy = effectiveIfra(mat({ name: 'Lavender oil', cas: '8000-28-0', ifra: { '4': 12 }, ifra_amendment: '51-annex' }));
  assert.equal(copy.basis, 'ifra51_annex');
  assert.equal(copy.limits?.['4'], 77, 'de verse annexschatting geldt, niet een oude kopie');
});

test('effectiveIfra: ongeldig CAS is niet gecontroleerd, ook als de naam bekend is', () => {
  assert.equal(isValidCas('91-64-6'), false);
  const e = effectiveIfra(mat({ name: 'Coumarin', cas: '91-64-6' }));
  assert.equal(e.basis, 'not_verified');
  assert.equal(e.reason, 'invalid_cas');
  const copy = ifraStatusCopy({ ...ifraStatusFor(e, '4', null), actualPct: null, reason: e.reason }, '4', f, 'en');
  assert.equal(copy.label, 'Not verified');
  assert.equal(copy.detail, 'This CAS number fails its check digit');
  assert.notEqual(copy.tone, 'ok');
});

test('effectiveIfra: een oplosmiddel met een standaard (benzylbenzoaat) wordt opgezocht; alleen inerte dragers zijn "geen standaard"', () => {
  const bb = effectiveIfra(mat({ name: 'Benzyl benzoate', cas: '120-51-4', is_solvent: true }));
  assert.equal(bb.basis, 'ifra51');
  assert.equal(bb.limits?.['4'], 4.8);
  assert.equal(effectiveIfra(mat({ name: 'Ethanol', cas: '64-17-5', is_solvent: true })).basis, 'no_standard');
  assert.equal(effectiveIfra(mat({ name: 'Parfumalcohol', is_solvent: true })).basis, 'no_standard');
  /* Een drager-regel met een eigen limiet telt mee in de controle: 10 g BB in 100 g is 10% > 4,8%. */
  const res = checkIfra(
    [
      { id: 'a', name: 'Coumarin', grams: 1, dilutionPct: 100, limits: null, eff: effectiveIfra(mat({ name: 'Coumarin', cas: '91-64-5' })) },
      { id: 'bb', name: 'Benzyl benzoate', grams: 10, dilutionPct: 100, isSolvent: true, limits: bb.limits, eff: bb },
      { id: 'eth', name: 'Ethanol', grams: 89, dilutionPct: 100, isSolvent: true, limits: null },
    ],
    '4',
  );
  assert.equal(res.results.find((r) => r.id === 'bb')?.status, 'over');
  assert.equal(res.results.some((r) => r.id === 'eth'), false);
  assert.equal(res.worst, 'over');
});

test('specificatie (limoneen): eigen status, nooit "geen beperking", en rangschikt tussen ok en dicht bij', () => {
  const lim = effectiveIfra(mat({ name: 'Limonene', cas: '138-86-3' }));
  assert.equal(lim.basis, 'specification');
  assert.equal(lim.specification, true);
  assert.equal(lim.limits, null);
  assert.equal(resolveUnifiedIfra({ name: 'Limonene', cas: '138-86-3' }).source, 'specification');
  const st = ifraStatusFor(lim, '4', 3);
  assert.equal(st.status, 'spec');
  assert.equal(ifraStatusCopy({ ...st, actualPct: 3 }, '4', f, 'en').label, 'IFRA specification');
  assert.ok(IFRA_RANK.spec > IFRA_RANK.ok && IFRA_RANK.spec < IFRA_RANK.warn);
  assert.ok(IFRA_RANK.unknown > IFRA_RANK.warn && IFRA_RANK.over > IFRA_RANK.unknown && IFRA_RANK.none < IFRA_RANK.ok);
  assert.equal(worstIfra(['ok', 'spec', 'none']), 'spec');
  /* Restrictie + specificatie: de status volgt de limiet. */
  const farnesol = effectiveIfra(mat({ name: 'Farnesol', cas: '4602-84-0' }));
  assert.equal(farnesol.specification, true);
  assert.equal(ifraStatusFor(farnesol, '4', 5).status, 'over');
  assert.equal(ifraStatusFor(farnesol, '4', 0.1).status, 'spec');
});

test('verboden stof: geen deling door nul, label "Prohibited by IFRA", ook in referentiemodus, en jouw waarde maakt het niet ruimer', () => {
  const prohibited = getIfraDataset().standards.find((s) => s.type === 'PROHIBITION' && s.cas.length)!;
  const e = effectiveIfra(mat({ name: prohibited.name, cas: prohibited.cas[0], ifra: { '4': 5 } }));
  assert.equal(e.prohibited, true);
  assert.equal(e.limits?.['4'], 0);
  const ref = ifraStatusFor(e, '4', null);
  assert.deepEqual(ref, { status: 'over', limitPct: 0 });
  const copy = ifraStatusCopy({ ...ref, actualPct: null, prohibited: true }, '4', f, 'en');
  assert.equal(copy.label, 'Prohibited by IFRA');
  assert.equal(copy.tone, 'bad');
  const res = checkIfra([{ id: 'x', name: prohibited.name, grams: 0.01, dilutionPct: 100, limits: e.limits, eff: e }], '4');
  assert.equal(res.results[0].status, 'over');
  assert.equal(res.results[0].prohibited, true);
  assert.ok(Number.isFinite(res.results[0].actualPct));
});

test('Schiff-base en natuurlijke stof zonder annexrij zijn niet gecontroleerd, nooit "geen standaard"; directe CAS gaat voor de natuurgrens', () => {
  const schiff = effectiveIfra(mat({ name: 'Custom Schiff base' }));
  assert.equal(schiff.basis, 'not_verified');
  assert.equal(schiff.reason, 'schiff_base');
  const patchouli = effectiveIfra(mat({ name: 'Patchouli oil', cas: '8014-09-3' }));
  assert.equal(patchouli.basis, 'not_verified');
  assert.equal(patchouli.reason, 'natural_needs_constituents');
  /* 68xxx: Triplal is synthetisch en heeft een directe standaard. */
  const triplal = effectiveIfra(mat({ name: 'Triplal', cas: '68039-49-6' }));
  assert.equal(triplal.basis, 'ifra51');
  assert.equal(triplal.limits?.['4'], 2.5);
  /* Een onbekend 68xxx/84xxx/85xxx/89xxx-nummer is een mogelijk natuurproduct: niet gecontroleerd. */
  for (const head of ['68990-00', '84999-01', '85999-02', '89999-03']) {
    const cas = withCheck(head);
    assert.equal(isValidCas(cas), true, cas);
    const e = effectiveIfra(mat({ name: 'Mystery', cas }));
    assert.equal(e.basis, 'not_verified', cas);
    assert.equal(e.reason, 'natural_needs_constituents', cas);
  }
  /* Een geldig, synthetisch CAS zonder standaard: geen standaard (neutraal, nooit groen). */
  const hedione = effectiveIfra(mat({ name: 'Hedione', cas: '24851-98-7' }));
  assert.equal(hedione.basis, 'no_standard');
  const copy = ifraStatusCopy({ ...ifraStatusFor(hedione, '4', 2), actualPct: 2 }, '4', f, 'en');
  assert.equal(copy.label, 'No IFRA standard');
  assert.equal(copy.tone, 'neutral');
});

test('verdunning: zoekt op de moeder, ook zonder eigen CAS; werkelijk % = gram × verdunning', () => {
  const rows = withEffectiveIfra([
    row('p', { name: 'Isoeugenol', cas: '97-54-1' }),
    row('d', { name: 'Isoeugenol 10%', parent_id: 'p', dilution_pct: 10 }),
    row('d2', { name: 'Isoeugenol 10% in DPG', cas: '97-54-1', parent_id: 'p', dilution_pct: 10 }),
    row('e', { name: 'Ethanol', cas: '64-17-5', is_solvent: true }),
  ]);
  assert.equal(rows[1].eff_ifra.basis, 'ifra51');
  assert.equal(rows[1].eff_ifra.limits?.['4'], 0.11);
  assert.equal(rows[2].eff_ifra.limits?.['4'], 0.11);
  const mats = resolveMaterials(rows);
  const d = mats.find((m) => m.id === 'd')!;
  assert.equal(d.ifra?.['4'], 0.11);
  /* 1 g van de 10%-verdunning in 100 g = 0,1% pure isoeugenol: dicht bij 0,11%. 2 g = 0,2%: boven. */
  const at = (g: number) =>
    checkIfra([
      { id: 'd', name: d.name, grams: g, dilutionPct: 10, limits: d.ifra, eff: d.eff },
      { id: 'e', name: 'Ethanol', grams: 100 - g, dilutionPct: 100, isSolvent: true, limits: null },
    ], '4').results[0];
  assert.equal(at(1).status, 'warn');
  assert.ok(Math.abs(at(1).actualPct - 0.1) < 1e-9);
  assert.equal(at(2).status, 'over');
  assert.equal(mats.find((m) => m.id === 'e')?.noStandard, true);
});

test('ifraCoverage: één getal; dashboardrijen (smalle select) en volledige rijen geven hetzelfde', () => {
  const full = [
    row('1', { name: 'Coumarin', cas: '91-64-5' }),
    row('2', { name: 'Lavender oil', cas: '8000-28-0' }),
    row('3', { name: 'Mystery accord' }),
    row('4', { name: 'Coumarin 10%', parent_id: '1', dilution_pct: 10 }),
    row('5', { name: 'Typo', cas: '91-64-6' }),
    row('6', { name: 'Ethanol', cas: '64-17-5', is_solvent: true }),
  ];
  const narrow = full.map(({ id, name, cas, is_solvent, parent_id, family, ifra, ifra_amendment, low_stock_g }) => ({ id, name, cas, is_solvent, parent_id, family, ifra, ifra_amendment: ifra_amendment ?? null, low_stock_g: low_stock_g ?? null }));
  const a = ifraCoverage(withEffectiveIfra(full));
  const b = ifraCoverage(withEffectiveIfra(narrow));
  assert.deepEqual(a, b);
  assert.deepEqual(a, { total: 6, verified: 4, notVerified: 2, estimated: 1, pct: 67 });
  assert.deepEqual(ifraCoverage([]), { total: 0, verified: 0, notVerified: 0, estimated: 0, pct: 0 });
});

test('ifraCheckAll: per regel plus cumulatief, ergste van beide', () => {
  const eff = { a: effectiveIfra(mat({ name: 'Eugenol', cas: '97-53-0' })) };
  const out = ifraCheckAll(
    [
      { id: 'a', name: 'Eugenol', grams: 2, dilutionPct: 100, composition: [{ cas: '97-53-0', pct: 100 }] },
      { id: 'b', name: 'Clove', grams: 2, dilutionPct: 100, composition: [{ cas: '97-53-0', pct: 80 }] },
      { id: 'e', name: 'Ethanol', grams: 96, dilutionPct: 100, isSolvent: true, composition: null },
    ],
    eff,
    { '97-53-0': { label: 'Eugenol', limits: { '4': 2.5 } } },
    '4',
  );
  assert.equal(out.lines.find((r) => r.id === 'a')?.status, 'ok');
  assert.equal(out.cumulative.rows[0].status, 'over');
  assert.equal(out.worst, 'over');
});

test('withDefaultAllergenRefs voegt eigen rijen samen met de standaardlijst in plaats van die te vervangen', () => {
  const one = withDefaultAllergenRefs([{ cas: '78-70-6', inci: 'LINALOOL (own)', threshold_leave_on: 0.002, threshold_rinse_off: 0.02 }]);
  assert.equal(one.length, DEFAULT_ALLERGEN_REF_ROWS.length);
  assert.equal(one.filter((r) => r.cas === '78-70-6').length, 1);
  assert.equal(one.find((r) => r.cas === '78-70-6')?.inci, 'LINALOOL (own)');
  const extra = withDefaultAllergenRefs([{ cas: '1-11-1', inci: 'OWN', threshold_leave_on: 0.001, threshold_rinse_off: 0.01 }]);
  assert.equal(extra.length, DEFAULT_ALLERGEN_REF_ROWS.length + 1);
  assert.equal(withDefaultAllergenRefs(null).length, DEFAULT_ALLERGEN_REF_ROWS.length);
});

test('effectiveComposition: eigen > moeder > annex; enkelvoudig allergeen is zichzelf; [] = bekend geen, null = onbekend', () => {
  const own = [{ cas: '97-53-0', name: 'Eugenol', pct: 80 }];
  assert.deepEqual(effectiveComposition(row('a', { name: 'Clove', cas: '8000-34-8', allergens: own })), own);
  assert.deepEqual(effectiveComposition(row('d', { name: 'Clove 10%' }), row('p', { name: 'Clove', allergens: own })), own);
  const annex = effectiveComposition(row('a', { name: 'Lavender oil', cas: '8000-28-0' }));
  assert.ok(annex && annex.some((c) => c.cas === '106-24-1'), 'geraniol uit de annex');
  assert.ok(annex && annex.some((c) => c.cas === '8000-28-0'), 'de olie staat zelf op de EU-lijst');
  assert.deepEqual(effectiveComposition(row('v', { name: 'Vanillin', cas: '121-33-5' })), [{ cas: '121-33-5', name: 'Vanillin', pct: 100 }]);
  assert.deepEqual(effectiveComposition(row('h', { name: 'Hedione', cas: '24851-98-7' })), []);
  /* Patchoeli-olie staat zelf op de EU-lijst (2023/1545); een onbekende natuurlijke stof blijft onbekend. */
  assert.deepEqual(effectiveComposition(row('x', { name: 'Patchouli oil', cas: '8014-09-3' })), [{ cas: '8014-09-3', name: 'Pogostemon cablin oil', pct: 100 }]);
  assert.equal(effectiveComposition(row('x', { name: 'Mystery absolute', cas: withCheck('8099-11') })), null);
  assert.equal(effectiveComposition(row('y', { name: 'Mystery accord' })), null);
  assert.deepEqual(effectiveComposition(row('z', { name: 'Hedione', cas: '24851-98-7', allergens: [] })), []);
});

test('startset: Engels, INCI voor dragers, allergenen volgens de EU-lijst, en elke stof met een IFRA 51-CAS is gecontroleerd', () => {
  const rows = starterRows();
  assert.equal(rows.find((r) => r.cas === '64-17-5')?.inci, 'ALCOHOL DENAT.');
  for (const [cas, inci] of [['25265-71-8', 'DIPROPYLENE GLYCOL'], ['110-27-0', 'ISOPROPYL MYRISTATE'], ['77-93-0', 'TRIETHYL CITRATE'], ['7732-18-5', 'AQUA']]) {
    assert.equal(rows.find((r) => r.cas === cas)?.inci, inci);
  }
  for (const cas of ['121-33-5', '115-95-7', '2050-08-0']) assert.equal(rows.find((r) => r.cas === cas)?.allergens?.[0]?.cas, cas);
  assert.deepEqual(rows.find((r) => r.cas === '24851-98-7')?.allergens, []);
  assert.equal(rows.find((r) => r.cas === '8014-09-3')?.allergens, null);
  assert.equal(rows.find((r) => r.cas === '138-86-3')?.name, 'Limonene');
  assert.equal(starterRows('nl').find((r) => r.cas === '138-86-3')?.name, 'Limoneen');

  const inDataset = new Set(getIfraDataset().standards.flatMap((s) => s.cas));
  const eff = withEffectiveIfra(rows.map((r, i) => ({ ...r, id: String(i) })));
  for (const r of eff) {
    if (inDataset.has(r.cas ?? '')) assert.notEqual(r.eff_ifra.basis, 'not_verified', r.name);
  }
  const counts: Record<string, number> = {};
  for (const r of eff) counts[r.eff_ifra.basis] = (counts[r.eff_ifra.basis] ?? 0) + 1;
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), STARTER.length);
  assert.ok((counts.not_verified ?? 0) <= 1, JSON.stringify(counts));
});

test('statuskopie: werkelijk % optioneel, "no limit" bij 100, niet gecontroleerd nooit groen', () => {
  assert.equal(ifraStatusCopy({ status: 'ok', limitPct: 0.11, actualPct: null }, '4', f, 'en').label, 'Cat 4 limit 0.11%');
  assert.equal(ifraStatusCopy({ status: 'ok', limitPct: 100, actualPct: null }, '4', f, 'en').label, 'Cat 4: no limit');
  assert.equal(ifraStatusCopy({ status: 'over', limitPct: 0.11, actualPct: 0.14 }, '4', f, 'en').detail, 'Cat 4 limit 0.11% · yours 0.14%');
  assert.match(ifraStatusCopy({ status: 'ok', limitPct: 5, actualPct: 1, indicative: true }, '4', f, 'en').detail, /estimated from IFRA Annex/);
  assert.equal(ifraStatusCopy({ status: 'unknown', limitPct: null, actualPct: null }, '4', f, 'en').tone, 'warn');
  assert.equal(ifraStatusCopy({ status: 'over', limitPct: 0.11, actualPct: 0.14 }, '4', f, 'nl').label, 'Boven IFRA-limiet');
});
