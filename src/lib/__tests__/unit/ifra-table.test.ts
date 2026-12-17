import { describe, expect, test } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parseIfraOverview, parseLimit, ifraLimitsByCas } from '@/lib/ifra/table';

const cell = (ref: string, v: string, kind: 's' | 'n' | 'inline' | 'empty' = 'n') =>
  kind === 'inline' ? `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`
  : kind === 's' ? `<c r="${ref}" t="s"><v>${v}</v></c>`
  : kind === 'empty' ? `<c r="${ref}"/>`
  : `<c r="${ref}"><v>${v}</v></c>`;
const sheet = (rows: string[][]) => `<worksheet><sheetData>${rows.map((cells, i) => `<row r="${i + 1}">${cells.join('')}</row>`).join('')}</sheetData></worksheet>`;
const xlsx = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe('IFRA overview parser', () => {
  test('reads standards with shared, inline and numeric cells', () => {
    const shared = `<sst><si><t>Name of the IFRA Standard</t></si><si><t>CAS numbers</t></si><si><r><t>Cou</t></r><r><t>marin &amp; co</t></r></si></sst>`;
    const rows = [
      [cell('A1', 'title', 'inline')],
      [cell('A2', 'Key', 'inline'), cell('B2', '0', 's'), cell('C2', '1', 's'), cell('D2', 'IFRA Standard Type', 'inline'), cell('E2', 'Amendment number', 'inline'), cell('F2', 'Synonyms', 'inline'), cell('G2', 'Category 4 (%)', 'inline'), cell('H2', 'Category 5A (%)', 'inline'), cell('I2', 'Category 99 (%)', 'inline'), cell('J2', 'Other', 'inline')],
      [cell('A3', 'K1', 'inline'), cell('B3', '2', 's'), cell('C3', '91-64-5', 'inline'), cell('D3', 'Restriction', 'inline'), cell('E3', '51', 'inline'), cell('F3', 'Tonka camphor\nCoumarine', 'inline'), cell('G3', '1.5'), cell('H3', 'See Notebox', 'inline'), cell('I3', '9')],
      [cell('A4', 'K2', 'inline'), cell('B4', 'Bad &lt;stuff&gt; &#65;', 'inline'), cell('C4', 'n/a', 'inline'), cell('D4', 'Prohibition', 'inline'), cell('G4', '', 'empty'), cell('H4', '99', 's')],
      [cell('A5', '', 'inline'), cell('B5', '', 'inline')],
      [cell('B6', 'NoType', 'inline'), cell('C6', '50-00-0', 'inline'), cell('G6', 'junk', 'inline')],
      [cell('G7', '1')],
      [cell('B8', 'NoCas', 'inline')],
    ];
    const out = parseIfraOverview(xlsx({ 'xl/sharedStrings.xml': shared, 'xl/worksheets/sheet1.xml': sheet(rows) }));
    expect(out).toHaveLength(4);
    expect(out[0]).toMatchObject({ key: 'K1', name: 'Coumarin & co', type: 'RESTRICTION', cas: ['91-64-5'], synonyms: ['Tonka camphor', 'Coumarine'], limits: { '4': 1.5 }, unsure: ['5A'], amendment: '51' });
    expect(out[1]).toMatchObject({ name: 'Bad <stuff> A', type: 'PROHIBITION', cas: [], limits: { '4': 0 } });
    expect(out[2]).toMatchObject({ name: 'NoType', type: '', limits: {} });
  });
  test('without shared strings, on another sheet, without a header or columns', () => {
    const header = [cell('A1', 'Name of the IFRA Standard', 'inline'), cell('B1', 'CAS numbers', 'inline'), cell('C1', 'Category 4 (%)', 'inline')];
    const data = [cell('A2', 'X', 'inline'), cell('B2', '1-11-1', 'inline'), cell('C2', '2')];
    expect(parseIfraOverview(xlsx({ 'xl/worksheets/sheet2.xml': sheet([header, data]) }))).toHaveLength(1);
    expect(parseIfraOverview(xlsx({ 'xl/worksheets/sheet1.xml': sheet([[cell('A1', 'nothing', 'inline')]]) }))).toEqual([]);
    expect(parseIfraOverview(xlsx({ 'xl/worksheets/sheet1.xml': sheet([[cell('A1', 'Name of the IFRA Standard', 'inline'), cell('B1', 'CAS numbers', 'inline')]]) }))).toEqual([]);
    expect(() => parseIfraOverview(xlsx({ 'other.xml': '<x/>' }))).toThrow('geen werkblad');
  });
  test('parseLimit', () => {
    expect(parseLimit('')).toEqual({});
    expect(parseLimit('No restriction')).toEqual({ value: 100 });
    expect(parseLimit('see note box')).toEqual({ unsure: true });
    expect(parseLimit('0,10')).toEqual({ value: 0.1 });
    expect(parseLimit('none')).toEqual({});
    expect(parseLimit('-1')).toEqual({});
  });
  test('limits by CAS merge strictest and keep amendments', () => {
    const st = (over: any) => ({ key: '', name: 'N', amendment: '', type: '', cas: [], synonyms: [], limits: {}, unsure: [], ...over });
    const r = ifraLimitsByCas([
      st({ name: 'Limonene', cas: ['1-1-1'], limits: { '4': 2 }, amendment: '49', unsure: ['5A'] }),
      st({ name: 'Other', cas: ['1-1-1'], limits: { '4': 1, '5A': 3 }, amendment: '51' }),
      st({ name: 'Old', cas: ['1-1-1'], limits: {}, amendment: '' }),
      st({ name: 'Group', cas: [], limits: { '4': 1 } }),
      st({ name: 'Empty', cas: ['2-2-2'], limits: {} }),
    ]);
    expect(r.rows).toEqual([{ cas: '1-1-1', name: 'Limonene', amendment: '51', limits: { '4': 1, '5A': 3 } }]);
    expect(r.unsure).toBe(1);
    expect(r.groups).toBe(1);
    expect(r.byName.get('limoneen')).toBe(r.byName.get('limonene'));
  });
});
