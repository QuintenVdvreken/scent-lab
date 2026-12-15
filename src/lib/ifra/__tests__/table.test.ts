import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { ifraLimitsByCas, normName, parseIfraOverview, parseLimit } from '@/lib/ifra/table';
import {
  buildFormulaIfraMaps,
  findIfraContribution,
  getIfraDataset,
  resolveUnifiedIfra,
  searchIfra,
} from '@/lib/ifra';
import { cumulativeIfra, mergeComposition } from '@/lib/formulas/constituents';
import { resolveMaterials } from '@/lib/formulas/atelier';
import { checkIfra } from '@/lib/ifra/check';
import { parseMaterialEntries } from '@/lib/materials/csv';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i: number) => String.fromCharCode(65 + i);

/** Bouwt een minimaal xlsx-bestand zoals Excel dat schrijft, zonder echte IFRA-data. */
function workbook(rows: string[][]): Uint8Array {
  const shared: string[] = [];
  const idx = (v: string) => { const i = shared.indexOf(v); if (i >= 0) return i; shared.push(v); return shared.length - 1; };
  const sheetRows = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => (v === '' ? '' : `<c r="${col(ci)}${ri + 1}" t="s"><v>${idx(v)}</v></c>`)).join('') + '</row>').join('');
  const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`;
  return zipSync({
    'xl/workbook.xml': strToU8('<workbook/>'),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
    'xl/sharedStrings.xml': strToU8(sst),
  });
}

test('leest limieten, prohibitie en notabox uit het IFRA-werkblad', () => {
  const book = workbook([
    ['Key', 'Amendment number', 'Name of the IFRA Standard', 'CAS numbers', 'IFRA Standard type', 'Category 1 (%)', 'Category 4 (%)', 'Category 12 (%)'],
    ['IFRA_STD_900', '51', 'Testol', '123-45-6\n234-56-7', 'RESTRICTION', '0,10', 'No Restriction', '2'],
    ['IFRA_STD_901', '51', 'Banmol', '999-99-9', 'PROHIBITION', '', '', ''],
    ['IFRA_STD_902', '51', 'Noteol', '111-11-1', 'RESTRICTION', 'See Notebox ', '0.0015 (5-MOP)', ''],
  ]);
  const parsed = parseIfraOverview(book);
  assert.equal(parsed.length, 3);
  const testol = parsed[0];
  assert.deepEqual(testol.cas, ['123-45-6', '234-56-7']);
  assert.equal(testol.limits['1'], 0.1);
  assert.equal(testol.limits['4'], 100);
  assert.equal(testol.limits['12'], 2);
  assert.deepEqual(parsed[1].limits, { '1': 0, '4': 0, '12': 0 });
  assert.equal(parsed[2].limits['4'], 0.0015);
  assert.deepEqual(parsed[2].unsure, ['1']);
});

test('voegt standaarden per CAS samen met de strengste limiet', () => {
  const book = workbook([
    ['Key', 'Amendment number', 'Name of the IFRA Standard', 'CAS numbers', 'IFRA Standard type', 'Category 1 (%)', 'Category 4 (%)'],
    ['A', '49', 'Oud', '123-45-6', 'RESTRICTION', '1', '5'],
    ['B', '51', 'Nieuw', '123-45-6', 'RESTRICTION', '0.5', '7'],
    ['C', '51', 'Groepsstandaard', 'Not applicable.', 'SPECIFICATION', '', ''],
  ]);
  const { rows, unsure, groups } = ifraLimitsByCas(parseIfraOverview(book));
  assert.equal(unsure, 0);
  assert.equal(groups, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].limits['1'], 0.5);
  assert.equal(rows[0].limits['4'], 5);
  assert.equal(rows[0].amendment, '51');
});

test('matcht ook op standaardnaam en synoniemen als er geen CAS is', () => {
  const book = workbook([
    ['Key', 'Name of the IFRA Standard', 'CAS numbers', 'IFRA Standard type', 'Synonyms', 'Category 4 (%)'],
    ['S1', 'Coumarin', '91-64-5', 'RESTRICTION', '2H-1-Benzopyran-2-one\nCoumarin (natural)', '1.5'],
  ]);
  const { byName } = ifraLimitsByCas(parseIfraOverview(book));
  assert.equal(byName.get(normName('Coumarin'))?.limits['4'], 1.5);
  assert.equal(byName.get(normName('2H-1-Benzopyran-2-one'))?.limits['4'], 1.5);
  assert.equal(byName.get(normName('iets anders')), undefined);
});

test('parseLimit begrijpt komma, wetenschappelijke notatie en tekst', () => {
  assert.equal(parseLimit('0,10').value, 0.1);
  assert.equal(parseLimit('1.6000000000000001E-4').value, 0.00016);
  assert.equal(parseLimit('No restriction').value, 100);
  assert.equal(parseLimit('See Notebox ').unsure, true);
  assert.equal(parseLimit('').value, undefined);
});

test('genormaliseerde IFRA 51 dataset bevat standaarden, naturals en Schiff-basen + opgeschoonde Cassia-typo', () => {
  const ds = getIfraDataset();
  assert.ok(ds.standards.length >= 260, `verwacht >= 260 standaarden, kreeg ${ds.standards.length}`);
  const naturals = ds.contributions.filter((c) => c.kind === 'natural');
  const schiff = ds.contributions.filter((c) => c.kind === 'schiff');
  assert.ok(naturals.length >= 300, `verwacht >= 300 naturals, kreeg ${naturals.length}`);
  assert.ok(schiff.length >= 16, `verwacht >= 16 Schiff-basen, kreeg ${schiff.length}`);

  const cassia = ds.contributions.find((c) => /cassia bark oil/i.test(c.name));
  assert.ok(cassia, 'Cassia bark oil moet aanwezig zijn');
  const cinnamicAlcohol = cassia.constituents.find((x) => x.cas === '104-54-1');
  assert.equal(cinnamicAlcohol?.pct, 0.3, 'typo 0..3 moet opgeschoond zijn naar 0.3%');
});

test('disambigueert extractvormen en plantdelen bij gedeeld CAS-nummer', () => {
  const lav = resolveUnifiedIfra({ name: 'Lavendel Bulgarije', cas: '8000-28-0', materialType: 'Etherische olie' });
  assert.equal(lav.source, 'annex_natural');
  assert.equal(lav.limits?.['4'], 77);
  assert.ok(lav.constituents.every((c) => !/methoxycoumarin/i.test(c.name)), 'mag geen concrete-constituent bevatten');

  const clove = resolveUnifiedIfra({ name: 'Kruidnagel nagel', cas: '8000-34-8', materialType: 'Etherische olie' });
  assert.equal(clove.source, 'annex_natural');
  assert.equal(clove.limits?.['4'], 3.04);
  assert.match(clove.matchedName ?? '', /clove bud/i);

  const labdanum = resolveUnifiedIfra({ name: 'Labdanum absolue', cas: '8016-26-0', materialType: 'Absolue' });
  assert.equal(labdanum.source, 'annex_natural');
  assert.equal(labdanum.limits?.['4'], 41.66);
});

test('telt groepsstandaarden op (Cederhout Virginia), herkent Schiff-basen (Aurantiol) en Bergamot FCR', () => {
  const cedar = resolveUnifiedIfra({ name: 'Cederhout Virginia', cas: '8000-27-9', materialType: 'Etherische olie' });
  assert.equal(cedar.source, 'annex_natural');
  assert.equal(cedar.limits?.['4'], 4.96);

  const aurantiol = resolveUnifiedIfra({ name: 'Aurantiol', cas: '89-43-0' });
  assert.equal(aurantiol.source, 'annex_schiff');
  assert.equal(aurantiol.limits?.['4'], 3.72);

  const bergFcr = resolveUnifiedIfra({ name: 'Bergamot FCR', cas: '8007-75-8', materialType: 'Etherische olie' });
  assert.equal(bergFcr.source, 'annex_fcr');
  assert.equal(bergFcr.limits?.['4'], 100);
  assert.ok(bergFcr.constituents.length >= 2, 'Bergamot FCR behoudt Citral/Geraniol-constituenten');

  const bergExp = findIfraContribution({ name: 'Bergamot oil expressed', cas: '8007-75-8' });
  assert.ok((bergExp?.constituents.length ?? 0) >= 3, 'gesplitste Bergamot-rijen moeten samengevoegd zijn');
});

test('eigen/PDF IFRA-limieten hebben altijd voorrang op Annex', () => {
  const custom = resolveUnifiedIfra({
    name: 'Kruidnagel nagel',
    cas: '8000-34-8',
    existingLimits: { '4': 2.5 },
  });
  assert.equal(custom.source, 'existing');
  assert.equal(custom.limits?.['4'], 2.5);
  assert.equal(custom.isIndicative, false);
});

test('searchIfra doorzoekt Schiff-basen en botanische namen', () => {
  const verdantiol = searchIfra('Verdantiol');
  assert.ok(verdantiol.some((h) => h.kind === 'schiff' && h.cas === '91-51-0' && h.cat4 === 2.31));

  const lav = searchIfra('Lavandula angustifolia');
  assert.ok(lav.some((h) => h.kind === 'natural' && /lavender/i.test(h.name)));
});

test('mergeComposition en buildFormulaIfraMaps combineren SDS + Annex zonder dubbeltelling', () => {
  const merged = mergeComposition(
    [{ cas: '97-53-0', name: 'Eugenol', pct: 75 }],
    [
      { cas: '97-53-0', name: 'Eugenol', pct: 82 },
      { cas: '93-15-2', name: 'Methyl eugenol', pct: 0.1 },
    ],
  );
  assert.deepEqual(
    merged?.map((x) => [x.cas, x.pct]),
    [
      ['97-53-0', 75],
      ['93-15-2', 0.1],
    ],
  );

  const mats = [
    { id: 'clove', name: 'Kruidnagel nagel', cas: '8000-34-8', allergens: null },
    { id: 'ylang', name: 'Ylang ylang extra', cas: '8006-81-3', allergens: null },
    { id: 'alc', name: 'Ethanol', cas: '64-17-5', allergens: null },
  ];
  const { constituents, annexByMaterial } = buildFormulaIfraMaps(mats);
  const res = cumulativeIfra(
    [
      { id: '1', name: 'Kruidnagel nagel', grams: 3.1, dilutionPct: 100, isSolvent: false, composition: mergeComposition(null, annexByMaterial.clove) },
      { id: '2', name: 'Ylang ylang extra', grams: 2, dilutionPct: 100, isSolvent: false, composition: mergeComposition(null, annexByMaterial.ylang) },
      { id: '3', name: 'Ethanol', grams: 94.9, dilutionPct: 100, isSolvent: true, composition: null },
    ],
    constituents,
    '4',
  );
  const eugenol = res.rows.find((r) => r.cas === '97-53-0');
  assert.ok(eugenol, 'Eugenol moet cumulatief berekend worden uit Kruidnagel + Ylang ylang');
  assert.equal(eugenol.from.length, 2);
  assert.equal(eugenol.status, 'over');
});

test('no_restriction krijgt altijd amendment "none" en CSV "No limit" wordt niet unknown', () => {
  const vanillin = resolveUnifiedIfra({
    name: 'Vanilline',
    cas: '121-33-5',
    existingLimits: null,
    existingAmendment: 'IFRA 51',
  });
  assert.equal(vanillin.source, 'no_restriction');
  assert.equal(vanillin.amendment, 'none');

  const entries = parseMaterialEntries(
    'Name;CAS;IFRA 4\nHedione;24851-98-7;No limit\nCustom;999-99-9;\n',
  );
  assert.equal(entries[0].material.ifra?.['4'], 100);
  assert.ok('ifra_amendment' in entries[0].material);
  assert.ok('ifra_amendment' in entries[1].material);

  const entriesAll = parseMaterialEntries('Name;IFRA\nMyMaterial;Geen limiet\n');
  assert.equal(entriesAll[0].material.ifra?.['4'], 100);

  const [resolved] = resolveMaterials([
    {
      id: 'm1',
      name: 'Vanilline',
      inci: 'VANILLIN',
      cas: '121-33-5',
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
      note_position: 'base',
      tenacity_hours: null,
      strength: null,
      ifra: null,
      ifra_amendment: 'none',
      allergens: null,
    },
  ]);
  assert.equal(resolved.noStandard, true);
  const check = checkIfra(
    [{ id: '1', name: resolved.name, grams: 5, dilutionPct: 100, isSolvent: false, limits: resolved.ifra, noStandard: resolved.noStandard }],
    '4',
  );
  assert.equal(check.results[0].status, 'none');
});

/* WP-A: de tests voor effectieve IFRA draaien mee tot effective.test.ts in package.json staat (dan deze regel weghalen). */
import './effective.test';
