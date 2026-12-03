import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractText } from 'unpdf';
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

test('pdfParse leest echt REACH SDS PDF (De Hekserij alpha-Ionone) zuiver en compleet uit', async () => {
  const pdfPath = join(process.cwd(), 'public/assets/aistudio/sds-23010-alpha-iononepdf_2adb40ca.pdf');
  const bytes = new Uint8Array(readFileSync(pdfPath));
  const res = await extractText(bytes, { mergePages: true });
  const rawText = Array.isArray(res.text) ? res.text.join('\n') : String(res.text ?? '');

  const parsed = parseDocumentText(rawText);
  assert.equal(parsed.docType, 'sds');
  assert.equal(parsed.productForm, 'substance');
  assert.equal(parsed.kind, 'aroma');
  assert.notEqual(parsed.inci, 'PARFUM');
  assert.equal(parsed.name, 'alpha-Ionone');
  assert.equal(parsed.cas, '127-41-3');
  assert.equal(parsed.supplier, 'De Hekserij');
  assert.equal(parsed.density, 0.9219);
  assert.deepEqual(parsed.ifra, {});
  assert.deepEqual(
    parsed.constituents.map((c) => ({ cas: c.cas, pct: c.pct, isAllergen: c.isAllergen })),
    [
      { cas: '127-41-3', pct: 80, isAllergen: false },
      { cas: '14901-07-6', pct: 20, isAllergen: false },
    ],
  );
  assert.deepEqual(parsed.allergens, []);

  const cat = findCatalogMatch(parsed.cas!);
  assert.ok(cat);
  assert.equal(cat.pos, 'heart');
  assert.equal(cat.family, 'poederig');
});

test('pdfParse scheidt EU-allergenen van oplosmiddelen bij meerregelige REACH Rubriek 3 tabellen zonder %-teken per cel', () => {
  const multiLineMixture = `
    SAFETY DATA SHEET
    SECTION 1: Identification
    Product form : Mixture
    Product name : Velvet Citrus Blend
    Use of the substance/mixture : Fragrance compound
    1.3. Details of the supplier of the safety data sheet
    Nordic Aroma Lab
    SECTION 2: Hazards identification
    Eye Irrit. 2
    Category 2
    H319
    SECTION 3: Composition/information on ingredients
    3.2. Mixtures
    Name Product identifier % Classification according to Regulation (EC) No 1272/2008 [CLP]
    Dipropylene glycol
    CAS-No.: 25265-71-8
    EC-No.: 246-770-3
    50 - 75 Not classified
    Linalool
    CAS-No.: 78-70-6
    EC-No.: 201-134-4
    REACH-no: 01-2119474016-
    42
    10 Skin Irrit. 2, H315
    d-Limonene
    CAS-No.: 5989-27-5
    5 - < 12.5 Flam. Liq. 3, H226
    Alpha-isomethyl ionone
    CAS-No.: 127-51-5
    2.4 Skin Sens. 1B, H317
    SECTION 4: First aid measures
  `;

  const parsed = parseDocumentText(multiLineMixture);
  assert.equal(parsed.docType, 'sds');
  assert.equal(parsed.kind, 'fragrance_oil');
  assert.equal(parsed.inci, 'PARFUM');
  assert.equal(parsed.supplier, 'Nordic Aroma Lab');
  assert.deepEqual(parsed.ifra, {});
  assert.equal(parsed.constituents.length, 4);
  assert.deepEqual(
    parsed.allergens.map((a) => ({ cas: a.cas, pct: a.pct })),
    [
      { cas: '5989-27-5', pct: 12.5 },
      { cas: '78-70-6', pct: 10 },
      { cas: '127-51-5', pct: 2.4 },
    ],
  );
});
