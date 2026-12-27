import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { extractText } from 'unpdf';
import { isValidCas } from '@/lib/materials/starter';
import { EU_ALLERGENS, EXTRA_CATALOG, findCatalogMatch, findEuAllergenByCas } from '@/lib/materials/catalog';
import { parseDocumentText } from '@/lib/materials/pdfParse';
import { extractFromDescription, inferScentProfileFromMeta } from '@/lib/materials/textExtract';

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
  const pdfPath = join(process.cwd(), 'src/lib/materials/__tests__/fixtures/sds-23010-alpha-iononepdf_2adb40ca.pdf');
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

test('pdfParse leest Oud (Firbest) REACH SDS nauwkeurig (Myrrh 2.5%, Styrene 0.5%, Isoeugenol 0.1%, zonder No.: ruis)', async () => {
  const pdfPath = join(process.cwd(), 'src/lib/materials/__tests__/fixtures/sds-23123-oud-firbest-pdf_a1231802.pdf');
  const bytes = new Uint8Array(readFileSync(pdfPath));
  const res = await extractText(bytes, { mergePages: true });
  const rawText = Array.isArray(res.text) ? res.text.join('\n') : String(res.text ?? '');

  const parsed = parseDocumentText(rawText);
  assert.equal(parsed.docType, 'sds');
  assert.equal(parsed.productForm, 'mixture');
  assert.equal(parsed.kind, 'fragrance_oil');
  assert.equal(parsed.name, 'Oud (Firbest)');
  assert.equal(parsed.supplier, 'De Hekserij');
  assert.equal(parsed.inci, 'PARFUM');
  assert.equal(parsed.ufi, 'T6K0-F0GJ-C004-D647');
  assert.equal(parsed.cas, null);

  /* Controleer dat afgebroken CAS/EC-nummers (zoals 9000-\n45-7 en EC Index-No) geen foutieve % geven en namen geen "No.:" bevatten */
  assert.equal(parsed.constituents.some((c) => /\bNo\.?:/i.test(c.name)), false);

  const byCas = new Map(parsed.constituents.map((c) => [c.cas, c]));
  assert.equal(byCas.get('58096-47-2')?.pct, 20);
  assert.equal(byCas.get('8016-37-3')?.pct, 2.5);
  assert.equal(byCas.get('100-42-5')?.pct, 0.5);
  assert.equal(byCas.get('97-54-1')?.pct, 0.1);
  assert.equal(byCas.get('11031-45-1')?.pct, 2.5);

  /* Alle 3 EU-allergenen aanwezig: Santalol (2.5%), Farnesol (1%), Isoeugenol (0.1%) */
  assert.deepEqual(
    parsed.allergens.map((a) => ({ cas: a.cas, pct: a.pct })),
    [
      { cas: '11031-45-1', pct: 2.5 },
      { cas: '4602-84-0', pct: 1 },
      { cas: '97-54-1', pct: 0.1 },
    ],
  );

  const inferred = inferScentProfileFromMeta(parsed.name, parsed.constituents, 'nl');
  assert.equal(inferred.family, 'Houtig');
  assert.equal(inferred.note_position, 'base');
  assert.equal(inferred.strength, 4);
  assert.ok(inferred.odor_desc && !inferred.odor_desc.includes('UFI:'));
});

test('extractFromDescription haalt geurprofiel, piramide, sterkte, verdunning en IFRA uit vrije omschrijving', () => {
  const copy = `
    Oud (Firbest) van Firmenich is een rokerige, warme houtige basisnoot met mirre en leer.
    Geur: diep oudh, droog cederhout, harsachtig
    Sterkte 4, houdbaarheid 72 uur. Verdunt vaak 10% in DPG.
    Relatieve dichtheid: 0.945 g/cm3.
    IFRA Category 4: 18%
  `;
  const res = extractFromDescription(copy, 'nl');
  assert.equal(res.family, 'Houtig');
  assert.equal(res.note_position, 'base');
  assert.equal(res.strength, 4);
  assert.equal(res.tenacity_hours, 72);
  assert.equal(res.dilution_pct, 10);
  assert.equal(res.solvent, 'DPG');
  assert.equal(res.density, 0.945);
  assert.equal(res.ifra['4'], 18);
  assert.ok(res.odor_desc?.includes('diep oudh'));
});

test('pdfParse leest 1Doc + SDS (Elemi Resinoid) met IFRA-limieten en gedeclareerde allergenen', async () => {
  const docPath = join(process.cwd(), 'IFRA/example/1doc-22407-elemi-resinoid-purepdf.pdf');
  const sdsPath = join(process.cwd(), 'IFRA/example/sds-22407-elemi-resinoid-purepdf.pdf');
  const [r1, r2] = await Promise.all([
    extractText(new Uint8Array(readFileSync(docPath)), { mergePages: true }),
    extractText(new Uint8Array(readFileSync(sdsPath)), { mergePages: true }),
  ]);
  const text1 = Array.isArray(r1.text) ? r1.text.join('\n') : String(r1.text ?? '');
  const text2 = Array.isArray(r2.text) ? r2.text.join('\n') : String(r2.text ?? '');

  const parsed1Doc = parseDocumentText(text1);
  assert.ok(Object.keys(parsed1Doc.ifra).length >= 10);
  assert.ok(parsed1Doc.allergens.length >= 1);

  const combined = parseDocumentText(`${text1}\n\n${text2}`);
  assert.equal(combined.docType, 'combined');
  assert.ok(Object.keys(combined.ifra).length >= 10);
  assert.ok(combined.allergens.some((a) => a.cas === '5989-27-5' || a.name.toLowerCase().includes('limonene')));
});

test('lokaal IFRA 51st Amendment Excel-bestand wordt betrouwbaar uitgelezen', async () => {
  const { parseIfraOverview, ifraLimitsByCas } = await import('@/lib/ifra/table');
  const xlsxPath = join(process.cwd(), 'IFRA/ifra-51st-amendment-ifra-standards-overview.xlsx');
  const standards = parseIfraOverview(new Uint8Array(readFileSync(xlsxPath)));
  assert.ok(standards.length > 150);
  const { rows } = ifraLimitsByCas(standards);
  const coumarin = rows.find((r) => r.cas === '91-64-5');
  assert.ok(coumarin && coumarin.limits['4'] != null);
});

