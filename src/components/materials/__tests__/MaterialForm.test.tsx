// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import * as D from '@/lib/i18n/wp/d';
import type { MaterialRow } from '@/lib/types/materials';
import type { MaterialLookupHit } from '@/app/actions/lookup';
import type { MatState } from '@/app/actions/formulas';

const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const acts = vi.hoisted(() => ({ saveMaterial: vi.fn(async (_s: MatState, _fd: FormData): Promise<MatState> => ({})) }));
vi.mock('@/app/actions/formulas', () => acts);
type Res = { ok: true; hit: MaterialLookupHit } | { ok: false; reason?: string };
const look = vi.hoisted(() => ({
  lookupMaterial: vi.fn(async (_q: string): Promise<Res> => ({ ok: false })),
  parseMaterialPdfs: vi.fn(async (_fd: FormData): Promise<Res> => ({ ok: false, reason: 'parse' })),
  analyzeMaterialDescription: vi.fn(async (_t: string, _n: string | null): Promise<Res> => ({ ok: false })),
}));
vi.mock('@/app/actions/lookup', () => look);
const ai = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => ai);

import { kText } from '@/lib/i18n/wp/k';
import MaterialForm from '@/components/materials/MaterialForm';

type Lang = 'en' | 'nl';
const Ls = { en: dict.en as Record<string, string>, nl: dict.nl as Record<string, string> };
const S = {
  en: { desc: 'Paste extra product description (optional)', extract: 'Extract info', self: 'Self is allergen (100%)', free: '100% (no limit)', allCats: /All 18 IFRA categories/, hideCats: /Hide all 18 categories/, tech: /^Technical/, allergen: 'Allergen (e.g. Linalool)', fo: 'Fragrance oil', solvent: 'Solvent', aroma: 'Aroma chemical', save: 'Save changes', choosePdf: 'Choose PDF file(s)' },
  nl: { desc: 'Extra productomschrijving plakken (optioneel)', extract: 'Haal info eruit', self: 'Zelf EU-allergeen (100%)', free: '100% (vrij)', allCats: /Alle 18 IFRA-categorieën/, hideCats: /Verberg alle 18 categorieën/, tech: /^Technisch/, allergen: 'Allergeen (bijv. Linalool)', fo: 'Parfumolie', solvent: 'Oplosmiddel', aroma: 'Aromachemical', save: 'Wijzigingen opslaan', choosePdf: 'Kies PDF-bestand(en)' },
};

const hit = (over: Partial<MaterialLookupHit> = {}): MaterialLookupHit => ({
  sources: ['catalog'],
  kind: null,
  name: null,
  inci: null,
  cas: null,
  supplier: null,
  ufi: null,
  density: null,
  family: null,
  note_position: null,
  strength: null,
  tenacity_hours: null,
  odor_desc: null,
  is_solvent: false,
  ifra: null,
  ifra_amendment: null,
  allergens: null,
  iupac: null,
  formula: null,
  molWeight: null,
  ...over,
});
const full = hit({
  sources: ['catalog', 'ifra'],
  kind: 'aroma',
  name: 'Linalool',
  inci: 'LINALOOL',
  cas: '78-70-6',
  supplier: 'BASF',
  density: 0.86,
  dilution_pct: 50,
  solvent: 'DPG',
  family: 'Floral',
  note_position: 'heart',
  strength: 2,
  tenacity_hours: 4,
  odor_desc: 'fresh floral',
  ifra: { '4': 10, '5A': 2 },
  ifra_amendment: 'IFRA 51',
  allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 100 }],
});

const material = (over: Partial<MaterialRow> = {}): MaterialRow => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Old name',
  inci: 'OLD INCI',
  cas: '91-64-5',
  supplier_name: 'Shop',
  parent_id: null,
  dilution_pct: 10,
  solvent: 'Ethanol',
  is_solvent: false,
  price: 12,
  pack_g: 10,
  density: 0.9,
  odor_desc: 'hay',
  family: 'zoet',
  note_position: 'base',
  tenacity_hours: 100,
  strength: 3,
  ifra: { '4': 1.5 },
  ifra_amendment: '51-annex',
  allergens: [{ name: 'Coumarin', cas: '91-64-5', pct: 100 }],
  low_stock_g: 5,
  ...over,
});

const q = (c: HTMLElement, sel: string) => c.querySelector(sel) as HTMLInputElement;
const hidden = (c: HTMLElement, name: string) => (c.querySelector(`input[type=hidden][name="${name}"]`) as HTMLInputElement).value;
const lastToast = () => toast.pushToast.mock.calls.at(-1)![0] as { message: string; tone: string };
const pdf = (name = 'ifra.pdf', type = 'application/pdf') => new File(['%PDF'], name, { type });

function setup(props: Partial<React.ComponentProps<typeof MaterialForm>> = {}, lang: Lang = 'en') {
  const user = userEvent.setup();
  const view = render(<MaterialForm L={Ls[lang]} initial={null} parents={[]} locale={lang} {...props} />);
  return { user, c: view.container, ...view };
}
type User = ReturnType<typeof userEvent.setup>;
const body = () => document.body.textContent!;
/** Opens the groups that are still closed (the fields are mounted, but hidden). */
const openGroups = async (user: User) => {
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-group] > h2 > button[aria-expanded=false]')) await user.click(b);
};
/** On an existing material the fill-in card lives in a drawer. */
const openIntake = async (user: User, lang: Lang = 'en') => user.click(screen.getByRole('button', { name: kText(lang === 'nl').kMatFill }));
const summaryOf = (group: string) => document.querySelector(`[data-group=${group}] > h2`)!.textContent;

describe('MaterialForm: kind guess and initial values', () => {
  test.each([
    [{ prefill: { kind: 'solvent' as const } }, 'Solvent'],
    [{ initial: material({ is_solvent: true }) }, 'Solvent'],
    [{ initial: material({ inci: 'parfum' }) }, 'Fragrance oil'],
    [{ initial: material({ cas: null, inci: null, allergens: null }) }, 'Fragrance oil'],
    [{ initial: material({ cas: null, inci: null, ifra: null }) }, 'Fragrance oil'],
    [{ initial: material({ cas: null, inci: null, ifra: null, allergens: null }) }, 'Aroma chemical'],
    [{ initial: material({ cas: '8008-56-8' }) }, 'Essential oil'],
    [{ initial: material({ cas: '91-64-5' }) }, 'Aroma chemical'],
    [{}, 'Aroma chemical'],
  ])('%#', (props, label) => {
    setup(props);
    expect(screen.getByRole('radio', { name: new RegExp(`^${label}`) })).toHaveAttribute('aria-checked', 'true');
  });

  test('editing fills every field; a dilution shows its parent; price per gram', () => {
    const { c } = setup({ initial: material(), parents: [{ id: 'p', name: 'Coumarin pure' }], tags: ['fav'], tagSuggestions: ['summer'] });
    expect(q(c, '#m-name')).toHaveValue('Old name');
    expect(q(c, '#m-family')).toHaveValue('Sweet');
    expect(q(c, '#m-cas')).toHaveValue('91-64-5');
    expect(screen.getByRole('button', { name: S.en.tech })).toHaveAttribute('aria-expanded', 'false');
    expect(q(c, '#m-parent_id')).toBeInTheDocument();
    expect(screen.getByText(/Price per gram: 1.2 \/ g/)).toBeInTheDocument();
    expect(hidden(c, 'ifra')).toBe('4=1.5');
    expect(hidden(c, 'allergens')).toContain('91-64-5');
    expect(hidden(c, 'note_position')).toBe('base');
    expect(hidden(c, 'strength')).toBe('3');
    expect(hidden(c, 'id')).toBe('11111111-1111-4111-8111-111111111111');
    expect(hidden(c, 'new_id')).toBe('');
    expect(screen.getByRole('button', { name: S.en.save })).toBeInTheDocument();
    expect(summaryOf('safety')).toBe('SafetyCat. 4: 1.5% · 1 allergen');
    expect(summaryOf('cost')).toBe('Concentration and cost10% in Ethanol · 1.2 / g');
    expect(summaryOf('tech')).toBe('Technical91-64-5 · Shop');
    expect(screen.getByRole('button', { name: /Remove tag fav/ })).toBeInTheDocument();
  });

  test('new material: fresh id, prefill name, family and tier, Dutch labels', () => {
    const { c } = setup({ prefill: { name: 'Iso E', family: 'houtig', pos: 'base' }, returnTo: '/app/atelier' }, 'nl');
    expect(hidden(c, 'new_id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(hidden(c, 'return_to')).toBe('/app/atelier');
    expect(q(c, '#m-name')).toHaveValue('Iso E');
    expect(q(c, '#m-lookup')).toHaveValue('Iso E');
    expect(q(c, '#m-family')).toHaveValue('Houtig');
    expect(hidden(c, 'note_position')).toBe('base');
    expect(screen.getByRole('button', { name: dict.nl.mSave })).toBeInTheDocument();
    expect(summaryOf('safety')).toBe('VeiligheidIFRA ontbreekt nog');
    expect(summaryOf('tech')).toBe('TechnischCAS, INCI, leverancier, dichtheid');
    expect(screen.getByRole('link', { name: dict.nl.cancel })).toHaveAttribute('href', '/app/atelier');
    expect(screen.getByRole('button', { name: S.nl.tech })).toHaveAttribute('aria-expanded', 'false');
  });

  test('the closed safety group says what IFRA 51 already knows, and counts what you filled in', () => {
    const none = { ifra: null, allergens: null, ifra_amendment: null };
    const { unmount } = setup({ initial: material(none), knownIfra: { cat4: 0.4 } });
    expect(summaryOf('safety')).toBe('SafetyCat. 4: 0.4%');
    unmount();
    const second = setup({ initial: material({ ...none, ifra: { '1': 2, '2': 3 } }), knownIfra: { cat4: 0.4 } });
    expect(summaryOf('safety')).toBe('Safety2 / 18 IFRA');
    second.unmount();
    const third = setup({ initial: material({ ...none, solvent: null, price: 100 }), knownIfra: { cat4: null } });
    expect(summaryOf('safety')).toBe('Safety');
    expect(summaryOf('cost')).toBe('Concentration and cost10% · 10 / g');
    third.unmount();
    setup({ initial: material({ is_solvent: true, price: null }) });
    expect(summaryOf('cost')).toBe('Concentration and cost');
  });

  test('a link to a field opens its group; other anchors do nothing', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    window.history.replaceState(null, '', '#m-allergens');
    const { user } = setup({ initial: material() });
    expect(screen.getByRole('button', { name: /^Safety/ })).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /^Safety/ }));
    expect(screen.getByRole('button', { name: /^Safety/ })).toHaveAttribute('aria-expanded', 'false');
    window.history.replaceState(null, '', '#m-inci');
    act(() => void window.dispatchEvent(new Event('hashchange')));
    expect(screen.getByRole('button', { name: S.en.tech })).toHaveAttribute('aria-expanded', 'true');
    window.history.replaceState(null, '', '#m-name');
    act(() => void window.dispatchEvent(new Event('hashchange')));
    expect(screen.getByRole('button', { name: /^Concentration/ })).toHaveAttribute('aria-expanded', 'false');
    window.history.replaceState(null, '', '/');
  });

  test('saving with every group closed sends everything that was filled in', async () => {
    const { user } = setup({ initial: material() });
    await user.click(screen.getByRole('button', { name: S.en.save }));
    await waitFor(() => expect(acts.saveMaterial).toHaveBeenCalled());
    const fd = acts.saveMaterial.mock.calls[0][1];
    expect(Object.fromEntries(['cas', 'inci', 'supplier_name', 'density', 'tenacity_hours', 'price', 'pack_g', 'low_stock_g', 'solvent', 'dilution_pct', 'ifra'].map((key) => [key, fd.get(key)]))).toEqual({
      cas: '91-64-5', inci: 'OLD INCI', supplier_name: 'Shop', density: '0.9', tenacity_hours: '100', price: '12', pack_g: '10', low_stock_g: '5', solvent: 'Ethanol', dilution_pct: '10', ifra: '4=1.5',
    });
  });
});

describe('MaterialForm: validation and saving', () => {
  test('client errors, CAS blur check, then a valid save with every hidden field', async () => {
    const { user, c } = setup();
    await user.click(screen.getByRole('button', { name: dict.en.mSave }));
    expect(screen.getByRole('alert')).toHaveTextContent(dict.en.errMatName);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    expect(acts.saveMaterial).not.toHaveBeenCalled();

    await user.type(q(c, '#m-name'), 'Iso E');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('button', { name: S.en.tech }));
    await user.type(q(c, '#m-cas'), '12-34-5');
    fireEvent.blur(q(c, '#m-cas'));
    expect(screen.getByRole('alert')).toHaveTextContent(dict.en.errCas);
    await user.click(screen.getByRole('button', { name: S.en.tech }));
    expect(screen.getByRole('button', { name: S.en.tech })).toHaveAttribute('aria-expanded', 'true');
    await openGroups(user);
    await user.clear(q(c, '#m-dilution_pct'));
    await user.type(q(c, '#m-dilution_pct'), '0');
    await user.click(screen.getByRole('button', { name: dict.en.mSave }));
    expect(screen.getByRole('alert')).toHaveTextContent(dict.en.errMatPct);
    expect(screen.getByRole('button', { name: S.en.tech })).toHaveAttribute('aria-expanded', 'true');

    await user.clear(q(c, '#m-cas'));
    await user.type(q(c, '#m-cas'), '54464-57-2');
    fireEvent.blur(q(c, '#m-cas'));
    await user.click(screen.getByRole('button', { name: '20%' }));
    await user.type(q(c, '#m-name'), 'x');
    await user.clear(q(c, '#m-name'));
    await user.type(q(c, '#m-name'), 'Iso E Super');
    await user.click(screen.getByRole('button', { name: dict.en.fTop }));
    await user.click(screen.getByRole('button', { name: '4' }));
    await user.click(screen.getByRole('button', { name: '4' }));
    await user.click(screen.getByRole('button', { name: '3' }));
    await user.type(q(c, '#m-price'), '5');
    await user.type(q(c, '#m-pack_g'), '10');
    expect(screen.getByText(/Price per gram: 0.5 \/ g/)).toBeInTheDocument();
    await user.type(q(c, '#m-ifra-cat4'), '21,4');
    await user.click(screen.getByRole('button', { name: dict.en.mSave }));
    await waitFor(() => expect(acts.saveMaterial).toHaveBeenCalledTimes(1));
    const fd = acts.saveMaterial.mock.calls[0][1];
    expect(fd.get('name')).toBe('Iso E Super');
    expect(fd.get('cas')).toBe('54464-57-2');
    expect(fd.get('dilution_pct')).toBe('20');
    expect(fd.get('note_position')).toBe('top');
    expect(fd.get('strength')).toBe('3');
    expect(fd.get('ifra')).toBe('4=21.4');
    expect(fd.get('is_solvent')).toBe('');
  });

  test('server field errors focus the summary; a server error without fields shows a notice', async () => {
    const { user, c } = setup({ initial: material() });
    acts.saveMaterial.mockResolvedValueOnce({ errors: { price: 'Use a number' }, error: 'Check these' });
    await user.click(screen.getByRole('button', { name: S.en.save }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Check these');
    expect(alert).toHaveTextContent('Use a number');
    /* Focus moves in an effect after the notice renders: wait for it instead of reading it in the same tick. */
    await waitFor(() => expect(alert).toHaveFocus());
    expect(q(c, '#m-price')).toHaveAttribute('aria-invalid', 'true');
  });

  test('a save failure without field errors is announced', async () => {
    const { user } = setup({ initial: material() });
    acts.saveMaterial.mockResolvedValueOnce({ error: dict.en.errSave });
    await user.click(screen.getByRole('button', { name: S.en.save }));
    expect(await screen.findByRole('alert')).toHaveTextContent(dict.en.errSave);
  });

  test('duplicate: update existing, open existing, add separately (English, with CAS)', async () => {
    const { user } = setup();
    await user.type(document.querySelector('#m-name') as HTMLInputElement, 'Linalool');
    acts.saveMaterial.mockResolvedValueOnce({ duplicate: { id: 'dup', name: 'Linalool', cas: '78-70-6' } });
    await user.click(screen.getByRole('button', { name: dict.en.mSave }));
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent('This material already exists: Linalool · 78-70-6');
    await waitFor(() => expect(box).toHaveFocus());
    expect(within(box).getByRole('link', { name: 'Open existing' })).toHaveAttribute('href', '/app/materials/edit/dup');
    await user.click(within(box).getByRole('button', { name: 'Add separately' }));
    await waitFor(() => expect(acts.saveMaterial).toHaveBeenCalledTimes(2));
    expect(acts.saveMaterial.mock.calls[1][1].get('force')).toBe('1');
  });

  test('duplicate in Dutch without CAS; update existing sends merge_into; open existing clears dirty', async () => {
    const { user } = setup({}, 'nl');
    await user.type(document.querySelector('#m-name') as HTMLInputElement, 'Iso');
    acts.saveMaterial.mockResolvedValueOnce({ duplicate: { id: 'dup', name: 'Iso', cas: null } });
    await user.click(screen.getByRole('button', { name: dict.nl.mSave }));
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent(/^Deze grondstof bestaat al: Iso/);
    expect(within(box).getByRole('button', { name: 'Toch apart toevoegen' })).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Bestaande bijwerken' }));
    await waitFor(() => expect(acts.saveMaterial).toHaveBeenCalledTimes(2));
    expect(acts.saveMaterial.mock.calls[1][1].get('merge_into')).toBe('dup');
  });

  test('changing one allergen percentage leaves the others alone', async () => {
    const { user, c } = setup({ initial: material({ allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 10 }, { name: 'Coumarin', cas: '91-64-5', pct: 20 }] }) });
    await openGroups(user);
    fireEvent.change(screen.getByLabelText('Linalool %'), { target: { value: '5' } });
    expect(hidden(c, 'allergens')).toMatch(/78-70-6\D+5\D/);
    expect(hidden(c, 'allergens')).toMatch(/91-64-5\D+20/);
  });

  test('open existing link from a duplicate', async () => {
    const { user } = setup();
    await user.type(document.querySelector('#m-name') as HTMLInputElement, 'X');
    acts.saveMaterial.mockResolvedValueOnce({ duplicate: { id: 'dup', name: 'X', cas: null } });
    await user.click(screen.getByRole('button', { name: dict.en.mSave }));
    const link = await screen.findByRole('link', { name: 'Open existing' });
    fireEvent.click(link);
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  test.each(['en', 'nl'] as const)('cancel: clean link, dirty asks, keep editing, discard (%s)', async (lang) => {
    const { user, c } = setup({}, lang);
    const L = Ls[lang];
    expect(screen.getByRole('link', { name: L.cancel })).toHaveAttribute('href', '/app/materials');
    fireEvent.click(screen.getByRole('link', { name: L.cancel }));
    await user.type(q(c, '#m-odor_desc'), 'woody');
    expect(screen.getByText(lang === 'en' ? 'Unsaved changes' : 'Niet-opgeslagen wijzigingen')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.cancel }));
    expect(screen.getByRole('status')).toHaveTextContent(L.unsaved);
    await user.click(screen.getByRole('button', { name: L.keepEditing }));
    expect(screen.queryByRole('status')).toBeNull();
    await user.click(screen.getByRole('button', { name: L.cancel }));
    fireEvent.click(screen.getByRole('link', { name: L.discard }));
    expect(screen.queryByText(lang === 'en' ? 'Unsaved changes' : 'Niet-opgeslagen wijzigingen')).toBeNull();
  });
});

describe('MaterialForm: lookup', () => {
  test('new material: errors, a full hit overwrites, an empty hit clears, suggestions', async () => {
    const { user, c } = setup({ tags: [] });
    const box = q(c, '#m-lookup');
    const btn = screen.getByRole('button', { name: dict.en.lookupBtn });
    expect(btn).toBeDisabled();
    box.focus();
    await user.keyboard('{Enter}');
    expect(look.lookupMaterial).not.toHaveBeenCalled();
    await user.type(box, 'linalool{Enter}');
    await waitFor(() => expect(lastToast()).toEqual({ message: dict.en.lookupNone, tone: 'warn' }));
    look.lookupMaterial.mockRejectedValueOnce(new Error('down'));
    await user.click(btn);
    await waitFor(() => expect(lastToast()).toEqual({ message: dict.en.lookupNone, tone: 'bad' }));

    let finish: (r: Res) => void = () => {};
    look.lookupMaterial.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(btn);
    expect(screen.getByRole('button', { name: dict.en.lookupBusy })).toBeDisabled();
    await act(async () => finish({ ok: true, hit: full }));
    await waitFor(() => expect(lastToast().tone).toBe('ok'));
    expect(lastToast().message).toBe(dict.en.lookupDone.replace('{what}', [dict.en.mName, 'INCI', 'CAS', dict.en.mSupplier, dict.en.mDensity, dict.en.mDilution, dict.en.mFamily, dict.en.mPos, dict.en.mStrength, dict.en.mTenacity, dict.en.mOdor, 'IFRA (2)', `${dict.en.allergens} (1)`].join(', ')));
    expect(q(c, '#m-name')).toHaveValue('Linalool');
    expect(q(c, '#m-cas')).toHaveValue('78-70-6');
    expect(q(c, '#m-solvent')).toHaveValue('DPG');
    expect(q(c, '#m-dilution_pct')).toHaveValue('50');
    expect(hidden(c, 'ifra')).toBe('4=10, 5A=2');
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 51');
    expect(screen.getByText(/Sources:/)).toHaveTextContent('Sources: CATALOG · IFRA');
    expect(summaryOf('tech')).toBe('Technical78-70-6 · BASF');

    look.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: hit({ ifra_amendment: 'none' }) });
    await user.click(btn);
    await waitFor(() => expect(lastToast()).toEqual({ message: dict.en.lookupNothing, tone: 'ok' }));
    expect(q(c, '#m-cas')).toHaveValue('');
    expect(q(c, '#m-family')).toHaveValue('');
    expect(q(c, '#m-odor_desc')).toHaveValue('');
    expect(hidden(c, 'note_position')).toBe('');
    expect(hidden(c, 'strength')).toBe('');
    expect(hidden(c, 'ifra')).toBe('');
    expect(hidden(c, 'ifra_amendment')).toBe('none');
    expect(hidden(c, 'allergens')).toBe('');
    expect(summaryOf('safety')).toBe('SafetyNo IFRA limit');
    expect(q(c, '#m-ifra-cat4')).toHaveAttribute('placeholder', 'No limit');

    look.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: hit() });
    await user.click(btn);
    await waitFor(() => expect(hidden(c, 'ifra_amendment')).toBe(''));

    await user.clear(box);
    await user.type(box, 'l');
    expect(screen.queryByRole('listbox', { name: 'Suggestions' })).toBeNull();
    await user.type(box, 'inalo');
    const list = screen.getByRole('listbox', { name: 'Suggestions' });
    const first = within(list).getAllByRole('button')[0];
    const casText = first.querySelector('.font-mono')!.textContent!;
    await user.click(first);
    await waitFor(() => expect(look.lookupMaterial).toHaveBeenLastCalledWith(casText));
    expect(box).toHaveValue(casText);
  });

  test('editing: a lookup keeps what is filled and merges IFRA and allergens', async () => {
    const { user, c } = setup({ initial: material() });
    await openIntake(user);
    await user.type(screen.getByLabelText(/Single material or oil/), 'coumarin');
    look.lookupMaterial.mockResolvedValueOnce({
      ok: true,
      hit: { ...full, ifra: { '4': 9, '1': 0.5 }, allergens: [{ name: 'Coumarin', cas: '91-64-5', pct: 50 }, { name: 'Linalool', cas: '78-70-6', pct: 1 }] },
    });
    await user.click(screen.getByRole('button', { name: dict.en.lookupBtn }));
    await waitFor(() => expect(lastToast().tone).toBe('ok'));
    expect(lastToast().message).toBe(dict.en.lookupDone.replace('{what}', `IFRA (2), ${dict.en.allergens} (2)`));
    expect(q(c, '#m-name')).toHaveValue('Old name');
    expect(q(c, '#m-dilution_pct')).toHaveValue('10');
    expect(screen.getByRole('radio', { name: /^Aroma chemical/, hidden: true })).toHaveAttribute('aria-checked', 'true');
    expect(hidden(c, 'ifra')).toBe('1=0.5, 4=1.5');
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 51');
    expect(hidden(c, 'allergens')).toContain('78-70-6');
    expect(hidden(c, 'allergens')).toMatch(/91-64-5\D+100/);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('auto lookup from a prefill runs once on mount (Dutch)', async () => {
    look.lookupMaterial.mockResolvedValueOnce({ ok: true, hit: hit({ name: 'Ambrox' }) });
    const { c } = setup({ prefill: { name: 'ambrox', autoLookup: true } }, 'nl');
    await waitFor(() => expect(q(c, '#m-name')).toHaveValue('Ambrox'));
    expect(look.lookupMaterial).toHaveBeenCalledTimes(1);
    expect(look.lookupMaterial).toHaveBeenCalledWith('ambrox');
    expect(lastToast()).toEqual({ message: dict.nl.lookupDone.replace('{what}', dict.nl.mName), tone: 'ok' });
  });

  test('prefill with a name but without autoLookup does not look up', () => {
    setup({ prefill: { name: 'x' } });
    expect(look.lookupMaterial).not.toHaveBeenCalled();
  });
});

describe.each(['en', 'nl'] as const)('MaterialForm: PDF and description (%s)', (lang) => {
  test('PDF: wrong type, failures, document types and the result panel', async () => {
    const { user, c } = setup({}, lang);
    const input = screen.getByLabelText((lang === 'nl' ? D.nl : D.en).dSdsUpload) as HTMLInputElement;
    const click = vi.spyOn(input, 'click');
    await user.click(screen.getByRole('button', { name: S[lang].choosePdf }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } });
    await waitFor(() => expect(lastToast().tone).toBe('warn'));
    expect(ai.requestAiNotice).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [] } });

    look.parseMaterialPdfs.mockResolvedValueOnce({ ok: false, reason: 'size' });
    await user.upload(input, pdf());
    await waitFor(() => expect(lastToast().message).toMatch(/8 MB/));
    expect(ai.requestAiNotice).toHaveBeenCalled();
    await user.upload(input, pdf('SDS.PDF', ''));
    await waitFor(() => expect(lastToast().message).toMatch(/IFRA/));
    expect(lastToast().tone).toBe('bad');
    look.parseMaterialPdfs.mockRejectedValueOnce(new Error('x'));
    await user.upload(input, pdf());
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(4));
    expect(lastToast().tone).toBe('bad');

    const docs: [MaterialLookupHit, string][] = [
      [hit({ docType: 'combined', ifraStatus: 'parsed', ifra: { '4': 2 }, ufi: 'UFI1', supplier: 'Acme', density: 0.9, cas: '1-1-1', allergens: [{ name: 'A', cas: '5392-40-5', pct: 1 }], constituents: [{ name: 'Citral', cas: '5392-40-5', pct: 1, isAllergen: true }, { name: 'Other', cas: '2-2-2', pct: 3, isAllergen: false }] as MaterialLookupHit['constituents'] }), 'IFRA + SDS'],
      [hit({ docType: 'ifra', ifraStatus: 'from_ifra_db', ifra: { '4': 1, '1': 1 } }), 'IFRA'],
      [hit({ docType: 'sds', ifraStatus: 'from_ifra_annex' }), 'SDS'],
      [hit({ docType: 'unknown', ifraStatus: 'no_restriction', cas: '3-3-3' }), 'PDF'],
      [hit({ ifraStatus: 'no_restriction' }), 'PDF'],
      [hit({ ifraStatus: 'specification' }), 'PDF'],
      [hit({ ifraStatus: 'invalid_cas' }), 'PDF'],
      [hit({ ifraStatus: 'missing_cert' }), 'PDF'],
      [hit({ ifraStatus: 'parsed' }), 'PDF'],
      [hit({ ifraStatus: 'from_ifra_db' }), 'PDF'],
    ];
    for (const [h, label] of docs) {
      look.parseMaterialPdfs.mockResolvedValueOnce({ ok: true, hit: h });
      await user.upload(input, [pdf(), pdf('b.pdf'), pdf('c.pdf'), pdf('d.pdf')]);
      await waitFor(() => expect(lastToast().message).toContain(label));
    }
    expect((look.parseMaterialPdfs.mock.calls.at(-1)![0] as FormData).getAll('files')).toHaveLength(3);
    if (lang === 'en') {
      expect(toast.pushToast.mock.calls.at(-10)![0].message).toBe('Parsed IFRA + SDS: CAS, Supplier, Density (g/ml), IFRA (1), Allergens (1).');
      expect(lastToast().message).toBe('Parsed PDF: basic info filled.');
    }
    expect(c.textContent).toContain(lang === 'en' ? 'IFRA 51 limits matched by CAS (0 categories).' : 'IFRA 51-limieten automatisch gekoppeld via CAS (0 categorieën).');

    const zone = screen.getByText(lang === 'en' ? 'Fragrance oil? Drop IFRA certificate + SDS (PDF)' : 'Parfumolie? Sleep IFRA-certificaat + SDS (PDF)').closest('div.border-dashed')!;
    fireEvent.dragOver(zone);
    expect(zone.className).toContain('border-accent');
    fireEvent.dragLeave(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    fireEvent.drop(zone, { dataTransfer: {} });
    look.parseMaterialPdfs.mockResolvedValueOnce({ ok: true, hit: hit({ docType: 'sds', name: 'Dropped' }) });
    fireEvent.drop(zone, { dataTransfer: { files: [pdf()] } });
    await waitFor(() => expect(q(c, '#m-name')).toHaveValue('Dropped'));
  });

  test('result panel shows each IFRA status line', async () => {
    const { user, c } = setup({}, lang);
    const input = screen.getByLabelText((lang === 'nl' ? D.nl : D.en).dSdsUpload) as HTMLInputElement;
    const statuses: [MaterialLookupHit, string, string][] = [
      [hit({ docType: 'combined', ifraStatus: 'parsed', ifra: { '4': 2 } }), 'IFRA limits loaded from PDF (1 categories).', 'IFRA-limieten uit PDF geladen (1 categorieën).'],
      [hit({ docType: 'ifra', ifraStatus: 'from_ifra_annex', ifra: { '4': 2 } }), 'Indicative IFRA 51 limits derived from the official Annex', 'Indicatieve IFRA 51-limieten'],
      [hit({ docType: 'sds', ifraStatus: 'from_ifra_annex' }), '(0 categories)', '(0 categorieën)'],
      [hit({ ifraStatus: 'no_restriction', cas: '3-3-3' }), 'IFRA 51 has no standard for CAS 3-3-3.', 'IFRA 51 heeft geen standaard voor CAS 3-3-3.'],
      [hit({ ifraStatus: 'no_restriction' }), 'IFRA 51 has no standard for CAS .', 'IFRA 51 heeft geen standaard voor CAS .'],
      [hit({ ifraStatus: 'specification' }), 'IFRA sets a quality requirement', 'IFRA stelt een kwaliteitseis'],
      [hit({ ifraStatus: 'invalid_cas' }), 'This CAS number fails its check digit.', 'Dit CAS-nummer klopt niet'],
      [hit({ ifraStatus: 'missing_cert' }), 'This SDS has no IFRA table.', 'Dit SDS bevat geen IFRA-tabel.'],
      [hit({ ifraStatus: 'parsed' }), 'IFRA limits loaded from PDF (0 categories).', 'IFRA-limieten uit PDF geladen (0 categorieën).'],
    ];
    for (const [h, en, nl] of statuses) {
      look.parseMaterialPdfs.mockResolvedValueOnce({ ok: true, hit: h });
      await user.upload(input, pdf());
      await waitFor(() => expect(c.textContent).toContain(lang === 'en' ? en : nl));
    }
    look.parseMaterialPdfs.mockResolvedValueOnce({
      ok: true,
      hit: hit({ docType: 'ifra', ufi: 'U-1', supplier: 'Acme', density: 0.8, cas: '64-17-5', constituents: [{ name: 'Citral', cas: '5392-40-5', pct: 1, isAllergen: true }, { name: 'Other', cas: '2-2-2', pct: 3, isAllergen: false }] as MaterialLookupHit['constituents'] }),
    });
    await user.upload(input, pdf());
    await waitFor(() => expect(c.textContent).toContain('U-1'));
    const t = c.textContent!;
    if (lang === 'en') {
      for (const part of ['IFRA certificate', 'CAS 64-17-5', 'Supplier: Acme', 'Density: 0.8', 'EU allergens: 0', 'Section 3 composition (2):', '1% · EU allergen', '3% · Constituent']) expect(t).toContain(part);
    } else {
      for (const part of ['IFRA-certificaat', 'Leverancier: Acme', 'Dichtheid: 0.8', 'EU-allergenen: 0', 'Rubriek 3 samenstelling (2):', '1% · EU-allergeen', '3% · Bestanddeel']) expect(t).toContain(part);
    }
  });

  test('description: open, extract with every outcome, close', async () => {
    const { user, c } = setup({ initial: material({ name: '', odor_desc: null, family: null, note_position: null, strength: null, tenacity_hours: null, inci: null, cas: null, supplier_name: null, density: null, solvent: null, dilution_pct: 100, ifra: null, ifra_amendment: null, allergens: null }) }, lang);
    await openIntake(user, lang);
    const toggle = screen.getByRole('button', { name: S[lang].desc });
    expect(body()).toContain(lang === 'en' ? 'Extracts scent notes' : 'Haalt geurnoten');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const area = document.querySelector('textarea')!;
    const extract = screen.getByRole('button', { name: S[lang].extract });
    await user.type(area, 'abc');
    expect(extract).toBeDisabled();
    await user.type(area, 'd smoky');
    await user.click(extract);
    await waitFor(() => expect(lastToast().tone).toBe('warn'));
    expect(look.analyzeMaterialDescription).toHaveBeenCalledWith('abcd smoky', null);
    look.analyzeMaterialDescription.mockRejectedValueOnce(new Error('x'));
    await user.click(extract);
    await waitFor(() => expect(lastToast().tone).toBe('bad'));
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit() });
    await user.click(extract);
    await waitFor(() => expect(lastToast()).toEqual({ message: Ls[lang].lookupNothing, tone: 'warn' }));

    let finish: (r: Res) => void = () => {};
    look.analyzeMaterialDescription.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.click(extract);
    expect(screen.getByRole('button', { name: lang === 'en' ? 'Analyzing…' : 'Analyseren…' })).toBeDisabled();
    await act(async () => finish({ ok: true, hit: { ...full, kind: 'essential', ifra_amendment: '51-annex' } }));
    await waitFor(() => expect(lastToast().tone).toBe('ok'));
    expect(q(c, '#m-name')).toHaveValue('Linalool');
    expect(q(c, '#m-tenacity_hours')).toHaveValue('4');
    expect(screen.getByRole('radio', { name: lang === 'en' ? /^Aroma chemical/ : /^Aromachemical/, hidden: true })).toHaveAttribute('aria-checked', 'true');
    expect(hidden(c, 'ifra_amendment')).toBe('51-annex');

    await user.type(q(c, '#m-name'), ' 2');
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: { ...full, ifra: { '4': 3, '9': 1 }, ifra_amendment: 'IFRA 51', allergens: [{ name: 'Linalool', cas: '78-70-6', pct: 5 }, { name: 'Geraniol', cas: '106-24-1', pct: 1 }] } });
    await user.click(extract);
    await waitFor(() => expect(lastToast().message).toContain('IFRA (2)'));
    expect(look.analyzeMaterialDescription).toHaveBeenLastCalledWith('abcd smoky', 'Linalool 2');
    expect(hidden(c, 'ifra')).toBe('4=10, 9=1, 5A=2');
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 51');
    expect(hidden(c, 'allergens')).toMatch(/78-70-6\D+100/);
    expect(hidden(c, 'allergens')).toContain('106-24-1');

    await user.click(toggle);
    expect(document.querySelector('textarea')).toBeNull();
  });
});

describe('MaterialForm: IFRA amendment rules from a hit', () => {
  test('description keeps a direct amendment, replaces "none", and sets "none" only without limits', async () => {
    const { user, c } = setup({ initial: material({ ifra: null, ifra_amendment: 'none', allergens: [] }) });
    await openIntake(user);
    await user.click(screen.getByRole('button', { name: S.en.desc }));
    await user.type(document.querySelector('textarea')!, 'some text');
    const extract = screen.getByRole('button', { name: S.en.extract });
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit({ ifra: { '4': 2 }, ifra_amendment: 'IFRA 50' }) });
    await user.click(extract);
    await waitFor(() => expect(hidden(c, 'ifra_amendment')).toBe('IFRA 50'));
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit({ ifra: { '4': 3 }, ifra_amendment: 'IFRA 51' }) });
    await user.click(extract);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(2));
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 50');
    expect(hidden(c, 'ifra')).toBe('4=2');
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit({ ifra: { '4': 3 } }) });
    await user.click(extract);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(3));
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit({ ifra: {}, ifra_amendment: 'none' }) });
    await user.click(extract);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledTimes(4));
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 50');
    fireEvent.change(q(c, '#m-ifra-cat4'), { target: { value: '' } });
    look.analyzeMaterialDescription.mockResolvedValueOnce({ ok: true, hit: hit({ ifra_amendment: 'none', allergens: [] }) });
    await user.click(extract);
    await waitFor(() => expect(hidden(c, 'ifra_amendment')).toBe('none'));
  });

  test('a PDF on an edit overwrites safety data but keeps identity', async () => {
    const { user, c } = setup({ initial: material({ ifra: { '4': 1, '1': 2 }, ifra_amendment: 'IFRA 51' }) });
    look.parseMaterialPdfs.mockResolvedValueOnce({
      ok: true,
      hit: hit({ name: 'From PDF', ifra: { '4': 0.5 }, ifra_amendment: 'IFRA 51 cert', allergens: [{ name: 'Coumarin', cas: '91-64-5', pct: 2 }, { name: 'Linalool', cas: '78-70-6', pct: 1 }] }),
    });
    await openIntake(user);
    await user.upload(screen.getByLabelText(D.en.dSdsUpload), pdf());
    await waitFor(() => expect(hidden(c, 'ifra')).toBe('1=2, 4=0.5'));
    expect(q(c, '#m-name')).toHaveValue('Old name');
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 51 cert');
    expect(hidden(c, 'allergens')).toMatch(/91-64-5\D+2/);
  });
});

describe.each(['en', 'nl'] as const)('MaterialForm: allergens, IFRA grid, kinds and families (%s)', (lang) => {
  test('allergen rows: validation, autofill CAS, replace, edit, delete, self', async () => {
    const { user, c } = setup({ initial: material({ allergens: null, cas: null, inci: null, ifra: null }) }, lang);
    await user.click(screen.getByRole('button', { name: lang === 'en' ? /^Safety/ : /^Veiligheid/ }));
    const nameBox = screen.getByPlaceholderText(S[lang].allergen);
    const casBox = screen.getByPlaceholderText('CAS');
    const pctBox = screen.getByPlaceholderText('%');
    const add = screen.getByRole('button', { name: Ls[lang].labAdd });
    await user.click(add);
    expect(lastToast().tone).toBe('warn');
    await user.type(nameBox, 'Linalool');
    expect(casBox).toHaveValue('78-70-6');
    await user.type(pctBox, '120');
    await user.click(add);
    expect(toast.pushToast).toHaveBeenCalledTimes(2);
    await user.clear(pctBox);
    await user.type(pctBox, '0,5');
    await user.click(add);
    expect(nameBox).toHaveValue('');
    expect(hidden(c, 'allergens')).toContain('78-70-6');
    await user.type(nameBox, 'Mine');
    await user.type(casBox, '12-34-5');
    await user.type(pctBox, '1');
    await user.click(add);
    expect(toast.pushToast).toHaveBeenCalledTimes(3);
    await user.clear(casBox);
    await user.type(casBox, '78-70-6');
    await user.click(add);
    expect(screen.getByText('Mine')).toBeInTheDocument();
    expect(screen.queryByText('Linalool')).toBeNull();
    const pct = screen.getByLabelText('Mine %');
    fireEvent.change(pct, { target: { value: '2' } });
    expect(pct).toHaveValue('2');
    fireEvent.change(pct, { target: { value: 'abc' } });
    expect(pct).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: `${Ls[lang].del}: Mine` }));
    expect(screen.queryByText('Mine')).toBeNull();

    await user.click(screen.getByRole('button', { name: S[lang].self }));
    expect(lastToast().tone).toBe('warn');
    expect(screen.getByRole('button', { name: S[lang].tech })).toHaveAttribute('aria-expanded', 'true');
    await user.type(q(c, '#m-cas'), '91-64-5');
    await user.click(screen.getByRole('button', { name: S[lang].self }));
    expect(screen.getByText('Old name')).toBeInTheDocument();
    await user.type(q(c, '#m-inci'), 'COUMARIN');
    await user.click(screen.getByRole('button', { name: S[lang].self }));
    expect(screen.getByText('COUMARIN')).toBeInTheDocument();
    await user.clear(q(c, '#m-inci'));
    await user.clear(q(c, '#m-name'));
    await user.click(screen.getByRole('button', { name: S[lang].self }));
    expect(screen.getAllByText('91-64-5').length).toBeGreaterThan(1);
  });

  test('IFRA cat 4, no-limit button, all categories and the header count', async () => {
    const { user, c } = setup({ initial: material({ ifra: null, ifra_amendment: 'none' }) }, lang);
    expect(summaryOf('safety')).toContain(lang === 'en' ? 'No IFRA limit' : 'Geen IFRA-limiet');
    await openGroups(user);
    const cat4 = q(c, '#m-ifra-cat4');
    expect(cat4).toHaveAttribute('placeholder', lang === 'en' ? 'No limit' : 'Geen limiet');
    await user.click(screen.getByRole('button', { name: S[lang].free }));
    expect(cat4).toHaveValue('100');
    expect(hidden(c, 'ifra_amendment')).toBe('IFRA 51');
    await user.click(screen.getByRole('button', { name: S[lang].free }));
    await user.click(screen.getByRole('button', { name: S[lang].allCats }));
    const cat1 = q(c, '#ifra-c-1');
    await user.type(cat1, '2');
    expect(hidden(c, 'ifra')).toBe('1=2, 4=100');
    await user.clear(cat1);
    await user.click(screen.getByRole('button', { name: S[lang].hideCats }));
    expect(c.querySelector('#ifra-c-1')).toBeNull();
  });

  test('typing a limit clears "none"; categories grid also clears it', async () => {
    const { user, c } = setup({ initial: material({ ifra: null, ifra_amendment: 'none' }) }, lang);
    await openGroups(user);
    await user.type(q(c, '#m-ifra-cat4'), ' ');
    expect(hidden(c, 'ifra_amendment')).toBe('none');
    await user.type(q(c, '#m-ifra-cat4'), '5');
    expect(hidden(c, 'ifra_amendment')).toBe('');
    expect(q(c, '#m-ifra-cat4')).toHaveAttribute('placeholder', lang === 'en' ? 'E.g. 12.5 or 100' : 'Bijv. 12.5 of 100');
    await user.click(screen.getByRole('button', { name: S[lang].free }));
    expect(hidden(c, 'ifra_amendment')).toBe('');
  });

  test('grid input clears "none"', async () => {
    const { user, c } = setup({ initial: material({ ifra: null, ifra_amendment: 'none' }) }, lang);
    await openGroups(user);
    await user.click(screen.getByRole('button', { name: S[lang].allCats }));
    await user.type(q(c, '#ifra-c-2'), ' ');
    expect(hidden(c, 'ifra_amendment')).toBe('none');
    await user.type(q(c, '#ifra-c-2'), '3');
    expect(hidden(c, 'ifra_amendment')).toBe('');
  });

  test('kinds: fragrance oil sets PARFUM, solvent hides sections; tiers, families, parents', async () => {
    const own = [{ key: 'smoky', label: 'Smoky', color: '#333' }];
    const { user, c } = setup({ ownFamilies: own, parents: [{ id: 'p1', name: 'Parent' }] }, lang);
    await openGroups(user);
    expect(c.querySelector('#m-parent_id')).toBeNull();
    await user.click(screen.getByRole('button', { name: '10%' }));
    await user.selectOptions(q(c, '#m-parent_id'), 'p1');
    expect(q(c, '#m-parent_id')).toHaveValue('p1');

    await user.click(screen.getByRole('button', { name: /Smoky/ }));
    expect(q(c, '#m-family')).toHaveValue('Smoky');
    expect(screen.getByRole('button', { name: /Smoky/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Smoky/ }));
    expect(q(c, '#m-family')).toHaveValue('');
    await user.type(q(c, '#m-family'), 'x');

    await user.click(screen.getByRole('radio', { name: new RegExp(`^${S[lang].fo}`) }));
    expect(q(c, '#m-inci')).toHaveValue('PARFUM');
    expect(q(c, '#m-inci')).toHaveAttribute('placeholder', 'PARFUM');
    expect(screen.queryByRole('button', { name: S[lang].self })).toBeNull();
    await user.click(screen.getByRole('radio', { name: new RegExp(`^${S[lang].aroma}`) }));
    await user.clear(q(c, '#m-inci'));
    await user.type(q(c, '#m-inci'), 'LINALOOL');
    await user.click(screen.getByRole('radio', { name: new RegExp(`^${S[lang].fo}`) }));
    expect(q(c, '#m-inci')).toHaveValue('LINALOOL');

    await user.click(screen.getByRole('radio', { name: new RegExp(`^${S[lang].solvent}`) }));
    expect(c.querySelector('#m-ifra')).toBeNull();
    expect(c.querySelector('#m-family')).toBeNull();
    expect(hidden(c, 'dilution_pct')).toBe('100');
    expect(hidden(c, 'is_solvent')).toBe('on');

    await user.click(screen.getByRole('radio', { name: new RegExp(`^${S[lang].aroma}`) }));
    await openGroups(user);
    await user.click(screen.getByRole('button', { name: Ls[lang].fHeart }));
    await user.click(screen.getByRole('button', { name: Ls[lang].fBase }));
    await user.click(screen.getByRole('button', { name: '—' }));
    expect(hidden(c, 'note_position')).toBe('');

    await user.type(q(c, '#m-supplier_name'), 'Acme');
    await user.type(q(c, '#m-density'), '0.9');
    await user.type(q(c, '#m-tenacity_hours'), '8');
    await user.type(q(c, '#m-solvent'), 'DPG');
    await user.type(q(c, '#m-low_stock_g'), '3');
    expect(q(c, '#m-low_stock_g')).toHaveValue('3');
  });
});

describe.each(['en', 'nl'] as const)('MaterialForm: busy PDF and tags (%s)', (lang) => {
  test('reading a PDF shows a busy button; tags change marks the form dirty', async () => {
    const { user, c } = setup({ tags: [], tagSuggestions: ['summer'] }, lang);
    let finish: (r: Res) => void = () => {};
    look.parseMaterialPdfs.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user.upload(screen.getByLabelText((lang === 'nl' ? D.nl : D.en).dSdsUpload), pdf());
    const busy = await screen.findByRole('button', { name: lang === 'en' ? 'Reading PDF…' : 'Document lezen…' });
    expect(busy).toBeDisabled();
    await act(async () => finish({ ok: false, reason: 'parse' }));
    expect(await screen.findByRole('button', { name: S[lang].choosePdf })).toBeEnabled();
    expect(c.textContent).toContain(lang === 'en' ? 'Your own labels to group and filter.' : 'Eigen labels om te groeperen en te filteren.');
    await user.type(q(c, '#m-tags'), 'wood{Enter}');
    expect(screen.getByRole('button', { name: lang === 'en' ? 'Remove tag wood' : 'Tag wood verwijderen' })).toBeInTheDocument();
    expect(c.textContent).toContain(lang === 'en' ? 'Unsaved changes' : 'Niet-opgeslagen wijzigingen');
  });
});
