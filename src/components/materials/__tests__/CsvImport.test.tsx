// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import type { ParsedMaterialEntry } from '@/lib/materials/csv';
import type { CsvIfraPreviewItem } from '@/app/actions/formulas';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Any = Record<string, unknown>;
const acts = vi.hoisted(() => ({
  importMaterials: vi.fn(async (_t: string, _o: Any): Promise<Any> => ({ n: 2, s: 0, catalogMatched: 0, ifraMatched: 0, annexMatched: 0, lots: 0, needsReview: 0 })),
  importAllergens: vi.fn(async (_t: string): Promise<Any> => ({ n: 3 })),
  previewCsvIfra: vi.fn(async (_p: Any[]): Promise<CsvIfraPreviewItem[]> => []),
}));
vi.mock('@/app/actions/formulas', () => acts);
const csv = vi.hoisted(() => ({ entries: null as null | Record<string, ParsedMaterialEntry | null> }));
vi.mock('@/lib/materials/csv', async (orig) => {
  const real = await orig<typeof import('@/lib/materials/csv')>();
  return {
    ...real,
    buildMaterialEntryFromCells: (...args: Parameters<typeof real.buildMaterialEntryFromCells>) =>
      csv.entries ? (csv.entries[args[0][0]] ?? null) : real.buildMaterialEntryFromCells(...args),
  };
});

import CsvImport from '@/components/materials/CsvImport';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
beforeEach(() => {
  nav.reset();
  csv.entries = null;
});

const entry = (name: string, material: Any = {}, over: Partial<ParsedMaterialEntry> = {}): ParsedMaterialEntry => ({
  material: { name, cas: null, dilution_pct: 100, ...material } as ParsedMaterialEntry['material'],
  stockG: null,
  rawQty: null,
  rawUnit: null,
  stockEstimated: false,
  lotCode: null,
  materialType: null,
  catalogMatched: false,
  warnings: [],
  ...over,
});
const info = (status: CsvIfraPreviewItem['status'], over: Partial<CsvIfraPreviewItem> = {}): CsvIfraPreviewItem => ({
  status,
  cat4: 1,
  amendment: null,
  isIndicative: false,
  matchedName: null,
  limitingLabel: null,
  annexCount: 0,
  euAllergenCount: 0,
  ...over,
});

/* One row per IFRA cell state; the preview answers for the first 13 rows only. */
const rows: [ParsedMaterialEntry, CsvIfraPreviewItem | null][] = [
  [entry('r0', { ifra: { '4': 1.5 }, note_position: 'top', family: 'citrus', allergens: [{ cas: '1' }] }, { catalogMatched: true, stockG: 10 }), info('restricted', { euAllergenCount: 2 })],
  [entry('r1', { cas: '1-1-1', note_position: 'heart', solvent: 'DPG', dilution_pct: 10 }, { materialType: 'aroma' }), info('restricted', { cat4: 2, matchedName: 'Lilial', euAllergenCount: 1 })],
  [entry('r2', { note_position: 'base', density: 0.95 }, { stockG: 9.5, rawQty: 10, rawUnit: 'ml', stockEstimated: true }), info('restricted', { amendment: '50' })],
  [entry('r3', { note_position: 'odd' }, { stockG: 4, stockEstimated: true, warnings: ['ml_default_density'] }), info('restricted', { cat4: null })],
  [entry('r4', { family: 'Mossy stuff' }), info('annex_natural', { limitingLabel: 'Citral', matchedName: 'Lemon oil' })],
  [entry('r5'), info('annex_schiff')],
  [entry('r6'), info('annex_fcr')],
  [entry('r7'), info('annex_natural', { cat4: null })],
  [entry('r8'), info('no_limit')],
  [entry('r9', {}, { warnings: ['unmatched'] }), info('check_fcr')],
  [entry('r10'), info('check_schiff')],
  [entry('r11'), info('check_natural')],
  [entry('r12'), info('unknown')],
  [entry('r13', {}, { warnings: ['fcr_check_ifra'] }), null],
  [entry('r14', {}, { warnings: ['schiff_check_ifra'] }), null],
  [entry('r15', {}, { warnings: ['natural_check_ifra'] }), null],
  [entry('r16'), null],
];
const text = `name;cas\n${rows.map(([e]) => `${e.material.name};x`).join('\n')}\nskipped;x`;
const preview = rows.map(([, i]) => i).filter((i): i is CsvIfraPreviewItem => i !== null);

const paste = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  const box = screen.getByPlaceholderText(L.csvFlexPaste) as HTMLTextAreaElement;
  await user.click(box);
  await user.paste(value);
};
const cellOf = (name: string, col: number) => within(within(screen.getByRole('table')).getByText(name, { selector: 'span' }).closest('tr')!).getAllByRole('cell')[col];

describe('CsvImport (materials)', () => {
  test('preview table: every IFRA cell state, stock, tier, allergens and summary (English)', async () => {
    const user = userEvent.setup();
    csv.entries = Object.fromEntries(rows.map(([e]) => [e.material.name, e]));
    acts.previewCsvIfra.mockResolvedValueOnce(preview);
    render(<CsvImport L={L} kind="materials" />);
    await paste(user, text);
    expect(screen.getByText('rows detected', { exact: false })).toHaveTextContent('18 rows detected · delimiter: semicolon (;)');
    await screen.findByText('2%');
    const summary = screen.getByText(/matched in catalog/).closest('div')!;
    expect(summary).toHaveTextContent('1/17 matched in catalog');
    const payload = acts.previewCsvIfra.mock.calls[0][0];
    expect(payload).toHaveLength(17);
    expect(payload[0]).toEqual({ name: 'r0', cas: null, isSolvent: undefined, materialType: null, cat4Override: 1.5, existingAllergenCas: ['1'] });
    expect(payload[1]).toMatchObject({ cat4Override: null, existingAllergenCas: [] });

    expect(summary).toHaveTextContent('8 IFRA 51 limits (4 direct · 4 indicative via Annex)');
    expect(summary).toHaveTextContent('2× ml → g converted via density (1 est. at 0.90 g/ml)');
    expect(summary).toHaveTextContent('4 still need IFRA PDF');

    expect(screen.getAllByRole('row')).toHaveLength(9);
    await user.click(screen.getByRole('button', { name: 'View all 17 rows' }));
    expect(screen.getAllByRole('row')).toHaveLength(18);

    expect(cellOf('r0', 5)).toHaveTextContent('1.5%');
    expect(cellOf('r0', 2)).toHaveTextContent('Top · Citrus');
    expect(cellOf('r0', 4)).toHaveTextContent('10 g');
    expect(cellOf('r0', 6)).toHaveTextContent('2');
    expect(cellOf('r1', 1)).toHaveTextContent('1-1-1');
    expect(cellOf('r1', 2)).toHaveTextContent('Heart');
    expect(cellOf('r1', 3)).toHaveTextContent('10% · DPG');
    expect(cellOf('r1', 5).firstElementChild).toHaveAttribute('title', 'IFRA 51 · Lilial');
    expect(cellOf('r1', 6)).toHaveTextContent('Yes (1)');
    expect(cellOf('r2', 2)).toHaveTextContent('Base');
    expect(cellOf('r2', 4)).toHaveTextContent('10 ml → ~9.5 g');
    expect(cellOf('r2', 4)).toHaveAttribute('title', 'Converted using density 0.95 g/ml');
    expect(cellOf('r2', 5).firstElementChild).toHaveAttribute('title', 'IFRA 50');
    expect(cellOf('r3', 2)).toHaveTextContent('—');
    expect(cellOf('r3', 4)).toHaveTextContent(/^4 g$/);
    expect(cellOf('r3', 4)).toHaveAttribute('title', 'Converted using density 0.9 g/ml (estimate)');
    expect(cellOf('r3', 5)).toHaveTextContent('Unknown');
    expect(cellOf('r4', 2)).toHaveTextContent('Mossy stuff');
    expect(cellOf('r4', 5)).toHaveTextContent('~1%Citral');
    expect(cellOf('r4', 5).firstElementChild).toHaveAttribute('title', 'Indicative from IFRA 51 Annex · Lemon oil · Citral · — supplier PDF always prevails');
    expect(cellOf('r5', 2)).toHaveTextContent('—');
    expect(cellOf('r5', 4)).toHaveTextContent('—');
    expect(cellOf('r5', 6)).toHaveTextContent('—');
    expect(cellOf('r5', 5)).toHaveTextContent('IFRA Annex');
    expect(cellOf('r6', 5)).toHaveTextContent('FCR · Annex');
    expect(cellOf('r7', 5)).toHaveTextContent('Unknown');
    expect(cellOf('r8', 5)).toHaveTextContent('No limit');
    expect(cellOf('r9', 0)).toHaveTextContent('(manual)');
    for (const name of ['r9', 'r10', 'r11', 'r13', 'r14', 'r15']) expect(cellOf(name, 5)).toHaveTextContent('Needs IFRA PDF');
    expect(cellOf('r12', 5)).toHaveTextContent('Unknown');
    expect(cellOf('r16', 5)).toHaveTextContent('Unknown');

    await user.click(screen.getByRole('button', { name: 'Show fewer rows' }));
    expect(screen.getAllByRole('row')).toHaveLength(9);

    await user.click(screen.getByRole('checkbox', { name: /Auto-fill missing fields/ }));
    expect(screen.queryByText(/matched in catalog/)).toBeNull();
    expect(cellOf('r1', 5)).toHaveTextContent('—');
    expect(cellOf('r0', 5)).toHaveTextContent('1.5%');
    expect(cellOf('r0', 6)).toHaveTextContent('Yes (1)');
    expect(screen.queryByText('(manual)')).toBeNull();
  });

  test('without a preview: loading dots, warnings count from the rows (Dutch)', async () => {
    const user = userEvent.setup();
    csv.entries = Object.fromEntries(rows.map(([e]) => [e.material.name, e]));
    let fail: (e: Error) => void = () => {};
    acts.previewCsvIfra.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    render(<CsvImport L={N} locale="nl" kind="materials" prominent />);
    expect(screen.getByRole('heading', { name: N.csvImport })).toBeInTheDocument();
    const box = screen.getByPlaceholderText(N.csvFlexPaste);
    await user.click(box);
    await user.paste(text);
    expect(screen.getByText(/rijen herkend/)).toHaveTextContent('18 rijen herkend · scheidingsteken: puntkomma (;)');
    expect(cellOf('r1', 5)).toHaveTextContent('…');
    expect(cellOf('r0', 2)).toHaveTextContent('Top · Citrus');
    fail(new Error('down'));
    await waitFor(() => expect(cellOf('r1', 5)).toHaveTextContent('Onbekend'));
    expect(screen.getByText(/IFRA-PDF nog toe te voegen/)).toHaveTextContent('4 IFRA-PDF nog toe te voegen');
    expect(screen.getByText(/omgerekend via dichtheid/)).toHaveTextContent('(1 geschat op 0,90 g/ml)');
    expect(screen.queryByText(/IFRA 51-limieten/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Alle 17 rijen bekijken' }));
    expect(cellOf('r0', 6)).toHaveTextContent('Ja (1)');
    expect(cellOf('r1', 2)).toHaveTextContent('Hart');
    expect(cellOf('r2', 2)).toHaveTextContent('Basis');
    expect(cellOf('r2', 4)).toHaveAttribute('title', 'Omgerekend met dichtheid 0.95 g/ml');
    expect(cellOf('r3', 4)).toHaveAttribute('title', 'Omgerekend met dichtheid 0.9 g/ml (schatting)');
    expect(cellOf('r9', 0)).toHaveTextContent('(handmatig aanvullen)');
    for (const name of ['r13', 'r14', 'r15']) expect(cellOf(name, 5)).toHaveTextContent('IFRA PDF nodig');
    await user.click(screen.getByRole('button', { name: 'Minder rijen tonen' }));
    expect(screen.getByRole('button', { name: '17 grondstoffen importeren' })).toBeEnabled();
    expect(screen.getByText(/Bestaande grondstoffen/)).toBeInTheDocument();
  });

  test('Dutch cell labels with a preview', async () => {
    const user = userEvent.setup();
    csv.entries = Object.fromEntries(rows.map(([e]) => [e.material.name, e]));
    acts.previewCsvIfra.mockResolvedValueOnce(preview);
    render(<CsvImport L={N} locale="nl" kind="materials" prominent />);
    const box = screen.getByPlaceholderText(N.csvFlexPaste);
    await user.click(box);
    await user.paste(text);
    await waitFor(() => expect(screen.getByText(/herkend in parfumdatabank/)).toBeInTheDocument());
    await screen.findByText('2%');
    expect(screen.getByText(/herkend in parfumdatabank/).closest('div')!).toHaveTextContent('8 IFRA 51-limieten (4 direct · 4 indicatief via Annex)');
    await user.click(screen.getByRole('button', { name: 'Alle 17 rijen bekijken' }));
    expect(cellOf('r4', 5).firstElementChild).toHaveAttribute('title', 'Indicatief via IFRA 51 Annex · Lemon oil · Citral · — leveranciers-PDF gaat altijd voor');
    expect(cellOf('r8', 5)).toHaveTextContent('Geen limiet');
    for (const name of ['r9', 'r10', 'r11']) expect(cellOf(name, 5)).toHaveTextContent('IFRA PDF nodig');
    expect(cellOf('r0', 5)).toHaveTextContent('1,5%');
  });

  test('a stale preview is ignored once the text changes', async () => {
    const user = userEvent.setup();
    csv.entries = { a: entry('a', {}, { stockEstimated: true }), b: entry('b') };
    let first: (v: CsvIfraPreviewItem[]) => void = () => {};
    let failFirst: (e: Error) => void = () => {};
    acts.previewCsvIfra
      .mockReturnValueOnce(new Promise((resolve) => (first = resolve)))
      .mockReturnValueOnce(new Promise((_, reject) => (failFirst = reject)))
      .mockResolvedValueOnce([info('no_limit')]);
    render(<CsvImport L={L} kind="materials" />);
    await paste(user, 'name;cas\na;1');
    const area = screen.queryByRole('textbox');
    expect(area).toBeNull();
    await user.click(screen.getByRole('button', { name: L.cancel }));
    await paste(user, 'name;cas\nb;1');
    await user.click(screen.getByRole('button', { name: L.cancel }));
    await paste(user, 'name;cas\na;1\nb;2');
    first([info('restricted', { cat4: 7 })]);
    failFirst(new Error('x'));
    await waitFor(() => expect(cellOf('a', 5)).toHaveTextContent('No limit'));
    expect(screen.queryByText('7%')).toBeNull();
    expect(screen.getByText(/converted via density/)).toHaveTextContent(/^1× ml → g converted via density$/);
  });

  test('mapping: no name column, choose one, ignore samples; bad text; drag and drop; file pick', async () => {
    const user = userEvent.setup();
    const { container } = render(<CsvImport L={L} kind="materials" help="Own help" />);
    expect(screen.getByText('Own help')).toBeInTheDocument();
    expect(container.querySelector('details')).not.toBeNull();
    await paste(user, 'just one line');
    expect(screen.getByText(L.csvBad)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.cancel }));

    await paste(user, 'foo,bar\n,Lemon\n,Lime');
    expect(screen.getByRole('button', { name: 'Import 0 materials' })).toBeDisabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'foo' }), 'ignore');
    expect(screen.getByText('Map at least one column to Name *')).toBeInTheDocument();
    expect(screen.getByText(/delimiter/)).toHaveTextContent('comma (,)');
    expect(screen.getByRole('button', { name: 'Import 0 materials' })).toBeDisabled();
    expect(screen.getByTitle('Lemon')).toBeInTheDocument();
    expect(screen.queryByTitle('')).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: 'bar' }), 'name');
    expect(screen.queryByText('Map at least one column to Name *')).toBeNull();
    expect(screen.getByRole('button', { name: 'Import 2 materials' })).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: /Skip existing/ }));
    await user.click(screen.getByRole('checkbox', { name: /Auto-fill/ }));
    let finish: (v: Any) => void = () => {};
    acts.importMaterials.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(screen.getByRole('button', { name: 'Import 2 materials' }));
    expect(screen.getByRole('button', { name: L.loading })).toBeDisabled();
    expect(acts.importMaterials).toHaveBeenCalledWith('foo,bar\n,Lemon\n,Lime', { mapping: ['ignore', 'name'], skipDuplicates: false, autoEnrich: false });
    finish({ error: true });
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.csvBad, tone: 'bad' }));
    expect(screen.getByRole('button', { name: 'Import 2 materials' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: L.cancel }));

    const zone = screen.getByText(L.csvDropPrompt).closest('div.border-dashed')!;
    fireEvent.dragOver(zone);
    expect(zone.className).toContain('border-accent');
    fireEvent.dragLeave(zone);
    expect(zone.className).not.toContain('border-accent');
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    fireEvent.drop(zone, { dataTransfer: {} });
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['name|cas\nIso|1'], 'drop.csv')] } });
    expect(await screen.findByText('drop.csv')).toBeInTheDocument();
    expect(screen.getByText(/delimiter/)).toHaveTextContent('pipe (|)');
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(screen.getByText(L.csvDropPrompt)).toBeInTheDocument();

    const input = screen.getByLabelText(L.csvFile, { selector: 'input' }) as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    await user.click(screen.getByRole('button', { name: L.csvFile }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [] } });
    await user.upload(input, new File(['name\tcas\nIso\t1'], 'sheet.tsv'));
    expect(await screen.findByText('sheet.tsv')).toBeInTheDocument();
    expect(screen.getByText(/delimiter/)).toHaveTextContent('tab (Excel/Sheets)');
  });

  test('import success toasts with every part (English and Dutch)', async () => {
    const user = userEvent.setup();
    const results: [Any, string][] = [
      [{ n: 2, s: 1, catalogMatched: 2, ifraMatched: 1, annexMatched: 1, lots: 2, needsReview: 1 }, '2 imported, 1 skipped. · 2 auto-enriched · 2 IFRA 51 limits (1 via Annex) · 2 stock lots · 1 need IFRA PDF'],
      [{ n: 2, s: 0, catalogMatched: 0, ifraMatched: 3, annexMatched: 0, lots: 0, needsReview: 0 }, '2 imported, 0 skipped. · 3 IFRA 51 limits'],
      [{ n: 1, s: 0, catalogMatched: 0, ifraMatched: 0, annexMatched: 0, lots: 0, needsReview: 0 }, '1 imported, 0 skipped.'],
    ];
    const { unmount } = render(<CsvImport L={L} kind="materials" />);
    for (const [result, message] of results) {
      await paste(user, 'name;cas\nIso;1\nLime;2');
      acts.importMaterials.mockResolvedValueOnce(result);
      await user.click(screen.getByRole('button', { name: 'Import 2 materials' }));
      await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ tone: 'ok', message }));
      expect(screen.getByPlaceholderText(L.csvFlexPaste)).toHaveValue('');
    }
    expect(nav.router.refresh).toHaveBeenCalledTimes(3);
    unmount();

    render(<CsvImport L={N} locale="nl" kind="materials" />);
    const nlResults: [Any, string][] = [
      [{ n: 2, s: 1, catalogMatched: 2, ifraMatched: 0, annexMatched: 1, lots: 2, needsReview: 1 }, '2 geïmporteerd'],
      [{ n: 2, s: 0, catalogMatched: 0, ifraMatched: 3, annexMatched: 0, lots: 0, needsReview: 0 }, '3 IFRA 51-limieten'],
    ];
    for (const [result, part] of nlResults) {
      const box = screen.getByPlaceholderText(N.csvFlexPaste);
      await user.click(box);
      await user.paste('name;cas\nIso;1\nLime;2');
      acts.importMaterials.mockResolvedValueOnce(result);
      await user.click(screen.getByRole('button', { name: '2 grondstoffen importeren' }));
      await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ tone: 'ok', message: expect.stringContaining(part) }));
    }
    expect(toast.pushToast.mock.calls.at(-2)![0].message).toContain('2 automatisch aangevuld · 1 IFRA 51-limieten (1 via Annex) · 2 voorraadloten · 1 zonder IFRA-PDF');
  });

  test('Dutch mapping hints and delimiter names', async () => {
    const user = userEvent.setup();
    render(<CsvImport L={N} locale="nl" kind="materials" />);
    const box = screen.getByPlaceholderText(N.csvFlexPaste);
    await user.click(box);
    await user.paste('foo,bar\n1,2');
    await user.selectOptions(screen.getByRole('combobox', { name: 'foo' }), 'ignore');
    expect(screen.getByText('Wijs minstens één kolom toe aan Naam *')).toBeInTheDocument();
    expect(screen.getByText(/scheidingsteken/)).toHaveTextContent('komma (,)');
    expect(screen.getByText('Kolommen koppelen (automatisch herkend)')).toBeInTheDocument();
    expect(screen.getAllByRole('option', { name: 'Negeren' }).length).toBe(2);
    await user.click(screen.getByRole('button', { name: N.cancel }));
    await user.click(screen.getByPlaceholderText(N.csvFlexPaste));
    await user.paste('a|b\n1|2');
    expect(screen.getByText(/scheidingsteken/)).toHaveTextContent('verticale streep (|)');
  });
});

describe('CsvImport (allergens)', () => {
  test('paste, import, error, success and file pick', async () => {
    const user = userEvent.setup();
    render(<CsvImport L={L} kind="allergens" help="Columns inci, cas" />);
    expect(screen.getByText('Columns inci, cas')).toBeInTheDocument();
    const run = screen.getByRole('button', { name: L.csvRun });
    expect(run).toBeDisabled();
    const box = screen.getByPlaceholderText(L.csvPaste);
    await user.click(box);
    await user.paste('inci;cas\nLinalool;78-70-6');
    acts.importAllergens.mockResolvedValueOnce({ error: true });
    await user.click(run);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith({ message: L.csvBad, tone: 'bad' }));
    await user.click(run);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ tone: 'ok', message: L.allergenDone.replace('{n}', '3') }));
    expect(box).toHaveValue('');
    expect(nav.router.refresh).toHaveBeenCalled();

    const input = screen.getByLabelText(L.csvFile, { selector: 'input' }) as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    await user.click(screen.getByRole('button', { name: L.csvFile }));
    expect(click).toHaveBeenCalled();
    await user.upload(input, new File(['inci;cas\nCitral;5392-40-5'], 'a.csv'));
    await waitFor(() => expect(box).toHaveValue('inci;cas\nCitral;5392-40-5'));
  });

  test('without help text', () => {
    render(<CsvImport L={L} kind="allergens" />);
    expect(screen.getByText(L.csvImport)).toBeInTheDocument();
  });
});
