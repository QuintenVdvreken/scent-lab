// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({
  saveMaterial: vi.fn(async (_s: unknown, _fd: FormData): Promise<Record<string, unknown>> => ({})),
  lookupMaterial: vi.fn(async (_q: string): Promise<unknown> => ({ ok: false })),
  perfumeDraft: vi.fn(async (_id: string): Promise<unknown> => null),
}));
vi.mock('@/app/actions/formulas', () => ({ saveMaterial: acts.saveMaterial }));
vi.mock('@/app/actions/lookup', () => ({ lookupMaterial: acts.lookupMaterial }));
vi.mock('@/app/actions/perfumes', () => ({ perfumeDraft: acts.perfumeDraft }));
vi.mock('@/components/perfumes/PerfumeForm', () => ({
  default: ({ initial, defaultColor, onCancel, onSaved }: { initial: { name?: string } | null; defaultColor: string; onCancel: () => void; onSaved: (n: string) => void }) => (
    <div>
      <p>perfume form {initial?.name ?? 'blank'} {defaultColor}</p>
      <button type="button" onClick={onCancel}>stub cancel</button>
      <button type="button" onClick={() => onSaved('Rose')}>stub save</button>
    </div>
  ),
}));

import CreateDrawers, { openNewMaterial } from '@/components/common/CreateDrawers';

const L = { matNew: 'New material', newPerfume: 'New perfume', loading: 'Loading', perfumeSaved: '{name} saved', lookupPlaceholder: 'e.g. Iso E', lookupBtn: 'Look up', mName: 'Name', mPos: 'Position', mFamily: 'Family', cancel: 'Cancel' };
const hit = {
  sources: ['catalog'], kind: null, name: 'Linalool', inci: 'LINALOOL', cas: '78-70-6', supplier: null, ufi: null, density: 0.86, dilution_pct: null, solvent: null,
  family: 'floral', note_position: 'heart', strength: 3, tenacity_hours: null, odor_desc: 'Fresh floral', is_solvent: true,
  ifra: { '4': 2 }, ifra_amendment: '51', allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 100 }], iupac: null, formula: null, molWeight: null,
};

function link(href: string, text = 'go', extra: Record<string, string> = {}) {
  return <a href={href} {...extra}>{text}</a>;
}

function setup(locale = 'en', children?: React.ReactNode) {
  return render(
    <>
      <CreateDrawers L={L} locale={locale} axes={['sweet']} ownFamilies={[{ key: 'own', label: 'Own family' } as never]} />
      {children}
    </>,
  );
}

beforeEach(() => { nav.reset(); nav.pathname = '/app'; });

describe('CreateDrawers', () => {
  test('links that should not open a panel', () => {
    setup('en', <>
      {link('/app/materials/edit/new', 'blank', { target: '_blank' })}
      {link('https://elsewhere.test/app/materials/edit/new', 'away')}
      {link('/app/other', 'other')}
      <span>plain</span>
    </>);
    fireEvent.click(screen.getByText('blank'), { button: 0 });
    fireEvent.click(screen.getByText('away'));
    fireEvent.click(screen.getByText('other'));
    fireEvent.click(screen.getByText('plain'));
    fireEvent.click(screen.getByText('other'), { metaKey: true });
    fireEvent.click(screen.getByText('other'), { ctrlKey: true });
    fireEvent.click(screen.getByText('other'), { shiftKey: true });
    fireEvent.click(screen.getByText('other'), { altKey: true });
    fireEvent.click(screen.getByText('other'), { button: 1 });
    const prevented = new MouseEvent('click', { bubbles: true, cancelable: true });
    prevented.preventDefault();
    screen.getByText('other').dispatchEvent(prevented);
    act(() => { document.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('material link with prefill, lookup on open, save goes back', async () => {
    const user = userEvent.setup();
    acts.lookupMaterial.mockResolvedValueOnce({ ok: true, hit });
    acts.saveMaterial.mockResolvedValueOnce({ saved: { id: 'm9', name: 'Linalool' } });
    setup('en', link('/app/materials/edit/new?name=lin&pos=top&family=citrus&kind=solvent&lookup=1&cas=78-70-6&returnTo=/app/atelier', 'new'));
    fireEvent.click(screen.getByText('new'));
    expect(await screen.findByRole('dialog', { name: 'New material' })).toBeInTheDocument();
    expect(await screen.findByText('Fresh floral')).toBeInTheDocument();
    expect(screen.getByText('CAS 78-70-6, IFRA limits for 1 categories, 1 allergen')).toBeInTheDocument();
    expect((screen.getByLabelText('Family') as HTMLInputElement).value).toBe('Citrus');
    /* Met een nummer zoekt het paneel precies die stof op. */
    expect(acts.lookupMaterial).toHaveBeenCalledWith('78-70-6');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    const fd = acts.saveMaterial.mock.calls[0][1];
    expect(fd.get('cas')).toBe('78-70-6');
    expect(fd.get('is_solvent')).toBe('on');
    expect(fd.get('note_position')).toBe('heart');
    expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Linalool is in your materials.', tone: 'ok' });
  });

  test('a name that only looks like it is offered, not filled in', async () => {
    const user = userEvent.setup();
    acts.lookupMaterial.mockResolvedValueOnce({ ok: false, near: [{ name: 'Peppermint oil', cas: '8006-90-4' }] }).mockResolvedValueOnce({ ok: true, hit: { ...hit, name: 'Peppermint oil' } });
    setup('en', link('/app/materials/edit/new?name=mint&lookup=1', 'new'));
    fireEvent.click(screen.getByText('new'));
    await user.click(await screen.findByRole('button', { name: 'Peppermint oil' }));
    expect(acts.lookupMaterial).toHaveBeenLastCalledWith('8006-90-4');
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Peppermint oil'));
    expect(screen.queryByText('Did you mean one of these?')).toBeNull();
  });

  test('event opener, manual lookup, misses, Dutch, duplicate flow, errors', async () => {
    const user = userEvent.setup();
    setup('nl');
    act(() => openNewMaterial());
    expect(await screen.findByRole('dialog', { name: 'New material' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Look up/ })).toBeDisabled();
    const q = screen.getByLabelText('Naam of CAS-nummer');
    await user.type(q, '   ');
    await user.keyboard('{Enter}');
    expect(acts.lookupMaterial).not.toHaveBeenCalled();
    await user.clear(q);
    await user.type(q, 'mystery{Enter}');
    expect(await screen.findByText(/Niet gevonden/)).toBeInTheDocument();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('mystery');
    acts.lookupMaterial.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    await waitFor(() => expect(acts.lookupMaterial).toHaveBeenCalledTimes(2));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('mystery');
    acts.lookupMaterial.mockRejectedValueOnce(new Error('down'));
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    expect(await screen.findByText(/Niet gevonden/)).toBeInTheDocument();
    acts.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: { ...hit, name: null, cas: null, ifra: null, ifra_amendment: 'none', allergens: [{ name: 'a', cas: '1', pct: 1 }, { name: 'b', cas: '2', pct: 1 }], odor_desc: null, note_position: null, family: null, is_solvent: false, dilution_pct: 50, solvent: 'DPG' } });
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    expect(await screen.findByText('geen IFRA-beperking, 2 allergenen')).toBeInTheDocument();
    acts.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: { ...hit, cas: null, ifra: {}, ifra_amendment: null, allergens: null } });
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    await waitFor(() => expect(screen.queryByText(/allergeen|categorie/)).toBeNull());
    expect((screen.getByLabelText('Family') as HTMLInputElement).value).toBe('floral');
    await user.click(screen.getByRole('button', { name: 'Hart' }));
    await user.click(screen.getByRole('button', { name: 'Basis' }));
    await user.click(screen.getByRole('checkbox'));
    await user.clear(screen.getByLabelText('Family'));
    await user.type(screen.getByLabelText('Family'), 'x');

    acts.saveMaterial.mockResolvedValueOnce({ duplicate: { id: 'd1', name: 'Linalool', cas: null } });
    await user.click(screen.getByRole('button', { name: 'Toevoegen' }));
    expect(await screen.findByText('Linalool staat al in je grondstoffen.')).toBeInTheDocument();
    acts.saveMaterial.mockResolvedValueOnce({ error: 'Kapot', errors: { name: 'Naam!' } });
    await user.click(screen.getByRole('button', { name: 'Toch apart toevoegen' }));
    expect(await screen.findByText('Kapot')).toBeInTheDocument();
    expect(acts.saveMaterial.mock.calls.at(-1)![1].get('force')).toBe('1');
    acts.saveMaterial.mockResolvedValueOnce({ saved: { id: 'm2', name: 'Lin' } });
    await user.click(screen.getByRole('button', { name: 'Toevoegen' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/materials/edit/m2'));
    expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Lin staat in je grondstoffen.', tone: 'ok' });
  });

  test('duplicate: open the existing one; cancel; tier toggles off; English pyramid', async () => {
    const user = userEvent.setup();
    setup('en');
    act(() => openNewMaterial({ name: 'Iso', pos: 'base' }));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Base' }));
    expect(screen.getByRole('button', { name: 'Base' })).toHaveAttribute('aria-pressed', 'false');
    acts.saveMaterial.mockResolvedValueOnce({ duplicate: { id: 'd1', name: 'Iso', cas: null } });
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('button', { name: 'Open that one' }));
    expect(nav.router.push).toHaveBeenCalledWith('/app/materials/edit/d1');
    act(() => window.dispatchEvent(new CustomEvent('scent:new-material')));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('the other language for each summary, a link without returnTo, typing a name', async () => {
    const user = userEvent.setup();
    setup('nl', link('/app/materials/edit/new?lookup=1', 'n'));
    acts.lookupMaterial.mockResolvedValueOnce({ ok: true, hit });
    fireEvent.click(screen.getByText('n'));
    await user.type(await screen.findByLabelText('Naam of CAS-nummer'), 'lin{Enter}');
    expect(await screen.findByText('CAS 78-70-6, IFRA-limieten voor 1 categorieën, 1 allergeen')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'X');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('LinaloolX');
  });

  test('English: no restriction, two allergens, empty fields, not found', async () => {
    const user = userEvent.setup();
    setup('en');
    act(() => openNewMaterial({}));
    acts.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: { ...hit, inci: null, density: null, strength: null, ifra: null, ifra_amendment: 'none', allergens: [hit.allergens[0], hit.allergens[0]] } });
    await user.type(await screen.findByLabelText('Name or CAS number'), 'lin{Enter}');
    expect(await screen.findByText('CAS 78-70-6, no IFRA restriction, 2 allergens')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    expect(await screen.findByText(/Not found/)).toBeInTheDocument();
  });

  test('bad pos and an unsafe returnTo are dropped', async () => {
    acts.saveMaterial.mockResolvedValueOnce({ saved: { id: 'm3', name: 'X' } });
    setup('en', <>{link('/app/materials/edit/new?name=X&pos=middle&returnTo=//evil', 'a')}{link('/app/materials/edit/new?returnTo=/elsewhere', 'b')}</>);
    fireEvent.click(screen.getByText('b'));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByText('a'));
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('X'));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/materials/edit/m3'));
  });

  test('perfume panel: blank, from a batch, failed draft; save outside and inside the collection', async () => {
    const user = userEvent.setup();
    let release: (v: unknown) => void = () => {};
    acts.perfumeDraft.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const { rerender } = setup('en', <>{link('/app/collection/edit/new', 'p')}{link('/app/collection/edit/new?fromBatch=b1', 'pb')}</>);
    fireEvent.click(screen.getByText('p'));
    expect(await screen.findByText('perfume form blank #c0506f')).toBeInTheDocument();
    await user.click(screen.getByText('stub save'));
    expect(nav.router.push).toHaveBeenCalledWith('/app/collection');
    expect(toast.pushToast).toHaveBeenCalledWith({ message: 'Rose saved', tone: 'ok' });
    fireEvent.click(screen.getByText('pb'));
    expect(await screen.findByText('Loading')).toBeInTheDocument();
    await act(async () => release({ name: 'Draft', color: '#123456' }));
    expect(screen.getByText('perfume form Draft #123456')).toBeInTheDocument();
    nav.pathname = '/app/collection';
    rerender(<><CreateDrawers L={L} locale="en" axes={[]} ownFamilies={[]} />{link('/app/collection/edit/new?fromBatch=b2', 'pb2')}</>);
    acts.perfumeDraft.mockRejectedValueOnce(new Error('x'));
    fireEvent.click(screen.getByText('pb2'));
    expect(await screen.findByText('perfume form blank #c0506f')).toBeInTheDocument();
    await user.click(screen.getByText('stub save'));
    expect(nav.router.refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText('pb2'));
    await screen.findByText(/perfume form/);
    await user.click(screen.getByText('stub cancel'));
    await waitFor(() => expect(screen.queryByText(/perfume form/)).toBeNull());
  });

  test('a draft that arrives after closing is ignored', async () => {
    let release: (v: unknown) => void = () => {};
    let fail: (e: unknown) => void = () => {};
    acts.perfumeDraft.mockImplementationOnce(() => new Promise((r) => { release = r; })).mockImplementationOnce(() => new Promise((_r, j) => { fail = j; }));
    const { rerender } = setup('en', link('/app/collection/edit/new?fromBatch=b1', 'pb'));
    fireEvent.click(screen.getByText('pb'));
    await screen.findByText('Loading');
    nav.pathname = '/app/elsewhere';
    rerender(<><CreateDrawers L={L} locale="en" axes={[]} ownFamilies={[]} />{link('/app/collection/edit/new?fromBatch=b1', 'pb')}</>);
    await act(async () => release({ name: 'Late' }));
    fireEvent.click(screen.getByText('pb'));
    await screen.findByText('Loading');
    nav.pathname = '/app/again';
    rerender(<><CreateDrawers L={L} locale="en" axes={[]} ownFamilies={[]} />{link('/app/collection/edit/new?fromBatch=b1', 'pb')}</>);
    await act(async () => fail(new Error('late')));
    expect(screen.queryByText(/perfume form/)).toBeNull();
  });
});
