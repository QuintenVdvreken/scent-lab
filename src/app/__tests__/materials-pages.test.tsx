import { beforeEach, describe, expect, test, vi } from 'vitest';
import Link from 'next/link';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const h = vi.hoisted(() => ({
  tags: vi.fn(async (..._a: unknown[]) => true),
  coverage: null as null | { total: number; verified: number; estimated: number; notVerified: number },
}));
vi.mock('@/lib/materials/tags', async (orig) => ({ ...(await orig<object>()), materialsHaveTags: h.tags }));
vi.mock('@/lib/ifra/effective', async (orig) => {
  const real = await orig<typeof import('@/lib/ifra/effective')>();
  return { ...real, ifraCoverage: (rows: Any) => h.coverage ?? real.ifraCoverage(rows) };
});

import { dict } from '@/lib/i18n/dict';
import { ButtonLink, PageHeader } from '@/components/ui';
import RouteTabs from '@/components/ui/RouteTabs';
import MaterialsTable from '@/components/materials/MaterialsTable';
import StarterLoad from '@/components/materials/StarterLoad';
import CsvImport from '@/components/materials/CsvImport';
import SavedToast from '@/components/ui/SavedToast';
import MaterialForm from '@/components/materials/MaterialForm';
import MaterialStock from '@/components/materials/MaterialStock';
import MaterialDilutions from '@/components/materials/MaterialDilutions';
import MaterialImpressions from '@/components/materials/MaterialImpressions';
import { ScentPhotoCard } from '@/components/materials/ScentPhoto';

const ID = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';
beforeEach(() => {
  resetPage();
  h.tags.mockResolvedValue(true);
  h.coverage = null;
});

describe('materials list', () => {
  const Page = async () => (await import('@/app/app/materials/page')).default;
  const header = (tree: Any) => propsOf(propsOf(tree, RouteTabs).header, PageHeader);

  test('an empty library offers the starter library and your own import', async () => {
    const P = await Page();
    const tree = await P({ searchParams: sp({}) });
    expect(propsOf(tree, StarterLoad).count).toBeGreaterThan(40);
    expect(propsOf(tree, CsvImport).prominent).toBe(true);
    expect(propsOf(header(tree).actions, ButtonLink).variant).toBe('secondary');
    expect(findAll(tree, MaterialsTable)).toHaveLength(0);
    expect(header(tree).sub).toBe(false);
    expect(propsOf(tree, SavedToast).message).toBeNull();
  });

  test('lists materials with stock, tags, filters and the IFRA summary', async () => {
    const P = await Page();
    page.db.on('materials', 'select', { data: [{ id: 'm1', name: 'Iso E' }, { id: 'm2', name: 'Ambrox' }] }, { data: [{ id: 'm1', tags: ['wood'] }, { id: 'm2', tags: [] }, { id: 'm3', tags: null }] });
    page.db.on('profiles', 'select', { data: { ifra_category: '5A', layout: { families: [{ label: 'Rose' }] } } });
    page.db.on('material_lots', 'select', { data: [{ material_id: 'm1', qty_g: '5' }, { material_id: 'm1', qty_g: null }, { material_id: 'm2', qty_g: 2 }] });
    h.coverage = { total: 2, verified: 1, estimated: 1, notVerified: 1 };
    let tree = await P({ searchParams: sp({ saved: 'Iso E', q: 'iso', pos: 'heart', fam: 'Woody', tag: 'wood', filter: 'low_stock', sort: 'price', dir: 'desc' }) });
    const table = propsOf(tree, MaterialsTable);
    expect(table).toMatchObject({ category: '5A', stock: { m1: 5, m2: 2 }, loadError: false, tags: { m1: ['wood'] } });
    expect(table.initial).toEqual({ q: 'iso', pos: 'heart', fam: 'Woody', tag: 'wood', filter: 'low_stock', sort: 'price', dir: 'desc', view: 'list' });
    expect(table.ownFamilies.map((f: Any) => f.label)).toEqual(['Rose']);
    expect(propsOf(tree, SavedToast).message).toBe(dict.en.perfumeSaved.replace('{name}', 'Iso E'));
    const sub = header(tree).sub;
    expect(findAll(sub, Link)[0].props.href).toBe('/app/materials?filter=missing_ifra');
    expect(textOf(sub)).toContain('·');

    /* Nothing estimated or unverified, odd parameters fall back, no tags column. */
    h.coverage = { total: 2, verified: 2, estimated: 0, notVerified: 0 };
    h.tags.mockResolvedValue(false);
    page.db.on('materials', 'select', { data: [{ id: 'm1', name: 'Iso E' }] });
    page.db.on('profiles', 'select', { data: null });
    page.db.on('material_lots', 'select', { data: null });
    tree = await P({ searchParams: sp({ pos: 'side', filter: 'x', sort: 'x' }) });
    expect(propsOf(tree, MaterialsTable)).toMatchObject({ category: '4', stock: {}, tags: {}, initial: { q: '', pos: '', fam: '', tag: '', filter: 'all', sort: 'name', dir: 'asc', view: 'list' } });
    tree = await P({ searchParams: sp({ view: 'photos' }) });
    expect(propsOf(tree, MaterialsTable).initial.view).toBe('photos');
    /* Zonder weergave in de link telt je laatste keuze, behalve bij een statusfilter. */
    page.jar.set('materials-view', 'photos');
    expect(propsOf(await P({ searchParams: sp({}) }), MaterialsTable).initial.view).toBe('photos');
    expect(propsOf(await P({ searchParams: sp({ view: 'list' }) }), MaterialsTable).initial.view).toBe('list');
    expect(propsOf(await P({ searchParams: sp({ filter: 'low_stock' }) }), MaterialsTable).initial.view).toBe('list');
    expect(findAll(header(tree).sub, Link)).toHaveLength(0);
    for (const sort of ['strength', 'stock', 'ifra']) expect(propsOf(await P({ searchParams: sp({ sort, filter: 'missing_ifra' }) }), MaterialsTable).initial).toMatchObject({ sort, filter: 'missing_ifra' });
  });

  test('a failed load still shows the table with a warning', async () => {
    const P = await Page();
    page.db.on('materials', 'select', { data: null, error: { message: 'x' } }, { data: null });
    page.locale = 'nl';
    const tree = await P({ searchParams: sp({}) });
    expect(propsOf(tree, MaterialsTable)).toMatchObject({ loadError: true, rows: [], locale: 'nl' });
  });
});

describe('material page', () => {
  const Page = async () => (await import('@/app/app/materials/edit/[id]/page')).default;

  test('a new material takes what you prefilled', async () => {
    const P = await Page();
    page.db.on('materials', 'select', { data: [{ id: 'x', tags: ['wood'] }, { id: 'y', tags: ['wood', 'dry'] }] }, { data: [{ id: 'p1', name: 'Iso E' }] });
    let tree = await P({ params: sp({ id: 'new' }), searchParams: sp({ name: ' Hedione ', pos: 'heart', family: ' Floral ', lookup: '1', kind: 'solvent', returnTo: '/app/atelier/x' }) });
    let form = propsOf(tree, MaterialForm);
    expect(form).toMatchObject({ initial: null, returnTo: '/app/atelier/x', tags: [], parents: [{ id: 'p1', name: 'Iso E' }] });
    expect(form.prefill).toEqual({ name: 'Hedione', pos: 'heart', family: 'Floral', kind: 'solvent', autoLookup: true });
    expect(form.tagSuggestions).toEqual(['wood', 'dry']);
    expect(propsOf(tree, PageHeader).title).toBe(dict.en.matNew);
    expect(findAll(tree, MaterialStock)).toHaveLength(0);

    h.tags.mockResolvedValue(false);
    page.db.reset();
    tree = await P({ params: sp({ id: 'new' }), searchParams: sp({ name: '  ', lookup: '1', returnTo: '//evil', pos: 'side' }) });
    form = propsOf(tree, MaterialForm);
    expect(form).toMatchObject({ tags: undefined, returnTo: undefined, parents: [], tagSuggestions: [] });
    expect(form.prefill).toEqual({ name: undefined, pos: undefined, family: undefined, kind: undefined, autoLookup: false });
    tree = await P({ params: sp({ id: 'new' }), searchParams: sp({ family: 'Woody', returnTo: 'https://x' }) });
    expect(propsOf(tree, MaterialForm).prefill.family).toBe('Woody');
    tree = await P({ params: sp({ id: 'new' }), searchParams: sp({}) });
    expect(propsOf(tree, MaterialForm).prefill).toBeUndefined();
  });

  test('unknown materials are not found', async () => {
    const P = await Page();
    await expect(P({ params: sp({ id: 'x' }), searchParams: sp({}) })).rejects.toBeInstanceOf(NotFoundError);
    await expect(P({ params: sp({ id: ID }), searchParams: sp({}) })).rejects.toBeInstanceOf(NotFoundError);
  });

  test('a pure material shows stock, dilutions and impressions', async () => {
    const P = await Page();
    page.db.on(
      'materials',
      'select',
      { data: { id: ID, name: 'Iso E', cas: '54464-57-2', is_solvent: false, parent_id: null } },
      { data: [{ id: ID, tags: ['wood'] }] },
      { data: [{ id: ID, name: 'Iso E' }, { id: 'p2', name: 'Ambrox' }] },
      { data: [{ id: ID, name: 'Iso E', dilution_pct: 100, solvent: null, parent_id: null }, { id: 'd1', name: 'Iso E 10%', dilution_pct: '10', solvent: 'DPG', parent_id: ID }] },
      { data: [{ id: 's1', name: 'DPG' }] },
    );
    page.db.on('profiles', 'select', { data: { solvent: 'DPG', layout: null } });
    page.db.on('material_lots', 'select', { data: [{ id: 'l1', qty_g: 10 }] }, { data: [{ material_id: ID, qty_g: '3' }, { material_id: ID, qty_g: null }, { material_id: 's1', qty_g: 50 }] });
    page.db.on('material_impressions', 'select', { data: [{ id: 'i1', words: 'velvet' }] });
    const tree = await P({ params: sp({ id: ID }), searchParams: sp({ name: 'ignored' }) });
    expect(propsOf(tree, PageHeader).title).toBe('Iso E');
    expect(textOf(propsOf(tree, PageHeader).children)).toContain('54464-57-2');
    expect(propsOf(tree, MaterialForm)).toMatchObject({ tags: ['wood'], prefill: undefined, parents: [{ id: 'p2', name: 'Ambrox' }], knownIfra: { cat4: expect.any(Number) } });
    expect(propsOf(tree, MaterialStock).lots).toEqual([{ id: 'l1', qty_g: 10 }]);
    expect(propsOf(tree, MaterialDilutions)).toMatchObject({
      root: { id: ID, name: 'Iso E', stock: 3 },
      dilutions: [{ id: 'd1', name: 'Iso E 10%', pct: 10, solvent: 'DPG', stock: null }],
      solvents: [{ id: 's1', name: 'DPG', stock: 50 }],
      defaultSolvent: 'DPG',
      lockedPct: undefined,
    });
    expect(propsOf(tree, ScentPhotoCard)).toMatchObject({ photo: 'cedar', nl: false });
    expect(propsOf(tree, MaterialImpressions)).toMatchObject({ levels: [100, 10], impressions: [{ id: 'i1', words: 'velvet' }] });
  });

  test('a dilution points back to its pure material', async () => {
    const P = await Page();
    page.locale = 'nl';
    page.db.on(
      'materials',
      'select',
      { data: { id: ID, name: 'Iso E 10%', cas: null, is_solvent: false, parent_id: 'root', dilution_pct: 10, solvent: 'DPG' } },
      { data: null },
      { data: null },
      { data: [{ id: 'root', name: 'Iso E', cas: '54464-57-2', dilution_pct: 100, solvent: null, parent_id: null }, { id: ID, name: 'Iso E 10%', dilution_pct: 10, solvent: 'DPG', parent_id: 'root' }] },
      { data: null },
    );
    page.db.on('material_lots', 'select', { data: null }, { data: null });
    let tree = await P({ params: sp({ id: ID }), searchParams: sp({}) });
    expect(propsOf(tree, MaterialDilutions)).toMatchObject({ defaultSolvent: 'ethanol', lockedPct: 10, lockedSolvent: 'DPG', solvents: [] });
    expect(propsOf(tree, MaterialStock).lots).toEqual([]);
    /* De verdunning heeft zelf geen CAS: het beeld komt van de pure grondstof. */
    expect(propsOf(tree, ScentPhotoCard)).toMatchObject({ photo: 'cedar', nl: true });
    expect(propsOf(tree, MaterialImpressions).impressions).toEqual([]);

    /* Without a solvent name, and in English. */
    page.locale = 'en';
    page.db.on(
      'materials',
      'select',
      { data: { id: ID, name: 'Iso E 10%', is_solvent: false, parent_id: 'root', dilution_pct: 10, solvent: null } },
      { data: [] },
      { data: [] },
      { data: [{ id: 'root', name: 'Iso E', dilution_pct: 100, solvent: null, parent_id: null }] },
      { data: [] },
    );
    tree = await P({ params: sp({ id: ID }), searchParams: sp({}) });
    expect(propsOf(tree, MaterialDilutions)).toMatchObject({ lockedPct: 10, lockedSolvent: null });
    /* Een verdunning mist geen IFRA: die komt van de pure grondstof. */
    expect(propsOf(tree, MaterialForm).knownIfra).toEqual({ cat4: null });
  });

  test('a solvent or a material without family has no dilution panel', async () => {
    const P = await Page();
    page.db.on('materials', 'select', { data: { id: ID, name: 'DPG', is_solvent: true, parent_id: null } }, { data: [] });
    let tree = await P({ params: sp({ id: ID }), searchParams: sp({}) });
    expect(findAll(tree, MaterialDilutions)).toHaveLength(0);
    expect(findAll(tree, ScentPhotoCard)).toHaveLength(0);
    expect(findAll(tree, MaterialStock)).toHaveLength(1);
    page.db.on('materials', 'select', { data: { id: ID, name: 'Iso E', is_solvent: false, parent_id: null } }, { data: [] }, { data: [] }, { data: null }, { data: [] });
    tree = await P({ params: sp({ id: ID }), searchParams: sp({}) });
    expect(findAll(tree, MaterialDilutions)).toHaveLength(0);
  });
});
