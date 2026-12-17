import { describe, expect, test, vi } from 'vitest';
import { mergeDocumentHits } from '@/lib/materials/documents';
import { scentChoices, scentKey, scentLabel } from '@/lib/materials/families';
import {
  allergenFromRow,
  allergensToText,
  ifraToText,
  materialFromRow,
  num,
  parseAllergens,
  parseCsv,
  parseIfra,
  parseIfraStandardsCsv,
} from '@/lib/materials';
import { cleanTags, parseFamilies, tagCounts, MAX_TAGS, MAX_FAMILIES, FAMILY_COLORS } from '@/lib/materials/tags';
import { isValidCas, starterRows } from '@/lib/materials/starter';
import { createDb } from '@/test/supabase';

describe('mergeDocumentHits', () => {
  test('empty and single', () => {
    expect(mergeDocumentHits([])).toEqual({});
    const one = { name: 'A' };
    expect(mergeDocumentHits([one])).toBe(one);
  });
  test('fills gaps from later hits and merges lists', () => {
    const r = mergeDocumentHits([
      { name: 'A', inci: '', density: null, strength: 2, ifra: { '4': 1 }, allergens: [{ name: 'L', cas: '1', pct: 1 }], constituents: null, sources: ['sds'] },
      { inci: 'INCI', cas: null, density: 0.9, dilution_pct: 10, ifra: null, allergens: [{ name: 'L', cas: '1', pct: 2 }, { name: 'M', cas: '2', pct: 1 }], constituents: [{ name: 'C', cas: '3', pct: 1, isAllergen: false }], note_position: 'top' },
      { inci: 'LATER', density: 1.1, strength: 3, ifra: { '5A': 2 }, allergens: [{ name: 'L', cas: '1', pct: 0.5 }], constituents: [{ name: 'C', cas: '3', pct: 0.5, isAllergen: false }, { name: 'D', cas: '4', pct: 3, isAllergen: true }], note_position: 'base', sources: ['ifra', 'sds'] },
    ]);
    expect(r).toMatchObject({
      name: 'A', inci: 'INCI', density: 0.9, dilution_pct: 10, ifra: { '4': 1, '5A': 2 }, note_position: 'top',
      allergens: [{ cas: '1', pct: 2 }, { cas: '2', pct: 1 }],
      constituents: [{ cas: '3', pct: 1 }, { cas: '4', pct: 3 }],
      sources: ['sds', 'ifra'],
    });
    expect(r.cas).toBeUndefined();
    expect(r.strength).toBe(2);
    expect(r.tenacity_hours).toBeUndefined();
  });
  test('nothing to merge keeps the first hit', () => {
    const r = mergeDocumentHits([{ name: 'A', note_position: 'top' }, { name: 'B' }]);
    expect(r).toEqual({ name: 'A', note_position: 'top', sources: [] });
    expect(mergeDocumentHits([{}, {}])).toEqual({ sources: [] });
  });
});

describe('families', () => {
  test.each(['nl', 'en'] as const)('labels and choices (%s)', (locale) => {
    expect(scentKey(null)).toBe('');
    expect(scentKey('Floral')).toBe('bloemig');
    expect(scentKey(' Own ')).toBe('own');
    expect(scentLabel('', locale)).toBe('');
    expect(scentLabel('bloemig', locale)).toBe(locale === 'nl' ? 'Bloemig' : 'Floral');
    expect(scentLabel(' Mine ', locale)).toBe('Mine');
    expect(scentLabel('oplosmiddel', locale)).toBe(locale === 'nl' ? 'Oplosmiddel' : 'Solvent');
    const choices = scentChoices(locale);
    expect(choices[0]).toEqual({ key: 'citrus', label: 'Citrus' });
    expect(choices.find((c) => c.key === 'fris')!.label).toBe(locale === 'nl' ? 'Fris' : 'Fresh');
  });
});

describe('materials index helpers', () => {
  test('num, parseCsv and IFRA text', () => {
    expect(num('1,5')).toBe(1.5);
    expect(parseCsv('a,b\n1,2')).toEqual([{ a: '1', b: '2' }]);
    expect(parseIfra('4=0.5, 1=0,1; x=2; 5a=-1; 6=')).toEqual({ '4': 0.5, '1': 0 });
    expect(parseIfra('')).toBeNull();
    expect(ifraToText({ '4': 1, '1': 2 })).toBe('1=2, 4=1');
    expect(ifraToText(null)).toBe('');
  });
  test('IFRA standards CSV merges per CAS', () => {
    const rows = parseIfraStandardsCsv(
      'cas,name,amendment,category,limit\n1-1-1,Foo,51,4,0.5\n1-1-1,Bar,50,5a,0.2\n,x,,4,1\n2-2-2,,,99,1\n3-3-3,,,4,-1\n4-4-4,,,4,',
    );
    expect(rows).toEqual([{ cas: '1-1-1', name: 'Foo', amendment: '51', limits: { '4': 0.5, '5A': 0.2 } }]);
    const alt = parseIfraStandardsCsv('cas;naam;editie;categorie;limiet\n1-1-1;Foo;51;4;0,5\n');
    expect(alt[0]).toMatchObject({ name: 'Foo', amendment: '51', limits: { '4': 0.5 } });
    expect(parseIfraStandardsCsv('cas,ifra_category,max_pct,editie_jaar\n1-1-1,4,2,2023')[0]).toMatchObject({ amendment: '2023', limits: { '4': 2 } });
    expect(parseIfraStandardsCsv('cas,category,max\n1-1-1,4,3')[0].limits).toEqual({ '4': 3 });
    expect(parseIfraStandardsCsv('name,category,limit\nX,4,1')).toEqual([]);
    expect(parseIfraStandardsCsv('cas,limit\n1-1-1,1')).toEqual([]);
  });
  test('allergen text round trip', () => {
    const a = parseAllergens('Linalool|78-70-6|1');
    expect(allergensToText(a)).toBe('Linalool|78-70-6|1');
    expect(allergensToText(null)).toBe('');
  });
  test('materialFromRow and allergenFromRow', () => {
    expect(materialFromRow({})).toBeNull();
    expect(materialFromRow({ name: '', cas: '1' })).toBeNull();
    expect(materialFromRow({ name: 'Linalool', cas: '78-70-6' })!.name).toBe('Linalool');
    expect(allergenFromRow({ inci: 'X' })).toBeNull();
    expect(allergenFromRow({ cas: '1' })).toBeNull();
    expect(allergenFromRow({ naam: 'N', cas: ' 1 ' })).toEqual({ inci: 'N', cas: '1', threshold_leave_on: 0.001, threshold_rinse_off: 0.01 });
    expect(allergenFromRow({ name: 'N', cas: '1', leave_on: '0.1', rinse_off: '0.2' })).toMatchObject({ threshold_leave_on: 0.1, threshold_rinse_off: 0.2 });
    expect(allergenFromRow({ inci: 'I', cas: '1', threshold_leave_on: '0.3', threshold_rinse_off: '0.4' })).toMatchObject({ threshold_leave_on: 0.3, threshold_rinse_off: 0.4 });
  });
});

describe('tags', () => {
  test('cleanTags from arrays, strings and junk', () => {
    expect(cleanTags(' a ,  b  c,A,,' + 'x'.repeat(40))).toEqual(['a', 'b c', 'x'.repeat(30)]);
    expect(cleanTags(['a', 1, 'b'])).toEqual(['a', 'b']);
    expect(cleanTags(null)).toEqual([]);
    expect(cleanTags(Array.from({ length: 20 }, (_, i) => `t${i}`))).toHaveLength(MAX_TAGS);
  });
  test('tagCounts sorts by count then name', () => {
    expect(tagCounts([{ tags: ['b', 'a'] }, { tags: ['B', 'c'] }, { tags: null }, {}])).toEqual([
      { tag: 'b', count: 2 },
      { tag: 'a', count: 1 },
      { tag: 'c', count: 1 },
    ]);
  });
  test('parseFamilies keeps valid own families', () => {
    expect(parseFamilies(null)).toEqual([]);
    expect(parseFamilies({ families: 'x' })).toEqual([]);
    const fams = parseFamilies({
      families: [null, 'x', { label: 5 }, { label: '  ' }, { label: 'Floral' }, { label: 'Gourmand', color: '#AABBCC' }, { label: 'gourmand' }, { label: 'Tea', color: 'red' }],
    });
    expect(fams).toEqual([
      { key: 'gourmand', label: 'Gourmand', color: '#AABBCC' },
      { key: 'tea', label: 'Tea', color: FAMILY_COLORS[1] },
    ]);
    const many = parseFamilies({ families: Array.from({ length: 30 }, (_, i) => ({ label: `F${i}` })) });
    expect(many).toHaveLength(MAX_FAMILIES);
  });
  test('materialsHaveTags caches yes, and retries a no after five minutes', async () => {
    vi.resetModules();
    const { materialsHaveTags } = await import('@/lib/materials/tags');
    const db = createDb();
    db.on('materials', 'select', { error: { message: 'no column' } }, { error: null });
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    expect(await materialsHaveTags(db.client)).toBe(false);
    expect(await materialsHaveTags(db.client)).toBe(false);
    expect(db.find('materials', 'select')).toHaveLength(1);
    now.mockReturnValue(1_000_000 + 300_001);
    expect(await materialsHaveTags(db.client)).toBe(true);
    expect(await materialsHaveTags(db.client)).toBe(true);
    expect(db.find('materials', 'select')).toHaveLength(2);
  });
});

describe('starter', () => {
  test('CAS check digit', () => {
    expect(isValidCas('78-70-6')).toBe(true);
    expect(isValidCas('78-70-5')).toBe(false);
    expect(isValidCas('abc')).toBe(false);
  });
  test.each(['en', 'nl'] as const)('starter rows (%s)', (locale) => {
    const rows = starterRows(locale);
    const lin = rows.find((r) => r.cas === '78-70-6')!;
    expect(lin.allergens).toEqual([{ cas: '78-70-6', name: 'LINALOOL', pct: 100 }]);
    expect(rows.some((r) => r.allergens === null)).toBe(true);
    expect(rows.find((r) => r.cas === '18479-58-8')!.allergens).toEqual([]);
    expect(rows.find((r) => r.cas === '64-17-5')!.is_solvent).toBe(true);
  });
  test('default locale is English', () => {
    expect(starterRows()[0].name).toMatch(/Ethanol/);
  });
});
