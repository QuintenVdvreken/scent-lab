import { describe, expect, test } from 'vitest';
import {
  buildMaterialEntryFromCells,
  numFlex,
  parseAllergensFlexible,
  parseDilutionAndSolvent,
  parseFlexibleTable,
  parseIfraFlexible,
  parseMaterialEntries,
  parseStrengthValue,
  parseTenacityValue,
  parseTierValue,
  parseUnitToken,
  parseWeightGrams,
  suggestColumnMapping,
  type CsvTargetField,
} from '@/lib/materials/csv';

describe('numFlex', () => {
  test.each([
    [null, null],
    [undefined, null],
    ['   ', null],
    ['abc', null],
    ['€ 12,50', 12.5],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ["1'000", 1000],
    ['10 ml', 10],
    ['5 hours', 5],
    ['-3', -3],
    ['12.5%', 12.5],
  ])('%s -> %s', (raw, out) => {
    expect(numFlex(raw as string | null | undefined)).toBe(out);
  });
  test('a lone dash-digit run that is not finite', () => {
    expect(numFlex('1.2.3')).toBeNull();
  });
});

describe('parseUnitToken', () => {
  test.each([
    [null, null],
    ['', null],
    [' . ', null],
    ['ML.', 'ml'],
    ['cc', 'ml'],
    ['Liter', 'l'],
    ['kilo', 'kg'],
    ['milligram', 'mg'],
    ['grammen', 'g'],
    ['oz', null],
  ])('%s -> %s', (raw, out) => {
    expect(parseUnitToken(raw as string | null)).toBe(out);
  });
});

describe('parseWeightGrams', () => {
  test.each([
    [null, null],
    ['  ', null],
    ['geen', null],
    ['-5', null],
    ['2 kg', 2000],
    ['2 kilograms', 2000],
    ['500 mg', 0.5],
    ['500 milligram', 0.5],
    ['10 ml', 10],
    ['10 millilitres', 10],
    ['1 ltr', 1],
    ['15 gram', 15],
    ['15', 15],
  ])('%s -> %s', (raw, out) => {
    expect(parseWeightGrams(raw as string | null)).toBe(out);
  });
});

describe('parseFlexibleTable', () => {
  test('too few rows gives an empty table', () => {
    expect(parseFlexibleTable('name,cas')).toEqual({ delimiter: ',', headers: [], rows: [], records: [] });
  });

  test('sep= line, BOM, quotes, escaped quotes and CRLF', () => {
    const t = parseFlexibleTable('\uFEFFsep=;\r\nName;Note\r\n"Rose; ""red""";top\r\n\r\nIris;base');
    expect(t.delimiter).toBe(';');
    expect(t.headers).toEqual(['Name', 'Note']);
    expect(t.rows).toEqual([['Rose; "red"', 'top'], ['Iris', 'base']]);
    expect(t.records[0]).toEqual({ name: 'Rose; "red"', note: 'top' });
  });

  test('sep=\\t line', () => {
    const t = parseFlexibleTable('sep=\\t\nA\tB\n1\t2');
    expect(t.delimiter).toBe('\t');
    expect(t.rows).toEqual([['1', '2']]);
  });

  test('sep line with an unknown separator falls back to sniffing', () => {
    const t = parseFlexibleTable('sep=x\na|b|c\n1|2|3');
    expect(t.delimiter).toBe('|');
  });

  test('skips a title row, pads short rows and numbers duplicate and empty headers', () => {
    const t = parseFlexibleTable('My inventory\nName,Name,,Price\nRose,R2\nIris,I2,x,3,extra');
    expect(t.headers).toEqual(['Name', 'Name (2)', 'Column 3', 'Price', 'Column 5']);
    expect(t.rows[0]).toEqual(['Rose', 'R2', '', '', '']);
  });

  test('a single-column first row without a multi-column row after it stays the header', () => {
    const t = parseFlexibleTable('Name\nRose\nIris');
    expect(t.headers).toEqual(['Name']);
    expect(t.rows).toEqual([['Rose'], ['Iris']]);
  });

  test('CRLF and lone CR line endings without a sep line', () => {
    expect(parseFlexibleTable('a,b\r\n1,2\r3,4').rows).toEqual([['1', '2'], ['3', '4']]);
  });

  test('an empty text is parsed too', () => {
    expect(parseFlexibleTable('').headers).toEqual([]);
  });
});

describe('suggestColumnMapping', () => {
  test('exact synonyms, IFRA category columns and odor columns', () => {
    expect(
      suggestColumnMapping(['Naam', 'CAS-nr', 'IFRA 4', 'IFRA 5A', 'Odour', 'Description', 'Prijs (€)', '', 'Naam']),
    ).toEqual(['name', 'cas', 'ifra_all', 'ignore', 'odor_desc', 'ignore', 'price', 'ignore', 'inci']);
  });

  test('fuzzy matches and skip used fields', () => {
    expect(suggestColumnMapping(['Product title here', 'Stock in grams', 'Stock on hand'])).toEqual([
      'name',
      'stock_g',
      'ignore',
    ]);
  });

  test('value sniffing for CAS, note tier, unit and name fallback', () => {
    const headers = ['col a', 'col b', 'col c', 'col d', 'col e'];
    const rows = [
      ['x', '78-70-6', 'top', 'ml', 'Linalool'],
      ['y', '106-22-9', 'base', 'g', 'Citronellol'],
      ['z', '', 'heart', 'kg', ''],
      ['w'],
    ];
    const m = suggestColumnMapping(headers, rows);
    expect(m).toEqual(['name', 'cas', 'note_position', 'unit', 'ignore']);
  });

  test('sniffing does not claim columns that do not fit', () => {
    expect(suggestColumnMapping(['zz', 'yy'], [['nope', ''], ['nada', '']])).toEqual(['name', 'ignore']);
  });

  test('without free columns there is no name fallback', () => {
    expect(suggestColumnMapping(['cas', 'unit'])).toEqual(['cas', 'unit']);
  });

  test('second matching columns for sniffed fields stay ignored', () => {
    const m = suggestColumnMapping(['name', 'zz1', 'zz2', 'zz3', 'zz4', 'zz5', 'zz6'], [
      ['A', '78-70-6', '78-70-6', 'top', 'top', 'ml', 'ml'],
    ]);
    expect(m).toEqual(['name', 'cas', 'ignore', 'note_position', 'ignore', 'unit', 'ignore']);
  });
});

describe('value parsers', () => {
  test.each([
    [null, null],
    ['Top note', 'top'],
    ['Coeur', 'heart'],
    ['middle/base', 'heart'],
    ['fond', 'base'],
    ['sideways', null],
  ])('tier %s -> %s', (raw, out) => {
    expect(parseTierValue(raw as string | null)).toBe(out);
  });

  test.each([
    [null, null],
    ['  ', null],
    ['very strong', 4],
    ['Sterk', 3],
    ['medium', 2],
    ['light', 1],
    ['0', null],
    ['nothing', null],
    ['3.4', 3],
    ['8', 3],
    ['50', 4],
  ])('strength %s -> %s', (raw, out) => {
    expect(parseStrengthValue(raw as string | null)).toBe(out);
  });

  test.each([
    [null, null],
    ['  ', null],
    ['x', null],
    ['-1', null],
    ['2 days', 48],
    ['1 week', 168],
    ['12', 12],
  ])('tenacity %s -> %s', (raw, out) => {
    expect(parseTenacityValue(raw as string | null)).toBe(out);
  });

  test.each([
    [null, { dilutionPct: 100, solvent: null }],
    ['  ', { dilutionPct: 100, solvent: null }],
    ['neat', { dilutionPct: 100, solvent: null }],
    ['10% in DPG', { dilutionPct: 10, solvent: 'DPG' }],
    ['10%ethanol', { dilutionPct: 10, solvent: 'ethanol' }],
    ['250', { dilutionPct: 100, solvent: null }],
    ['in ethanol', { dilutionPct: 100, solvent: 'ethanol' }],
  ])('dilution %s', (raw, out) => {
    expect(parseDilutionAndSolvent(raw as string | null)).toEqual(out);
  });

  test('allergens in all formats', () => {
    expect(parseAllergensFlexible(null)).toBeNull();
    expect(parseAllergensFlexible(' ; ')).toBeNull();
    expect(
      parseAllergensFlexible(
        'Linalool|78-70-6|2.5\nBad|78-70-6|200\nLimonene (5989-27-5): 1.2%\ncitronellol 0.4\nunknown stuff 3\nnothing\n 5989-27-5 0.3\nGeraniol 150',
      ),
    ).toEqual([
      { name: 'Linalool', cas: '78-70-6', pct: 2.5 },
      { name: 'Limonene', cas: '5989-27-5', pct: 1.2 },
      { name: 'Citronellol', cas: '106-22-9', pct: 0.4 },
    ]);
  });

  test('ifra formats', () => {
    expect(parseIfraFlexible(null)).toBeNull();
    expect(parseIfraFlexible('  ')).toBeNull();
    expect(parseIfraFlexible('No limit')).toEqual({ '4': 100 });
    expect(parseIfraFlexible('4=1.5; 5a=0.2; 99=3; 6=x; =2')).toEqual({ '4': 1.5, '5A': 0.2 });
    expect(parseIfraFlexible('99=3')).toBeNull();
    expect(parseIfraFlexible('0.8')).toEqual({ '4': 0.8 });
    expect(parseIfraFlexible('150')).toBeNull();
  });
});

describe('buildMaterialEntryFromCells', () => {
  const headers = ['name', 'cas', 'type', 'odor', 'odor2', 'dilution', 'stock', 'unit', 'pack', 'density', 'ifra', 'IFRA 5A', 'solvent?', 'family', 'note', 'lot', 'allergens', 'strength', 'tenacity', 'inci', 'supplier', 'price', 'solvent'];
  const mapping: CsvTargetField[] = ['name', 'cas', 'material_type', 'odor_desc', 'odor_desc', 'dilution_pct', 'stock_g', 'unit', 'pack_g', 'density', 'ifra_all', 'ignore', 'is_solvent', 'family', 'note_position', 'lot_code', 'allergens', 'strength', 'tenacity_hours', 'inci', 'supplier_name', 'price', 'solvent'];
  const row = (over: Partial<Record<string, string>>) => headers.map((h) => over[h] ?? '');

  test('no name gives null', () => {
    expect(buildMaterialEntryFromCells(row({ cas: '78-70-6' }), headers, mapping)).toBeNull();
  });

  test('catalog enrichment by CAS with EU allergen', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'My linalool', cas: 'CAS 78-70-6', stock: '2 kg' }), headers, mapping)!;
    expect(e.catalogMatched).toBe(true);
    expect(e.material.cas).toBe('78-70-6');
    expect(e.material.allergens?.[0]).toMatchObject({ cas: '78-70-6', pct: 100 });
    expect(e.stockG).toBe(2000);
    expect(e.rawUnit).toBe('kg');
    expect(e.material.inci).toBeTruthy();
    expect(e.warnings).toEqual([]);
  });

  test('explicit values win and nothing is enriched without autoEnrich', () => {
    const e = buildMaterialEntryFromCells(
      row({
        name: 'Linalool', cas: 'n/a', type: 'synthetic', odor: 'floral', odor2: 'woody', dilution: '10% in ethanol',
        stock: '50', unit: 'ml', pack: '100 ml', density: '0,86', ifra: '4=2', 'IFRA 5A': 'no limit',
        'solvent?': 'no', family: 'Floral', note: 'heart', lot: 'L1', allergens: 'Linalool|78-70-6|100',
        strength: 'strong', tenacity: '1 day', inci: 'LINALOOL', supplier: 'Acme', price: '€ 9,95',
      }),
      headers,
      mapping,
      { autoEnrich: false },
    )!;
    expect(e.catalogMatched).toBe(false);
    expect(e.material).toMatchObject({
      cas: 'n/a', odor_desc: 'floral; woody', dilution_pct: 10, solvent: 'ethanol', is_solvent: false,
      pack_g: 86, density: 0.86, family: 'Floral', note_position: 'heart', strength: 3, tenacity_hours: 24,
      inci: 'LINALOOL', supplier_name: 'Acme', price: 9.95, ifra: { '4': 2, '5A': 100 }, ifra_amendment: null,
    });
    expect(e.stockG).toBeCloseTo(50 * (0.1 * 0.86 + 0.9 * 0.789), 1);
    expect(e.stockEstimated).toBe(true);
    expect(e.warnings).toEqual(['ml_converted']);
    expect(e.lotCode).toBe('L1');
    expect(e.materialType).toBe('synthetic');
  });

  test('litres without density use the default and warn; unmatched names warn', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'Zzz unknown thing', stock: '1', unit: 'l', pack: '0.5 l', 'IFRA 5A': '0.3' }), headers, mapping)!;
    expect(e.stockG).toBe(900);
    expect(e.material.pack_g).toBe(450);
    expect(e.warnings).toEqual(['ml_default_density', 'unmatched']);
    expect(e.material.ifra).toEqual({ '5A': 0.3 });
  });

  test('ml stock without dilution, IFRA category cell out of range', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'Zzz', stock: '10 ml', density: '1', 'IFRA 5A': '500' }), headers, mapping, { autoEnrich: false })!;
    expect(e.stockG).toBe(10);
    expect(e.material.ifra).toBeNull();
  });

  test('mg stock and plain grams; zero stock gives null', () => {
    expect(buildMaterialEntryFromCells(row({ name: 'Zzz', stock: '500 mg' }), headers, mapping, { autoEnrich: false })!.stockG).toBe(0.5);
    expect(buildMaterialEntryFromCells(row({ name: 'Zzz', stock: '12.3456' }), headers, mapping, { autoEnrich: false })!.stockG).toBe(12.346);
    const zero = buildMaterialEntryFromCells(row({ name: 'Zzz', stock: '0' }), headers, mapping, { autoEnrich: false })!;
    expect(zero.stockG).toBeNull();
    expect(zero.rawQty).toBeNull();
    expect(zero.rawUnit).toBe('g');
    const none = buildMaterialEntryFromCells(row({ name: 'Zzz' }), headers, mapping, { autoEnrich: false })!;
    expect(none.rawUnit).toBeNull();
  });

  test('IFRA warnings: FCR, Schiff base, naturals', () => {
    const w = (name: string, extra: Record<string, string> = {}) =>
      buildMaterialEntryFromCells(row({ name, ...extra }), headers, mapping, { autoEnrich: false })!.warnings;
    expect(w('Bergamot FCR')).toEqual(['fcr_check_ifra']);
    expect(w('Aurantiol')).toEqual(['schiff_check_ifra']);
    expect(w('Rose absolute')).toEqual(['natural_check_ifra']);
    expect(w('Rose absolute', { ifra: '1' })).toEqual([]);
  });

  test('explicit no-limit marks the amendment and solvents drop their family', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'Zzz', ifra: 'onbeperkt', type: 'solvent', family: 'Woody' }), headers, mapping, { autoEnrich: false })!;
    expect(e.material.ifra_amendment).toBe('none');
    expect(e.material.is_solvent).toBe(true);
    expect(e.material.family).toBeNull();
    expect(buildMaterialEntryFromCells(row({ name: 'Zzz', family: 'carrier' }), headers, mapping, { autoEnrich: false })!.material.is_solvent).toBe(true);
    expect(buildMaterialEntryFromCells(row({ name: 'Zzz', note: 'drager' }), headers, mapping, { autoEnrich: false })!.material.is_solvent).toBe(true);
    expect(buildMaterialEntryFromCells(row({ name: 'Zzz', 'solvent?': 'ja' }), headers, mapping, { autoEnrich: false })!.material.is_solvent).toBe(true);
  });

  test('catalog solvent by name, pack in grams, catalog odor', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'Ethanol', pack: '1 kg' }), headers, mapping)!;
    expect(e.material.is_solvent).toBe(true);
    expect(e.material.pack_g).toBe(1000);
    const lin = buildMaterialEntryFromCells(row({ name: 'Linalool' }), headers, mapping)!;
    expect(lin.material.odor_desc).toBeTruthy();
    expect(lin.material.family).toBeTruthy();
  });

  test('EU allergen by CAS without catalog entry uses the allergen name', () => {
    const e = buildMaterialEntryFromCells(row({ name: 'Zzz mystery', cas: '5989-27-5' }), headers, mapping)!;
    expect(e.material.allergens?.[0].cas).toBe('5989-27-5');
  });

  test('missing cells are treated as empty', () => {
    expect(buildMaterialEntryFromCells(['Zzz'], ['name', 'cas'], ['name', 'cas'], { autoEnrich: false })!.material.cas).toBeNull();
    expect(buildMaterialEntryFromCells(['Zzz', '78-70-6', 'skip'], ['name'], ['name', 'cas', 'ignore'], { autoEnrich: false })!.material.cas).toBe('78-70-6');
  });
});

describe('parseMaterialEntries', () => {
  test('auto mapping, custom mapping, and empty input', () => {
    expect(parseMaterialEntries('')).toEqual([]);
    expect(parseMaterialEntries('name,cas\n')).toEqual([]);
    const text = 'name,cas\nLinalool,78-70-6\n,\nZzz,';
    expect(parseMaterialEntries(text).map((e) => e.material.name)).toEqual(['Linalool', 'Zzz']);
    expect(parseMaterialEntries(text, ['cas', 'name']).map((e) => e.material.name)).toEqual(['78-70-6']);
    expect(parseMaterialEntries(text, ['name']).length).toBe(2);
  });
});
