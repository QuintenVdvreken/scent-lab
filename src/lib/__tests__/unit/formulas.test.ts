import { describe, expect, test } from 'vitest';
import { parseSavedAccords } from '@/lib/formulas/accords';
import { allergenDeclaration } from '@/lib/formulas/allergens';
import { analyse, estimateSkinLongevity, resolveMaterials } from '@/lib/formulas/atelier';
import { diffItems, scaleFormula, totals } from '@/lib/formulas/calc';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import { parseBoardQuestions, whyKey, boardLines, hasOwnWords, drawSpark, SPARKS } from '@/lib/formulas/ideaBoard';
import { nextIdeaStep, openingVersion } from '@/lib/formulas/ideaProgress';
import { profileFromDb, listFrom } from '@/lib/formulas/profile';
import { pickCarrier, carrierGrams, productGrams, splitFormula, maxSafeInConcentrate } from '@/lib/formulas/product';
import { lowStock, stockOverview } from '@/lib/formulas/stock';
import { lookupKnowledge, roleLabel, fallbackTypicalPct, maxSafeGrams, computeEvaporationCurve, suggestPairings, type PairingCandidate } from '@/lib/formulas/knowledge';
import type { Mat } from '@/lib/types/materials';

const U1 = '11111111-1111-4111-8111-111111111111';

test('saved accords are read defensively', () => {
  expect(parseSavedAccords(null)).toEqual([]);
  expect(parseSavedAccords({ accords: 'x' })).toEqual([]);
  const out = parseSavedAccords({ accords: [
    null, 'x',
    { id: ' a ', name: ' Rose ', items: [null, 'y', { material_id: U1, grams: '2' }, { material_id: 'bad', grams: 1 }, { material_id: U1, grams: 0 }, { material_id: U1, grams: 200000 }, { material_id: 5, grams: 1 }], created_at: '2026-01-01' },
    { id: 'b', name: 'B', items: [{ material_id: U1, grams: 'x' }] },
    { id: '', name: 'C', items: [] },
    { id: 3, name: 4, items: [] },
    { id: 'd', name: '  ', items: [] },
    { id: 'e', name: 'E', items: 'x' },
    { id: 'f', name: 'F', items: [{ material_id: U1, grams: 1 }] },
  ] });
  expect(out).toEqual([
    { id: 'a', name: 'Rose', items: [{ material_id: U1, grams: 2 }], created_at: '2026-01-01' },
    { id: 'f', name: 'F', items: [{ material_id: U1, grams: 1 }], created_at: new Date(0).toISOString() },
  ]);
});

test('allergen declaration: rinse-off, zero totals and sorting', () => {
  const refs = [
    { cas: '1', inci: 'A', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 },
    { cas: '2', inci: 'B', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 },
    { cas: '3', inci: 'C', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 },
  ];
  const lines = [
    { id: 'x', grams: 10, dilutionPct: 100, name: 'X', composition: [{ cas: '1', pct: 1 }, { cas: '2', pct: 5 }] },
    { id: 's', grams: 90, dilutionPct: 100, isSolvent: true, name: 'S', composition: null },
    { id: 'm', grams: 1, dilutionPct: 100, name: 'M', composition: null },
  ];
  const r = allergenDeclaration(lines, refs, 'rinse-off');
  expect(r.declared.map((d) => d.inci)).toEqual(['B', 'A']);
  expect(r.declared[0].threshold).toBe(0.01);
  expect(r.missing).toEqual(['M']);
  expect(allergenDeclaration([{ id: 'x', grams: 0, dilutionPct: 100, name: 'X', composition: [] }], refs).declared).toEqual([]);
});

const mat = (over: Partial<Mat> = {}): Mat => ({ id: 'm', name: 'M', dilutionPct: 100, isSolvent: false, pricePerG: 1, density: null, notePosition: 'top', strength: 2, tenacityHours: 2, ifra: null, noStandard: false, allergens: null, ...over });

describe('atelier analyse', () => {
  test('longevity estimate edge cases', () => {
    expect(estimateSkinLongevity(0, 10)).toBe(0);
    expect(estimateSkinLongevity(10, 0)).toBeGreaterThan(0);
  });
  test('pyramid, influence, unplaced, missing data and cost', () => {
    const lines = [
      { key: 'a', material: mat({ name: 'A', notePosition: 'top', strength: 4 }), grams: 5 },
      { key: 'b', material: mat({ name: 'B', notePosition: 'top', strength: 1, tenacityHours: null }), grams: 3 },
      { key: 'c', material: mat({ name: 'C', notePosition: null, strength: null, pricePerG: null, allergens: [{ cas: '1', name: 'L', pct: 2 }] }), grams: 2 },
      { key: 's', material: mat({ name: 'Eth', isSolvent: true, pricePerG: null }), grams: 10 },
      { key: 'z', material: mat({ name: 'Zero' }), grams: 0 },
    ];
    const r = analyse(lines, '4', []);
    expect(r.pyramid.top.map((p) => p.name)).toEqual(['A', 'B']);
    expect(r.unplaced).toEqual(['C']);
    expect(r.missingStrength).toEqual(['C']);
    expect(r.influence[0].name).toBe('A');
    expect(r.projection).not.toBeNull();
    expect(r.cost.missingPrice).toEqual(['C']);
    expect(r.cost.perMl).toBeGreaterThan(0);
    const empty = analyse([{ key: 's', material: mat({ isSolvent: true }), grams: 0 }], '4', []);
    expect(empty.projection).toBeNull();
    expect(empty.longevityHours).toBeNull();
    expect(empty.cost.perMl).toBeNull();
    const nostr = analyse([{ key: 'c', material: mat({ strength: null, tenacityHours: null }), grams: 1 }], '4', []);
    expect(nostr.influence).toEqual([]);
  });
  test('zero-strength influence sum', () => {
    const r = analyse([{ key: 'a', material: mat({ dilutionPct: 0 }), grams: 1 }], '4', []);
    expect(r.influence[0].share).toBe(0);
  });
  test('resolveMaterials inherits from parents', () => {
    const base = { inci: null, cas: null, supplier_name: null, solvent: null, is_solvent: false, price: null, pack_g: null, density: null, odor_desc: null, family: null, note_position: null, tenacity_hours: null, strength: null, ifra: null, allergens: null, parent_id: null, dilution_pct: 100 };
    const rows = [
      { ...base, id: 'p', name: 'P', price: 10, pack_g: 10, density: 0.9, family: 'woody', odor_desc: 'dry', note_position: 'base' as const, strength: 3, tenacity_hours: 100, ifra: { '4': 1 }, allergens: [{ cas: '1', name: 'x', pct: 1 }] },
      { ...base, id: 'c', name: 'C', parent_id: 'p', dilution_pct: 10 },
      { ...base, id: 'n', name: 'N', ifra_amendment: 'none' },
      { ...base, id: 'e', name: 'E', eff_ifra: { limits: { '4': 2 }, basis: 'no_standard' } as any },
      { ...base, id: 'o', name: 'O', parent_id: 'missing', price: 5, pack_g: 0 },
    ];
    const [p, c, n, e, o] = resolveMaterials(rows as any);
    expect(p.pricePerG).toBe(1);
    expect(c).toMatchObject({ pricePerG: 0.1, density: 0.9, family: 'woody', odorDesc: 'dry', notePosition: 'base', strength: 3, tenacityHours: 100, ifra: { '4': 1 } });
    expect(n).toMatchObject({ noStandard: true, ifra: null });
    expect(e).toMatchObject({ noStandard: true, ifra: { '4': 2 } });
    expect(o.pricePerG).toBeNull();
  });
});

describe('calc', () => {
  test('totals and diff with empty sides', () => {
    expect(totals([]).perLine).toEqual([]);
    expect(totals([{ id: 'a', grams: 0, dilutionPct: 100 }]).perLine[0].purePct).toBe(0);
    const d = diffItems([{ id: 'a', grams: 1 }], []);
    expect(d.rows[0]).toMatchObject({ pctA: 100, pctB: 0 });
  });
  test('scale errors', () => {
    expect(() => scaleFormula([{ id: 'a', grams: 1, dilutionPct: 100 }], { factor: 0 })).toThrow('schaalfactor');
    expect(() => scaleFormula([{ id: 'a', grams: 1, dilutionPct: 100 }, { id: 's', grams: 1, dilutionPct: 100, isSolvent: true }], { concentratePct: 150 })).toThrow('hoger dan 100');
  });
});

describe('constituents', () => {
  test('merge', () => {
    expect(mergeComposition(null, [])).toBeNull();
    expect(mergeComposition([{ cas: ' ', pct: 1 }, { cas: '1', pct: 0 }], [{ cas: '', pct: 1 }])).toBeNull();
    expect(mergeComposition([{ cas: '1', pct: 2 }], null)).toEqual([{ cas: '1', pct: 2, name: undefined }]);
  });
  test('cumulative with groups, zero limits and zero lines', () => {
    const lines = [
      { id: 'a', grams: 10, dilutionPct: 100, name: 'A', composition: [{ cas: '1', pct: 10 }, { cas: '2', pct: 10 }, { cas: '9', pct: 1 }, { cas: '0', pct: 0 }] },
      { id: 'b', grams: 0, dilutionPct: 100, name: 'B', composition: [{ cas: '1', pct: 10 }] },
      { id: 'c', grams: 10, dilutionPct: 100, name: 'C', composition: [{ cas: '1', pct: 5 }, { cas: '3', pct: 1 }, { cas: '4', pct: 1 }, { cas: '5', pct: 1 }] },
    ];
    const byCas = {
      '1': { label: 'G', limits: { '4': 20 } },
      '2': { label: 'G', limits: { '4': 20 } },
      '3': { label: 'Z', limits: { '4': 0 } },
      '4': { label: 'W', limits: { '4': 0.52 } },
      '5': { label: 'H', limits: { '4': 0.5 } },
      '9': { label: 'X', limits: { '5A': 1 } },
    };
    const r = cumulativeIfra(lines, byCas, '4');
    expect(r.unchecked).toBe(1);
    expect(r.rows.find((x) => x.cas === '3')!.status).toBe('over');
    expect(r.rows.find((x) => x.cas === '4')!.status).toBe('warn');
    expect(r.rows.find((x) => x.cas === '1')!.from.map((f) => f.name)).toEqual(['A', 'C']);
    expect(r.groups.map((g) => g.label)).toEqual(['G']);
    expect(r.worst).toBe('over');
    const zero = cumulativeIfra([{ id: 'a', grams: 1, dilutionPct: 100, name: 'A', composition: [{ cas: '3', pct: 0.0000001 }] }], { '3': { label: 'Z', limits: { '4': 0 } } }, '4');
    expect(zero.rows[0].status).toBe('over');
    const two = cumulativeIfra([{ id: 'a', grams: 1, dilutionPct: 100, name: 'A', composition: [{ cas: '1', pct: 1 }, { cas: '2', pct: 1 }, { cas: '3', pct: 1 }, { cas: '4', pct: 1 }] }],
      { '1': { label: 'G', limits: { '4': 0 } }, '2': { label: 'G', limits: { '4': 0 } }, '3': { label: 'K', limits: { '4': 5 } }, '4': { label: 'K', limits: { '4': 5 } } }, '4');
    expect(two.groups).toHaveLength(2);
    const three = cumulativeIfra([{ id: 'a', grams: 1, dilutionPct: 100, name: 'A', composition: ['1', '2', '3', '4', '5', '6'].map((cas) => ({ cas, pct: 1 })) }],
      { '1': { label: 'K', limits: { '4': 5 } }, '2': { label: 'K', limits: { '4': 5 } }, '3': { label: 'G', limits: { '4': 0 } }, '4': { label: 'G', limits: { '4': 0 } }, '5': { label: 'H', limits: { '4': 0 } }, '6': { label: 'H', limits: { '4': 0 } } }, '4');
    expect(three.groups.at(-1)!.label).toBe('K');
  });
});

describe('idea board', () => {
  test('question prefs', () => {
    const r = parseBoardQuestions({ questions: { hidden: ['goal', 'x', 'goal'], custom: [null, { id: 1, question: 'Q' }, { id: 'a', question: 2 }, { id: 'b', question: 'Why?', label: '' }, { id: 'b', question: 'dup' }, { id: 'c', question: 'Q2', label: 'L' }] } });
    expect(r.hidden).toEqual(['goal']);
    expect(r.custom).toEqual([{ id: 'b', question: 'Why?', label: 'Why?' }, { id: 'c', question: 'Q2', label: 'L' }]);
    expect(parseBoardQuestions({ questions: { custom: 'x' } })).toEqual({ hidden: [], custom: [] });
    expect(whyKey('  Rose ')).toBe('rose');
  });
  test('urls', async () => {
    const { cleanUrl, isMusicUrl } = await import('@/lib/formulas/ideaBoard');
    expect(cleanUrl('https://exa mple.com')).toBeNull();
    expect(isMusicUrl('not a url')).toBe(false);
  });
  test.each([true, false])('board lines (nl=%s)', (nl) => {
    const lines = boardLines({
      answers: { goal: ' calm ', moment: '' },
      why: { rose: 'romance', iris: ' ' },
      notes: [
        { id: '1', text: 'warm', x: 0, y: 0, color: 'sun', kind: 'swatch', hex: '#ff0000' },
        { id: '2', text: '', x: 0, y: 0, color: 'sun', kind: 'swatch', hex: '#00ff00' },
        { id: '3', text: ' ', x: 0, y: 0, color: 'sun' },
        { id: '4', text: 'sea', x: 0, y: 0, color: 'sun', ask: 'Where?' },
        { id: '5', text: 'plain', x: 0, y: 0, color: 'sun', ask: ' ' },
      ],
    }, nl);
    expect(lines).toEqual([
      `${nl ? 'Doel' : 'Purpose'}: calm`,
      `rose ${nl ? 'voor' : 'for'} romance`,
      `${nl ? 'Kleur' : 'Colour'} #ff0000: warm`,
      `${nl ? 'Kleur' : 'Colour'} #00ff00`,
      'Where? sea',
      'plain',
    ]);
    expect(boardLines({} as any, nl)).toEqual([]);
  });
  test('own words', () => {
    expect(hasOwnWords({ notes: [] }, 'brief')).toBe(true);
    expect(hasOwnWords({ notes: [], why: { a: 'x' } })).toBe(true);
    expect(hasOwnWords({ notes: [], why: { a: ' ' } })).toBe(false);
    expect(hasOwnWords({} as any)).toBe(false);
  });
  test('sparks', () => {
    const all = SPARKS.map((s, i) => ({ id: String(i), text: '', x: 0, y: 0, color: 'sun' as const, src: 'spark' as const, ask: s.en }));
    expect(SPARKS.map((s) => s.en)).toContain(drawSpark({ notes: all }, false, () => 0));
    expect(drawSpark({} as any, true, () => 0)).toBe(SPARKS[0].nl);
  });
});

test('idea progress', () => {
  expect(nextIdeaStep({ hasIdea: true, notes: 3, lines: 2, batchStatuses: ['released'], evaluations: 1, status: 'draft' })).toBe('done');
  const versions = [{ id: 'v1', version: 1 }, { id: 'v2', version: 2 }, { id: 'v3', version: 3 }];
  const batches = [
    { versionId: 'v1', status: 'weighed', createdAt: '2026-01-01' },
    { versionId: 'v2', status: 'released', createdAt: '2026-02-01' },
    { versionId: 'gone', status: 'released', createdAt: '2026-03-01' },
    { versionId: 'v1', status: 'bottled', createdAt: '2025-12-01' },
  ];
  expect(openingVersion(versions, 'approved', batches).id).toBe('v2');
});

test('profile helpers', () => {
  expect(profileFromDb({})).toEqual([0, 0, 0, 0, 0, 0]);
  expect(profileFromDb({ accords: ['citrus'], key_notes: ['vanilla'], pyramid: { top: ['lemon'] } })[0]).toBeGreaterThan(0);
  expect(listFrom(' a, ,b ')).toEqual(['a', 'b']);
});

describe('product', () => {
  test('carrier helpers', () => {
    expect(pickCarrier('oil', [{ id: 'e', name: 'Ethanol' }])).toBeNull();
    expect(carrierGrams(10, 0)).toBe(0);
    expect(productGrams(10, 0)).toBe(0);
    expect(productGrams(10, 20)).toBe(50);
  });
  test('split picks the biggest alcohol line', () => {
    const mats = new Map([
      ['e1', { id: 'e1', name: 'Ethanol', isSolvent: true }],
      ['e2', { id: 'e2', name: 'Perfumer alcohol', isSolvent: true }],
      ['a', { id: 'a', name: 'Amb', isSolvent: false }],
    ]);
    const r = splitFormula([{ material_id: 'a', grams: 2 }, { material_id: 'e1', grams: 3 }, { material_id: 'e2', grams: 8 }, { material_id: 'x', grams: 1 }], mats, { pct: null, kind: null, carrier: null }, 18);
    expect(r.converted).toEqual({ name: 'Perfumer alcohol', grams: 8 });
    const z = splitFormula([{ material_id: 'e1', grams: 3 }], mats, { pct: null, kind: null, carrier: null }, 18);
    expect(z.product.pct).toBe(18);
  });
  test('max safe in concentrate', () => {
    expect(maxSafeInConcentrate({ isSolvent: false, dilutionPct: 100, ifra: null }, '4', 10, 20)).toBeNull();
    expect(maxSafeInConcentrate({ isSolvent: false, dilutionPct: 100, ifra: { '4': 1 } }, '4', 10, 0)).toBeNull();
    expect(maxSafeInConcentrate({ isSolvent: false, dilutionPct: 100, ifra: { '4': Infinity } }, '4', 10, 20)).toBeNull();
    expect(maxSafeInConcentrate({ isSolvent: true, dilutionPct: 100, ifra: { '4': 1 } }, '4', 10, 20)).toBeNull();
  });
});

test('stock sorting ties', () => {
  const lines = [{ id: 'b', name: 'B', pricePerG: null }, { id: 'a', name: 'A', pricePerG: null }];
  expect(lowStock(lines, { a: 0, b: 0 }, []).map((r) => r.id)).toEqual(['a', 'b']);
  expect(stockOverview(lines, { a: 0, b: 0 }, []).shopping.map((r) => r.id)).toEqual(['a', 'b']);
});

describe('knowledge', () => {
  test('lookup, labels and fallbacks', () => {
    expect(lookupKnowledge(null, null)).toBeNull();
    expect(lookupKnowledge('', 'Mystery')).toBeNull();
    expect(lookupKnowledge(null, 'Iso E Super')?.cas).toBe('54464-57-2');
    expect(roleLabel('backbone', true)).toBe('ruggengraat');
    expect(roleLabel('trace', false)).toBe('trace');
    expect([1, 2, 3, 4, 5].map((s) => fallbackTypicalPct(s))).toEqual([[2, 25], [1, 15], [0.2, 5], [0.02, 1], null]);
  });
  test('max safe grams', () => {
    expect(maxSafeGrams({ isSolvent: false, dilutionPct: 100, ifra: { '4': NaN } }, '4', 1, null)).toBeNull();
    expect(maxSafeGrams({ isSolvent: false, dilutionPct: 100, ifra: { '4': 0 } }, '4', 1, null)).toEqual({ limitPct: 0, maxGrams: 0 });
    expect(maxSafeGrams({ isSolvent: false, dilutionPct: 0, ifra: { '4': 1 } }, '4', 0, null)).toEqual({ limitPct: 1, maxGrams: 0 });
  });
  test.each([true, false])('evaporation curve (nl=%s)', (nl) => {
    expect(computeEvaporationCurve([], nl).hasData).toBe(false);
    const lines = [
      { key: 'a', material: mat({ notePosition: 'top', tenacityHours: null }), grams: 1 },
      { key: 'b', material: mat({ notePosition: 'heart', tenacityHours: null, strength: 9 }), grams: 1 },
      { key: 'c', material: mat({ notePosition: 'base', tenacityHours: null, strength: null }), grams: 1 },
      { key: 'd', material: mat({ notePosition: null, tenacityHours: null }), grams: 1 },
      { key: 'e', material: mat({ dilutionPct: 0 }), grams: 1 },
    ];
    const r = computeEvaporationCurve(lines, nl);
    expect(r.points.at(-1)!.label).toBe(nl ? '12u' : '12h');
    expect(r.milestones[0].leaders.length).toBe(3);
    const zero = computeEvaporationCurve([{ key: 'e', material: mat({ dilutionPct: 0 }), grams: 1 }], nl);
    expect(zero.milestones[0].leaders).toEqual([]);
  });
  test.each([true, false])('pairings (nl=%s)', (nl) => {
    const c = (over: Partial<PairingCandidate>): PairingCandidate => ({ id: 'x', name: 'X', position: null, family: null, cas: null, isSolvent: false, stock: null, dilutionPct: 100, odorDesc: null, ...over });
    expect(suggestPairings(new Set(), [], nl)).toEqual([]);
    const all = [
      c({ id: 'iso', name: 'Iso E Super', cas: '54464-57-2', position: 'heart', family: 'woody' }),
      c({ id: 'vert', name: 'Vertofix', cas: ' 32388-55-9', position: 'heart', family: 'woody' }),
      c({ id: 'other', name: 'Other', cas: '24851-98-7', position: 'top' }),
      c({ id: 'cash', name: 'Cashmeran', cas: '33704-61-9', position: 'heart' }),
      c({ id: 'base', name: 'Basey', position: 'base', stock: 5 }),
      c({ id: 'basey2', name: 'Abasey', position: 'base', stock: 5 }),
      c({ id: 'fam', name: 'Citrusy', family: 'citrus', stock: 5 }),
      c({ id: 'low', name: 'Low' }),
      c({ id: 'solv', name: 'DPG', isSolvent: true }),
    ];
    const r = suggestPairings(new Set(['iso', 'solv']), all, nl, 10);
    const by = (id: string) => r.find((s) => s.id === id)!;
    expect(by('vert').reason).toMatch(nl ? /^Past bij Iso E Super$/ : /^Pairs with Iso E Super$/);
    expect(by('other').reason).toContain(nl ? 'vult top' : 'adds top');
    expect(by('base').reason).toBe(nl ? 'Vult ontbrekende basisnoot' : 'Fills missing base note');
    expect(r.findIndex((s) => s.id === 'basey2')).toBeLessThan(r.findIndex((s) => s.id === 'base'));
    expect(by('fam').reason).toBe(nl ? 'Harmonieuze geurfamilie' : 'Harmonizing scent family');
    expect(r.some((s) => s.id === 'low')).toBe(false);
    const heart = suggestPairings(new Set(['other']), [c({ id: 'other', name: 'Other', cas: '24851-98-7', position: 'top' }), c({ id: 'h', name: 'H', position: 'heart' })], nl);
    expect(heart[0].reason).toContain(nl ? 'hart' : 'heart');
    const reverse = suggestPairings(new Set(['v']), [c({ id: 'v', name: 'Active', cas: '8014-09-3', position: 'base' }), c({ id: 'cv', name: 'Cand', cas: '32388-55-9' })], nl);
    expect(reverse[0].reason).toContain('Active');
    const plain = suggestPairings(new Set(['p']), [c({ id: 'p', name: 'Plain' }), c({ id: 't', name: 'T', position: 'top' })], nl);
    expect(plain[0].id).toBe('t');
  });
});
