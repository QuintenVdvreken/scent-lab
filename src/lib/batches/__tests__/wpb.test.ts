import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pctEdit } from '@/lib/formulas/pctEdit';
import { devBand, suggestLabel, tolG, weighRes } from '@/lib/batches/calc';
import { concentrationFor } from '@/lib/batches/label';
import { buildPreflight, blockingChecks, openChecks, type PreflightInput, type PreflightLine } from '@/lib/batches/preflight';
import { actualByMaterial, concText, labelFromSnapshot, mergePublic, productOf, publicFromSnapshot, type BatchSnapshot } from '@/lib/batches/snapshot';
import { primaryFor, type PrimaryCtx } from '@/lib/batches/primary';
import { autoDesign, designIssues } from '@/lib/batches/labelDesign';
import { LABEL_SIZES } from '@/lib/batches/labelLayout';
import { STAGES } from '@/lib/batches/calc';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';

/* --- Percentage in de formuletabel --- */
test('pct: 99.01 wordt aanvaard (punt en komma)', () => {
  for (const raw of ['99.01', '99,01', ' 99.01 ', '99.01%']) {
    const r = pctEdit(raw, { grams: 1, othersGrams: 1, otherLines: 1 });
    assert.equal(r.ok, true, raw);
    if (r.ok) assert.ok(Math.abs(r.grams - 99.01 / 0.99) < 1e-9);
  }
});
test('pct: specifieke meldingen in plaats van "tussen 0 en 100"', () => {
  assert.deepEqual(pctEdit('abc', { grams: 1, othersGrams: 1, otherLines: 1 }), { ok: false, error: 'nan' });
  assert.deepEqual(pctEdit('-1', { grams: 1, othersGrams: 1, otherLines: 1 }), { ok: false, error: 'range' });
  assert.deepEqual(pctEdit('100,5', { grams: 1, othersGrams: 1, otherLines: 1 }), { ok: false, error: 'range' });
  assert.deepEqual(pctEdit('100', { grams: 1, othersGrams: 1, otherLines: 1 }), { ok: false, error: 'full' });
  /* De oorzaak van de bug: andere regels op 0 g gaven dezelfde vage melding. */
  assert.deepEqual(pctEdit('99.01', { grams: 1, othersGrams: 0, otherLines: 2 }), { ok: false, error: 'zeroOthers' });
  assert.deepEqual(pctEdit('50', { grams: 1, othersGrams: 0, otherLines: 0 }), { ok: false, error: 'single' });
  assert.equal(pctEdit('100', { grams: 0, othersGrams: 0, otherLines: 0 }).ok, true);
});

/* --- Tolerantie --- */
test('tolerantie: absoluut, minstens twee stappen van de weegschaal', () => {
  assert.equal(weighRes('g3'), 0.001);
  assert.equal(weighRes('g2'), 0.01);
  assert.ok(Math.abs(weighRes('drops', 0.9, 20) - 0.045) < 1e-12);
  /* 0,05 g gepland op 1%: 0,0005 g zou onmogelijk zijn op een 0,01 g-weegschaal. */
  assert.equal(tolG(0.05, 1, 0.01), 0.02);
  assert.equal(devBand(0.05, 0.06, 1, 0.01), 'ok');
  assert.equal(devBand(0.05, 0.1, 1, 0.01), 'warn');
  assert.equal(devBand(0.05, 0.2, 1, 0.01), 'over');
  assert.equal(devBand(10, 10.1, 1, 0.001), 'ok');
  assert.equal(devBand(10, 10.25, 1, 0.001), 'warn');
  assert.equal(devBand(10, 10.4, 1, 0.001), 'over');
});

/* --- INCI-volgorde --- */
const refs = [{ cas: '78-70-6', inci: 'LINALOOL', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }];
test('INCI: dalend gewicht, PARFUM op het totale geurgewicht, allergenen erna', () => {
  const l = suggestLabel(
    [
      { name: 'Alcohol', inci: 'ALCOHOL DENAT.', dilutionPct: 100, isSolvent: true, grams: 80, composition: null, carrier: true },
      /* DPG uit een verdunning hoort bij PARFUM, niet apart. */
      { name: 'DPG', inci: 'DIPROPYLENE GLYCOL', dilutionPct: 100, isSolvent: true, grams: 5, composition: [] },
      { name: 'Linalool', inci: null, dilutionPct: 100, isSolvent: false, grams: 15, composition: [{ cas: '78-70-6', pct: 100 }] },
      { name: 'Nul', inci: null, dilutionPct: 100, isSolvent: false, grams: 0, composition: null },
    ],
    refs,
  );
  assert.deepEqual(l.ingredients, ['ALCOHOL DENAT.', 'PARFUM', 'LINALOOL']);
  assert.deepEqual(l.missing, []);
  /* Een olieparfum op 40%: PARFUM weegt meer dan het oplosmiddel en staat dus eerst. */
  const oil = suggestLabel(
    [
      { name: 'Jojoba', inci: 'SIMMONDSIA CHINENSIS SEED OIL', dilutionPct: 100, isSolvent: true, grams: 40, composition: null, carrier: true },
      { name: 'Linalool', inci: null, dilutionPct: 100, isSolvent: false, grams: 60, composition: [{ cas: '78-70-6', pct: 100 }] },
    ],
    refs,
  );
  assert.deepEqual(oil.ingredients, ['PARFUM', 'SIMMONDSIA CHINENSIS SEED OIL', 'LINALOOL']);
  const conc = suggestLabel([{ name: 'DPG', inci: 'DIPROPYLENE GLYCOL', dilutionPct: 100, isSolvent: true, grams: 9, composition: [] }, { name: 'Linalool', inci: null, dilutionPct: 100, isSolvent: false, grams: 1, composition: [{ cas: '78-70-6', pct: 100 }] }], refs, { concentrate: true });
  assert.deepEqual(conc.ingredients, ['PARFUM', 'LINALOOL']);
});

/* --- Concentratieklasse --- */
test('klasse: alleen een spray krijgt EdP/Extrait; proefje is concentraat', () => {
  assert.equal(concentrationFor({ kind: 'spray', pct: 18 }).cls, 'Eau de Parfum');
  assert.equal(concentrationFor({ kind: 'oil', pct: 25 }).cls, null);
  assert.equal(concentrationFor({ kind: 'home', pct: 25 }).cls, null);
  assert.equal(concentrationFor({ kind: 'trial' }).concentrate, true);
  /* Het "Extrait de Parfum 86,9%" van een proefje: een concentraat met verdunningen in DPG. */
  const trial: BatchSnapshot = { trial: true, items: [{ material_id: 'a', name: 'A 10%', inci: null, cas: null, dilution_pct: 10, is_solvent: false, grams: 1, planned_g: 1 }] };
  assert.equal(productOf(trial).cls, null);
  assert.equal(concText(publicFromSnapshot(trial).card, false), 'Concentrate, not for skin');
  const edp: BatchSnapshot = { product: { kind: 'spray', pct: 18, carrier_id: 'c' }, items: [] };
  assert.equal(publicFromSnapshot(edp).card.conc_class, 'Eau de Parfum');
});

/* --- Snapshot is de enige bron --- */
const snap: BatchSnapshot = {
  version: 2,
  notes: 'Zee',
  product: { kind: 'spray', pct: 20, carrier_id: 'c', carrier_inci: 'ALCOHOL DENAT.' },
  refs,
  items: [
    { material_id: 'l', name: 'Linalool', inci: null, cas: '78-70-6', dilution_pct: 100, is_solvent: false, grams: 2, planned_g: 2, note_position: 'heart', allergens: [{ cas: '78-70-6', pct: 100 }] },
    { material_id: 'z', name: 'Nul', inci: null, cas: null, dilution_pct: 100, is_solvent: false, grams: 0, planned_g: 0 },
    { material_id: 'c', name: 'Alcohol', inci: 'ALCOHOL DENAT.', cas: '64-17-5', dilution_pct: 100, is_solvent: true, grams: 0, planned_g: 8, carrier: true },
  ],
};
test('snapshot: kaart zonder grammen, met piramide en klasse', () => {
  const { card, declaration } = publicFromSnapshot(snap, { createdOn: '2026-12-15' });
  assert.deepEqual(card.ingredients, ['ALCOHOL DENAT.', 'PARFUM', 'LINALOOL']);
  assert.equal(card.conc_class, 'Extrait de Parfum');
  assert.deepEqual(card.pyramid.heart, ['Linalool']);
  assert.equal(declaration[0].inci, 'LINALOOL');
  const json = JSON.stringify(card);
  assert.ok(!/planned_g|grams|"pct"/.test(json), 'geen grammen of percentages per grondstof');
  /* Echte gewichten tellen mee, grondstofgegevens niet. */
  const actual = actualByMaterial([{ material_id: 'l', actual_g: 2.1 }, { material_id: 'c', actual_g: 7.9 }]);
  assert.equal(publicFromSnapshot(snap, { actual }).card.ingredients[0], 'ALCOHOL DENAT.');
  const label = labelFromSnapshot({ ...snap, public: card });
  assert.equal(label.conc_class, 'Extrait de Parfum');
  assert.equal(label.version, 2);
});
test('snapshot: handmatige ingrediëntenlijst blijft bij herberekenen', () => {
  const { card } = publicFromSnapshot(snap);
  const kept = mergePublic(card, { ...card, ingredients: ['EIGEN'], edited: true });
  assert.deepEqual(kept.ingredients, ['EIGEN']);
});

/* --- Pre-flight --- */
const eff = (p: Partial<EffectiveIfra>): EffectiveIfra => ({ basis: 'ifra51', limits: null, indicative: false, prohibited: false, specification: false, matchedName: null, matchedCas: null, fcfHint: false, constituents: [], reason: null, ...p });
const line = (p: Partial<PreflightLine>): PreflightLine => ({ materialId: 'm', name: 'M', grams: 1, dilutionPct: 100, isSolvent: false, stock: null, eff: eff({ limits: { '4': 10 } }), composition: [], ...p });
const input = (p: Partial<PreflightInput>): PreflightInput => ({
  lines: [line({})],
  carrier: { materialId: 'c', name: 'Alcohol', stock: null, inci: 'ALCOHOL DENAT.' },
  weighFormula: 2,
  weighCarrier: 8,
  category: '4',
  byCas: {},
  purpose: 'me',
  specConfirmed: [],
  trial: false,
  ...p,
});
test('pre-flight: lege formule blokkeert, 0 g-regels zijn info', () => {
  assert.deepEqual(buildPreflight(input({ lines: [line({ grams: 0 })] })).map((c) => [c.code, c.level]), [['empty', 'block']]);
  const c = buildPreflight(input({ lines: [line({}), line({ materialId: 'z', grams: 0 })] }));
  assert.ok(c.some((x) => x.code === 'zero_lines' && x.level === 'info' && x.n === 1));
});
test('pre-flight: IFRA op het eindproduct, per doel', () => {
  /* 2 g formule in 10 g product: 20% > limiet 10%. */
  const over = input({ lines: [line({ eff: eff({ limits: { '4': 10 } }) })] });
  assert.equal(buildPreflight(over).find((c) => c.code === 'ifra_over')?.level, 'warn');
  assert.equal(buildPreflight({ ...over, purpose: 'sale' }).find((c) => c.code === 'ifra_over')?.level, 'block');
  const prohibited = input({ lines: [line({ eff: eff({ limits: { '4': 0 }, prohibited: true }) })] });
  assert.equal(buildPreflight({ ...prohibited, purpose: 'gift' }).find((c) => c.code === 'ifra_prohibited')?.level, 'block');
  assert.equal(buildPreflight(prohibited).find((c) => c.code === 'ifra_prohibited')?.level, 'warn');
  const unknown = input({ lines: [line({ eff: eff({ basis: 'not_verified' }) })] });
  assert.equal(buildPreflight({ ...unknown, purpose: 'sale' }).find((c) => c.code === 'ifra_unverified')?.level, 'block');
  const spec = input({ lines: [line({ eff: eff({ basis: 'specification', specification: true }) })] });
  assert.equal(blockingChecks(buildPreflight({ ...spec, purpose: 'sale' })).length, 1);
  assert.equal(blockingChecks(buildPreflight({ ...spec, purpose: 'sale', specConfirmed: ['m'] })).length, 0);
  /* Een proefje (concentraat) wordt niet op het eindproduct getoetst. */
  assert.ok(buildPreflight({ ...over, trial: true }).every((c) => c.code !== 'ifra_over'));
  /* Maar verboden blijft verboden, ook in een proefje (geschenk of te koop blokkeert). */
  assert.equal(buildPreflight({ ...prohibited, purpose: 'gift', trial: true }).find((c) => c.code === 'ifra_prohibited')?.level, 'block');
  assert.equal(buildPreflight({ ...unknown, purpose: 'sale', trial: true }).find((c) => c.code === 'ifra_unverified')?.level, 'block');
});
test('pre-flight: voorraad, ook drager met ~5% verlies; niet bijgehouden is nooit blokkerend', () => {
  const c = buildPreflight(input({ purpose: 'sale', lines: [line({ stock: 1 })], carrier: { materialId: 'c', name: 'Alcohol', stock: 8.2, inci: 'ALCOHOL DENAT.' } }));
  assert.ok(c.some((x) => x.code === 'stock' && x.level === 'block' && x.need === 2));
  assert.ok(c.some((x) => x.code === 'carrier_stock' && x.level === 'block'));
  const untracked = buildPreflight(input({ purpose: 'sale', lines: [line({ stock: null, eff: eff({ limits: { '4': 50 } }) })], carrier: { materialId: 'c', name: 'Alcohol', stock: null, inci: 'ALCOHOL DENAT.' } }));
  assert.equal(blockingChecks(untracked).length, 0);
  assert.equal(openChecks(untracked).length, 0);
});
test('pre-flight: samenstelling onbekend en INCI van de drager', () => {
  const c = buildPreflight(input({ lines: [line({ composition: null, eff: eff({ limits: { '4': 50 } }) })], carrier: { materialId: 'c', name: 'Alcohol', stock: null, inci: null } }));
  assert.ok(c.some((x) => x.code === 'composition' && x.fix === 'allergens'));
  assert.ok(c.some((x) => x.code === 'inci' && x.fix === 'inci'));
});
test('pre-flight: cumulatief over meerdere grondstoffen', () => {
  const byCas = { '5392-40-5': { label: 'Citral', limits: { '4': 0.6 } } };
  const lines = [
    line({ materialId: 'a', name: 'Lemongrass', eff: eff({ basis: 'ifra51_annex', indicative: true }), composition: [{ cas: '5392-40-5', pct: 80 }] }),
    line({ materialId: 'b', name: 'Litsea', eff: eff({ basis: 'ifra51_annex', indicative: true }), composition: [{ cas: '5392-40-5', pct: 70 }] }),
  ];
  const c = buildPreflight(input({ lines, byCas, weighFormula: 0.1, weighCarrier: 9.9 }));
  assert.ok(c.some((x) => x.code === 'ifra_cumulative' && x.name === 'Citral'));
});

/* --- Eén primaire knop per fase --- */
test('batch: precies één hoofdactie per fase met de werkwoorden uit DESIGN.md', () => {
  const ctx: PrimaryCtx = { rejected: false, done: 3, total: 8, next: 4, maturationUntil: '2026-12-27', today: '2026-12-15', evalCount: 0, collectionOn: true, hasFormula: true, smellDue: null };
  const kinds = STAGES.map((s) => primaryFor(s, ctx)?.kind ?? null);
  /* Rijpen zonder ruikmoment: geen (uitgeschakelde) hoofdactie meer. */
  assert.deepEqual(kinds, ['weigh', 'bottle', 'mature', null, 'evaluate', 'collection']);
  assert.deepEqual(primaryFor('planned', ctx), { kind: 'weigh', done: 3, total: 8, next: 4 });
  assert.deepEqual(primaryFor('planned', { ...ctx, next: undefined }), { kind: 'weigh', done: 3, total: 8, next: null });
  assert.deepEqual(primaryFor('macerating', { ...ctx, smellDue: 7 }), { kind: 'logSmell', day: 7 });
  assert.equal(primaryFor('macerating', { ...ctx, today: '2026-12-27' })?.kind, 'evaluate');
  assert.equal(primaryFor('macerating', { ...ctx, maturationUntil: null })?.kind, 'evaluate');
  assert.equal(primaryFor('review', { ...ctx, evalCount: 1 })?.kind, 'finish');
  assert.equal(primaryFor('finished', { ...ctx, collectionOn: false }), null);
  assert.equal(primaryFor('planned', { ...ctx, rejected: true })?.kind, 'openEditor');
  /* Een batch zonder regels: naar de editor, of niets zonder formule. */
  assert.equal(primaryFor('planned', { ...ctx, total: 0 })?.kind, 'openEditor');
  assert.equal(primaryFor('planned', { ...ctx, total: 0, hasFormula: false }), null);
});
test('batch: geen extra primaire knoppen in de batchkaarten', () => {
  /* Alleen BatchNow mag een primaire knop hebben. De echte garantie (precies één gerenderde hoofdactie per fase)
     staat in de gedragstest in src/components/batches/__tests__/BatchNow.test.tsx. */
  const count = (file: string) => (readFileSync(file, 'utf8').match(/variant="primary"/g) ?? []).length;
  assert.equal(count('src/components/batches/BatchEvaluations.tsx'), 0);
  assert.equal(count('src/components/batches/BatchReviewCard.tsx'), 0);
  assert.equal(count('src/components/ui/PrintButton.tsx'), 0);
  assert.equal(count('src/components/batches/BatchLabelPanel.tsx'), 0);
  assert.equal(count('src/components/batches/BatchCardPanel.tsx'), 0);
  const stages = readdirSync('src/components/batches/now').filter((file) => file !== 'BatchNow.tsx');
  assert.ok(stages.length >= 7);
  for (const file of stages) assert.equal(count(`src/components/batches/now/${file}`), 0, file);
  assert.ok(count('src/components/batches/now/BatchNow.tsx') >= 1);
});

/* --- Standaardetiket --- */
test('etiket: het standaardontwerp toont geen eigen waarschuwingen', () => {
  const values = { name: 'Vijgenblad accord met een lange naam', conc: 'Eau de Parfum · 18%', ml: '10 ml', batch: 'v2 · SEASA-261215-01', code: 'SEASA-261215-01', date: '15-12-2026' };
  for (const s of LABEL_SIZES) {
    const d = autoDesign(s.w, s.h, values);
    assert.deepEqual(designIssues(d, {}), [], s.id);
  }
});
