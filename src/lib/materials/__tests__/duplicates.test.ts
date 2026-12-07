import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MaterialRow } from '@/lib/types/materials';
import {
  computeMergedMaterialPatch,
  findDuplicateGroups,
  materialDupKey,
} from '@/lib/materials/duplicates';

function mat(overrides: Partial<MaterialRow> & { id: string; name: string }): MaterialRow {
  return {
    inci: null,
    cas: null,
    supplier_name: null,
    parent_id: null,
    dilution_pct: 100,
    solvent: null,
    is_solvent: false,
    price: null,
    pack_g: null,
    density: null,
    odor_desc: null,
    family: null,
    note_position: null,
    tenacity_hours: null,
    strength: null,
    ifra: null,
    ifra_amendment: null,
    allergens: null,
    low_stock_g: null,
    ...overrides,
  };
}

test('materialDupKey laat accenten, hoofdletters en leestekens samenvallen', () => {
  assert.equal(materialDupKey('Benzoë Siam'), materialDupKey('benzoe-siam'));
  assert.equal(materialDupKey('Ylang-Ylang (Extra)'), materialDupKey('ylang ylang extra'));
});

test('findDuplicateGroups groepeert Benzoin Siam en Benzoë Siam via gedeeld CAS en kiest degene met directe IFRA als aanbevolen', () => {
  const rows = [
    mat({
      id: '1',
      name: 'Benzoë Siam',
      cas: '9000-72-0',
      note_position: 'base',
      family: 'balsamic',
      strength: 2,
      ifra: null,
    }),
    mat({
      id: '2',
      name: 'Benzoin Siam',
      cas: '9000-72-0',
      note_position: 'base',
      family: 'balsamic',
      strength: 2,
      ifra: { '4': 40 },
      ifra_amendment: '51',
    }),
    mat({
      id: '3',
      name: 'Benzoin Siam 10%',
      cas: '9000-72-0',
      parent_id: '2',
      dilution_pct: 10,
    }),
    mat({
      id: '4',
      name: 'Benzylacetaat',
      cas: '140-11-4',
      ifra_amendment: 'none',
    }),
  ];

  const groups = findDuplicateGroups(rows, { '1': 10.57, '2': 8.35 }, '4', 'nl');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].reason, 'cas');
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[0].items[0].id, '2');
  assert.equal(groups[0].items[0].recommended, true);
  assert.equal(groups[0].items[0].ifraLabel, '40%');
  assert.equal(groups[0].items[1].id, '1');
  assert.equal(groups[0].items[1].recommended, false);
  assert.equal(groups[0].items[1].ifraLabel, null);
});

test('findDuplicateGroups voegt overlappende CAS/naam-matches samen via connected components', () => {
  const rows = [
    mat({ id: 'a', name: 'Benzoë Siam', cas: '9000-72-0' }),
    mat({ id: 'b', name: 'Benzoin Siam', cas: '9000-72-0' }),
    mat({ id: 'c', name: 'benzoe-siam', cas: null }),
  ];
  const groups = findDuplicateGroups(rows, {}, '4', 'nl');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].items.length, 3);
});

test('computeMergedMaterialPatch vult lege velden aan, kiest sterkste IFRA-bron en voegt allergenen samen zonder verlies', () => {
  const keep = mat({
    id: '1',
    name: 'Benzoë Siam',
    cas: '9000-72-0',
    odor_desc: 'Warm vanille-hars',
    ifra: { '4': 12 },
    ifra_amendment: '51-annex',
    allergens: [{ name: 'Benzyl benzoate', cas: '120-51-4', pct: 70 }],
  });
  const drop = mat({
    id: '2',
    name: 'Benzoin Siam',
    cas: '9000-72-0',
    inci: 'STYRAX TONKINENSIS RESIN EXTRACT',
    odor_desc: 'Andere omschrijving',
    ifra: { '4': 40 },
    ifra_amendment: 'PDF',
    allergens: [
      { name: 'Benzyl benzoate', cas: '120-51-4', pct: 68 },
      { name: 'Vanillin', cas: '121-33-5', pct: 2.5 },
    ],
  });

  const patch = computeMergedMaterialPatch(keep, drop);
  assert.equal(patch.inci, 'STYRAX TONKINENSIS RESIN EXTRACT');
  assert.equal(patch.odor_desc, undefined, 'bestaande omschrijving mag niet overschreven worden');
  assert.deepEqual(patch.ifra, { '4': 40 }, 'directe/PDF IFRA wint van indicatieve 51-annex');
  assert.equal(patch.ifra_amendment, 'PDF');
  const mergedAllergens = patch.allergens as { cas: string; pct: number }[];
  assert.equal(mergedAllergens.length, 2);
  assert.equal(mergedAllergens.find((a) => a.cas === '120-51-4')?.pct, 70, 'bestaand allergeen-% van keep blijft behouden');
  assert.equal(mergedAllergens.find((a) => a.cas === '121-33-5')?.pct, 2.5, 'ontbrekend allergeen uit drop wordt toegevoegd');
});
