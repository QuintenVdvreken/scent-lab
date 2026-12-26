/**
 * The IFRA lookup against a small synthetic dataset, so every matching rule can be exercised on purpose.
 * The real dataset is covered by src/lib/ifra/__tests__.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

const fsm = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock('node:fs/promises', () => ({ readFile: fsm.readFile, default: { readFile: fsm.readFile } }));

const h = vi.hoisted(() => {
  const cas = (head: string) => {
    const digits = head.replace('-', '').split('').reverse();
    return `${head}-${digits.reduce((s, d, i) => s + (i + 1) * Number(d), 0) % 10}`;
  };
  return { C: { cou: cas('91-64'), lim: cas('5989-27'), pro: cas('120-00'), lemon: cas('8008-56'), clove: cas('8000-34'), aur: '89-43-0', rose: cas('8007-01'), lone: cas('8028-48'), plain: cas('100-51'), dup: cas('150-11'), syn: cas('200-11') } as Record<string, string> };
});
const C = h.C;

vi.mock('@/lib/ifra/data.json', () => {
  const src = (over: any) => ({ id: over.name, kind: 'natural', botanicalName: null, iso9235: null, extractForm: 'oil', amendment: '51', principalCas: over.cas?.[0] ?? null, cas: [], aliases: [], constituents: [], derivedLimits: {}, limitingCat4: null, ...over });
  const std = (over: any) => ({ key: '', amendment: '51', type: 'RESTRICTION', cas: [], synonyms: [], limits: {}, unsure: [], ...over });
  const c = h.C;
  return {
    default: {
      meta: { amendment: '51', sources: [], counts: {} },
      standards: [
        std({ name: 'Coumarin', cas: [c.cou], synonyms: ['Tonka camphor', 'abc'], limits: { '4': 1.5, '5A': 0.5 } }),
        std({ name: 'Coumarin dup', cas: [c.cou], limits: { '4': 9 } }),
        std({ name: 'Limonene', cas: [c.lim], type: 'SPECIFICATION', amendment: '', limits: {} }),
        std({ name: 'Spec without cas', type: 'SPECIFICATION', limits: {} }),
        std({ name: 'Prohibited thing', cas: [c.pro], type: 'PROHIBITION', amendment: '', limits: { '4': 0 } }),
        std({ name: 'Synonym only', cas: [c.syn], synonyms: ['Alt syn'], limits: { '4': 2 } }),
      ],
      contributions: [
        src({ name: 'Lemon oil expressed', cas: [c.lemon], aliases: ['citron'], botanicalName: 'Citrus limon', constituents: [{ cas: c.cou, name: 'Coumarin', pct: 1 }, { cas: '5-5-5', name: 'Other', pct: 2 }], derivedLimits: { '4': 2, '5A': 0.1, '6': 1 } }),
        src({ name: 'Lemon oil distilled', cas: [c.lemon], derivedLimits: { '4': 3 } }),
        src({ name: 'Lemon terpenes', cas: [c.lemon], extractForm: 'terpenes', derivedLimits: { '4': 4 } }),
        src({ name: 'Lemon sweet bitter african oil', cas: [c.lemon, ' '], extractForm: 'absolute' }),
        src({ name: 'Clove bud oil', cas: [c.clove], derivedLimits: { '4': 0.5 } }),
        src({ name: 'Clove leaf oil', cas: [c.clove] }),
        src({ name: 'Clove stem oil', cas: [c.clove] }),
        src({ name: 'Clove bark root', cas: [c.clove], extractForm: 'resinoid' }),
        src({ name: 'Aurantiol', kind: 'schiff', cas: [c.aur], extractForm: 'schiff', derivedLimits: { '4': 3 } }),
        src({ name: 'Rose absolute', cas: [c.rose], extractForm: 'absolute', aliases: ['rozen', 'ro'] }),
        src({ name: 'Lonely terpenes', cas: [c.lone], extractForm: 'terpenes' }),
        src({ name: 'Geranium', cas: [], extractForm: 'oil', aliases: ['geranium alias'], principalCas: null, derivedLimits: { '4': 5 } }),
        src({ name: 'Geranium bourbon africa long name', cas: [], extractForm: 'oil', aliases: ['geranium alias'] }),
        src({ name: 'Weird form', cas: [c.dup], extractForm: 'unknownform' }),
        src({ name: 'Weird two', cas: [c.dup], extractForm: 'extract' }),
      ],
    },
  };
});

import { ifraStandardType, getIfraDataset, getIfraIndexSync, getIfraIndex, loadIfraOverviewBytes, findIfraContribution, resolveUnifiedIfra, mergeAnnexEuAllergens, buildFormulaIfraMaps, searchIfra } from '@/lib/ifra';

afterEach(() => { vi.unstubAllGlobals(); });

describe('index and types', () => {
  test('standard type and index', async () => {
    expect(ifraStandardType(null)).toBeNull();
    expect(ifraStandardType(' ')).toBeNull();
    expect(ifraStandardType(C.cou)).toBe('RESTRICTION');
    expect(ifraStandardType('0-00-0')).toBeNull();
    expect(getIfraDataset().standards.length).toBe(6);
    expect(await getIfraIndex()).toBe(getIfraIndexSync());
    expect(getIfraIndexSync().sourcesByName.get('citron')?.length).toBe(1);
  });
});

describe('findIfraContribution', () => {
  const find = (name: string | null, c: string | null = null, materialType: string | null = null) => findIfraContribution({ name, cas: c, materialType })?.name ?? null;
  test('by CAS and extract form', () => {
    expect(find('Lemon oil cold pressed', C.lemon)).toBe('Lemon oil expressed');
    expect(find('Lemon oil distilled', C.lemon)).toBe('Lemon oil distilled');
    expect(find('Lemon terpenes', C.lemon)).toBe('Lemon terpenes');
    expect(find('Lemon absolute', C.lemon)).toBe('Lemon sweet bitter african oil');
    expect(find('Lemon resin', C.lemon)).toBe('Lemon sweet bitter african oil');
    expect(find('Lemon zoet bitter egypt', C.lemon, 'concrete')).toBe('Lemon sweet bitter african oil');
    expect(find('Lemon', C.lemon)).toBe('Lemon oil expressed');
    expect(find(null, C.lemon, 'co2')).toBeTruthy();
    expect(find('Lemon tinctuur', C.lemon)).toBeTruthy();
  });
  test('plant parts', () => {
    expect(find('Kruidnagel nagel', C.clove)).toBe('Clove bud oil');
    expect(find('Clove leaf', C.clove)).toBe('Clove leaf oil');
    expect(find('Clove blad bud', C.clove)).toBeTruthy();
    expect(find('Clove bark', C.clove)).toBe('Clove bark root');
    expect(find('Clove root', C.clove)).toBe('Clove bark root');
  });
  test('by name, single candidates and terpenes guard', () => {
    expect(find('Citron')).toBe('Lemon oil expressed');
    expect(find('Rozen (Givaudan)')).toBe('Rose absolute');
    expect(find('(Givaudan)')).toBeNull();
    expect(find('Lonely oil', C.lone)).toBeNull();
    expect(find('Lonely', C.lone)).toBe('Lonely terpenes');
    expect(find('Nothing')).toBeNull();
    expect(find(null)).toBeNull();
    expect(find('Geranium alias')).toBe('Geranium');
    expect(find('Lavender geranium alias')).toBeNull();
    expect(find('x', C.dup)).toBeTruthy();
  });
});

describe('resolveUnifiedIfra', () => {
  const r = (input: any) => resolveUnifiedIfra({ name: 'X', ...input });
  test('existing limits win', () => {
    expect(r({ name: 'Citron', existingLimits: { '4': 1 }, existingAmendment: '50' })).toMatchObject({ source: 'existing', amendment: '50', matchedName: 'Lemon oil expressed', matchedCas: C.lemon });
    expect(r({ name: 'Nothing', existingLimits: { '4': 1 } })).toMatchObject({ source: 'existing', amendment: null, matchedName: null, matchedCas: null, constituents: [] });
  });
  test('carriers and invalid CAS', () => {
    expect(r({ cas: '64-17-5' }).source).toBe('no_restriction');
    expect(r({ name: 'Ethanol', isSolvent: true }).source).toBe('no_restriction');
    expect(r({ cas: '91-64-0' }).source).toBe('invalid_cas');
  });
  test('direct standards', () => {
    expect(r({ name: 'Coumarin', cas: C.cou })).toMatchObject({ source: 'direct_standard', limits: { '4': 1.5, '5A': 0.5 }, matchedCas: C.cou, standardType: 'RESTRICTION' });
    expect(r({ name: 'Tonka camphor' })).toMatchObject({ source: 'direct_standard', matchedCas: C.cou });
    expect(r({ name: 'Coumarin (Givaudan)' })).toMatchObject({ source: 'direct_standard' });
    expect(r({ name: 'Prohibited thing' })).toMatchObject({ amendment: '51', standardType: 'PROHIBITION' });
    expect(r({ name: 'Lemon oil', cas: C.cou })).toMatchObject({ source: 'direct_standard' });
    expect(r({ name: 'Alt syn' }).matchedName).toBe('Synonym only');
    expect(r({ name: 'Coumarin', cas: C.plain })).toMatchObject({ source: 'direct_standard', matchedCas: C.plain, standardType: 'RESTRICTION' });
  });
  test('direct standard merged with annex limits', () => {
    const res = r({ name: 'Citron', cas: C.cou });
    expect(res).toMatchObject({ source: 'direct_standard', limits: { '4': 1.5, '5A': 0.1, '6': 1 } });
  });
  test('specifications', () => {
    expect(r({ name: 'Limonene', cas: C.lim })).toMatchObject({ source: 'specification', amendment: '51', matchedCas: C.lim });
    expect(r({ name: 'Limonene' })).toMatchObject({ source: 'specification', matchedCas: C.lim });
    expect(r({ name: 'Spec without cas' })).toMatchObject({ source: 'specification', matchedCas: null });
    expect(r({ name: 'Spec without cas (Givaudan)' }).source).toBe('specification');
    expect(r({ name: 'Nothing (Givaudan)' }).source).toBe('unknown');
    expect(r({ name: 'Geranium alias' })).toMatchObject({ source: 'annex_natural', matchedCas: null });
  });
  test('annex, fcr, schiff, natural, no restriction and unknown', () => {
    expect(r({ name: 'Lemon', cas: C.lemon })).toMatchObject({ source: 'annex_natural', matchedCas: C.lemon });
    expect(r({ name: 'Citron' })).toMatchObject({ source: 'annex_natural', matchedCas: C.lemon });
    expect(r({ name: 'Lemon FCF', cas: C.lemon }).source).toBe('annex_fcr');
    expect(r({ name: 'Aurantiol' }).source).toBe('annex_schiff');
    expect(r({ name: 'Bergamot FCF', cas: C.plain }).source).toBe('check_fcr');
    expect(r({ name: 'Bergamot FCF' }).matchedCas).toBeNull();
    expect(r({ name: 'Verdantiol', cas: C.plain }).source).toBe('check_schiff');
    expect(r({ name: 'Verdantiol' }).matchedCas).toBeNull();
    expect(r({ name: 'Rose absolute' })).toMatchObject({ source: 'check_natural', matchedName: 'Rose absolute', matchedCas: C.rose });
    expect(r({ name: 'Mystery oil', cas: C.plain })).toMatchObject({ source: 'check_natural', matchedName: null, matchedCas: C.plain });
    expect(r({ name: 'Mystery oil' })).toMatchObject({ source: 'check_natural', matchedCas: null, constituents: [] });
    expect(r({ name: 'Plain', cas: C.plain })).toMatchObject({ source: 'no_restriction' });
    expect(r({ name: 'Plain', existingAmendment: 'x' })).toMatchObject({ source: 'unknown', amendment: 'x' });
    expect(r({ name: 'Plain' })).toMatchObject({ source: 'unknown', amendment: null });
    expect(resolveUnifiedIfra({ name: undefined as any, cas: undefined }).source).toBe('unknown');
  });
});

test('merge EU allergens from the annex', () => {
  expect(mergeAnnexEuAllergens(null, [])).toBeNull();
  const out = mergeAnnexEuAllergens([{ name: 'Mine', cas: ` ${C.cou}`, pct: 1 }], [{ cas: C.cou, name: 'Coumarin', pct: 5 }, { cas: '5989-27-5', name: 'Limonene', pct: 3 }, { cas: '1-1-1', name: 'x', pct: 1 }]);
  expect(out).toEqual([{ name: 'Mine', cas: ` ${C.cou}`, pct: 1 }, expect.objectContaining({ cas: '5989-27-5', pct: 3 })]);
});

test('formula IFRA maps', () => {
  const r = buildFormulaIfraMaps([
    { id: 'a', name: 'Citron', allergens: [{ cas: ` ${C.cou} `, pct: 1 }, { cas: '', pct: 1 }] },
    { id: 'b', name: 'Plain', cas: C.plain },
    { id: 'c', name: 'Prohibited thing', cas: C.pro, allergens: [{ cas: C.pro, pct: 1 }] },
  ]);
  expect(r.annexByMaterial.a).toHaveLength(2);
  expect(Object.keys(r.constituents).sort()).toEqual([C.cou, C.pro].sort());
});

test('search', () => {
  expect(searchIfra('  ')).toEqual([]);
  expect(searchIfra(C.cou)[0].name).toBe('Coumarin');
  expect(searchIfra('coumarin')[0].name).toBe('Coumarin');
  expect(searchIfra('tonka camphor')[0].name).toBe('Coumarin');
  expect(searchIfra('Synonym')[0]).toMatchObject({ name: 'Synonym only', cat4: 2 });
  expect(searchIfra('Spec without cas')[0]).toMatchObject({ cas: null, cat4: null });
  expect(searchIfra(C.lemon)[0].kind).toBe('natural');
  expect(searchIfra('citron')[0].name).toBe('Lemon oil expressed');
  expect(searchIfra('citrus limon')[0].name).toBe('Lemon oil expressed');
  expect(searchIfra('lemon', 50).length).toBeGreaterThan(3);
  expect(searchIfra('citr').some((h) => h.name === 'Lemon oil expressed')).toBe(true);
  expect(searchIfra('ab').length).toBe(0);
  expect(searchIfra('rozen')[0]).toMatchObject({ name: 'Rose absolute', cat4: null });
  expect(searchIfra('Rose absolute')[0].name).toBe('Rose absolute');
});

describe('loadIfraOverviewBytes', () => {
  test('falls back to a download', async () => {
    const spy = fsm.readFile;
    spy.mockRejectedValueOnce(new Error('missing'));
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })));
    expect((await loadIfraOverviewBytes())?.byteLength).toBe(4);
    spy.mockResolvedValueOnce(Buffer.alloc(0) as any);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    expect(await loadIfraOverviewBytes()).toBeNull();
    spy.mockResolvedValueOnce(Buffer.alloc(11_000_000) as any);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(11_000_000) })));
    expect(await loadIfraOverviewBytes()).toBeNull();
    spy.mockRejectedValueOnce(new Error('missing'));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await loadIfraOverviewBytes()).toBeNull();
    spy.mockResolvedValueOnce(Buffer.from('xlsx') as any);
    expect((await loadIfraOverviewBytes())?.byteLength).toBe(4);
  });
});

test('search says whether it is exactly the substance or only a name that contains the word', () => {
  expect(searchIfra('coumarin')[0].exact).toBe(true);
  const part = searchIfra('coumar', 8);
  expect(part.length).toBeGreaterThan(0);
  expect(part.some((hit) => hit.exact)).toBe(false);
});
