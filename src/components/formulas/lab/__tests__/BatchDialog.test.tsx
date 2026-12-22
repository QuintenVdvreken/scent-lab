// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import { DEFAULT_CONCENTRATIONS } from '@/lib/prefs';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { plural } from '@/lib/utils/i18n/plural';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ createBatch: vi.fn(async (..._a: unknown[]): Promise<{ ok: true; id: string } | { ok: false; reason: string; detail?: string }> => ({ ok: true, id: 'b1' })) }));
vi.mock('@/app/actions/batches', () => acts);

import BatchDialog, { type BatchLine } from '@/components/formulas/lab/BatchDialog';
import { nav } from '@/test/nav';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
const eff = (over: Partial<EffectiveIfra> = {}): EffectiveIfra => ({
  basis: 'ifra51',
  limits: { '4': 50 },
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
const okLine = (id: string, name: string, grams: number, over: Partial<BatchLine> = {}): BatchLine => ({ id, name, grams, pricePerG: 0.5, stock: 100, eff: eff(), composition: [], ...over });
const solvents = [
  { id: 'eth', name: 'Ethanol', pricePerG: 0.01, stock: null, inci: 'ALCOHOL' },
  { id: 'jo', name: 'Jojoba oil', pricePerG: null, stock: 1, inci: 'JOJOBA' },
  { id: 'dpg', name: 'DPG', pricePerG: 0.02, stock: 500, inci: null },
];

type Props = Partial<React.ComponentProps<typeof BatchDialog>>;
const base = (over: Props = {}): React.ComponentProps<typeof BatchDialog> => ({
  open: true,
  onClose: vi.fn(),
  versionId: 'v1',
  formulaName: 'Rain',
  versionNumber: 2,
  initial: { kind: 'spray', pct: 18, carrierId: 'eth' },
  solvents,
  presets: DEFAULT_CONCENTRATIONS,
  lines: [okLine('a', 'Bergamot', 2), okLine('b', 'Rose', 1)],
  maxPct: null,
  category: '4',
  defaultBottleMl: 30,
  density: 0.8,
  beforeCreate: vi.fn(async () => true),
  onAddAlcohol: vi.fn(async () => null),
  money: (v: number) => `€${v.toFixed(2)}`,
  nl: false,
  L,
  ...over,
});
const ui = (over: Props = {}) => {
  const props = base(over);
  const view = render(<BatchDialog {...props} />);
  return { ...view, props, rerender: (more: Props) => view.rerender(<BatchDialog {...props} {...more} />) };
};
const make = () => screen.getByRole('button', { name: /^(Make batch and weigh|Make anyway|One moment…)$/ });
const pick = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const weigh = (name: string) => within(document.getElementById('bd-lines')!).getByText(name).nextSibling;
const sent = (n = 0) => acts.createBatch.mock.calls[n];
const fillIn = async (label: string, value: string) => {
  await userEvent.clear(screen.getByLabelText(label));
  if (value) await userEvent.type(screen.getByLabelText(label), value);
};

beforeEach(() => {
  nav.reset();
  acts.createBatch.mockClear();
});

describe('BatchDialog: as written', () => {
  test('opens on the grams of the formula without alcohol, also when the version has a strength; two clicks', async () => {
    const { props } = ui();
    expect(screen.getByRole('dialog', { name: 'Make a batch' })).toBeInTheDocument();
    expect(screen.getByText('Rain v2')).toBeInTheDocument();
    expect(screen.getByText('3.00 g of oil, exactly the grams in your formula.')).toBeInTheDocument();
    expect(weigh('Bergamot')).toHaveTextContent('2.00 g');
    expect(weigh('Rose')).toHaveTextContent('1.00 g');
    expect(weigh('Total')).toHaveTextContent('3.00 g');
    expect(screen.getByText('about €1.50 in materials')).toBeInTheDocument();
    expect(screen.getByText(L.bPfClear)).toBeInTheDocument();
    await userEvent.click(make());
    expect(props.beforeCreate).toHaveBeenCalled();
    expect(sent()).toEqual(['v1', 3, undefined, { kind: 'trial' }, { purpose: 'me', override: false, specConfirmed: [] }]);
    expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1#weigh');
  });

  test('alcohol keeps the oil grams and adds the rest', async () => {
    ui({ lines: [okLine('a', 'Bergamot', 3), okLine('b', 'Rose', 1)] });
    await pick('Yes');
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
    await pick('Other…');
    await fillIn('Own percentage', '20');
    expect(weigh('Bergamot')).toHaveTextContent('3.00 g');
    expect(weigh('Ethanol')).toHaveTextContent('16.00 g');
    expect(weigh('Total')).toHaveTextContent('20.00 g');
    expect(screen.getByText(/Fills about 25 ml · about €2\.16 in materials/)).toBeInTheDocument();
    await userEvent.click(make());
    expect(sent()[1]).toBe(20);
    expect(sent()[2]).toBeUndefined();
    expect(sent()[3]).toEqual({ kind: 'spray', pct: 20, carrierId: 'eth' });
  });

  test('the amount sent gives the server factor 1, whatever the grams and strength', async () => {
    for (const pct of [7, 15, 18.5]) {
      const grams = [0.333, 1.005, ...Array.from({ length: 10 }, (_, i) => 0.017 * (i + 1))];
      const total = grams.reduce((a, b) => a + b, 0);
      const view = ui({ lines: grams.map((g, i) => okLine(`m${i}`, `M${i}`, g)), lastBatch: { kind: 'spray', pct, carrierId: 'eth' } });
      expect(weigh('M1')).toHaveTextContent('1.005 g');
      await userEvent.click(make());
      const factor = ((sent(acts.createBatch.mock.calls.length - 1)[1] as number) * pct) / 100 / total;
      for (const g of grams) expect(Math.round(g * factor * 1000) / 1000).toBe(Math.round(g * 1000) / 1000);
      view.unmount();
    }
  });

  test('starts like your last batch when that had alcohol, and again each time it opens', async () => {
    const { rerender } = ui({ open: false, lastBatch: { kind: 'home', pct: 15, carrierId: 'dpg' } });
    rerender({ open: true });
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '15%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Mixed with')).toHaveValue('dpg');
    /* Not a perfume: that choice is open right away. */
    expect(screen.getByRole('button', { name: 'Home' })).toBeVisible();
    expect(screen.getByRole('button', { name: /^More/ })).toHaveTextContent('For me · Home');
    await userEvent.selectOptions(screen.getByLabelText('Mixed with'), 'eth');
    expect(weigh('Ethanol')).toBeInTheDocument();
    expect(screen.getByText(/1 without a price|in materials/)).toBeInTheDocument();
  });
});

describe('BatchDialog: other amounts', () => {
  test('grams of oil, with quick choices', async () => {
    ui({ readOnly: true, beforeCreate: vi.fn() });
    await pick('Other amount');
    expect(screen.getByLabelText('Grams of oil')).toHaveValue('3');
    await pick('×2');
    expect(weigh('Bergamot')).toHaveTextContent('4.00 g');
    await pick('×½');
    expect(weigh('Total')).toHaveTextContent('1.50 g');
    await fillIn('Grams of oil', '');
    expect(screen.getByText('Fill in how much you make.')).toBeInTheDocument();
    expect(make()).toBeDisabled();
    expect(make()).toHaveAccessibleDescription('Fill in how much you make.');
    await userEvent.type(screen.getByLabelText('Grams of oil'), '0');
    expect(make()).toBeDisabled();
    await pick('10 g');
    await pick('Yes');
    await userEvent.click(make());
    expect(sent()[1]).toBeCloseTo(10 / 0.18, 9);
  });

  test('by bottle needs alcohol; without it you are back at the grams as written', async () => {
    ui();
    await pick('By bottle');
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
    await fillIn('Bottles', '2');
    expect(weigh('Total')).toHaveTextContent('48.00 g');
    await userEvent.click(make());
    expect(sent()[1]).toBeCloseTo(48, 6);
    expect(sent()[2]).toEqual({ bottles: 2, bottle_ml: 30 });
    for (const [label, value] of [['Bottles', '1.5'], ['Bottles', '0'], ['Bottles', '1'], ['ml each', '0']]) {
      await fillIn(label, value);
      if (value !== '1') expect(screen.getByText('Fill in how much you make.')).toBeInTheDocument();
    }
    await pick('Not yet');
    expect(screen.getByRole('button', { name: 'As written' })).toHaveAttribute('aria-pressed', 'true');
    expect(weigh('Total')).toHaveTextContent('3.00 g');
  });

  test('a small bottle shows tenths of a millilitre', async () => {
    ui({ lines: [okLine('a', 'Bergamot', 0.5)] });
    await pick('Yes');
    expect(screen.getByText(/Fills about 3\.5 ml/)).toBeInTheDocument();
  });
});

describe('BatchDialog: strength, kind and carrier', () => {
  test('own percentage: only valid values count', async () => {
    ui({ initial: { kind: 'spray', pct: 17, carrierId: 'eth' } });
    await pick('Yes');
    /* A strength that is not on a button shows in the field. */
    expect(screen.getByLabelText('Own percentage')).toHaveValue('17');
    await fillIn('Own percentage', '70');
    expect(screen.getByText('Use a number from 0.5 to 60.')).toBeInTheDocument();
    await fillIn('Own percentage', '12,5');
    expect(weigh('Total')).toHaveTextContent('24.00 g');
    await pick(/EDT/);
    expect(screen.queryByLabelText('Own percentage')).toBeNull();
  });

  test('switching the kind picks a fitting carrier and strength', async () => {
    ui();
    await pick('Yes');
    await pick(/^More/);
    await pick('Oil');
    expect(weigh('Jojoba oil')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '20%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/without a price/)).toBeInTheDocument();
    await pick('Perfume');
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
    await pick(/^More/);
    expect(document.getElementById('bd-more')).not.toBeVisible();
  });

  test('above the IFRA cap: still possible, marked, with a way back', async () => {
    ui({ maxPct: 15 });
    await pick('Yes');
    expect(screen.getByRole('alert')).toHaveTextContent('Above the IFRA limit for this formula, 15%.');
    expect(within(screen.getByRole('button', { name: /EDP/ })).getByRole('img', { name: 'above the IFRA limit' })).toBeInTheDocument();
    await pick('Set to 15%');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('without a carrier: add alcohol here, or read what to add', async () => {
    const onAddAlcohol = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('new');
    const { rerender } = ui({ solvents: [], onAddAlcohol });
    await pick('Yes');
    expect(make()).toBeDisabled();
    expect(screen.getByText('Choose what you mix it with.')).toBeInTheDocument();
    await pick('Add perfumer’s alcohol');
    await pick('Add perfumer’s alcohol');
    rerender({ onAddAlcohol, solvents: [{ id: 'new', name: 'Fresh alcohol', pricePerG: null, stock: null }] });
    expect(weigh('Fresh alcohol')).toBeInTheDocument();
    rerender({ solvents: [] });
    await pick(/^More/);
    await pick('Oil');
    expect(screen.getByText(/Add an oil to your materials/)).toBeInTheDocument();
    await pick('Home');
    expect(screen.getByText('Add a solvent to your materials.')).toBeInTheDocument();
  });
});

describe('BatchDialog: checks', () => {
  const risky: BatchLine[] = [
    okLine('a', 'Bergamot', 2, { stock: 0.1 }),
    okLine('c', 'Clove', 1, { eff: eff({ limits: { '4': 0.5 } }) }),
    okLine('s', 'Specy', 1, { eff: eff({ specification: true }) }),
    okLine('u', 'Unknown', 1, { eff: null, composition: null, pricePerG: null }),
    okLine('n', 'NoComp', 1, { composition: undefined, dilutionPct: undefined, isSolvent: undefined, eff: undefined }),
    okLine('z', 'Zero', 0),
  ];

  test('all at once with links; one click makes anyway', async () => {
    ui({ lines: risky, zeroLines: 1, solvents: [{ id: 'eth', name: 'Ethanol', pricePerG: 0.01, stock: 1, inci: '' }] });
    await pick('Yes');
    expect(screen.getByText(plural(L, 'bPfZero', 1))).toBeInTheDocument();
    expect(screen.queryByText('Zero')).toBeNull();
    expect(screen.getAllByRole('link', { name: L.bPfFixStock })[0]).toHaveAttribute('href', '/app/materials/edit/a#m-stock');
    expect(screen.getByRole('link', { name: L.bPfFixAllergens })).toHaveAttribute('href', '/app/materials/edit/u#m-allergens');
    expect(screen.getByRole('link', { name: L.bPfFixInci })).toHaveAttribute('href', '/app/materials/edit/eth#m-inci');
    expect(screen.getAllByRole('link', { name: L.bPfFixCheck })[0]).toHaveAttribute('href', '/app/materials/edit/u#m-ifra');
    expect(screen.getByRole('link', { name: L.bPfFixIfra })).toHaveAttribute('href', '/app/materials/edit/c#m-ifra');
    await pick(L.bPfSpecConfirm);
    expect(screen.queryByRole('button', { name: L.bPfSpecConfirm })).toBeNull();
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    await pick(/open checks: /);
    expect(scroll).toHaveBeenCalled();
    expect(make()).toHaveTextContent('Make anyway');
    await userEvent.click(make());
    expect(sent()[4]).toEqual({ purpose: 'me', override: true, specConfirmed: ['s'] });
  });

  test('to sell: blockers stop it and say why', async () => {
    ui({ lines: risky });
    await pick('Yes');
    await pick(/^More/);
    await pick(L.bPurposeSale);
    expect(screen.getByText(L.bPurposeSaleHelp)).toBeInTheDocument();
    expect(make()).toBeDisabled();
    expect(make()).toHaveAccessibleDescription(/Fix \d+ blocking/);
    await pick(L.bPurposeGift);
    expect(screen.queryByText(L.bPurposeSaleHelp)).toBeNull();
    expect(make()).toBeEnabled();
    expect(screen.getByRole('button', { name: /^More/ })).toHaveTextContent('Gift · Perfume');
  });

  test('server errors are explained and keep what you filled in', async () => {
    const beforeCreate = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    for (const r of [{ reason: 'carrier' }, { reason: 'preflight' }, { reason: 'empty' }, { reason: 'db', detail: 'timeout' }, { reason: 'schema' }]) acts.createBatch.mockResolvedValueOnce({ ok: false, ...r });
    ui({ beforeCreate });
    await userEvent.click(make());
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t save your formula. Try again.');
    for (const text of ['That alcohol or oil isn’t in your materials. Pick another one.', L.bPfRefused, L.bEmptyHelp, 'Couldn’t make the batch (timeout). Try again.', 'Couldn’t make the batch. Try again.']) {
      await userEvent.click(make());
      expect(screen.getByRole('alert')).toHaveTextContent(text);
    }
  });
});

test('an empty formula cannot be made; cancel closes', async () => {
  const { props } = ui({ lines: [okLine('z', 'Zero', 0)], zeroLines: 1 });
  expect(screen.getByText(L.bEmptyHelp)).toBeInTheDocument();
  expect(make()).toBeDisabled();
  await pick(L.cancel);
  expect(props.onClose).toHaveBeenCalled();
});

test('on a phone the lines fold; busy while making; Dutch', async () => {
  let finish!: () => void;
  acts.createBatch.mockImplementationOnce(() => new Promise((r) => (finish = () => r({ ok: true, id: 'b9' }))));
  ui({ nl: true, L: N });
  const fold = screen.getByRole('button', { name: /^Je weegt/ });
  expect(fold).toHaveTextContent('2 regels · 3,00 g');
  await userEvent.click(fold);
  expect(fold).toHaveAttribute('aria-expanded', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Maak batch en weeg' }));
  expect(screen.getByRole('button', { name: 'Even geduld…' })).toHaveAttribute('aria-busy', 'true');
  finish();
  await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b9#weigh'));
});
