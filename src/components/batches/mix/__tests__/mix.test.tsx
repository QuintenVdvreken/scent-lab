// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ loadMixMaterials: vi.fn(), addToBatch: vi.fn(), splitBatch: vi.fn() }));
vi.mock('@/app/actions/mix', () => acts);
const formulas = vi.hoisted(() => ({ ensureAlcohol: vi.fn() }));
vi.mock('@/app/actions/formulas', () => formulas);
const settle = vi.hoisted(() => vi.fn());
vi.mock('@/components/batches/weigh/weighStore', () => ({ weighStore: () => ({ settle }) }));
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const offers = vi.hoisted(() => ({ take: {} as Record<string, (offer: unknown) => boolean> }));
vi.mock('@/components/ai/useOffer', () => ({ useOffer: (kind: string, take: (offer: unknown) => boolean) => { offers.take[kind] = take; } }));

import MixPanels from '@/components/batches/mix/MixPanels';
import VariantList from '@/components/batches/mix/VariantList';
import { kText } from '@/lib/i18n/wp/k';
import { openMix, type MixInfo, type MixOpen } from '@/components/batches/mix/mixInfo';
import type { MixMaterial } from '@/lib/batches/mixMaterials';
import { dict } from '@/lib/i18n/dict';
import { DEFAULT_CONCENTRATIONS } from '@/lib/prefs';

const mat = (id: string, name: string, o: Partial<MixMaterial> = {}): MixMaterial => ({ id, name, dilutionPct: 100, isSolvent: false, stock: 5, inci: name, cas: null, odor: null, family: null, position: null, eff: { basis: 'no_standard' } as Any, composition: [], ...o });
const ISO = mat('iso', 'Iso E', { stock: null });
const BERG = mat('berg', 'Bergamot');
const ALC = mat('alc', 'Ethanol', { isSolvent: true, stock: 500 });
const DPG = mat('dpg', 'Jojoba oil', { isSolvent: true });
const loaded = (materials: MixMaterial[] = [ISO, BERG, ALC, DPG]) => ({ materials, byCas: {} });
const info = (o: Partial<MixInfo> = {}): MixInfo => ({
  batchId: 'b1', number: 'FIG-01', status: 'weighed', items: 1, glass: { oil: 4.02, carrier: 0, total: 4.02, lines: [{ material_id: 'iso', name: 'Iso E', grams: 4.02, carrier: false }] },
  left: 4.02, product: null, category: '4', purpose: 'me', specConfirmed: [], presets: DEFAULT_CONCENTRATIONS, defaultPct: 18, labHref: '/lab', step: 0.001, canAdd: true, canSplit: true, ...o,
});
const withAlcohol = (o: Partial<MixInfo> = {}) =>
  info({ product: { kind: 'spray', carrierId: 'alc' }, items: 2, glass: { oil: 1.8, carrier: 8.2, total: 10, lines: [{ material_id: 'iso', name: 'Iso E', grams: 1.8, carrier: false }, { material_id: 'alc', name: 'Ethanol', grams: 8.2, carrier: true }] }, left: 10, ...o });

async function show(detail: MixOpen, i = info(), nl = false) {
  const view = render(<MixPanels info={i} nl={nl} L={nl ? dict.nl : dict.en} />);
  act(() => openMix(detail));
  await screen.findByRole('dialog');
  return { user: userEvent.setup(), view };
}
const picker = (name = 'Add a material') => screen.getByRole('combobox', { name, hidden: true });
async function pick(user: ReturnType<typeof userEvent.setup>, material: string, grams?: string, name?: string) {
  await user.type(picker(name), material.slice(0, 4));
  await user.click(within(await screen.findByRole('option', { name: new RegExp(material) })).getByRole('button'));
  if (grams) await user.keyboard(grams);
}
/** The checks may ask for a confirmation; the button is the same one. */
const go = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  nav.reset();
  vi.clearAllMocks();
  acts.loadMixMaterials.mockResolvedValue(loaded());
  acts.addToBatch.mockResolvedValue({ ok: true, itemIds: ['x'] });
  acts.splitBatch.mockResolvedValue({ ok: true, roundId: 'r9', batchIds: [] });
  settle.mockResolvedValue(true);
});

describe('adding to a batch', () => {
  test('what you wanted stays with the addition', async () => {
    const { user } = await show({ panel: 'add', focus: 'material', lines: [{ materialId: 'berg', g: '0.04' }], why: 'fresher' });
    expect(await screen.findByText('For: fresher')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /^Add (and weigh|anyway)$/ }));
    await waitFor(() => expect(acts.addToBatch).toHaveBeenCalledWith('b1', expect.objectContaining({ why: 'fresher', lines: [{ materialId: 'berg', g: 0.04 }] })));
  });

  test('alcohol: how much, and only that is sent', async () => {
    const { user } = await show({ panel: 'add', focus: 'alcohol' });
    expect(await screen.findByText('In the glass: 4.02 g of oil')).toBeInTheDocument();
    expect(await screen.findByText(/^Add 18\.31\d g of Ethanol to 4\.02 g of oil\.$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /EDT 10%/ }));
    expect(screen.getByText('36.18 g')).toBeInTheDocument();
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1#weigh'));
    expect(acts.addToBatch).toHaveBeenCalledWith('b1', expect.objectContaining({ lines: [], alcohol: { kind: 'spray', pct: 10, carrierId: 'alc' }, expect: { status: 'weighed', items: 1 } }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('a material: picking it puts the cursor in the grams, and the share shows', async () => {
    const { user } = await show({ panel: 'add', focus: 'material' });
    expect(await screen.findByText('Choose a material or alcohol to add.')).toBeInTheDocument();
    expect(picker()).toHaveFocus();
    await pick(user, 'Bergamot');
    const grams = screen.getByRole('textbox', { name: /Bergamot/ });
    expect(grams).toHaveFocus();
    expect(screen.getByRole('button', { name: /^Add (and weigh|anyway)$/ })).toBeDisabled();
    await user.type(grams, '0,1');
    expect(screen.getByText('0% → 2.4% of the oil')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Bergamot' }));
    expect(screen.queryByRole('textbox', { name: /Bergamot/ })).toBeNull();
    await pick(user, 'Bergamot', '9');
    /* What is in the glass can be added again; the share counts both. */
    await pick(user, 'Iso E', '1');
    expect(screen.getByText(/^100% → 35/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Iso E' }));
    /* 9 g with 5 g in stock: adding is possible, but it says so. */
    await user.click(go(/anyway/));
    await waitFor(() => expect(acts.addToBatch).toHaveBeenCalledWith('b1', expect.objectContaining({ lines: [{ materialId: 'berg', g: 9 }], alcohol: null, override: true })));
  });

  test('picking the same material twice changes nothing', async () => {
    const { user } = await show({ panel: 'add', focus: 'material' });
    await screen.findByText('Choose a material or alcohol to add.');
    await pick(user, 'Bergamot', '1');
    await pick(user, 'Bergamot');
    expect(screen.getAllByRole('textbox', { name: /Bergamot/, hidden: true })).toHaveLength(1);
  });

  test('alcohol in it already: only weaker, and the same alcohol', async () => {
    const { user } = await show({ panel: 'add', focus: 'material' }, withAlcohol({ status: 'maturing' }));
    expect(await screen.findByText('Add more alcohol?')).toBeInTheDocument();
    expect(screen.getByText(/1\.8 g of oil.*8\.2 g/)).toBeInTheDocument();
    expect(screen.getByText('This batch goes back to Weigh for the new lines.')).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Add more alcohol?' })).getByRole('button', { name: 'Yes' }));
    expect(screen.queryByRole('group', { name: 'What is it?' })).toBeNull();
    expect(screen.queryByRole('button', { name: /EDP 18%/ })).toBeNull();
    expect(screen.getByText('Strength goes from 18% to 10%.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Other…' }));
    await user.clear(screen.getByLabelText('Own percentage'));
    await user.type(screen.getByLabelText('Own percentage'), '12');
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(acts.addToBatch).toHaveBeenCalledWith('b1', expect.objectContaining({ alcohol: { kind: 'spray', pct: 12, carrierId: 'alc' } })));
  });

  test('weaker than every preset starts at half', async () => {
    await show({ panel: 'add', focus: 'alcohol' }, withAlcohol({ presets: [] }));
    expect(await screen.findByText('Strength goes from 18% to 9%.')).toBeInTheDocument();
  });

  test('starts at the strongest preset below what it is; a trace of oil cannot get weaker', async () => {
    const strong = await show({ panel: 'add', focus: 'alcohol' }, withAlcohol({ glass: { oil: 3, carrier: 7, total: 10, lines: withAlcohol().glass.lines } }));
    expect(await screen.findByText('Strength goes from 30% to 25%.')).toBeInTheDocument();
    strong.view.unmount();
    await show({ panel: 'add', focus: 'alcohol' }, withAlcohol({ presets: [], glass: { oil: 0.05, carrier: 9.95, total: 10, lines: withAlcohol().glass.lines } }));
    expect(await screen.findByText('It already has this strength or less.')).toBeInTheDocument();
  });

  test('without any solvent you can still add a material; closing while it loads is fine', async () => {
    acts.loadMixMaterials.mockResolvedValue(loaded([ISO, BERG]));
    const { user, view } = await show({ panel: 'add', focus: 'material' });
    await screen.findByText('Choose a material or alcohol to add.');
    await pick(user, 'Bergamot', '0.1');
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(acts.addToBatch).toHaveBeenCalled());
    view.unmount();
    for (const settleLoad of ['ok', 'bad'] as const) {
      let done!: () => void;
      acts.loadMixMaterials.mockReturnValueOnce(new Promise((ok, bad) => { done = () => (settleLoad === 'ok' ? ok(loaded()) : bad(new Error('x'))); }));
      const next = await show({ panel: 'add', focus: 'material' });
      next.view.unmount();
      await act(async () => done());
    }
  });

  test('oil and home: another kind has its own strength and carrier', async () => {
    const { user } = await show({ panel: 'add', focus: 'alcohol' });
    await user.click(await screen.findByRole('button', { name: 'Oil' }));
    expect(screen.getByText(/g of Jojoba oil to/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Oil' }));
    await user.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(screen.getByText('Choose a material or alcohol to add.')).toBeInTheDocument();
  });

  test('no alcohol among the materials: add it from here', async () => {
    acts.loadMixMaterials.mockResolvedValueOnce(loaded([ISO])).mockResolvedValue(loaded());
    const { user } = await show({ panel: 'add', focus: 'alcohol' });
    const button = await screen.findByRole('button', { name: /Add perfumer/ });
    formulas.ensureAlcohol.mockRejectedValueOnce(new Error('x')).mockResolvedValue({ ok: true, id: 'alc' });
    await user.click(button);
    await waitFor(() => expect(toast.pushToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'bad' })));
    await user.click(screen.getByRole('button', { name: /Add perfumer/ }));
    expect(await screen.findByText(/g of Ethanol to/)).toBeInTheDocument();
    expect(acts.loadMixMaterials).toHaveBeenCalledTimes(2);
  });

  test('a choice of carriers', async () => {
    acts.loadMixMaterials.mockResolvedValue(loaded([ISO, ALC, mat('alc2', 'Alcohol 96', { isSolvent: true })]));
    const { user } = await show({ panel: 'add', focus: 'alcohol' });
    await user.selectOptions(await screen.findByRole('combobox', { name: /with|alcohol/i }), 'alc2');
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(acts.addToBatch.mock.calls[0][1].alcohol.carrierId).toBe('alc2'));
  });

  test('loading fails, then works; what went wrong is said in words', async () => {
    acts.loadMixMaterials.mockRejectedValueOnce(new Error('x'));
    const { user } = await show({ panel: 'add', focus: 'alcohol' }, info({ labHref: null }));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText(/g of Ethanol to/);
    expect(screen.queryByRole('link')).toBeNull();
    const errors = new Set<string>();
    for (const reason of ['locked', 'open', 'split', 'changed', 'carrier', 'strength', 'preflight', 'invalid']) {
      acts.addToBatch.mockResolvedValueOnce({ ok: false, reason });
      await user.click(go(/^Add (and weigh|anyway)$/));
      await waitFor(() => expect(go(/^Add (and weigh|anyway)$/)).toBeEnabled());
      errors.add(screen.getByRole('alert').textContent!);
    }
    expect(errors.size).toBe(8);
    expect(nav.router.refresh).toHaveBeenCalledTimes(1);
    acts.addToBatch.mockRejectedValueOnce(new Error('x'));
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    /* Weights that would not save stop everything. */
    const calls = acts.addToBatch.mock.calls.length;
    settle.mockResolvedValueOnce(false);
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(settle).toHaveBeenCalledTimes(10));
    expect(acts.addToBatch).toHaveBeenCalledTimes(calls);
  });

  test('a material that is not allowed blocks; a specification can be confirmed', async () => {
    const eff = (o: Any) => ({ basis: 'ifra51', limits: {}, ...o }) as Any;
    acts.loadMixMaterials.mockResolvedValue(loaded([ISO, ALC, mat('no', 'Forbidden', { eff: eff({ prohibited: true }) }), mat('spec', 'Linalool', { eff: eff({ basis: 'specification', specification: true }) })]));
    const { user } = await show({ panel: 'add', focus: 'alcohol' }, info({ purpose: 'sale' }));
    await screen.findByText(/g of Ethanol to/);
    await pick(user, 'Forbidden', '0.1');
    expect(go(/^Add (and weigh|anyway)$/)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove Forbidden' }));
    await pick(user, 'Linalool', '0.1');
    await user.click(await screen.findByRole('button', { name: 'Confirmed with supplier' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirmed with supplier' })).toBeNull());
    await user.click(go(/^Add (and weigh|anyway)$/));
    await waitFor(() => expect(acts.addToBatch.mock.calls[0][1].specConfirmed).toEqual(['spec']));
  });

  test('Lumen can fill it in, for this batch only', async () => {
    render(<MixPanels info={info()} nl L={dict.nl} />);
    const lines = [{ materialId: 'berg', g: 0.2 }];
    expect(offers.take.add_to_batch({ batchId: 'other', lines })).toBe(false);
    act(() => void offers.take.add_to_batch({ batchId: 'b1', lines }));
    expect(await screen.findByRole('textbox', { name: /Bergamot/ })).toHaveValue('0.2');
    act(() => void offers.take.add_to_batch({ batchId: 'b1', lines: [{ materialId: 'gone', g: 1 }] }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Gram/ })).toHaveValue('1'));
    act(() => openMix({ panel: 'bottle' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('splitting', () => {
  test('Lumen fills in a variant from what you want', async () => {
    const answer = { say: 'x', dropped: 0, options: [{ title: 'Fresher', why: 'Lifts the opening.', lines: [{ materialId: 'berg', name: 'Bergamot', g: 0.04 }] }] };
    const fetched = vi.fn().mockResolvedValue(new Response(JSON.stringify(answer)));
    vi.stubGlobal('fetch', fetched);
    render(<MixPanels info={info()} aiEnabled nl={false} L={dict.en} />);
    act(() => openMix({ panel: 'split' }));
    const user = userEvent.setup();
    const b = await screen.findByRole('listitem', { name: 'Variant B' });
    const go = within(b).getByRole('button', { name: /^Let Lumen fill this in/ });
    expect(go).toBeDisabled();
    await user.type(within(b).getByLabelText('What should be different?, Variant B'), 'fresher');
    await user.click(go);
    expect(await within(b).findByText('Lifts the opening.')).toBeInTheDocument();
    expect(JSON.parse(fetched.mock.calls[0][1].body)).toEqual({ batchId: 'b1', locale: 'en', ask: { kind: 'adjust', wish: 'fresher', g: 1.25 } });
    expect(within(b).getByDisplayValue('0.04')).toBeInTheDocument();
    /* A title is enough; no option at all says so and leaves your lines alone. */
    for (const [options, text] of [[[{ ...answer.options[0], why: '' }], 'Fresher'], [[], /^No suggestion/]] as const) {
      fetched.mockResolvedValueOnce(new Response(JSON.stringify({ ...answer, options })));
      await user.click(go);
      expect(await within(b).findByText(text)).toBeInTheDocument();
    }
    expect(within(b).getByDisplayValue('0.04')).toBeInTheDocument();
    let answerNow!: (r: Response) => void;
    fetched.mockReturnValueOnce(new Promise((ok) => (answerNow = ok)));
    await user.click(go);
    expect(await within(b).findByText('Lumen is thinking…')).toBeInTheDocument();
    await act(async () => answerNow(new Response('{}', { status: 403 })));
    expect(await within(b).findByRole('alert')).toHaveTextContent('AI is disabled');
    vi.unstubAllGlobals();
  });

  test('three equal parts with a bit left; each its own addition', async () => {
    const { user } = await show({ panel: 'split' });
    expect(await screen.findByText('0.27 g left of 4.02 g')).toBeInTheDocument();
    const cards = screen.getAllByRole('listitem', { name: /Variant/ });
    expect(cards).toHaveLength(3);
    await user.type(picker('Add a material, Variant B'), 'Berg');
    await user.click(within(await screen.findByRole('option', { name: /Bergamot/ })).getByRole('button'));
    await user.keyboard('0.05');
    expect(within(cards[1]).getByLabelText('What should be different?, Variant B')).toHaveValue('+0.05 g Bergamot');
    expect(screen.queryByText(/^Hard to weigh/)).toBeNull();
    await user.click(go(/^(Make|Use it and)/));
    expect(await screen.findByRole('button', { name: /…$/ })).toBeDisabled();
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/rounds/r9'));
    const [id, input] = acts.splitBatch.mock.calls[0];
    expect(id).toBe('b1');
    expect(input).toMatchObject({ variants: [{ g: 1.25, label: 'Unchanged', add: [], alcohol: null }, { g: 1.25, label: '+0.05 g Bergamot', add: [{ materialId: 'berg', g: 0.05 }] }, { g: 1.25 }], expect: { left_g: 4.02 } });
  });

  test('two, four, copy and remove; own names; too much says how much', async () => {
    const { user } = await show({ panel: 'split' });
    await user.click(await screen.findByRole('button', { name: '4' }));
    expect(screen.getAllByRole('listitem', { name: /Variant/ })).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /Copy/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '2' }));
    const name = screen.getByLabelText('What should be different?, Variant A');
    await user.clear(name);
    await user.type(name, 'Mine');
    expect(name).toHaveValue('Mine');
    await user.click(screen.getAllByRole('button', { name: /^Copy/ })[0]);
    expect(screen.getAllByRole('listitem', { name: /Variant/ })).toHaveLength(3);
    expect(screen.getAllByText(/g short/).length).toBeGreaterThan(0);
    expect(go(/^(Make|Use it and)/)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /^Remove.*Variant C/ }));
    const grams = screen.getByLabelText(/Variant B/, { selector: 'input[inputmode=decimal]' });
    await user.clear(grams);
    expect(go(/^(Make|Use it and)/)).toBeDisabled();
    await user.type(grams, '1');
    expect(go(/^(Make|Use it and)/)).toBeEnabled();
    /* On a phone one card is open at a time. */
    const head = screen.getByRole('button', { name: /^Variant A/ });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    await user.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    await user.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'false');
  });

  test('alcohol: the same for all, or per variant', async () => {
    const { user } = await show({ panel: 'split' });
    const all = await screen.findByRole('group', { name: 'Add alcohol?' });
    expect(screen.queryByRole('checkbox', { name: 'Same strength for all' })).toBeNull();
    await user.click(within(all).getByRole('button', { name: 'Yes' }));
    expect(screen.getAllByText('Ethanol', { selector: 'dt, dt *' })).toHaveLength(3);
    await user.click(screen.getByRole('checkbox', { name: 'Same strength for all' }));
    const b = screen.getByRole('listitem', { name: 'Variant B' });
    await user.click(within(b).getByRole('button', { name: 'Not yet' }));
    let done: (r: Any) => void = () => {};
    acts.splitBatch.mockReturnValueOnce(new Promise((r) => (done = r)));
    await user.click(go(/^(Make|Use it and)/));
    await waitFor(() => expect(acts.splitBatch).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'One moment…' })).toBeDisabled();
    await act(async () => done({ ok: true, roundId: 'r9', batchIds: [] }));
    expect(acts.splitBatch.mock.calls[0][1].variants.map((v: Any) => v.alcohol?.pct ?? null)).toEqual([18, null, 18]);
  });

  test('solvents, but none for a spray', async () => {
    acts.loadMixMaterials.mockResolvedValue(loaded([ISO, DPG]));
    const { user } = await show({ panel: 'split' });
    await user.click(within(await screen.findByRole('group', { name: 'Add alcohol?' })).getByRole('button', { name: 'Yes' }));
    expect(screen.getByText('Choose what you mix it with.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('back to the same strength for all', async () => {
    const { user } = await show({ panel: 'split' });
    await user.click(within(await screen.findByRole('group', { name: 'Add alcohol?' })).getByRole('button', { name: 'Yes' }));
    const box = screen.getByRole('checkbox', { name: 'Same strength for all' });
    await user.click(box);
    await user.click(box);
    expect(screen.getByRole('group', { name: 'Add alcohol?' })).toBeInTheDocument();
  });

  test('no carrier to pour with', async () => {
    acts.loadMixMaterials.mockResolvedValue(loaded([ISO]));
    const { user } = await show({ panel: 'split' });
    await user.click(within(await screen.findByRole('group', { name: 'Add alcohol?' })).getByRole('button', { name: 'Yes' }));
    expect(screen.getByText('Choose what you mix it with.')).toBeInTheDocument();
  });

  test('a very light addition gets a hint; no grams yet is not ready', async () => {
    const { user } = await show({ panel: 'split' }, info({ step: 0.01 }));
    await screen.findByText('0.27 g left of 4.02 g');
    await pick(user, 'Bergamot', undefined, 'Add a material, Variant A');
    expect(screen.getByLabelText('What should be different?, Variant A')).toHaveValue('+Bergamot');
    expect(go(/^(Make|Use it and)/)).toBeDisabled();
    await user.keyboard('0.05');
    expect(screen.getByText(/^Hard to weigh/)).toBeInTheDocument();
  });

  test('more than you have in stock is allowed, and the button says so', async () => {
    const { user } = await show({ panel: 'split' });
    await screen.findByText('0.27 g left of 4.02 g');
    await pick(user, 'Bergamot', '9', 'Add a material, Variant A');
    await user.click(await screen.findByRole('button', { name: 'Make anyway' }));
    await waitFor(() => expect(acts.splitBatch).toHaveBeenCalledWith('b1', expect.objectContaining({ override: true })));
  });

  test('the last bit becomes one batch; the alcohol in it stays', async () => {
    const { user } = await show({ panel: 'split', last: true }, withAlcohol({ left: 0.5 }));
    expect(await screen.findByText('0 g left of 0.5 g')).toBeInTheDocument();
    expect(screen.queryByText('How many?')).toBeNull();
    expect(screen.queryByText('Add alcohol?')).toBeNull();
    await user.click(go(/^(Make|Use it and)/));
    await waitFor(() => expect(acts.splitBatch.mock.calls[0][1].variants).toEqual([{ g: 0.5, label: 'Unchanged', add: [], alcohol: null }]));
  });

  test('a stock shortage counts over all variants, a forbidden material blocks, a specification can be confirmed', async () => {
    const eff = (o: Any) => ({ basis: 'ifra51', limits: {}, ...o }) as Any;
    acts.loadMixMaterials.mockResolvedValue(loaded([mat('iso', 'Iso E', { eff: eff({ basis: 'specification', specification: true }) }), ALC]));
    const { user } = await show({ panel: 'split' }, info({ purpose: 'sale' }));
    await user.click(within(await screen.findByRole('group', { name: 'Add alcohol?' })).getByRole('button', { name: 'Yes' }));
    expect(go(/^(Make|Use it and)/)).toBeDisabled();
    const confirm = await screen.findAllByRole('button', { name: 'Confirmed with supplier' });
    await user.click(confirm[0]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirmed with supplier' })).toBeNull());
  });

  test('what went wrong is said in words', async () => {
    acts.loadMixMaterials.mockRejectedValueOnce(new Error('x'));
    const { user } = await show({ panel: 'split' });
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText('0.27 g left of 4.02 g');
    const errors = new Set<string>();
    for (const reason of ['locked', 'open', 'short', 'changed', 'carrier', 'preflight', 'invalid']) {
      acts.splitBatch.mockResolvedValueOnce({ ok: false, reason });
      await user.click(go(/^(Make|Use it and)/));
      await waitFor(() => expect(go(/^(Make|Use it and)/)).toBeEnabled());
      errors.add(screen.getByRole('alert').textContent!);
    }
    expect(errors.size).toBe(7);
    acts.splitBatch.mockRejectedValueOnce(new Error('x'));
    await user.click(go(/^(Make|Use it and)/));
    await waitFor(() => expect(go(/^(Make|Use it and)/)).toBeEnabled());
    settle.mockResolvedValueOnce(false);
    await user.click(go(/^(Make|Use it and)/));
    await waitFor(() => expect(settle).toHaveBeenCalledTimes(9));
    expect(acts.splitBatch).toHaveBeenCalledTimes(8);
  });

  test('Lumen can propose the variants', async () => {
    render(<MixPanels info={info()} nl L={dict.nl} />);
    const variants = [{ g: 1, label: 'Frisser', add: [{ materialId: 'berg', g: 0.1 }] }, { g: 1, label: '', add: [] }];
    expect(offers.take.split_batch({ batchId: 'other', variants })).toBe(false);
    act(() => void offers.take.split_batch({ batchId: 'b1', variants }));
    expect(await screen.findByLabelText('Wat moet er anders?, Variant A')).toHaveValue('Frisser');
    expect(screen.getByLabelText('Wat moet er anders?, Variant B')).toHaveValue('');
  });
});

test('the variants that came out of a batch', () => {
  const row = { id: 'v1', number: 'FIG-02', mod: 'A', change: '', status: 'Planned', grams: '1.25 g' };
  render(<VariantList rows={[row, { ...row, id: 'v2', number: 'FIG-03', mod: 'B', change: 'Fresher' }]} left="0.27 g" k={kText(false)} />);
  expect(screen.getByRole('link', { name: /Fresher/ })).toHaveAttribute('href', '/app/batches/v2');
  expect(screen.getByRole('link', { name: /^A/ })).toHaveTextContent('FIG-02');
  expect(screen.getByText('0.27 g left in the glass')).toBeInTheDocument();
});
