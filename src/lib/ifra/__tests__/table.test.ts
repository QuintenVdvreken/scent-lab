import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { ifraLimitsByCas, normName, parseIfraOverview, parseLimit } from '@/lib/ifra/table';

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
