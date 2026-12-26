import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDb, type Db } from '@/test/supabase';
import { RedirectError, cookieJar } from '@/test/next';

const h = vi.hoisted(() => ({ db: null as any, cookies: null as any, headers: new Headers({ host: 'app.test' }), revalidated: [] as unknown[][] }));
vi.mock('@/lib/db/server', () => ({
  createClient: async () => h.db.client,
  getUser: async () => (await h.db.client.auth.getUser()).data.user,
}));
vi.mock('next/headers', () => ({ cookies: async () => h.cookies, headers: async () => h.headers }));
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => { h.revalidated.push(a); }, revalidateTag: () => {} }));
vi.mock('next/navigation', async () => {
  const { RedirectError, NotFoundError } = await import('@/test/next');
  return { redirect: (u: string) => { throw new RedirectError(u); }, notFound: () => { throw new NotFoundError(); } };
});
const m = vi.hoisted(() => ({
  catalog: undefined as any,
  ifraHits: [] as any[],
  pubchem: null as any,
  unified: {} as Record<string, unknown>,
  unifiedInputs: [] as any[],
  eu: {} as Record<string, { name: string; cas: string }>,
  aiOk: true,
  aiScent: null as any,
  aiScentArgs: [] as unknown[][],
  extract: null as any,
  det: null as any,
  aiDoc: null as any,
  inferred: {} as Record<string, unknown>,
  desc: null as any,
  aiDesc: null as any,
  aiDescArgs: [] as unknown[][],
}));
const val = (v: unknown) => (v instanceof Error ? Promise.reject(v) : Promise.resolve(v));
vi.mock('unpdf', () => ({ extractText: (buf: Uint8Array) => { if (m.extract === 'throw') throw new Error('sync'); return val(typeof m.extract === 'function' ? m.extract(buf) : m.extract); } }));
vi.mock('@/lib/ai/limit', () => ({ aiAllowed: async () => ({ ok: m.aiOk }) }));
vi.mock('@/lib/ai/pubchem', () => ({ lookupPubChem: () => val(m.pubchem) }));
vi.mock('@/lib/ifra', async (orig) => ({
  ...(await orig<typeof import('@/lib/ifra')>()),
  searchIfra: () => m.ifraHits,
  resolveUnifiedIfra: (input: unknown) => { m.unifiedInputs.push(input); return { source: 'unknown', limits: null, amendment: null, matchedName: null, matchedCas: null, isIndicative: false, constituents: [], limitingCat4: null, botanicalName: null, ...m.unified }; },
}));
vi.mock('@/lib/materials/catalog', async (orig) => ({ ...(await orig<typeof import('@/lib/materials/catalog')>()), catalogText: (entry: { name: string; odor: string }) => ({ name: entry.name, odor: entry.odor }), findCatalogMatch: () => m.catalog, findEuAllergenByCas: (cas: string) => m.eu[cas] }));
vi.mock('@/lib/materials/pdfParse', () => ({ parseDocumentText: () => m.det }));
vi.mock('@/lib/materials/pdfAi', () => ({
  aiExtractMaterialFromPdfs: () => val(m.aiDoc),
  aiExtractFromDescription: (...a: unknown[]) => { m.aiDescArgs.push(a); return val(m.aiDesc); },
  aiSuggestScentProfile: (...a: unknown[]) => { m.aiScentArgs.push(a); return val(m.aiScent); },
}));
vi.mock('@/lib/materials/textExtract', () => ({ extractFromDescription: () => m.desc, inferScentProfileFromMeta: () => m.inferred }));

import { analyzeMaterialDescription, lookupMaterial, parseMaterialPdfs } from '@/app/actions/lookup';

let db: Db;
beforeEach(() => {
  db = createDb();
  h.db = db;
  h.cookies = cookieJar({ locale: 'en' });
  h.revalidated = [];
  Object.assign(m, {
    catalog: undefined, ifraHits: [], pubchem: null, unified: {}, unifiedInputs: [], eu: {}, aiOk: true, aiScent: null, aiScentArgs: [],
    extract: { text: 'doc text' }, det: null, aiDoc: null, inferred: {}, desc: null, aiDesc: null, aiDescArgs: [],
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
void redirectOfUnused;
function redirectOfUnused() { return RedirectError; }

const CAT = { name: 'Linalool', cas: '78-70-6', inci: 'LINALOOL', family: 'citrus', pos: 'top', strength: 2, tenacity: 4, odor: 'floral', density: 0.86, allergen: true, solvent: false };
const PUB = { cas: '1-11-1', displayName: 'Pub name', iupac: 'iupac', formula: 'C10', molWeight: 154, density: 0.9 };
const C1 = { name: 'Limonene', cas: '5989-27-5', pct: 30 };
const C2 = { name: 'Other', cas: '9-9-9', pct: 5 };

describe('lookupMaterial', () => {
  test('signed out and empty', async () => {
    db.setUser(null);
    expect(await lookupMaterial('x')).toEqual({ ok: false });
    db.setUser({ id: 'u' });
    expect(await lookupMaterial('  ')).toEqual({ ok: false });
    expect(await lookupMaterial(null as any)).toEqual({ ok: false });
  });

  test('catalog hit with everything', async () => {
    m.catalog = CAT;
    m.pubchem = PUB;
    m.unified = { source: 'direct_standard', limits: { '4': 1 }, constituents: [C1, C2] };
    m.eu = { '78-70-6': { name: 'Linalool', cas: '78-70-6' }, '5989-27-5': { name: 'Limonene', cas: '5989-27-5' } };
    const res = await lookupMaterial(' linalool ');
    expect(res.ok && res.hit).toMatchObject({
      sources: ['catalog', 'pubchem', 'ifra', 'allergen'], kind: 'aroma', name: 'Linalool', inci: 'LINALOOL', cas: '78-70-6',
      density: 0.86, family: 'Citrus', note_position: 'top', strength: 2, tenacity_hours: 4, odor_desc: 'floral', is_solvent: false,
      ifra: { '4': 1 }, ifra_amendment: 'IFRA 51', ifraStatus: 'from_ifra_db', iupac: 'iupac', formula: 'C10', molWeight: 154,
      constituents: [{ ...C1, isAllergen: true }, { ...C2, isAllergen: false }],
    });
    expect(res.ok && res.hit.allergens).toEqual([{ name: 'LINALOOL', cas: '78-70-6', pct: 100 }, { name: 'Limonene', cas: '5989-27-5', pct: 30 }]);
    expect(m.unifiedInputs[0]).toEqual({ name: 'Linalool', cas: '78-70-6', isSolvent: false });
    expect(m.aiScentArgs).toHaveLength(0);
  });

  test('solvent from the catalog with sparse fields', async () => {
    m.catalog = { name: 'Ethanol', cas: '64-17-5', solvent: true, allergen: true };
    m.pubchem = new Error('down');
    m.unified = { source: 'no_restriction', amendment: 'x' };
    const res = await lookupMaterial('ethanol');
    expect(res.ok && res.hit).toMatchObject({
      sources: ['catalog', 'allergen'], kind: 'solvent', inci: null, density: null, family: null, note_position: null, strength: null,
      tenacity_hours: null, odor_desc: null, is_solvent: true, ifraStatus: null, ifra_amendment: 'x', iupac: null, formula: null, molWeight: null,
      allergens: [{ name: 'Ethanol', cas: '64-17-5', pct: 100 }],
    });
  });

  test('CAS query via PubChem with AI scent and an annex limit', async () => {
    m.pubchem = { ...PUB, iupac: null, density: null };
    m.unified = { source: 'annex_natural', limits: { '4': 2 }, botanicalName: 'Rosa', matchedCas: 'mc' };
    m.eu = { '8007-01-0': { name: 'Rose oil', cas: '8007-01-0' } };
    m.aiScent = { odorDesc: 'rosy', family: 'citrus', notePosition: 'heart', strength: 3 };
    const res = await lookupMaterial('8007-01-0');
    expect(res.ok && res.hit).toMatchObject({
      sources: ['pubchem', 'ifra', 'allergen', 'ai'], kind: 'essential', name: 'Pub name', inci: 'ROSE OIL', cas: '8007-01-0',
      ifraStatus: 'from_ifra_annex', ifra_amendment: '51-annex', family: 'Citrus', note_position: 'heart', strength: 3, odor_desc: 'rosy', iupac: 'Rosa',
    });
    expect(res.ok && res.hit.allergens).toEqual([{ name: 'Rose oil', cas: '8007-01-0', pct: 100 }]);
    expect(m.aiScentArgs[0]).toEqual(['Pub name', 'Rosa', 'en']);
  });

  test('IFRA search hit (natural) with an empty AI answer', async () => {
    m.ifraHits = [{ name: 'Oakmoss', cas: '90028-68-5', kind: 'natural', exact: true }];
    m.unified = { source: 'annex_schiff', limits: { '4': 0.1 } };
    m.aiScent = { odorDesc: null, family: null, notePosition: null };
    const res = await lookupMaterial('oak');
    expect(res.ok && res.hit).toMatchObject({ sources: ['ifra'], kind: 'essential', name: 'Oakmoss', cas: '90028-68-5', iupac: null, family: null });
    expect(m.unifiedInputs[0].name).toBe('Oakmoss');
    expect(m.aiScentArgs[0]).toEqual(['Oakmoss', null, 'en']);
  });

  test('annex FCR, AI fails, AI not allowed', async () => {
    m.ifraHits = [{ name: 'Mix', cas: '5-5-5', kind: 'single', exact: true }];
    m.unified = { source: 'annex_fcr', limits: { '4': 3 } };
    m.aiScent = new Error('ai');
    let res = await lookupMaterial('mix');
    expect(res.ok && res.hit).toMatchObject({ ifraStatus: 'from_ifra_annex', kind: 'aroma' });
    m.aiOk = false;
    res = await lookupMaterial('mix');
    expect(m.aiScentArgs).toHaveLength(1);
  });

  test('statuses without limits and the AI name fallback to the query', async () => {
    m.pubchem = { displayName: '' };
    for (const [source, status, amendment] of [
      ['direct_standard', null, null], ['annex_natural', null, null], ['no_restriction', null, null], ['specification', 'specification', 'spec'], ['invalid_cas', 'invalid_cas', null], ['existing', null, null],
    ] as const) {
      m.unified = { source, amendment: source === 'specification' ? 'spec' : null, limits: null };
      const res = await lookupMaterial('some oil');
      expect(res.ok && res.hit).toMatchObject({ ifraStatus: status, ifra_amendment: amendment, name: 'some oil', kind: 'essential', cas: null });
    }
    expect(m.aiScentArgs[0][0]).toBe('some oil');
  });

  test('no_restriction with a CAS', async () => {
    m.unified = { source: 'no_restriction' };
    m.pubchem = { cas: '2-22-2' };
    const res = await lookupMaterial('thing');
    expect(res.ok && res.hit).toMatchObject({ ifraStatus: 'no_restriction', ifra_amendment: 'none', cas: '2-22-2', sources: ['pubchem', 'ifra'] });
  });

  test('a name that only contains the word is a suggestion, never filled in', async () => {
    m.ifraHits = [{ name: 'Chenopodium oil', cas: '8006-99-3' }, { name: 'No number', cas: null }, { name: 'Spearmint oil', cas: '8008-79-5' }];
    expect(await lookupMaterial('mint')).toEqual({ ok: false, near: [{ name: 'Chenopodium oil', cas: '8006-99-3' }, { name: 'Spearmint oil', cas: '8008-79-5' }] });
  });

  test('nothing anywhere', async () => {
    expect(await lookupMaterial('zzz')).toEqual({ ok: false });
  });

  test('found only through constituents or the allergen list', async () => {
    m.unified = { constituents: [C2], matchedCas: 'm-c' };
    let res = await lookupMaterial('blend');
    expect(res.ok && res.hit).toMatchObject({ cas: 'm-c', allergens: null, constituents: [{ ...C2, isAllergen: false }] });
    m.unified = {};
    m.eu = { '5989-27-5': { name: 'Limonene', cas: '5989-27-5' } };
    res = await lookupMaterial('5989-27-5');
    expect(res.ok && res.hit).toMatchObject({ name: 'Limonene', inci: 'LIMONENE', allergens: [{ name: 'Limonene', cas: '5989-27-5', pct: 100 }], kind: 'aroma' });
  });

  test('CAS query names: IFRA hit name, then nothing', async () => {
    m.ifraHits = [{ name: 'Coumarin', cas: '91-64-5', exact: true }];
    let res = await lookupMaterial('91-64-5');
    expect(res.ok && res.hit.name).toBe('Coumarin');
    m.ifraHits = [];
    m.unified = { limits: { '4': 1 } };
    res = await lookupMaterial('11-11-1');
    expect(res.ok && res.hit).toMatchObject({ name: null, kind: 'aroma' });
  });

  test('catalog allergen without a CAS gives no base allergen', async () => {
    m.catalog = { name: 'Thing', cas: '', allergen: true };
    const res = await lookupMaterial('thing');
    expect(res.ok && res.hit).toMatchObject({ allergens: null, cas: '' });
  });
});

const pdf = (name = 'Rose_oil-SDS.pdf', size = 10) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });
const files = (...f: File[]) => { const d = new FormData(); for (const x of f) d.append('files', x); return d; };
const DET = {
  docType: 'sds', kind: null, name: null, supplier: null, inci: null, cas: null, ufi: null, density: null, iupac: null, formula: null,
  ifra: {}, ifraAmendment: null, odor: null, allergenSource: null, allergens: [], constituents: [], notes: [], productForm: null,
};

describe('parseMaterialPdfs', () => {
  test('guards', async () => {
    db.setUser(null);
    expect(await parseMaterialPdfs(files(pdf()))).toEqual({ ok: false, reason: 'parse' });
    db.setUser({ id: 'u' });
    expect(await parseMaterialPdfs(files(pdf('a.pdf', 0)))).toEqual({ ok: false, reason: 'empty' });
    const d = new FormData(); d.append('files', 'text');
    expect(await parseMaterialPdfs(d)).toEqual({ ok: false, reason: 'empty' });
    expect(await parseMaterialPdfs(files(pdf('a.pdf', 9 * 1024 * 1024)))).toEqual({ ok: false, reason: 'size' });
    expect(await parseMaterialPdfs(files(pdf()))).toEqual({ ok: false, reason: 'parse' });
  });

  test('unreadable parts are skipped', async () => {
    const bad = pdf('bad.pdf');
    Object.defineProperty(bad, 'arrayBuffer', { value: () => Promise.reject(new Error('io')) });
    m.extract = 'throw';
    expect(await parseMaterialPdfs(files(bad, pdf()))).toEqual({ ok: false, reason: 'parse' });
    m.extract = new Error('pdf');
    expect(await parseMaterialPdfs(files(pdf()))).toEqual({ ok: false, reason: 'parse' });
    m.extract = { text: ['a', 'b'] };
    m.det = DET;
    expect((await parseMaterialPdfs(files(pdf()))).ok).toBe(true);
    m.extract = { text: undefined };
    expect((await parseMaterialPdfs(files(pdf()))).ok).toBe(false);
    m.extract = { text: '  ' };
    m.aiDoc = new Error('ai');
    expect((await parseMaterialPdfs(files(pdf()))).ok).toBe(false);
  });

  test('fragrance oil SDS from the parser only: missing certificate, PARFUM, name from file', async () => {
    m.aiOk = false;
    m.det = { ...DET, ufi: 'UFI-1', allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 2 }], allergenSource: 'declared', odor: 'smoky; Citrus' };
    m.inferred = { family: 'groen', note_position: 'base', strength: 1, odor_desc: 'inf' };
    const res = await parseMaterialPdfs(files(pdf()));
    expect(res.ok && res.hit).toMatchObject({
      sources: ['pdf', 'allergen'], kind: 'fragrance_oil', docType: 'sds', name: 'Rose oil SDS', inci: 'PARFUM', cas: null, ufi: 'UFI-1',
      ifraStatus: 'missing_cert', ifra: null, family: 'Citrus', note_position: 'base', strength: 1, odor_desc: 'smoky; Citrus',
      allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 2 }], constituents: null, is_solvent: false,
    });
  });

  test('parser and AI merged: constituents, allergens, IFRA from the document', async () => {
    m.det = {
      ...DET, docType: 'unknown', name: 'Rose', cas: '8007-01-0', ifra: { '4': 1 }, ifraAmendment: '51', allergenSource: 'composition',
      allergens: [{ name: 'Geraniol', cas: '106-24-1', pct: 3 }], constituents: [{ name: 'Citronellol', cas: '106-22-9', pct: 20, isAllergen: true }],
      inci: 'ROSA', density: 0.9, iupac: 'i', formula: 'f', supplier: 'S', odor: 'nothing known',
    };
    m.aiDoc = {
      docType: 'ifra', ifra: { '4': 9, '5A': 2 }, cas: 'other', constituents: [
        { name: 'Citronellol', cas: '106-22-9', pct: 1, isAllergen: false }, { name: 'Self', cas: '8007-01-0', pct: 5 }, { name: 'All', cas: '1-1-1', pct: 100 },
        { name: 'eugenol', cas: '97-53-0', pct: 1, isAllergen: false }, { name: 'Plain', cas: '2-2-2', pct: 7, isAllergen: false }, { name: 'Flag', cas: '3-3-3', pct: 0.5, isAllergen: true },
      ],
      allergens: [{ name: 'Geraniol', cas: '106-24-1', pct: 9 }, { name: 'Self', cas: '8007-01-0', pct: 1 }, { name: 'Pure', cas: '4-4-4', pct: 100 }, { name: 'Farnesol', cas: '4602-84-0', pct: 0.2 }],
    };
    m.eu = { '97-53-0': { name: 'Eugenol', cas: '97-53-0' } };
    m.catalog = { name: 'Rose cat', cas: '8007-01-0', inci: 'CAT', family: 'fris', pos: 'heart', strength: 3, tenacity: 9, odor: 'cat', density: 1 };
    m.pubchem = PUB;
    const res = await parseMaterialPdfs(files(pdf(), pdf('b.pdf')));
    expect(res.ok && res.hit).toMatchObject({
      sources: ['pdf', 'ai', 'catalog', 'ifra', 'allergen', 'pubchem'], kind: 'essential', docType: 'ifra', name: 'Rose', inci: 'ROSA', cas: '8007-01-0',
      supplier: 'S', density: 0.9, family: 'Fresh', note_position: 'heart', strength: 3, tenacity_hours: 9, odor_desc: 'nothing known',
      ifra: { '4': 1, '5A': 2 }, ifra_amendment: '51', ifraStatus: 'parsed', iupac: 'i', formula: 'f', molWeight: 154,
    });
    const hit = res.ok ? res.hit : null;
    expect(hit!.constituents!.map((c) => [c.name, c.isAllergen])).toEqual([['Citronellol', true], ['Plain', false], ['Eugenol', true], ['Flag', true]]);
    expect(hit!.allergens!.map((a) => a.name)).toEqual(['Citronellol', 'Geraniol', 'Eugenol', 'Flag', 'Farnesol']);
  });

  test('AI-only document with catalog kinds and AI scent', async () => {
    m.aiDoc = { docType: 'sds', name: 'Iso', cas: null, kind: null, constituents: [], allergens: [], ifra: {}, inci: null, iupac: 'ai-i', formula: 'ai-f', density: 0.95, supplier: 'AS', ufi: null };
    m.catalog = undefined;
    m.aiScent = { odorDesc: 'woody', family: 'aromatisch', notePosition: 'base', strength: 2 };
    m.unified = { source: 'direct_standard', limits: { '4': 5 } };
    m.pubchem = { displayName: 'Iso pub', iupac: 'pi' };
    const res = await parseMaterialPdfs(files(pdf()));
    expect(res.ok && res.hit).toMatchObject({
      sources: ['pdf', 'ai', 'ifra', 'pubchem'], kind: null, name: 'Iso', supplier: 'AS', density: 0.95, family: 'Aromatic', note_position: 'base',
      strength: 2, odor_desc: 'woody', ifra: { '4': 5 }, ifra_amendment: 'IFRA 51', ifraStatus: 'from_ifra_db', iupac: 'ai-i', formula: 'ai-f', inci: null,
    });
    expect(m.aiScentArgs[0]).toEqual(['Iso', 'pi', 'en']);
  });

  test('kind from the catalog: solvent, essential, aroma', async () => {
    m.det = { ...DET, name: 'Thing' };
    for (const [cat, kind] of [[{ name: 'E', cas: '64-17-5', solvent: true }, 'solvent'], [{ name: 'O', cas: '8000-25-7' }, 'essential'], [{ name: 'A', cas: '78-70-6' }, 'aroma']] as const) {
      m.catalog = cat;
      const res = await parseMaterialPdfs(files(pdf()));
      expect(res.ok && res.hit).toMatchObject({ kind, cas: cat.cas, is_solvent: kind === 'solvent' });
    }
  });

  test('kind from the CAS; IFRA statuses from the reference', async () => {
    m.det = { ...DET, cas: '8000-25-7', name: 'Rosemary' };
    const run = async (unified: Record<string, unknown>) => { m.unified = unified; const r = await parseMaterialPdfs(files(pdf())); return r.ok ? r.hit : null; };
    expect(await run({ source: 'annex_natural', limits: { '4': 1 } })).toMatchObject({ kind: 'essential', ifraStatus: 'from_ifra_annex', ifra_amendment: '51-annex' });
    expect(m.unifiedInputs.at(-1)).toMatchObject({ materialType: 'essential oil', isSolvent: false });
    expect(await run({ source: 'annex_natural', limits: null })).toMatchObject({ ifraStatus: null });
    expect(await run({ source: 'no_restriction' })).toMatchObject({ ifraStatus: 'no_restriction', ifra_amendment: 'none' });
    expect(await run({ source: 'specification', amendment: 'sp' })).toMatchObject({ ifraStatus: 'specification', ifra_amendment: 'sp' });
    expect(await run({ source: 'invalid_cas' })).toMatchObject({ ifraStatus: 'invalid_cas' });
    expect(await run({ source: 'direct_standard', limits: { '4': 1 }, amendment: '50' })).toMatchObject({ ifra_amendment: '50' });
    m.det = { ...DET, cas: '78-70-6', name: 'Lin', kind: 'solvent' };
    m.eu = { '78-70-6': { name: 'Linalool', cas: '78-70-6' } };
    expect(await run({ source: 'no_restriction' })).toMatchObject({ kind: 'solvent', ifraStatus: null, is_solvent: true, allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 100 }], inci: 'LINALOOL' });
    m.det = { ...DET, cas: '78-70-6', name: 'Lin' };
    expect(await run({})).toMatchObject({ kind: 'aroma' });
  });

  test('self allergen prefers the catalog INCI; no name and no CAS', async () => {
    m.det = { ...DET, cas: '78-70-6', kind: 'aroma' };
    m.catalog = { name: 'Linalool', cas: '78-70-6', inci: 'LINALOOL CAT' };
    m.eu = { '78-70-6': { name: 'Linalool', cas: '78-70-6' } };
    let res = await parseMaterialPdfs(files(pdf()));
    expect(res.ok && res.hit.allergens).toEqual([{ name: 'LINALOOL CAT', cas: '78-70-6', pct: 100 }]);
    m.det = { ...DET, kind: 'aroma', name: '' };
    m.catalog = undefined;
    m.eu = {};
    res = await parseMaterialPdfs(files(pdf('.pdf')));
    expect(res.ok && res.hit).toMatchObject({ name: null, kind: 'aroma', inci: null });
    expect(m.unifiedInputs).toHaveLength(1);
  });

  test('fragrance oil with IFRA in the document; AI scent from constituents', async () => {
    m.det = { ...DET, kind: 'fragrance_oil', name: 'Accord', ifra: { '4': 2 }, constituents: [{ name: 'Lin', cas: '78-70-6', pct: 4, isAllergen: false }] };
    m.aiScent = { odorDesc: 'x' };
    m.aiDoc = null;
    const res = await parseMaterialPdfs(files(pdf()));
    expect(res.ok && res.hit).toMatchObject({ sources: ['pdf', 'ifra', 'ai'], ifra_amendment: 'PDF', ifraStatus: 'parsed', cas: null });
    expect(m.aiScentArgs[0][0]).toBe('Accord (contains: Lin)');
  });

  test('constituents without a name; AI answer that adds nothing', async () => {
    m.det = { ...DET, docType: 'unknown', kind: 'fragrance_oil', name: '', constituents: [{ name: 'Lin', cas: '78-70-6', pct: 4, isAllergen: false }] };
    m.aiDoc = { constituents: [], allergens: [], ifra: {} };
    m.catalog = { name: 'Cat' };
    let res = await parseMaterialPdfs(files(pdf('x.pdf')));
    expect(res.ok && res.hit).toMatchObject({ name: null, docType: 'unknown', kind: 'fragrance_oil' });
    m.det = { ...DET, kind: 'aroma', name: '', cas: '1-11-1', constituents: [{ name: 'Lin', cas: '78-70-6', pct: 4, isAllergen: false }] };
    m.catalog = undefined;
    m.aiScent = { family: 'citrus' };
    res = await parseMaterialPdfs(files(pdf('.pdf')));
    expect(m.aiScentArgs.at(-1)![0]).toBe(' (contains: Lin)');
    expect(res.ok && res.hit.family).toBe('Citrus');
    m.aiDoc = null;
    m.aiScent = { notePosition: 'top' };
    res = await parseMaterialPdfs(files(pdf('.pdf')));
    expect(res.ok && res.hit.sources).toContain('ai');
    m.catalog = undefined;
    m.det = { ...DET, kind: 'aroma', name: '', cas: '1-11-1' };
    m.aiScent = { odorDesc: null, family: null, notePosition: null };
    m.pubchem = { displayName: 'P' };
    res = await parseMaterialPdfs(files(pdf('.pdf')));
    expect(m.aiScentArgs.at(-1)![0]).toBe('P');
    expect(res.ok && res.hit.sources).not.toContain('ai');
    m.pubchem = {};
    await parseMaterialPdfs(files(pdf('.pdf')));
    expect(m.aiScentArgs.at(-1)![0]).toBe('');
    m.aiScent = new Error('x');
    res = await parseMaterialPdfs(files(pdf('.pdf')));
    expect(res.ok).toBe(true);
  });

  test('no kind at all', async () => {
    m.det = { ...DET, name: 'Mystery' };
    m.pubchem = new Error('down');
    const res = await parseMaterialPdfs(files(pdf()));
    expect(res.ok && res.hit).toMatchObject({ kind: null, inci: null });
  });
});

const DESC = { name: null, inci: null, cas: null, kind: null, ifra: {}, family: null, supplier: null, density: null, dilution_pct: null, solvent: null, note_position: null, strength: null, tenacity_hours: null, odor_desc: null, allergens: [] };

describe('analyzeMaterialDescription', () => {
  test('guards', async () => {
    db.setUser(null);
    expect(await analyzeMaterialDescription('long enough')).toEqual({ ok: false });
    db.setUser({ id: 'u' });
    expect(await analyzeMaterialDescription(' abc ')).toEqual({ ok: false });
    expect(await analyzeMaterialDescription(null as any)).toEqual({ ok: false });
  });

  test('text only, IFRA in the text', async () => {
    m.aiOk = false;
    m.desc = { ...DESC, name: 'Bergamot', ifra: { '4': 0.4 }, family: 'citrus', allergens: [{ name: 'Lim', cas: '5989-27-5', pct: 30 }], dilution_pct: 10, solvent: 'DPG', inci: 'CB', supplier: 'S', density: 0.88, note_position: 'top', strength: 2, tenacity_hours: 1, odor_desc: 'zest', kind: 'essential' };
    const res = await analyzeMaterialDescription('Bergamot oil, 10% in DPG');
    expect(res.ok && res.hit).toMatchObject({
      sources: ['text', 'ifra'], kind: 'essential', name: 'Bergamot', inci: 'CB', cas: null, supplier: 'S', density: 0.88, dilution_pct: 10, solvent: 'DPG',
      family: 'Citrus', note_position: 'top', strength: 2, tenacity_hours: 1, odor_desc: 'zest', is_solvent: false, ifra: { '4': 0.4 }, ifra_amendment: 'Tekst', ifraStatus: 'parsed',
      allergens: [{ name: 'Lim', cas: '5989-27-5', pct: 30 }],
    });
    expect(m.aiDescArgs).toHaveLength(0);
  });

  test('AI fills in, catalog by CAS, reference IFRA', async () => {
    m.desc = { ...DESC };
    m.aiDesc = { name: 'AI name', cas: '78-70-6', kind: 'solvent', ifra: undefined, family: null, supplier: 'AS', density: null, notePosition: 'heart', strength: 4, tenacityHours: 8, odorDesc: 'ai odor' };
    m.catalog = { name: 'Linalool', cas: '78-70-6', inci: 'LIN', family: 'fris', density: 0.86, pos: 'top', strength: 1, tenacity: 2, odor: 'c' };
    m.unified = { source: 'direct_standard', limits: { '4': 1 } };
    const res = await analyzeMaterialDescription('some text here', '  Lina  ');
    expect(res.ok && res.hit).toMatchObject({
      sources: ['text', 'ai', 'catalog', 'ifra'], kind: 'solvent', name: 'AI name', inci: 'LIN', cas: '78-70-6', supplier: 'AS', density: 0.86,
      family: 'Fresh', note_position: 'heart', strength: 4, tenacity_hours: 8, odor_desc: 'ai odor', is_solvent: true, ifra_amendment: 'IFRA 51', ifraStatus: 'from_ifra_db',
      dilution_pct: null, solvent: null, allergens: null,
    });
    expect(m.aiDescArgs[0]).toEqual(['some text here', 'Lina', 'en']);
    expect(m.unifiedInputs[0]).toEqual({ name: 'Lina', cas: '78-70-6', isSolvent: true, materialType: null });
  });

  test('catalog fallbacks for every field', async () => {
    m.aiOk = false;
    m.desc = { ...DESC, cas: '78-70-6' };
    m.catalog = { name: 'Linalool', cas: '78-70-6', family: 'groen', density: 0.86, pos: 'top', strength: 1, tenacity: 2, odor: 'c' };
    m.unified = { source: 'annex_fcr', limits: { '4': 2 } };
    const res = await analyzeMaterialDescription('cas 78-70-6');
    expect(res.ok && res.hit).toMatchObject({ family: 'Green', density: 0.86, note_position: 'top', strength: 1, tenacity_hours: 2, odor_desc: 'c', ifraStatus: 'from_ifra_annex', inci: null, name: null, kind: null, supplier: null });
    expect(m.unifiedInputs[0].name).toBe('Linalool');
  });

  test('reference statuses and essential oil type', async () => {
    m.desc = { ...DESC, name: 'Rose', kind: 'essential' };
    m.aiDesc = new Error('ai');
    const run = async (unified: Record<string, unknown>) => { m.unified = unified; const r = await analyzeMaterialDescription('rose oil text'); return r.ok ? r.hit : null; };
    expect(await run({ source: 'annex_schiff', limits: null })).toMatchObject({ ifraStatus: null, family: null });
    expect(m.unifiedInputs.at(-1)).toMatchObject({ name: 'Rose', isSolvent: false, materialType: 'essential oil' });
    expect(await run({ source: 'no_restriction' })).toMatchObject({ ifraStatus: null });
    expect(await run({ source: 'specification', amendment: 's' })).toMatchObject({ ifraStatus: 'specification', ifra_amendment: 's' });
    expect(await run({ source: 'invalid_cas' })).toMatchObject({ ifraStatus: 'invalid_cas' });
    expect(await run({ source: 'direct_standard', limits: { '4': 1 }, amendment: '49' })).toMatchObject({ ifra_amendment: '49' });
    m.desc = { ...DESC, cas: '1-11-1' };
    m.aiDesc = { kind: 'essential' };
    m.catalog = undefined;
    expect(await run({ source: 'no_restriction' })).toMatchObject({ ifraStatus: 'no_restriction', ifra_amendment: 'none', kind: 'essential' });
    expect(m.unifiedInputs.at(-1)).toMatchObject({ name: '', materialType: 'essential oil' });
  });

  test('nothing to look up', async () => {
    m.aiOk = false;
    m.desc = { ...DESC };
    const res = await analyzeMaterialDescription('just words');
    expect(res.ok && res.hit).toMatchObject({ sources: ['text'], ifra: null, ifraStatus: null, family: null });
    expect(m.unifiedInputs).toHaveLength(0);
  });
});
