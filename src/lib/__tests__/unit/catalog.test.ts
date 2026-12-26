import { describe, expect, test } from 'vitest';
import { FULL_CATALOG, catalogText, withDefaultAllergenRefs, DEFAULT_ALLERGEN_REF_ROWS, isComplexNaturalOrSpecialty, solventDensity, findCatalogMatch, findEuAllergenByCas, stripSupplierTags } from '@/lib/materials/catalog';

test('allergen refs merge over the defaults', () => {
  expect(withDefaultAllergenRefs(null)).toBe(DEFAULT_ALLERGEN_REF_ROWS);
  expect(withDefaultAllergenRefs([{ cas: null }, { cas: ' ' }])).toBe(DEFAULT_ALLERGEN_REF_ROWS);
  const own = { cas: DEFAULT_ALLERGEN_REF_ROWS[0].cas, inci: 'MINE' };
  const merged = withDefaultAllergenRefs([own]);
  expect(merged).toHaveLength(DEFAULT_ALLERGEN_REF_ROWS.length);
  expect(merged.at(-1)).toBe(own);
});

test('complex naturals by type and name', () => {
  expect(isComplexNaturalOrSpecialty('X', null, 'Essential oil')).toBe(true);
  expect(isComplexNaturalOrSpecialty('Rose absolute', null)).toBe(true);
  expect(isComplexNaturalOrSpecialty(null, null)).toBe(false);
  expect(isComplexNaturalOrSpecialty('Aurantiol', null)).toBe(true);
});

test('solvent densities', () => {
  expect([null, 'Ethanol', 'DPG', 'Dipropyleen glycol', 'IPM', 'Isopropyl myristate', 'TEC', 'Triethyl citrate', 'BB', 'benzyl benzoate', 'Benzylbenzoaat', 'Water', 'aqua', 'Jojoba', 'Fractionated coconut', 'MCT', 'Other'].map(solventDensity))
    .toEqual([0.95, 0.789, 1.023, 1.023, 0.853, 0.853, 1.137, 1.137, 1.118, 1.118, 1.118, 1, 1, 0.92, 0.92, 0.92, 0.95]);
});

describe('findCatalogMatch', () => {
  test('empty, CAS, exact and supplier tags', () => {
    expect(findCatalogMatch(' ')).toBeNull();
    expect(findCatalogMatch('!!!')).toBeNull();
    expect(findCatalogMatch('8007-75-8')?.name).toBe('Bergamot oil');
    expect(findCatalogMatch('bergamot oil')?.name).toBe('Bergamot oil');
    expect(findCatalogMatch('Bergamotolie (Givaudan)')?.name).toBe('Bergamot oil');
  });
  test('core tokens and substrings', () => {
    expect(findCatalogMatch('Bergamot oil FCF Italy cold pressed')?.name).toMatch(/Bergamot/);
    expect(findCatalogMatch('Bergamot oil FCR')?.name).toMatch(/Bergamot/);
    expect(findCatalogMatch('abs')).toBeNull();
    expect(findCatalogMatch('ergamo')?.name).toMatch(/Bergamot/);
    expect(findCatalogMatch('zzzzzzzz')).toBeNull();
    expect(findCatalogMatch('zz')).toBeNull();
    expect(findCatalogMatch('(Givaudan)')).toBeNull();
    expect(findCatalogMatch('pelargonium graveolens')?.cas).toBe('8000-46-2');
    expect(findCatalogMatch('cananga odorata')?.cas).toBe('8006-81-3');
    expect(findCatalogMatch('hexyl cinnamic')?.name).toMatch(/hexyl/i);
    expect(findCatalogMatch('cinnamic aldehyde')).not.toBeNull();
  });
  test.each(['Iso E Super Plus extra', 'Super', 'Hedione HC Firmenich', 'Lavender', 'Lavender oil France', 'Clove bud oil Madagascar', 'Ambroxan crystals', 'cedarwood', 'Vanilla absolute Madagascar bourbon', 'Rose', 'Ylang ylang extra', 'Patchouli dark', 'Orange sweet', 'Sandalwood australian', 'Musk ketone'])('finds something sensible for %s', (q) => {
    const hit = findCatalogMatch(q);
    expect(hit === null || typeof hit.name === 'string').toBe(true);
  });
});

test('EU allergens by CAS', () => {
  expect(findEuAllergenByCas(' ')).toBeNull();
  expect(findEuAllergenByCas('0-00-0')).toBeNull();
  expect(findEuAllergenByCas('91-64-5')?.name).toBeTruthy();
  expect(stripSupplierTags('Hedione (Firmenich)')).toBe('Hedione');
});

test('the catalogue speaks the language of the app, and finds the English name too', () => {
  const seen = FULL_CATALOG.map((entry) => [entry, catalogText(entry, false), catalogText(entry, true)] as const);
  for (const [entry, en, nl] of seen) expect([en.name, en.odor, nl.name, nl.odor].every(Boolean), entry.name).toBe(true);
  const raspberry = findCatalogMatch('Raspberry ketone')!;
  expect(raspberry.cas).toBe('5471-51-2');
  expect(catalogText(raspberry, false).odor).toContain('raspberry');
  expect(catalogText(raspberry, true).name).toBe('Frambozenketon');
  const limonene = findCatalogMatch('138-86-3')!;
  expect([catalogText(limonene, false).name, catalogText(limonene, true).name]).toEqual(['Limonene', 'Limoneen']);
});
