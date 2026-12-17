import { describe, expect, test } from 'vitest';
import { parseDocumentText } from '@/lib/materials/pdfParse';
import { DOC_MIX, DOC_IFRA, DOC_SUBSTANCE } from './pdf-docs';

describe('parseDocumentText', () => {
  test('a combined SDS + IFRA mixture with a 1Doc allergen table', () => {
    const r = parseDocumentText(DOC_MIX);
    expect(r).toMatchObject({
      docType: 'combined', productForm: 'mixture', kind: 'fragrance_oil', name: 'Rose Garden', supplier: 'Acme Fragrances BV',
      inci: 'PARFUM', cas: null, ufi: 'ABCD-1234-EFGH-5678', density: 0.985, ifra: { '1': 0.5, '4': 2.3 }, ifraAmendment: 'IFRA 51',
      odor: 'rosy floral', allergenSource: 'declared',
    });
    expect(r.allergens.map((a) => [a.cas, a.pct])).toEqual([['138-86-3', 27], ['586-62-9', 0.5839], ['78-70-6', 0.2]]);
    expect(r.constituents.find((c) => c.cas === '93-15-2')).toMatchObject({ name: 'Methyleugenol', isAllergen: false });
    expect(r.notes).toEqual(['ifra:2', 'allergens:3', 'constituents:6', 'ufi:ABCD-1234-EFGH-5678']);
  });

  test('an IFRA certificate with category lines', () => {
    const r = parseDocumentText(DOC_IFRA);
    expect(r).toMatchObject({ docType: 'ifra', name: 'Linalool', kind: 'fragrance_oil', ifra: { '4': 1.5, '5A': 100, '6': 0, '7A': 0.8, '9': 2, '10A': 3 } });
    expect(r.ifra['11A']).toBeUndefined();
  });

  test('a substance SDS for an essential oil', () => {
    expect(parseDocumentText(DOC_SUBSTANCE)).toMatchObject({
      docType: 'sds', productForm: 'substance', kind: 'essential', name: 'Bergamot essential oil', supplier: 'Good Oils Ltd',
      cas: '8007-75-8', density: 0.875, iupac: null, formula: 'C10H18O', constituents: [],
    });
  });
});

import { DOC_TABLE, DOC_ADDRESS, DOC_ADDRESS_BREAK } from './pdf-docs';

describe('declared allergens', () => {
  test('lookups by CAS fragment, first word, joined name and a valid CAS', () => {
    const r = parseDocumentText(DOC_TABLE);
    expect(r.allergenSource).toBe('declared');
    expect(Object.fromEntries(r.allergens.map((a) => [a.name, a.pct]))).toEqual({
      'Amyl cinnamal': 2,
      Citral: 3,
      Mystery: 0.4,
      Geraniol: 0.3,
    });
  });
});

describe('supplier heuristics', () => {
  test('an address block walks up past street, country and odd lines', () => {
    expect(parseDocumentText(DOC_ADDRESS).supplier).toBe('Acme Perfumes');
  });
  test('a document header above the anchor stops the search', () => {
    expect(parseDocumentText(DOC_ADDRESS_BREAK).supplier).toBeNull();
  });
  test.each([
    ['© Acme Ltd | page 1', 'Acme Ltd'],
    ['© - | x\nSupplier: n/a\nCompany: Real Co 12345 - Street', 'Real Co'],
    ['Supplier: A 1234 - x', null],
    ['1.3 Details of the supplier\n1.4 Emergency\nSome Co', null],
    ['Details of the supplier\nn/a\ntel 123\nGood Co', 'Good Co'],
    ['Leverancier: Foo 1Doc v2', 'Foo'],
  ])('%s', (text, out) => {
    expect(parseDocumentText(text).supplier).toBe(out);
  });
});

import { DOC_COMP, DOC_SELF, DOC_DECLARED_OVER_COMP, DOC_SEC31, DOC_CAS_EU } from './pdf-docs';

describe('composition', () => {
  test('section 3 table with bare percentages and naming fallbacks', () => {
    const r = parseDocumentText(DOC_COMP);
    const by = Object.fromEntries(r.constituents.map((c) => [c.cas, [c.name, c.pct]]));
    expect(by).toEqual({
      '5989-27-5': ['Limonene (d-Limonene)', 20],
      '106-22-9': ['Citronellol', 7],
      '3456-78-8': ['Hydroxy-thing name', 6],
      '78-70-6': ['Linalool', 5],
      '97-54-1': ['Isoeugenol', 5],
      '18479-58-8': ['Dihydromyrcenol', 4],
      '12-34-0': ['Other', 4],
      '4567-89-9': ['Mystery thing', 3],
      '2345-67-7': ['CAS 2345-67-7', 3],
      '5932-68-3': ['Isoeugenol', 3],
    });
    expect(r.allergenSource).toBe('composition');
    expect(r.allergens.every((a) => r.constituents.some((c) => c.cas === a.cas && c.isAllergen))).toBe(true);
    expect(r.kind).toBe('fragrance_oil');
  });
  test('the material itself at 100% is not its own constituent', () => {
    const r = parseDocumentText(DOC_SELF);
    expect(r.cas).toBe('8023-89-0');
    expect(r.kind).toBe('essential');
    expect(r.constituents.map((c) => [c.name, c.pct])).toEqual([['Limonene (d-Limonene)', 2], ['Limonene new', 1]]);
  });
  test('a declared allergen replaces the same allergen from the composition', () => {
    const r = parseDocumentText(DOC_DECLARED_OVER_COMP);
    expect(r.constituents.map((c) => c.cas)).toEqual(['138-86-3', '5392-40-5']);
    expect(r.allergens).toEqual([{ name: 'Limonene', cas: '138-86-3', pct: 5 }]);
  });
  test('primary CAS from the 3.1 header or a CAS EU line', () => {
    expect(parseDocumentText(DOC_SEC31)).toMatchObject({ cas: '54464-57-2', kind: 'aroma' });
    expect(parseDocumentText(DOC_CAS_EU)).toMatchObject({ cas: '64-17-5', kind: 'aroma' });
  });
});

describe('header fields', () => {
  test('placeholders are skipped and the first real values win', () => {
    const r = parseDocumentText(
      'Product name: n/a\nProduct name: Substance\nProduct name: Linalool pure\nINCI name: Linalool\nIUPAC name: n/a\nIUPAC name: 3,7-dimethylocta-1,6-dien-3-ol\nIUPAC name: second\nDensity: 9.500\nDensity: 0.870',
    );
    expect(r).toMatchObject({ name: 'Linalool pure', inci: 'LINALOOL', iupac: '3,7-dimethylocta-1,6-dien-3-ol', density: 0.87 });
  });
  test.each([
    ['INCI: Parfum', 'PARFUM'],
    ['INCI: n/a', null],
    ['INCI: n/a\nfragrance oil', 'PARFUM'],
  ])('INCI %s', (text, inci) => {
    expect(parseDocumentText(text).inci).toBe(inci);
  });
  test('title fallback ignores page headers', () => {
    expect(parseDocumentText('Page 1\nSafety data sheet').name).toBeNull();
    expect(parseDocumentText('Linalool\nSafety data sheet').name).toBe('Linalool');
  });
});

describe('IFRA edge cases', () => {
  test('category lines that do not give a usable limit', () => {
    const r = parseDocumentText(
      'IFRA certificate\nCategory 5 : 2 %\nCategory 4: 150 %\nCategory 1 : 2 apples\nCategory 2 : 200\nCategory 3 page 2\nCategory 9',
    );
    expect(r.ifra).toEqual({});
  });
  test('class lines that do not give a usable limit', () => {
    const r = parseDocumentText(
      'IFRA Class\n5 Something : 1 %\n4 Foo : 150 %\nSome text\n5 two-line\n4 two-line\nno pct\n7A two-line\n: 150 %\n11A last',
    );
    expect(r.ifra).toEqual({});
  });
});

describe('kind and primary CAS', () => {
  test.each([
    ['Some text 78-70-6', '78-70-6', 'aroma'],
    ['Product form: Substance\nSECTION 3\nMain 4567-89-9 60 - 80 %\nSide 2345-67-7 1 - 5 %\nSECTION 4', '4567-89-9', 'aroma'],
    ['Product form: Substance\nSECTION 3\nMain 4567-89-9 10 - 20 %\nSide 2345-67-7 1 - 5 %\nSECTION 4', null, 'aroma'],
    ['Product form: Substance\n78-70-6 and 5989-27-5', null, 'aroma'],
    ['Product name: Dipropylene glycol', null, 'solvent'],
    ['Product name: Nice', null, null],
    ['hello', null, null],
  ])('%s', (text, cas, kind) => {
    const r = parseDocumentText(text);
    expect(r.cas).toBe(cas);
    expect(r.kind).toBe(kind);
  });
  test('an unknown document', () => {
    expect(parseDocumentText('hello').docType).toBe('unknown');
  });
});
