import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLabActions, applyLabActions, type SimpleLabState } from '@/lib/ai/labJarvis';
import {
  maxSafeGrams,
  computeEvaporationCurve,
  suggestPairings,
  lookupKnowledge,
  type PairingCandidate,
} from '@/lib/formulas/knowledge';
import { checkIfra } from '@/lib/ifra/check';
import type { Mat } from '@/lib/types/materials';

const makeMat = (partial: Partial<Mat> & { id: string; name: string }): Mat => ({
  dilutionPct: 100,
  isSolvent: false,
  pricePerG: 0.2,
  density: 0.9,
  notePosition: null,
  family: null,
  odorDesc: null,
  strength: 2,
  tenacityHours: null,
  ifra: null,
  noStandard: false,
  allergens: null,
  ...partial,
});

const BERGAMOT = makeMat({
  id: 'm-berg',
  name: 'Bergamot FCF',
  notePosition: 'top',
  family: 'citrus',
  strength: 2,
  tenacityHours: 4,
  ifra: { '4': 0.4 },
});

const HEDIONE = makeMat({
  id: 'm-hed',
  name: 'Hedione',
  notePosition: 'heart',
  family: 'bloemig',
  strength: 2,
  tenacityHours: 48,
  ifra: null,
  noStandard: true,
});

const ISO_E = makeMat({
  id: 'm-iso',
  name: 'Iso E Super',
  notePosition: 'base',
  family: 'houtig',
  strength: 2,
  tenacityHours: 172,
  ifra: { '4': 21.4 },
});

const OAKMOSS_10 = makeMat({
  id: 'm-moss10',
  name: 'Oakmoss 10%',
  dilutionPct: 10,
  notePosition: 'base',
  family: 'houtig',
  strength: 4,
  tenacityHours: 400,
  ifra: { '4': 0.1 },
});

const ETHANOL = makeMat({
  id: 'm-eth',
  name: 'Ethanol 96%',
  isSolvent: true,
  density: 0.81,
});

const BY_ID = new Map<string, Mat>([
  [BERGAMOT.id, BERGAMOT],
  [HEDIONE.id, HEDIONE],
  [ISO_E.id, ISO_E],
  [OAKMOSS_10.id, OAKMOSS_10],
  [ETHANOL.id, ETHANOL],
]);

const VALID_IDS = new Set(BY_ID.keys());
const SOLVENT_IDS = new Set([ETHANOL.id]);

test('sanitizeLabActions filters unknown IDs, bad numbers, invalid enums, and clamps valid actions', () => {
  const actions = sanitizeLabActions(
    [
      { t: 'upsert_line', material_id: 'unknown-id', grams: 1 },
      { t: 'upsert_line', material_id: 'm-berg', grams: -5 },
      { t: 'upsert_line', material_id: 'm-berg', grams: Number.NaN },
      { t: 'upsert_line', material_id: 'm-berg', grams: 999_999 },
      { t: 'upsert_line', material_id: 'm-berg', grams: 1.23456 },
      { t: 'adjust_line', material_id: 'm-hed', factor: 1.2 },
      { t: 'adjust_line', material_id: 'm-hed', factor: 99 },
      { t: 'set_category', category: '999' },
      { t: 'set_category', category: '4' },
      { t: 'replace_line', from_id: 'm-berg', to_id: 'm-berg' },
      { t: 'replace_line', from_id: 'm-berg', to_id: 'm-hed', grams: 0.5 },
      { t: 'fill_solvent', target_g: 20, solvent_id: 'm-berg' }, // non-solvent ignored
      { t: 'fill_solvent', target_g: 20, solvent_id: 'm-eth' },
      {
        t: 'update_material',
        material_id: 'm-iso',
        patch: {
          note_position: 'invalid',
          family: 'nonexistent-family',
          strength: 9,
          tenacity_hours: -10,
        },
      },
      {
        t: 'update_material',
        material_id: 'm-iso',
        patch: {
          note_position: 'base',
          family: 'houtig',
          odor_desc: '  Fluweelzacht cederhout  ',
          strength: 2.4,
          tenacity_hours: 172.34,
        },
      },
    ],
    VALID_IDS,
    SOLVENT_IDS,
  );

  assert.equal(actions.length, 7);
  assert.deepEqual(actions[0], { t: 'upsert_line', material_id: 'm-berg', grams: 1.2346 });
  assert.deepEqual(actions[1], { t: 'adjust_line', material_id: 'm-hed', factor: 1.2 });
  assert.deepEqual(actions[2], { t: 'set_category', category: '4' });
  assert.deepEqual(actions[3], { t: 'replace_line', from_id: 'm-berg', to_id: 'm-hed', grams: 0.5 });
  assert.deepEqual(actions[4], { t: 'fill_solvent', target_g: 20 });
  assert.deepEqual(actions[5], { t: 'fill_solvent', target_g: 20, solvent_id: 'm-eth' });
  assert.deepEqual(actions[6], {
    t: 'update_material',
    material_id: 'm-iso',
    patch: {
      note_position: 'base',
      family: 'houtig',
      odor_desc: 'Fluweelzacht cederhout',
      strength: 2,
      tenacity_hours: 172.3,
    },
  });
});

test('sanitizeLabActions merges duplicate material_ids inside set_formula', () => {
  const actions = sanitizeLabActions(
    [
      {
        t: 'set_formula',
        target_g: 10,
        items: [
          { material_id: 'm-berg', grams: 0.5 },
          { material_id: 'm-berg', grams: 0.25 },
          { material_id: 'fake', grams: 2 },
        ],
      },
    ],
    VALID_IDS,
    SOLVENT_IDS,
  );
  assert.equal(actions.length, 1);
  assert.deepEqual(actions[0], {
    t: 'set_formula',
    target_g: 10,
    items: [{ material_id: 'm-berg', grams: 0.75 }],
  });
});

test('applyLabActions executes set_formula, upsert, adjust, replace, set_concentrate, fill_solvent', () => {
  const empty: SimpleLabState = { lines: [], category: '4', targetGrams: 10 };

  const r1 = applyLabActions(
    empty,
    [
      {
        t: 'set_formula',
        target_g: 10,
        items: [
          { material_id: 'm-hed', grams: 1 },
          { material_id: 'm-iso', grams: 1 },
        ],
      },
      { t: 'upsert_line', material_id: 'm-berg', grams: 0.5 },
      { t: 'adjust_line', material_id: 'm-berg', factor: 2 },
      { t: 'replace_line', from_id: 'm-berg', to_id: 'm-hed', grams: 0.5 },
    ],
    BY_ID,
    ETHANOL.id,
  );

  // Hedione merged 1 + 0.5 = 1.5, Iso E = 1, Bergamot removed
  assert.equal(r1.state.lines.length, 2);
  assert.equal(r1.state.lines.find((l) => l.material_id === 'm-hed')?.grams, 1.5);
  assert.equal(r1.state.lines.find((l) => l.material_id === 'm-iso')?.grams, 1);

  // Set concentrate to 20% in 10g total -> pure aromatics = 2g, ethanol = 8g
  const r2 = applyLabActions(r1.state, [{ t: 'set_concentrate', concentrate_pct: 20, target_g: 10 }], BY_ID, ETHANOL.id);
  const hed = r2.state.lines.find((l) => l.material_id === 'm-hed')?.grams ?? 0;
  const iso = r2.state.lines.find((l) => l.material_id === 'm-iso')?.grams ?? 0;
  const eth = r2.state.lines.find((l) => l.material_id === 'm-eth')?.grams ?? 0;
  assert.equal(Number((hed + iso).toFixed(3)), 2);
  assert.equal(eth, 8);

  // Top up to 20g with solvent
  const r3 = applyLabActions(r2.state, [{ t: 'fill_solvent', target_g: 20 }], BY_ID, ETHANOL.id);
  assert.equal(r3.state.lines.find((l) => l.material_id === 'm-eth')?.grams, 18);
  assert.equal(r3.state.targetGrams, 20);
});

test('sanitizeLabActions normalizes remove_line aliases, id fields, and exact material names via idByName', () => {
  const idByName = new Map<string, string>([
    ['bergamot fcf', BERGAMOT.id],
    ['hedione', HEDIONE.id],
    ['iso e super', ISO_E.id],
  ]);

  const actions = sanitizeLabActions(
    [
      { action: 'delete_line', id: BERGAMOT.id },
      { type: 'remove', material: 'Hedione' },
      { t: 'remove_line', materialId: ISO_E.id },
      { t: 'upsert_line', name: 'Bergamot FCF', grams: 0 },
      { t: 'replace_line', from: 'Hedione', to: 'Iso E Super', grams: 0.4 },
    ],
    VALID_IDS,
    SOLVENT_IDS,
    idByName,
  );

  assert.deepEqual(actions, [
    { t: 'remove_line', material_id: BERGAMOT.id },
    { t: 'remove_line', material_id: HEDIONE.id },
    { t: 'remove_line', material_id: ISO_E.id },
    { t: 'upsert_line', material_id: BERGAMOT.id, grams: 0 },
    { t: 'replace_line', from_id: HEDIONE.id, to_id: ISO_E.id, grams: 0.4 },
  ]);
});

test('applyLabActions removes line on remove_line and 0g upsert_line, and filters 0g rows from set_formula', () => {
  const initial: SimpleLabState = {
    category: '4',
    targetGrams: 10,
    lines: [
      { material_id: BERGAMOT.id, grams: 0.4, flag: null },
      { material_id: HEDIONE.id, grams: 1.2, flag: null },
      { material_id: ISO_E.id, grams: 0.8, flag: null },
    ],
  };

  const r1 = applyLabActions(
    initial,
    [
      { t: 'remove_line', material_id: BERGAMOT.id },
      { t: 'upsert_line', material_id: HEDIONE.id, grams: 0 },
    ],
    BY_ID,
    ETHANOL.id,
  );
  assert.deepEqual(
    r1.state.lines.map((l) => l.material_id),
    [ISO_E.id],
  );

  const r2 = applyLabActions(
    initial,
    [
      {
        t: 'set_formula',
        target_g: 10,
        items: [
          { material_id: BERGAMOT.id, grams: 0 },
          { material_id: ISO_E.id, grams: 1.5 },
        ],
      },
    ],
    BY_ID,
    ETHANOL.id,
  );
  assert.deepEqual(r2.state.lines, [{ material_id: ISO_E.id, grams: 1.5, flag: null }]);
});


test('applyLabActions clamp_ifra safely caps both neat and 10% diluted materials', () => {
  const initial: SimpleLabState = {
    category: '4',
    targetGrams: 10,
    lines: [
      { material_id: 'm-berg', grams: 0.5, flag: null }, // limit 0.4% of 10g = 0.04g
      { material_id: 'm-moss10', grams: 0.5, flag: null }, // 10% dilution, limit 0.1% pure = 0.1g bottle
      { material_id: 'm-eth', grams: 9.0, flag: null },
    ],
  };

  const { state, clampedNames } = applyLabActions(initial, [{ t: 'clamp_ifra' }], BY_ID, ETHANOL.id, 3);
  assert.deepEqual(clampedNames, ['Bergamot FCF', 'Oakmoss 10%']);

  const bergG = state.lines.find((l) => l.material_id === 'm-berg')!.grams;
  const mossG = state.lines.find((l) => l.material_id === 'm-moss10')!.grams;
  assert.equal(bergG, 0.04);
  assert.equal(mossG, 0.1);

  // After topping back up to 10g, checkIfra must report ok (not over)
  const topped = applyLabActions(state, [{ t: 'fill_solvent', target_g: 10 }], BY_ID, ETHANOL.id, 3).state;
  const total = topped.lines.reduce((s, l) => s + l.grams, 0);
  const bergPct = (bergG / total) * 100;
  const mossPurePct = (((mossG * OAKMOSS_10.dilutionPct) / 100) / total) * 100;
  assert.ok(bergPct <= 0.4 + 1e-9);
  assert.ok(mossPurePct <= 0.1 + 1e-9);
  const ifraRes = checkIfra(
    topped.lines.map((l, i) => {
      const m = BY_ID.get(l.material_id)!;
      return {
        id: String(i),
        name: m.name,
        grams: l.grams,
        dilutionPct: m.dilutionPct,
        isSolvent: m.isSolvent,
        limits: m.ifra,
        noStandard: m.noStandard,
      };
    }),
    '4',
  );
  assert.notEqual(ifraRes.worst, 'over');
});

test('maxSafeGrams floors safely for fixed target, freeform sum, and dilutions', () => {
  // Repeating decimal: 10g * 0.3333% / 100% = 0.03333 -> must floor to 0.033 (never 0.034)
  const oddMat = makeMat({ id: 'm-odd', name: 'Odd', ifra: { '4': 0.3339 } });
  const fixed = maxSafeGrams(oddMat, '4', 9.9, 10, 3);
  assert.deepEqual(fixed, { limitPct: 0.3339, maxGrams: 0.033 });
  assert.ok((fixed!.maxGrams / 10) * 100 <= 0.3339);

  // 10% dilution in 10g fixed target with 0.1% limit -> 0.1g bottle max
  const diluted = maxSafeGrams(OAKMOSS_10, '4', 9.5, 10, 3);
  assert.deepEqual(diluted, { limitPct: 0.1, maxGrams: 0.1 });

  // Freeform sum: other = 9g, neat limit = 10% -> g <= (10 * 9) / (100 - 10) = 1.0g
  const tenPctMat = makeMat({ id: 'm-10', name: 'Ten', ifra: { '4': 10 } });
  const free = maxSafeGrams(tenPctMat, '4', 9, null, 3);
  assert.deepEqual(free, { limitPct: 10, maxGrams: 1 });
  assert.ok((free!.maxGrams / (9 + free!.maxGrams)) * 100 <= 10);

  // Solvent returns null
  assert.equal(maxSafeGrams(ETHANOL, '4', 5, 10, 3), null);
});

test('computeEvaporationCurve generates 12h decay curves and 3 phase milestones', () => {
  const empty = computeEvaporationCurve([], true);
  assert.equal(empty.hasData, false);

  const res = computeEvaporationCurve(
    [
      { key: '1', material: BERGAMOT, grams: 1, flag: null },
      { key: '2', material: HEDIONE, grams: 1, flag: null },
      { key: '3', material: ISO_E, grams: 1, flag: null },
      { key: '4', material: ETHANOL, grams: 7, flag: null },
    ],
    true,
  );

  assert.equal(res.hasData, true);
  assert.equal(res.points.length, 9);
  assert.equal(res.points[0].label, '0m');
  assert.equal(res.points[res.points.length - 1].label, '12u');
  // Top decays faster than base between 0m and 8h
  const p0 = res.points[0];
  const p8 = res.points.find((p) => p.hours === 8)!;
  assert.ok(p8.top < p0.top * 0.2);
  assert.ok(p8.base > p8.top);
  // Milestones: opening, heart, drydown
  assert.deepEqual(
    res.milestones.map((m) => m.phase),
    ['opening', 'heart', 'drydown'],
  );
  assert.equal(res.milestones[0].leaders[0].name, 'Bergamot FCF');
  assert.equal(res.milestones[2].leaders[0].name, 'Iso E Super');
});

test('suggestPairings prefers classic CAS partners and missing tiers from user cabinet', () => {
  assert.ok(lookupKnowledge('54464-57-2')?.role === 'backbone');
  assert.ok(lookupKnowledge(null, 'Bergamot FCF')?.cas === '8007-75-8');

  const cabinet: PairingCandidate[] = [
    { id: 'b', name: 'Bergamot', position: 'top', family: 'citrus', cas: '8007-75-8', isSolvent: false, stock: 50, dilutionPct: 100, odorDesc: 'Fris citrus' },
    { id: 'i', name: 'Iso E Super', position: 'base', family: 'houtig', cas: '54464-57-2', isSolvent: false, stock: 100, dilutionPct: 100, odorDesc: 'Cederhout' },
    { id: 'h', name: 'Hedione', position: 'heart', family: 'bloemig', cas: '24851-98-7', isSolvent: false, stock: 80, dilutionPct: 100, odorDesc: 'Jasmijn' },
    { id: 'x', name: 'Random Unrelated', position: 'top', family: 'leer', cas: '000-00-0', isSolvent: false, stock: 0, dilutionPct: 100, odorDesc: null },
    { id: 'e', name: 'Ethanol', position: null, family: null, cas: '64-17-5', isSolvent: true, stock: 500, dilutionPct: 100, odorDesc: null },
  ];

  // Active: Bergamot (top) + Iso E Super (base) -> missing heart, Hedione pairs with BOTH Bergamot & Iso E
  const suggestions = suggestPairings(new Set(['b', 'i']), cabinet, true, 5);
  assert.ok(suggestions.length >= 1);
  assert.equal(suggestions[0].id, 'h');
  assert.ok(!suggestions.some((s) => s.id === 'e'));
  assert.ok(!suggestions.some((s) => s.id === 'b' || s.id === 'i'));
});
