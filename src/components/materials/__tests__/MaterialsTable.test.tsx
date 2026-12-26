// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';
import { dict } from '@/lib/i18n/dict';
import type { MaterialRow } from '@/lib/types/materials';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
type Any = Record<string, unknown>;
const acts = vi.hoisted(() => ({
  deleteMaterial: vi.fn(async (_id: string): Promise<Any> => ({ ok: true })),
  restoreMaterial: vi.fn(async (_r: unknown): Promise<Any> => ({ ok: true })),
  mergeMaterials: vi.fn(async (_k: string, _d: string): Promise<Any> => ({ ok: true })),
  loadStarterMaterials: vi.fn(async (): Promise<Any> => ({ ok: true, n: 1, s: 0 })),
}));
vi.mock('@/app/actions/formulas', () => acts);
vi.mock('@/app/actions/materials', () => ({ prepareDilution: vi.fn() }));

import MaterialsTable from '@/components/materials/MaterialsTable';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
beforeEach(() => {
  nav.reset();
  window.history.replaceState(null, '', '/app/materials');
});

const eff = (over: Partial<EffectiveIfra>): EffectiveIfra => ({
  basis: 'ifra51',
  limits: null,
  indicative: false,
  prohibited: false,
  specification: false,
  matchedName: null,
  matchedCas: null,
  fcfHint: false,
  constituents: [],
  reason: null,
  ...over,
});
const row = (id: string, name: string, over: Partial<MaterialRow> = {}): MaterialRow => ({
  id,
  name,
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
  allergens: null,
  ...over,
});

const rows: MaterialRow[] = [
  row('a', 'Ambroxan', { cas: '6790-58-5', supplier_name: 'IFF', note_position: 'base', family: 'amber', strength: 4, price: 10, pack_g: 10, low_stock_g: 10, eff_ifra: eff({ limits: { '4': 2.5 }, matchedName: 'Ambrox' }) }),
  row('b', 'Bergamot', { note_position: 'top', family: 'citrus', price: 20, pack_g: 10, low_stock_g: 10, strength: 2, ifra: { '4': 0.4 }, ifra_amendment: '51-annex', odor_desc: 'fresh peel' }),
  row('c', 'Bergamot 10%', { parent_id: 'b', dilution_pct: 10 }),
  row('d', 'Coumarin', { cas: '91-64-5', eff_ifra: eff({ limits: { '4': 1 }, specification: true }) }),
  row('e', 'Forbidden', { eff_ifra: eff({ limits: { '4': 0 }, prohibited: true }) }),
  row('f', 'Spec only', { eff_ifra: eff({ basis: 'specification', specification: true }) }),
  row('g', 'Hedione', { note_position: 'heart', family: 'Custom smoky', inci: 'METHYL DIHYDROJASMONATE', eff_ifra: eff({ basis: 'no_standard' }) }),
  row('h', 'Mystery', { supplier_name: 'Shop' }),
  row('i', 'Free', { eff_ifra: eff({ limits: { '4': 100 } }) }),
  row('j', 'Orphan 5%', { parent_id: 'zzz', cas: '64-17-5' }),
  row('k', 'Annex oil', { eff_ifra: eff({ basis: 'ifra51_annex', limits: { '4': 0.8 }, indicative: true }) }),
  row('m', 'Old own', { ifra: null, eff_ifra: undefined, cas: '91-64-5' }),
];
const stock = { a: 5, b: 50, d: 0.25 };
const tags = { a: ['fav', 'Summer'], b: ['fav'] };
const ownFamilies = [
  { key: 'custom smoky', label: 'Smoky', color: '#333' },
  { key: 'resin', label: 'Resins', color: '#a50' },
];
const initial = { q: '', pos: '', fam: '', sort: 'name' as const, dir: 'asc' as const };

const names = () => screen.getAllByRole('row').slice(1).map((tr) => within(tr).getAllByRole('link')[0].textContent);
const rowOf = (name: string) => screen.getByRole('link', { name }).closest('tr')!;
const cells = (name: string) => within(rowOf(name)).getAllByRole('cell');

function renderTable(props: Partial<React.ComponentProps<typeof MaterialsTable>> = {}) {
  return render(<MaterialsTable rows={rows} L={L} category="4" stock={stock} initial={initial} locale="en" tags={tags} ownFamilies={ownFamilies} {...props} />);
}

describe('MaterialsTable', () => {
  test('load error and empty states', async () => {
    const user = userEvent.setup();
    const { unmount } = renderTable({ loadError: true });
    expect(screen.getByRole('alert')).toHaveTextContent(L.matLoadError);
    await user.click(screen.getByRole('button', { name: L.matReload }));
    unmount();
    const second = render(<MaterialsTable rows={[]} L={L} category="4" stock={{}} initial={initial} locale="en" />);
    expect(screen.getByText(L.matEmpty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: L.starterLoad })).toBeInTheDocument();
    second.unmount();
  });

  test('renders every column state', () => {
    renderTable();
    expect(names()).toEqual(['Ambroxan', 'Annex oil', 'Bergamot', 'Bergamot 10%', 'Coumarin', 'Forbidden', 'Free', 'Hedione', 'Mystery', 'Old own', 'Orphan 5%', 'Spec only']);
    const amb = cells('Ambroxan');
    expect(amb[0]).toHaveTextContent('6790-58-5, IFF');
    expect(amb[1]).toHaveTextContent(L.noteBase);
    expect(amb[2]).toHaveTextContent('Amber');
    expect(amb[3]).toHaveTextContent(L.strength4);
    expect(amb[4]).toHaveTextContent('1');
    expect(amb[5]).toHaveTextContent('5 glow');
    expect(amb[6]).toHaveTextContent('2.5%');
    expect(amb[6].firstElementChild!.getAttribute('title')).toContain('Ambrox');

    const berg = cells('Bergamot');
    expect(berg[1]).toHaveTextContent(L.noteTop);
    expect(berg[5]).toHaveTextContent(/^50 g$/);
    expect(berg[6]).toHaveTextContent('~0.4%');
    const child = cells('Bergamot 10%');
    expect(child[0]).toHaveTextContent(L.dilutionOf.replace('{name}', 'Bergamot'));
    expect(child[1]).toHaveTextContent(L.noteTop);
    expect(child[2]).toHaveTextContent('Citrus');
    expect(child[3]).toHaveTextContent(L.strength2);
    expect(child[4]).toHaveTextContent('0.2');
    expect(child[5]).toHaveTextContent('–');
    expect(child[6]).toHaveTextContent('~0.4%');
    expect(cells('Coumarin')[6]).toHaveTextContent('1%');
    expect(cells('Coumarin')[5]).toHaveTextContent('0.25 g');
    expect(cells('Forbidden')[6]).toHaveTextContent('Prohibited');
    expect(cells('Spec only')[6]).toHaveTextContent('Specification');
    const hed = cells('Hedione');
    expect(hed[1]).toHaveTextContent(L.noteHeart);
    expect(hed[2]).toHaveTextContent('Smoky');
    expect(hed[2].querySelector('[style]')).not.toBeNull();
    expect(hed[6]).toHaveTextContent('No standard');
    const mys = cells('Mystery');
    expect(mys[0]).toHaveTextContent('Shop');
    expect(mys[1]).toHaveTextContent('–');
    expect(mys[2]).toHaveTextContent('–');
    expect(mys[3]).toHaveTextContent('–');
    expect(mys[4]).toHaveTextContent('–');
    expect(within(mys[6]).getByRole('link', { name: 'Not verified' })).toHaveAttribute('href', '/app/materials/edit/h#m-ifra');
    expect(cells('Free')[6]).toHaveTextContent('no limit');
    expect(cells('Annex oil')[6]).toHaveTextContent('~0.8%');
    expect(cells('Orphan 5%')[0]).toHaveTextContent(/^Orphan 5%64-17-5$/);
    expect(within(cells('Old own')[0]).queryByText(/,/)).toBeNull();
    expect(screen.getByRole('option', { name: 'Resins' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Smoky' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Status filter' })).toHaveTextContent('All 12Not verified 3Low stock 1');
  });

  test('search, position, family, tag and status filters sync the URL', async () => {
    const user = userEvent.setup();
    renderTable();
    const search = screen.getByPlaceholderText(L.matSearch);
    await user.type(search, 'peel');
    expect(names()).toEqual(['Bergamot']);
    expect(window.location.search).toBe('?q=peel');
    expect(screen.getByText(L.matCount.replace('{n}', '1').replace('{total}', '12'))).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: L.matReset })[0]);
    expect(window.location.search).toBe('');
    await user.type(search, 'peel');
    await user.click(screen.getAllByRole('button', { name: L.matReset })[1]);
    expect(names()).toHaveLength(12);
    await user.type(search, 'ethanol (parfum');
    expect(names()).toEqual(['Orphan 5%']);
    await user.clear(search);
    await user.type(search, 'methyl');
    expect(names()).toEqual(['Hedione']);
    await user.clear(search);
    await user.type(search, 'citrus');
    expect(names()).toEqual(['Bergamot', 'Bergamot 10%']);
    await user.clear(search);
    await user.type(search, 'summer');
    expect(names()).toEqual(['Ambroxan']);
    await user.clear(search);

    await user.selectOptions(screen.getByLabelText(L.mPos), 'top');
    expect(names()).toEqual(['Bergamot', 'Bergamot 10%']);
    expect(window.location.search).toBe('?pos=top');
    await user.selectOptions(screen.getByLabelText(L.mPos), '');
    await user.selectOptions(screen.getByLabelText(L.colFamily), 'custom smoky');
    expect(names()).toEqual(['Hedione']);
    await user.selectOptions(screen.getByLabelText(L.colFamily), '');
    await user.selectOptions(screen.getByLabelText('Tags'), 'Summer');
    expect(names()).toEqual(['Ambroxan']);
    expect(window.location.search).toBe('?tag=Summer');
    await user.selectOptions(screen.getByLabelText('Tags'), '');

    await user.click(within(cells('Bergamot')[0]).getByRole('button', { name: 'fav' }));
    expect(names()).toEqual(['Ambroxan', 'Bergamot']);
    expect(within(cells('Ambroxan')[0]).getByRole('button', { name: 'fav' }).className).toContain('bg-accent');
    await user.click(within(cells('Ambroxan')[0]).getByRole('button', { name: 'fav' }));
    expect(names()).toHaveLength(12);

    const group = screen.getByRole('group', { name: 'Status filter' });
    await user.click(within(group).getByRole('button', { name: /Not verified/ }));
    expect(names()).toEqual(['Mystery', 'Old own', 'Orphan 5%']);
    expect(window.location.search).toBe('?filter=missing_ifra');
    await user.click(within(group).getByRole('button', { name: /Low stock/ }));
    expect(names()).toEqual(['Ambroxan']);
    await user.click(within(group).getByRole('button', { name: /All/ }));
    expect(names()).toHaveLength(12);
    expect(window.location.search).toBe('');

    await user.selectOptions(screen.getByLabelText('Tags'), 'fav');
    expect(screen.getByText(L.matCount.replace('{n}', '2').replace('{total}', '12'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.matReset }));
    expect(screen.getByLabelText('Tags')).toHaveValue('');
    expect(names()).toHaveLength(12);
  });

  test('sorting by every column, both directions', async () => {
    const user = userEvent.setup();
    renderTable();
    const head = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
    await user.click(head(L.colName));
    expect(names()[0]).toBe('Spec only');
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'descending');
    expect(window.location.search).toBe('?dir=desc');
    expect(document.querySelector('caption')).toHaveTextContent(`${L.sortedBy.replace('{col}', L.colName)} ${L.desc}`);

    await user.click(head(L.colStrength));
    expect(names().slice(0, 3)).toEqual(['Annex oil', 'Coumarin', 'Forbidden']);
    expect(document.querySelector('caption')).toHaveTextContent(L.colStrength);
    expect(window.location.search).toBe('?sort=strength');
    await user.click(head(L.colStrength));
    expect(names()[0]).toBe('Ambroxan');

    await user.click(head(L.colPriceG));
    expect(names().slice(-3)).toEqual(['Bergamot 10%', 'Ambroxan', 'Bergamot']);
    expect(document.querySelector('caption')).toHaveTextContent(L.colPriceG);

    await user.click(head(L.colStock));
    expect(names().slice(-3)).toEqual(['Coumarin', 'Ambroxan', 'Bergamot']);
    expect(document.querySelector('caption')).toHaveTextContent(L.colStock);

    await user.click(head(L.colIfra));
    expect(names()).toEqual(['Mystery', 'Old own', 'Orphan 5%', 'Forbidden', 'Bergamot', 'Bergamot 10%', 'Annex oil', 'Coumarin', 'Ambroxan', 'Free', 'Spec only', 'Hedione']);
    expect(document.querySelector('caption')).toHaveTextContent(`${L.colIfra} 4`);
    expect(screen.getByRole('columnheader', { name: /IFRA 4/ })).toHaveTextContent('▲');
  });

  test('no-results messages for each filter kind', async () => {
    const user = userEvent.setup();
    const cases: [Partial<typeof initial> & { filter?: 'missing_ifra' | 'low_stock' }, string][] = [
      [{ q: 'nothing' }, 'nothing'],
      [{ fam: 'leer' }, 'Leather'],
      [{ pos: 'top', fam: '', q: '' }, ''],
    ];
    const noRows = [row('x', 'Plain', { eff_ifra: eff({ limits: { '4': 1 } }) })];
    const { unmount } = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, q: 'nothing' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'nothing'))).toBeInTheDocument();
    unmount();
    for (const [pos, label] of [['top', L.noteTop], ['heart', L.noteHeart], ['base', L.noteBase]] as const) {
      const r = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, pos }} locale="en" />);
      expect(screen.getByText(L.matNoResults.replace('{q}', label))).toBeInTheDocument();
      r.unmount();
    }
    const famCase = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, fam: 'leer' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'Leather'))).toBeInTheDocument();
    famCase.unmount();
    const missing = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, filter: 'missing_ifra' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'not verified'))).toBeInTheDocument();
    missing.unmount();
    const tagged = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, tag: 'gone' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'gone'))).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: L.matReset })[1]);
    expect(screen.getByRole('link', { name: 'Plain' })).toBeInTheDocument();
    tagged.unmount();
    const low = render(<MaterialsTable rows={noRows} L={L} category="4" stock={{}} initial={{ ...initial, filter: 'low_stock' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'low stock'))).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Status filter' })).toBeNull();
    expect(screen.queryByLabelText('Tags')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: L.matReset })[1]);
    expect(screen.getByRole('link', { name: 'Plain' })).toBeInTheDocument();
    low.unmount();
    const nlLow = render(<MaterialsTable rows={noRows} L={N} category="4" stock={{}} initial={{ ...initial, filter: 'low_stock' }} locale="nl" />);
    expect(screen.getByText(N.matNoResults.replace('{q}', 'lage voorraad'))).toBeInTheDocument();
    nlLow.unmount();
    expect(cases).toHaveLength(3);
  });

  test('row menu: open, place, close by Escape, outside click, toggle and scroll-out', async () => {
    const user = userEvent.setup();
    renderTable();
    const btn = screen.getByRole('button', { name: `${L.moreActions}: Ambroxan` });
    const at = (r: Partial<DOMRect>) => (btn.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {}, ...r }) as DOMRect);
    at({ top: 100, bottom: 120, right: 1000 });
    await user.click(btn);
    const menu = screen.getByRole('menu', { name: `${L.moreActions}: Ambroxan` });
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(menu.style.top).toBe('124px');
    expect(menu.style.right).toBe(`${Math.max(8, window.innerWidth - 1000)}px`);
    at({ top: 700, bottom: 720, right: 1000 });
    act(() => window.dispatchEvent(new Event('resize')));
    expect(menu.style.bottom).toBe(`${window.innerHeight - 700 + 4}px`);
    fireEvent.mouseDown(menu);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Shift}');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(btn);
    await user.click(btn);
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(btn);
    await user.click(screen.getByPlaceholderText(L.matSearch));
    expect(screen.queryByRole('menu')).toBeNull();
    await user.click(btn);
    at({ top: -100, bottom: -80 });
    act(() => window.dispatchEvent(new Event('scroll')));
    expect(screen.queryByRole('menu')).toBeNull();

    at({ top: 100, bottom: 120, right: 1000 });
    await user.click(btn);
    fireEvent.change(screen.getByPlaceholderText(L.matSearch), { target: { value: 'Bergamot' } });
    expect(screen.queryByRole('menu')).toBeNull();
    act(() => window.dispatchEvent(new Event('scroll')));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('the dilution drawer knows your solvents, your own solvent and what you already made', async () => {
    const user = userEvent.setup();
    renderTable({
      rows: [
        row('b', 'Bergamot', { solvent: 'DPG' }),
        row('c', 'Bergamot 10%', { parent_id: 'b', dilution_pct: 10, solvent: 'DPG' }),
        row('k', 'Bergamot 5%', { parent_id: 'b', dilution_pct: 5, solvent: 'DPG' }),
        row('s', 'DPG', { is_solvent: true }),
        row('t', 'Ethanol', { is_solvent: true }),
      ],
      stock: { c: 3, s: 100 },
    });
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot` }));
    await user.click(screen.getByRole('menuitem', { name: 'Make a dilution…' }));
    const drawer = screen.getByRole('dialog', { name: 'Dilute Bergamot' });
    expect(within(drawer).getByLabelText('Solvent')).toHaveValue('s');
    expect(within(drawer).getByText(/You have this one, 3 g left/)).toBeInTheDocument();
  });

  test('menu actions: dilution, delete with undo, delete failures', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Ambroxan` }));
    expect(screen.getByRole('menuitem', { name: L.edit })).toHaveAttribute('href', '/app/materials/edit/a');
    await user.click(screen.getByRole('menuitem', { name: 'Make a dilution…' }));
    expect(screen.queryByRole('menu')).toBeNull();
    const drawer = screen.getByRole('dialog', { name: 'Dilute Ambroxan' });
    expect(within(drawer).getByTestId('dilution-plan')).toHaveTextContent('1 g Ambroxan + 9 g');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot 10%` }));
    expect(screen.queryByRole('menuitem', { name: 'Make a dilution…' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Merge into…' })).toBeNull();
    acts.deleteMaterial.mockResolvedValueOnce({ ok: false, inUse: true });
    await user.click(screen.getByRole('menuitem', { name: L.del }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.inUse.replace('{name}', 'Bergamot 10%'), action: undefined, tone: 'ok' }));
    expect(screen.getByRole('link', { name: 'Bergamot 10%' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot 10%` }));
    acts.deleteMaterial.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('menuitem', { name: L.del }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: L.errSave, action: undefined, tone: 'ok' }));
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot 10%` }));
    await user.click(screen.getByRole('menuitem', { name: L.del }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Bergamot 10%' })).toBeNull());
    const call = toast.pushToast.mock.calls.at(-1)![0] as { message: string; action: { label: string; run: () => Promise<void> } };
    expect(call.message).toBe(L.deleted.replace('{name}', 'Bergamot 10%'));
    expect(call.action.label).toBe(L.undoAction);
    await act(() => call.action.run());
    expect(acts.restoreMaterial).toHaveBeenCalledWith(rows[2]);
    expect(screen.getByRole('link', { name: 'Bergamot 10%' })).toBeInTheDocument();
  });

  test('manual merge: candidates, search, failures and success (English)', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Coumarin` }));
    await user.click(screen.getByRole('menuitem', { name: 'Merge into…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Merge material' });
    const options = () => within(dialog).getAllByRole('button').filter((b) => b.querySelector('.font-medium')).map((b) => b.querySelector('.font-medium')!.textContent);
    expect(options()).toEqual(['Old own', 'Ambroxan', 'Annex oil', 'Bergamot', 'Forbidden', 'Free', 'Hedione', 'Mystery', 'Spec only']);
    const meta = (name: string) => within(dialog).getByText(name).nextElementSibling!.textContent;
    expect(meta('Ambroxan')).toBe('6790-58-5 · 5 g · IFRA 4: 2.5%');
    expect(meta('Annex oil')).toBe('IFRA 4: ~0.8%');
    expect(meta('Free')).toBe('IFRA 4: no limit');
    expect(meta('Mystery')).toBe('');
    expect(meta('Forbidden')).not.toBe('');
    expect(meta('Hedione')).not.toBe('');
    const merge = within(dialog).getByRole('button', { name: 'Merge' });
    expect(merge).toBeDisabled();
    await user.type(within(dialog).getByPlaceholderText('Search by name or CAS…'), 'zzz');
    expect(within(dialog).getByText('No other materials found.')).toBeInTheDocument();
    await user.clear(within(dialog).getByPlaceholderText('Search by name or CAS…'));
    await user.type(within(dialog).getByPlaceholderText('Search by name or CAS…'), '6790');
    await user.click(within(dialog).getByText('Ambroxan'));
    expect(within(dialog).getByText('Keep')).toBeInTheDocument();

    acts.mergeMaterials.mockResolvedValueOnce({ ok: false, error: 'material_documents_rls' }).mockResolvedValueOnce({ ok: false });
    await user.click(merge);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Apply migration 0009 in Supabase first to transfer linked PDF documents.', action: undefined, tone: 'ok' }));
    await user.click(merge);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Merge failed. Nothing was deleted.', action: undefined, tone: 'ok' }));

    let finish: (v: Any) => void = () => {};
    acts.mergeMaterials.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(merge);
    expect(merge).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => finish({ ok: true }));
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith({ message: 'Merged Coumarin into Ambroxan.', action: undefined, tone: 'ok' }));
    expect(acts.mergeMaterials).toHaveBeenLastCalledWith('a', 'd');
    expect(screen.queryByRole('link', { name: 'Coumarin' })).toBeNull();
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('merge dialog closes by cancel and by Escape; only one material means no merge item', async () => {
    const user = userEvent.setup();
    const { unmount } = renderTable();
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot` }));
    await user.click(screen.getByRole('menuitem', { name: 'Merge into…' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('Bergamot 10%')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: L.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Bergamot` }));
    await user.click(screen.getByRole('menuitem', { name: 'Merge into…' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    unmount();

    render(<MaterialsTable rows={[rows[0]]} L={L} category="4" stock={{}} initial={initial} locale="en" />);
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Ambroxan` }));
    expect(screen.queryByRole('menuitem', { name: 'Merge into…' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Status filter' })).toBeNull();
  });

  test('unowned custom families, unknown family filter, same-CAS candidates first', async () => {
    const user = userEvent.setup();
    const custom = [
      row('s', 'Source', { cas: '1-1-1', family: 'Weird stuff' }),
      row('t', 'Twin B', { cas: '1-1-1' }),
      row('u', 'Twin A', { cas: ' 1-1-1 ' }),
      row('v', 'Alpha'),
    ];
    const { unmount } = render(<MaterialsTable rows={custom} L={L} category="4" stock={{}} initial={initial} locale="en" />);
    expect(screen.getByRole('option', { name: 'weird stuff' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${L.moreActions}: Source` }));
    await user.click(screen.getByRole('menuitem', { name: 'Merge into…' }));
    const dialog = await screen.findByRole('dialog');
    const order = within(dialog).getAllByRole('button').map((b) => b.querySelector('.font-medium')?.textContent).filter(Boolean);
    expect(order).toEqual(['Twin A', 'Twin B', 'Alpha']);
    unmount();
    render(<MaterialsTable rows={custom} L={L} category="4" stock={{}} initial={{ ...initial, fam: 'nope' }} locale="en" />);
    expect(screen.getByText(L.matNoResults.replace('{q}', 'nope'))).toBeInTheDocument();
  });

  test('Dutch labels: filters, low stock, merge texts', async () => {
    const user = userEvent.setup();
    renderTable({ L: N, locale: 'nl' });
    expect(screen.getByRole('group', { name: 'Statusfilter' })).toHaveTextContent('Alle 12Niet gecontroleerd 3Laag 1');
    expect(cells('Ambroxan')[5]).toHaveTextContent('5 glaag');
    expect(screen.getByRole('option', { name: 'Alle tags' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${N.moreActions}: Coumarin` }));
    await user.click(screen.getByRole('menuitem', { name: 'Samenvoegen met…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Grondstof samenvoegen' });
    expect(within(dialog).getByText(/Kies de grondstof waarin “Coumarin”/)).toBeInTheDocument();
    await user.type(within(dialog).getByPlaceholderText('Zoek op naam of CAS…'), 'qqq');
    expect(within(dialog).getByText('Geen andere grondstoffen gevonden.')).toBeInTheDocument();
    await user.clear(within(dialog).getByPlaceholderText('Zoek op naam of CAS…'));
    await user.click(within(dialog).getByText('Hedione'));
    expect(within(dialog).getByText('Bewaren')).toBeInTheDocument();
    acts.mergeMaterials.mockResolvedValueOnce({ ok: false, error: 'material_documents_rls' }).mockResolvedValueOnce({ ok: false });
    const merge = within(dialog).getByRole('button', { name: 'Samenvoegen' });
    await user.click(merge);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('migratie 0009') })));
    await user.click(merge);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'Samenvoegen mislukt. Er is niets verwijderd.' })));
    await user.click(merge);
    await waitFor(() => expect(toast.pushToast).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'Coumarin samengevoegd met Hedione.' })));
  });
});

describe('photos', () => {
  const lib = [
    row('r', 'Rose absolute', { note_position: 'heart', family: 'bloemig' }),
    row('rd', 'Diluted 10%', { parent_id: 'r', dilution_pct: 10 }),
    row('l', 'Limonene', { cas: '138-86-3', family: 'citrus' }),
    row('u', 'Mystery'),
    row('e', 'Ethanol', { is_solvent: true }),
  ];
  const props = (over: Partial<React.ComponentProps<typeof MaterialsTable>> = {}): React.ComponentProps<typeof MaterialsTable> => ({
    rows: lib, L, category: '4', stock: { r: 2 }, initial: { q: '', pos: '', fam: '', sort: 'name', dir: 'asc' }, locale: 'en', ...over,
  });

  test('switching shows every scent: yours with their names, the rest as not yours; the choice is in the link', async () => {
    const user = userEvent.setup();
    render(<MaterialsTable {...props()} />);
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    expect(window.location.search).toBe('?view=photos');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('button', { name: /^rose ?Diluted 10%, Rose absolute/ })).toBeInTheDocument();
    expect(document.cookie).toContain('materials-view=photos');
    expect(screen.getByRole('button', { name: /^rosemary/ })).toHaveTextContent('Not in your collection');
    expect(screen.getByText('1 material has no photo yet. Find it in the list.')).toBeInTheDocument();
  });

  test('a photo opens what smells like it: yours to open, others to add', async () => {
    const user = userEvent.setup();
    render(<MaterialsTable {...props({ initial: { q: '', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    await user.click(screen.getByRole('button', { name: /^rose ?(Diluted|Rose)/ }));
    let panel = within(await screen.findByRole('dialog'));
    expect(panel.getByRole('link', { name: /Rose absolute/ })).toHaveAttribute('href', '/app/materials/edit/r');
    expect(panel.getByRole('link', { name: /Rose absolute/ })).toHaveTextContent('Heart · 2');
    expect(panel.getByRole('link', { name: /Diluted/ })).toHaveTextContent('Heart');
    const add = new URL(panel.getByRole('link', { name: /Citronellol/ }).getAttribute('href')!, 'https://x.y');
    expect(add.pathname).toBe('/app/materials/edit/new');
    expect(add.searchParams.get('returnTo')).toBe('/app/materials?view=photos');
    await user.click(panel.getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: /^orange ?Limonene/ }));
    panel = within(await screen.findByRole('dialog'));
    /* Wat je al hebt, ook onder een andere naam, staat niet bij wat je kan toevoegen. */
    expect(panel.getAllByRole('link', { name: /Limonene/ })).toHaveLength(1);
  });

  test('a scent you do not have only lists what to add; Dutch', async () => {
    const user = userEvent.setup();
    render(<MaterialsTable {...props({ rows: [...lib, row('u2', 'Raadsel')], L: N, locale: 'nl', initial: { q: '', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    expect(screen.getByText('2 grondstoffen hebben nog geen foto. Je vindt ze in de lijst.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^rozemarijn/ }));
    const panel = within(await screen.findByRole('dialog'));
    expect(panel.queryByText('Je grondstoffen')).toBeNull();
    expect(panel.getByRole('link', { name: /Rozemarijn/ })).toBeInTheDocument();
  });

  test('everything known for a scent is yours: nothing to add', async () => {
    const user = userEvent.setup();
    render(<MaterialsTable {...props({ rows: [row('s', 'Rosemary oil', { cas: '8000-25-7' })], initial: { q: '', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    await user.click(screen.getByRole('button', { name: /^rosemary ?Rosemary oil/ }));
    expect(within(await screen.findByRole('dialog')).queryByText('Smells like this too, not yours yet')).toBeNull();
  });

  test('search also finds scents you do not have; place applies to those too; nothing found says so', () => {
    render(<MaterialsTable {...props({ initial: { q: 'rosem', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    expect(screen.getByRole('button', { name: /^rosemary/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(L.matSearch), { target: { value: 'zzz' } });
    expect(screen.getByText('No scents match this.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(L.matSearch), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(L.mPos), { target: { value: 'heart' } });
    expect(screen.getByRole('button', { name: /^rose ?(Diluted|Rose)/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^rosemary/ })).toBeNull();
  });

  test('a group in the search shows the whole group; the chips jump to a group', async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<MaterialsTable {...props({ initial: { q: '', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    await user.click(screen.getByRole('button', { name: 'Wood' }));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' });
    expect(screen.getByRole('heading', { name: 'Wood' })).toHaveFocus();
    const media = window.matchMedia;
    window.matchMedia = ((query: string) => ({ ...media(query), matches: true })) as typeof media;
    await user.click(screen.getByRole('button', { name: 'Warm' }));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' });
    window.matchMedia = media;
    fireEvent.change(screen.getByLabelText(L.matSearch), { target: { value: 'flowers' } });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Flowers']);
    expect(screen.getByRole('button', { name: /^jasmine/ })).toHaveTextContent('Not in your collection');
  });

  test('a photo without a known substance is added under its own name, without a lookup', async () => {
    const user = userEvent.setup();
    render(<MaterialsTable {...props({ initial: { q: 'cherry', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } })} />);
    await user.click(screen.getByRole('button', { name: /^cherry/ }));
    expect(within(await screen.findByRole('dialog')).getByRole('link', { name: /Cherry/ }).getAttribute('href')).not.toContain('lookup');
  });

  test('only materials without a photo match: says so and brings you to the list', async () => {
    const user = userEvent.setup();
    const at = (rows = lib) => props({ rows, initial: { q: 'myst', pos: '', fam: '', sort: 'name', dir: 'asc', view: 'photos' } });
    const view = render(<MaterialsTable {...at([...lib, row('u2', 'Mystic')])} />);
    expect(screen.getByText(/no photo yet: 2 materials/)).toBeInTheDocument();
    view.unmount();
    render(<MaterialsTable {...at()} />);
    expect(screen.getByText(/no photo yet: 1 material\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show in the list' }));
    expect(screen.getByRole('table')).toHaveTextContent('Mystery');
  });
});
