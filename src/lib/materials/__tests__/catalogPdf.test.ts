import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidCas } from '@/lib/materials/starter';
import { EU_ALLERGENS, EXTRA_CATALOG, findCatalogMatch, findEuAllergenByCas } from '@/lib/materials/catalog';
import { parseDocumentText } from '@/lib/materials/pdfParse';

test('uitgebreide catalogus en EU-allergenen hebben geldige unieke CAS-nummers', () => {
  const badCat = EXTRA_CATALOG.filter((c) => !isValidCas(c.cas)).map((c) => `${c.name} ${c.cas}`);
  assert.deepEqual(badCat, []);

  const badAllergens = EU_ALLERGENS.filter(([, c]) => !isValidCas(c));
  assert.deepEqual(badAllergens, []);

  assert.equal(findCatalogMatch('54464-57-2')?.name.includes('Iso E Super') || findCatalogMatch('1222-05-5')?.name.includes('Galaxolide'), true);
  assert.equal(findEuAllergenByCas('78-70-6')?.name, 'Linalool');
});

test('pdfParse herkent IFRA-certificaat + SDS met UFI, dichtheid, limieten en allergenen', () => {
  const sample = `
    IFRA CERTIFICATE OF CONFORMITY
    Product name: Midnight Amber Fragrance Oil
    Supplier: Atelier Scents BV
    INCI: Parfum
    UFI: 4A10-802K-P009-3X11
    Relative density: 0.962 g/cm3

    Category 1: Not permitted
    Category 2: 2.5%
    Category 4: 12.50%
    Category 5A: 6,25%
    Category 10A: 25%
    Category 12: No restriction

    SAFETY DATA SHEET - Section 3: Composition
    Linalool 78-70-6 1 - < 5%
    Coumarin 91-64-5 0.45%
    Hexyl cinnamal 101-86-0 >= 0.1 - <= 1.2%
  `;

  const parsed = parseDocumentText(sample);
  assert.equal(parsed.docType, 'combined');
  assert.equal(parsed.kind, 'fragrance_oil');
  assert.equal(parsed.name, 'Midnight Amber Fragrance Oil');
  assert.equal(parsed.supplier, 'Atelier Scents BV');
  assert.equal(parsed.inci, 'PARFUM');
  assert.equal(parsed.ufi, '4A10-802K-P009-3X11');
  assert.equal(parsed.density, 0.962);
  assert.equal(parsed.ifra['1'], 0);
  assert.equal(parsed.ifra['2'], 2.5);
  assert.equal(parsed.ifra['4'], 12.5);
  assert.equal(parsed.ifra['5A'], 6.25);
  assert.equal(parsed.ifra['10A'], 25);
  assert.equal(parsed.ifra['12'], 100);
  assert.deepEqual(
    parsed.allergens.map((a) => ({ cas: a.cas, pct: a.pct })),
    [
      { cas: '78-70-6', pct: 5 },
      { cas: '101-86-0', pct: 1.2 },
      { cas: '91-64-5', pct: 0.45 },
    ],
  );
});
