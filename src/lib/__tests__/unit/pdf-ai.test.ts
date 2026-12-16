import { beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({ client: null as any, structured: vi.fn() }));
vi.mock('@/lib/ai/gemini', () => ({
  getGeminiClient: () => h.client,
  geminiStructured: (...args: unknown[]) => h.structured(...args),
}));

import { aiExtractFromDescription, aiExtractMaterialFromPdfText, aiExtractMaterialFromPdfs, aiSuggestScentProfile } from '@/lib/materials/pdfAi';

const pdf = { name: 'a.pdf', bytes: new Uint8Array([1, 2, 3]) };
const payload = {
  docType: 'sds', productForm: 'substance', kind: 'aroma', name: ' Lin ', primaryCas: ' 78-70-6 ', supplier: ' Acme ', inci: ' LINALOOL ',
  ufi: ' abcd ', density: 0.86123, iupac: ' x ', formula: ' C10 ',
  ifraLimits: [{ category: '4', limitPct: 1.23456 }, { category: '99', limitPct: 1 }, { category: '5a', limitPct: 150 }, {}],
  constituents: [
    { name: 'L', cas: '78-70-6', pct: 2 },
    { name: 'L', cas: '78-70-6', pct: 1 },
    { name: 'L', cas: '78-70-6', pct: 3 },
    { name: '  ', cas: '4567-89-9', pct: 1.5 },
    { name: 'Named', cas: '2345-67-7', pct: 1 },
    { cas: '12-34-5', pct: 1 },
    { cas: '12-34-0', pct: 1 },
    { cas: '78-70-6', pct: 0 },
    { cas: '78-70-6', pct: 101 },
    { name: 'NoCas', pct: 1 },
    {},
  ],
};

beforeEach(() => {
  h.client = null;
  h.structured.mockReset();
});

describe('aiExtractMaterialFromPdfs', () => {
  test('nothing to work with', async () => {
    expect(await aiExtractMaterialFromPdfs([], '  ')).toBeNull();
    expect(await aiExtractMaterialFromPdfText('')).toBeNull();
  });

  test('multimodal call normalizes the payload', async () => {
    const generateContent = vi.fn().mockResolvedValue({ text: JSON.stringify(payload) });
    h.client = { models: { generateContent } };
    const r = await aiExtractMaterialFromPdfs([pdf], 'plain text');
    expect(generateContent.mock.calls[0][0].contents).toHaveLength(3);
    expect(r).toEqual({
      docType: 'sds', productForm: 'substance', kind: 'aroma', name: 'Lin', cas: '78-70-6', supplier: 'Acme', inci: 'LINALOOL', ufi: 'ABCD',
      density: 0.8612, iupac: 'x', formula: 'C10', ifra: { '4': 1.2346 },
      allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 3 }],
      constituents: [
        { name: 'Linalool', cas: '78-70-6', pct: 3, isAllergen: true },
        { name: 'CAS 4567-89-9', cas: '4567-89-9', pct: 1.5, isAllergen: false },
        { name: 'Named', cas: '2345-67-7', pct: 1, isAllergen: false },
        { name: 'CAS 12-34-0', cas: '12-34-0', pct: 1, isAllergen: false },
      ],
    });
  });

  test('falls through models, then to the text fallback', async () => {
    const generateContent = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValueOnce({ text: undefined });
    h.client = { models: { generateContent } };
    const r = await aiExtractMaterialFromPdfs([pdf], '');
    expect(r).toEqual({ productForm: null, kind: null, name: null, cas: null, supplier: null, inci: null, ufi: null, density: null, iupac: null, formula: null, ifra: {}, allergens: [], constituents: [] });

    generateContent.mockReset().mockRejectedValue(new Error('down'));
    expect(await aiExtractMaterialFromPdfs([pdf], '')).toBeNull();

    h.structured.mockResolvedValueOnce({ data: { productForm: 'mixture', primaryCas: '78-70-6', docType: 'weird', kind: 'weird', density: 5 } });
    expect(await aiExtractMaterialFromPdfs([pdf], 'text')).toMatchObject({ productForm: 'mixture', cas: null, kind: null, density: null });
    expect(h.structured.mock.calls[0][0].prompt).toContain('text');
  });

  test('text only: no client, empty files or too large files', async () => {
    h.structured.mockResolvedValue({ data: { primaryCas: '12-34-5' } });
    expect((await aiExtractMaterialFromPdfText('doc'))!.cas).toBeNull();
    h.client = { models: { generateContent: vi.fn() } };
    expect(await aiExtractMaterialFromPdfs([{ name: 'e', bytes: new Uint8Array(0) }], 'doc')).toMatchObject({ cas: null });
    const big = { name: 'b', bytes: { byteLength: 15 * 1024 * 1024 } as Uint8Array };
    expect(await aiExtractMaterialFromPdfs([big], 'doc')).toMatchObject({ cas: null });
    expect(h.client.models.generateContent).not.toHaveBeenCalled();
    h.structured.mockRejectedValueOnce(new Error('x'));
    expect(await aiExtractMaterialFromPdfText('doc')).toBeNull();
  });

  test('the GEMINI_MODEL env var is tried first', async () => {
    vi.resetModules();
    vi.stubEnv('GEMINI_MODEL', ' custom-model ');
    const mod = await import('@/lib/materials/pdfAi');
    const generateContent = vi.fn().mockResolvedValue({ text: '{}' });
    h.client = { models: { generateContent } };
    await mod.aiExtractMaterialFromPdfs([pdf], '');
    expect(generateContent.mock.calls[0][0].model).toBe('custom-model');
    vi.unstubAllEnvs();
  });
});

describe.each(['nl', 'en'] as const)('aiSuggestScentProfile (%s)', (locale) => {
  test('valid values are kept', async () => {
    h.structured.mockResolvedValue({ data: { family: ' Woody ', notePosition: 'base', strength: 3.4, odorDesc: ' dry ' } });
    expect(await aiSuggestScentProfile('Cedar', 'x', locale)).toEqual({ family: 'Woody', notePosition: 'base', strength: 3, odorDesc: 'dry' });
    expect(h.structured.mock.calls[0][0].prompt).toContain('IUPAC: x');
    expect(h.structured.mock.calls[0][0].prompt).toContain(locale === 'nl' ? 'Dutch' : 'English');
  });
  test.each(['top', 'heart'])('position %s', async (pos) => {
    h.structured.mockResolvedValue({ data: { notePosition: pos } });
    expect((await aiSuggestScentProfile('A', null, locale))!.notePosition).toBe(pos);
  });
  test('junk is dropped and errors give null', async () => {
    h.structured.mockResolvedValue({ data: { notePosition: 'side', strength: 9 } });
    expect(await aiSuggestScentProfile('A', null, locale)).toEqual({ family: null, notePosition: null, strength: null, odorDesc: null });
    expect(h.structured.mock.calls[0][0].prompt).not.toContain('IUPAC');
    h.structured.mockResolvedValue({ data: { strength: 0 } });
    expect((await aiSuggestScentProfile('A', null, locale))!.strength).toBeNull();
    h.structured.mockRejectedValue(new Error('x'));
    expect(await aiSuggestScentProfile('A', null, locale)).toBeNull();
  });
});

describe.each(['nl', 'en'] as const)('aiExtractFromDescription (%s)', (locale) => {
  test('empty text', async () => {
    expect(await aiExtractFromDescription('  ', null, locale)).toBeNull();
  });
  test('values are validated', async () => {
    h.structured.mockResolvedValue({
      data: {
        kind: 'essential', name: ' N ', supplier: ' S ', family: ' F ', notePosition: 'top', strength: 2, tenacityHours: 12.4, odorDesc: ' O ',
        density: 0.9, cas: ' 78-70-6 ', ifraLimits: [{ category: '4', limitPct: 2 }, { category: 'x', limitPct: 1 }, {}],
      },
    });
    expect(await aiExtractFromDescription('desc', 'Ctx', locale)).toEqual({
      kind: 'essential', name: 'N', supplier: 'S', family: 'F', notePosition: 'top', strength: 2, tenacityHours: 12, odorDesc: 'O', density: 0.9, cas: '78-70-6', ifra: { '4': 2 },
    });
    expect(h.structured.mock.calls[0][0].prompt).toContain('(for "Ctx")');
  });
  test.each(['heart', 'base'])('position %s and junk', async (pos) => {
    h.structured.mockResolvedValue({ data: { notePosition: pos, strength: 5, tenacityHours: 0, density: 3, cas: '12-34-5', kind: 'x' } });
    expect(await aiExtractFromDescription('desc', null, locale)).toEqual({
      kind: null, name: null, supplier: null, family: null, notePosition: pos, strength: null, tenacityHours: null, odorDesc: null, density: null, cas: null, ifra: {},
    });
    expect(h.structured.mock.calls[0][0].prompt).not.toContain('(for');
  });
  test('other junk and errors', async () => {
    h.structured.mockResolvedValue({ data: { notePosition: 'side', strength: 0, tenacityHours: 5000 } });
    expect(await aiExtractFromDescription('desc', null, locale)).toMatchObject({ notePosition: null, strength: null, tenacityHours: null });
    h.structured.mockRejectedValue(new Error('x'));
    expect(await aiExtractFromDescription('desc', null, locale)).toBeNull();
  });
});
