// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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
  fmt: (v: number, d = 2) => v.toFixed(d),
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
const make = () => screen.getByRole('button', { name: new RegExp(`^(${L.bMake}|${L.bMakeAnyway}|One moment…)$`) });
/* Wat je maakt is een segmentkeuze (knoppen met aria-pressed) in de groep "What are you making?". */
const kind = (name: string) => within(screen.getByRole('group', { name: /^(What are you making\?|Wat maak je\?)$/ })).getByRole('button', { name });

beforeEach(() => nav.reset());

describe('BatchDialog: perfume', () => {
  test('a clean spray batch: what you weigh, cost and stock; makes and opens weighing', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    expect(screen.getByRole('dialog', { name: 'Make a batch' })).toBeInTheDocument();
    expect(screen.getByText('Rain, version 2')).toBeInTheDocument();
    expect(kind('Perfume')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('In perfumer’s alcohol, for a spray')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: 'Custom strength in percent' })).toHaveAttribute('placeholder', 'custom');
    /* Eén drager: geen keuzelijst, hij staat gewoon in "Je weegt". */
    expect(screen.queryByText(/Topped up with/)).toBeNull();
    expect(screen.getByText('Your formula (2 materials)').nextSibling).toHaveTextContent('4.32 g');
    expect(screen.getByText('Ethanol', { selector: 'dt' }).nextSibling).toHaveTextContent('19.68 g');
    expect(screen.getByText('24.0 g, ±30 ml')).toBeInTheDocument();
    expect(screen.getByText('Cost')).toBeInTheDocument();
    expect(screen.queryByText(/Not enough stock/)).toBeNull();
    expect(screen.getByText(L.bPfClear)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 × 30 ml' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(make());
    expect(props.beforeCreate).toHaveBeenCalled();
    expect(acts.createBatch).toHaveBeenCalledWith('v1', expect.closeTo(24, 5), { bottles: 1, bottle_ml: 30 }, { kind: 'spray', pct: 18, carrierId: 'eth' }, { purpose: 'me', override: false, specConfirmed: [] });
    expect(nav.router.push).toHaveBeenCalledWith('/app/batches/b1#weigh');
  });

  test('strength chips, custom strength and bottle sizes', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: /Extrait/ }));
    expect(screen.getByText('Your formula (2 materials)').nextSibling).toHaveTextContent('6.00 g');
    const custom = screen.getByRole('textbox', { name: 'Custom strength in percent' });
    await user.type(custom, 'abc{Enter}');
    await user.clear(custom);
    await user.type(custom, '70{Enter}');
    await user.clear(custom);
    await user.type(custom, '12,5');
    await user.tab();
    expect(custom).toHaveValue('');
    expect(custom).toHaveAttribute('placeholder', '12.5');
    expect(screen.getByText('Your formula (2 materials)').nextSibling).toHaveTextContent('3.00 g');
    await user.click(screen.getByRole('button', { name: '2 × 50 ml' }));
    expect(screen.getByRole('textbox', { name: 'Number of bottles' })).toHaveValue('2');
    expect(screen.getByText('80.0 g, ±100 ml')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Number of bottles' }));
    await user.type(screen.getByRole('textbox', { name: 'Number of bottles' }), '1.5');
    expect(screen.getByText('Fill in above how much you make.')).toBeInTheDocument();
    await user.click(make());
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in how much you make.');
    await user.clear(screen.getByRole('textbox', { name: 'Number of bottles' }));
    await user.type(screen.getByRole('textbox', { name: 'Number of bottles' }), '1');
    await user.clear(screen.getByRole('textbox', { name: 'Millilitres per bottle' }));
    await user.type(screen.getByRole('textbox', { name: 'Millilitres per bottle' }), '0');
    expect(screen.getByText('Fill in above how much you make.')).toBeInTheDocument();
  });

  test('grams mode makes without a bottle pack; carrier list for home products', async () => {
    const user = userEvent.setup();
    const { props } = ui({ initial: { kind: 'home', pct: 20, carrierId: 'nope' }, readOnly: true });
    expect(screen.getByRole('combobox', { name: 'Carrier' })).toHaveValue('eth');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Carrier' }), 'dpg');
    await user.click(screen.getByRole('button', { name: 'Grams' }));
    await user.click(screen.getByRole('button', { name: '50 g' }));
    expect(screen.getByRole('button', { name: '50 g' })).toHaveAttribute('aria-pressed', 'true');
    /* DPG has no INCI: the first click shows the open check, the second makes anyway. */
    await user.click(make());
    await user.click(make());
    expect(props.beforeCreate).not.toHaveBeenCalled();
    const [, total, pack, choice] = acts.createBatch.mock.calls[0];
    expect(total).toBe(50);
    expect(pack).toBeUndefined();
    expect(choice).toEqual({ kind: 'home', pct: 20, carrierId: 'dpg' });
    await user.clear(screen.getByRole('textbox', { name: 'Grams in total' }));
    expect(screen.getByText('Fill in above how much you make.')).toBeInTheDocument();
  });
});

describe('BatchDialog: kinds and carriers', () => {
  test('switching kinds picks a carrier and a sensible strength; trial weighs only the formula', async () => {
    const user = userEvent.setup();
    ui({ presets: [{ label: 'Cologne', pct: 5 }] });
    await user.click(kind('Oil'));
    expect(screen.getByText('Jojoba oil', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '20%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Not enough stock: Jojoba oil/)).toBeInTheDocument();
    await user.click(kind('Oil'));
    await user.click(kind('Perfume'));
    expect(screen.getByRole('button', { name: /Cologne/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Custom strength in percent' })).toHaveAttribute('placeholder', '18.0');
    await user.click(kind('Home'));
    await user.click(kind('Perfume'));
    await user.click(kind('Trial'));
    expect(screen.queryByText('How strong?')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Grams of formula' })).toHaveValue('3');
    expect(screen.getByText('Your formula (2 materials)').nextSibling).toHaveTextContent('3.00 g');
    await user.click(screen.getByRole('button', { name: '5 g' }));
    expect(screen.getByRole('button', { name: '5 g' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(make());
    expect(acts.createBatch.mock.calls[0][3]).toEqual({ kind: 'trial' });
    expect(acts.createBatch.mock.calls[0][2]).toBeUndefined();
    await user.clear(screen.getByRole('textbox', { name: 'Grams of formula' }));
    expect(screen.getByText('Fill in above how much you make.')).toBeInTheDocument();
  });

  test('IFRA cap: blocked chips, warning with fix, capped defaults when switching', async () => {
    const user = userEvent.setup();
    ui({ maxPct: 15, initial: { kind: 'spray', pct: 18, carrierId: 'eth' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Over IFRA cat. 4: your formula may go up to 15.0%.');
    /* De gekozen sterkte boven de limiet blijft gekozen en klikbaar (rood), de andere te sterke is uitgeschakeld. */
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /EDP/ })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /EDP/ }).className).toContain('text-danger');
    expect(screen.getByRole('button', { name: /Extrait/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Extrait/ })).toHaveAttribute('title', 'Over IFRA cat. 4');
    await user.click(screen.getByRole('button', { name: 'Set to 15.0%' }));
    /* Binnen de limiet zegt de app niets meer. */
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(kind('Home'));
    expect(screen.getByRole('button', { name: '15%' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '20%' })).toBeDisabled();
    await user.click(kind('Perfume'));
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('switching to perfume from another kind uses the EDP preset, or 18% without one', async () => {
    const user = userEvent.setup();
    const view = ui({ initial: { kind: 'oil', pct: 30, carrierId: 'jo' } });
    await user.click(kind('Perfume'));
    expect(screen.getByRole('button', { name: /EDP/ })).toHaveAttribute('aria-pressed', 'true');
    view.unmount();
    ui({ initial: { kind: 'oil', pct: 30, carrierId: 'jo' }, presets: [{ label: 'Light', pct: 8 }], maxPct: 12 });
    await user.click(kind('Perfume'));
    expect(screen.getByRole('textbox', { name: 'Custom strength in percent' })).toHaveAttribute('placeholder', '12.0');
  });

  test('no carriers: add alcohol for sprays, hints for oil and home; making asks for a carrier', async () => {
    const user = userEvent.setup();
    const onAddAlcohol = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('new');
    const { rerender, props } = ui({ solvents: [], initial: { kind: 'spray', pct: 18, carrierId: null }, onAddAlcohol });
    expect(screen.getByText('You have no perfumer’s alcohol in your materials yet.')).toBeInTheDocument();
    expect(screen.getByText('Carrier')).toBeInTheDocument();
    await user.click(make());
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a carrier first.');
    await user.click(screen.getByRole('button', { name: 'Add perfumer’s alcohol' }));
    expect(onAddAlcohol).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Add perfumer’s alcohol' }));
    rerender({ solvents: [{ id: 'new', name: 'Fresh alcohol', pricePerG: null, stock: null }], onAddAlcohol });
    expect(screen.getByText('Fresh alcohol', { selector: 'dt' })).toBeInTheDocument();
    rerender({ solvents: [], onAddAlcohol });
    await user.click(kind('Oil'));
    expect(screen.getByText(/Add an oil to your materials/)).toBeInTheDocument();
    await user.click(kind('Home'));
    expect(screen.getByText('Add a solvent to your materials.')).toBeInTheDocument();
    expect(props.beforeCreate).not.toHaveBeenCalled();
  });
});

describe('BatchDialog: checks before weighing', () => {
  const risky: BatchLine[] = [
    okLine('a', 'Bergamot', 2, { stock: 0.1 }),
    okLine('c', 'Clove', 1, { eff: eff({ limits: { '4': 0.5 } }) }),
    okLine('s', 'Specy', 1, { eff: eff({ specification: true }) }),
    okLine('u', 'Unknown', 1, { eff: null, composition: null, pricePerG: null }),
    okLine('n', 'NoComp', 1, { composition: undefined }),
    okLine('z', 'Zero', 0),
  ];

  test('warnings first expand, then "make anyway" overrides; fix links and spec confirmation', async () => {
    const user = userEvent.setup();
    ui({ lines: risky, zeroLines: 1, solvents: [{ id: 'eth', name: 'Ethanol', pricePerG: 0.01, stock: 1, inci: '' }] });
    expect(screen.getByText(/Not enough stock: Bergamot/)).toBeInTheDocument();
    expect(screen.getByText(/Ethanol \(\d+\.\d g needed\)/)).toBeInTheDocument();
    /* Regels met 0 g tellen niet mee. */
    expect(screen.getByText('Your formula (5 materials)')).toBeInTheDocument();
    expect(screen.getByText('Cost (1 without price)')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: L.bShow });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    /* Dicht: één regel, ook de info-meldingen zitten achter Toon. */
    expect(screen.queryByText(plural(L, 'bPfZero', 1))).toBeNull();
    await user.click(make());
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(plural(L, 'bPfZero', 1))).toBeInTheDocument();
    expect(make()).toHaveTextContent(L.bMakeAnyway);
    const list = within(document.getElementById('pf-list')!);
    expect(list.getAllByRole('link', { name: L.bPfFixStock })[0]).toHaveAttribute('href', '/app/materials/edit/a#m-stock');
    expect(list.getByRole('link', { name: L.bPfFixAllergens })).toHaveAttribute('href', '/app/materials/edit/u#m-allergens');
    expect(list.getByRole('link', { name: L.bPfFixInci })).toHaveAttribute('href', '/app/materials/edit/eth#m-inci');
    expect(list.getByRole('link', { name: L.bPfFixCheck })).toHaveAttribute('href', '/app/materials/edit/u#m-ifra');
    expect(list.getByRole('link', { name: L.bPfFixIfra })).toHaveAttribute('href', '/app/materials/edit/c#m-ifra');
    const spec = list.getByRole('checkbox', { name: L.bPfSpecConfirm });
    await user.click(spec);
    /* Confirmed: the check is resolved and leaves the list. */
    expect(list.queryByRole('checkbox')).toBeNull();
    await user.click(make());
    expect(acts.createBatch.mock.calls[0][4]).toEqual({ purpose: 'me', override: true, specConfirmed: ['s'] });
    await user.click(screen.getByRole('button', { name: L.bHide }));
    expect(screen.getByRole('button', { name: L.bShow })).toBeInTheDocument();
    expect(document.getElementById('pf-details')).toBeNull();
  });

  test('selling blocks the button until fixed; gift; purpose help', async () => {
    const user = userEvent.setup();
    ui({ lines: risky });
    /* "Voor wie" staat bij de details. */
    expect(screen.queryByRole('button', { name: L.bPurposeSale })).toBeNull();
    await user.click(screen.getByRole('button', { name: L.bShow }));
    await user.click(screen.getByRole('button', { name: L.bPurposeSale }));
    expect(screen.getByText(L.bPurposeSaleHelp)).toBeInTheDocument();
    const why = document.getElementById('batch-why')!;
    expect(why).toHaveAttribute('role', 'status');
    const button = document.querySelector('button[aria-describedby="batch-why"]')!;
    expect(button).toBeDisabled();
    expect(button.textContent).toBe(why.textContent);
    expect(document.getElementById('pf-list')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.bPurposeGift }));
    expect(screen.queryByText(L.bPurposeSaleHelp)).toBeNull();
  });

  test('a trial still flags prohibited and unverified materials', async () => {
    const user = userEvent.setup();
    ui({ lines: [okLine('p', 'Banned', 1, { eff: eff({ prohibited: true }) }), okLine('q', 'Unchecked', 1, { eff: null }), okLine('w', 'Water', 1, { eff: null, isSolvent: true, dilutionPct: 50 })] });
    await user.click(kind('Trial'));
    await user.click(screen.getByRole('button', { name: L.bShow }));
    expect(screen.getByText(L.bPfTrial)).toBeInTheDocument();
    expect(screen.getByText(L.bPfProhibited.replace('{name}', 'Banned'))).toBeInTheDocument();
    expect(screen.getByText(L.bPfUnverified.replace('{name}', 'Unchecked'))).toBeInTheDocument();
    expect(screen.queryByText(L.bPfUnverified.replace('{name}', 'Water'))).toBeNull();
  });

  test('a clean batch for a gift or for sale says so next to "all checks passed"', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: L.bShow }));
    await user.click(screen.getByRole('button', { name: L.bPurposeGift }));
    expect(screen.getByText(new RegExp(`${L.bPfClear} · ${L.bPurposeGift}`))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: L.bPurposeSale }));
    expect(screen.getByText(new RegExp(`· ${L.bPurposeSale}`))).toBeInTheDocument();
  });

  test('server errors are explained', async () => {
    const user = userEvent.setup();
    const beforeCreate = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    acts.createBatch
      .mockResolvedValueOnce({ ok: false, reason: 'carrier' })
      .mockResolvedValueOnce({ ok: false, reason: 'preflight' })
      .mockResolvedValueOnce({ ok: false, reason: 'empty' })
      .mockResolvedValueOnce({ ok: false, reason: 'db', detail: 'timeout' })
      .mockResolvedValueOnce({ ok: false, reason: 'schema' });
    ui({ beforeCreate });
    await user.click(make());
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t save your formula. Try again.');
    const expectations = ['That carrier isn’t in your materials. Pick another one.', L.bPfRefused, 'This version has no materials yet.', 'Couldn’t make the batch (timeout). Try again.', 'Couldn’t make the batch. Try again.'];
    for (const text of expectations) {
      await user.click(make());
      expect(screen.getByRole('alert')).toHaveTextContent(text);
    }
  });
});

describe('BatchDialog: first batch, empty formula, Dutch', () => {
  test('first batch starts at 10 g; an empty formula cannot be made', async () => {
    const user = userEvent.setup();
    const { rerender, props } = ui({ firstBatch: true, open: false });
    rerender({ open: true });
    expect(screen.getByRole('textbox', { name: 'Grams in total' })).toHaveValue('10');
    expect(screen.getByText(L.bFirstBatch)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onClose).toHaveBeenCalled();
    rerender({ lines: [okLine('z', 'Zero', 0)], zeroLines: 1 });
    expect(screen.getByText(L.bEmptyHelp)).toBeInTheDocument();
    expect(document.querySelector('button[aria-describedby="batch-why"]')).toBeDisabled();
  });

  test('a heavy formula defaults the trial to 5 g; one material', async () => {
    const user = userEvent.setup();
    ui({ lines: [okLine('a', 'Bergamot', 80)] });
    await user.click(kind('Trial'));
    expect(screen.getByRole('textbox', { name: 'Grams of formula' })).toHaveValue('5');
    expect(screen.getByText('Your formula (1 material)')).toBeInTheDocument();
  });

  test('busy state while making', async () => {
    const user = userEvent.setup();
    let finish!: () => void;
    acts.createBatch.mockImplementationOnce(() => new Promise((r) => (finish = () => r({ ok: true, id: 'b9' }))));
    ui();
    await user.click(make());
    expect(screen.getByRole('button', { name: 'One moment…' })).toHaveAttribute('aria-busy', 'true');
    finish();
  });

  test('Dutch labels and messages', async () => {
    const user = userEvent.setup();
    acts.createBatch
      .mockResolvedValueOnce({ ok: false, reason: 'carrier' })
      .mockResolvedValueOnce({ ok: false, reason: 'empty' })
      .mockResolvedValueOnce({ ok: false, reason: 'db', detail: 'x' })
      .mockResolvedValueOnce({ ok: false, reason: 'db' });
    const beforeCreate = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { rerender } = ui({ nl: true, L: N, beforeCreate, maxPct: 15, lines: [okLine('a', 'Bergamot', 2, { stock: 0.1 }), okLine('b', 'Rose', 1, { pricePerG: null })], firstBatch: true });
    expect(screen.getByRole('dialog', { name: 'Batch maken' })).toBeInTheDocument();
    expect(screen.getByText('Rain, versie 2')).toBeInTheDocument();
    expect(screen.getByText('Wat maak je?')).toBeInTheDocument();
    expect(screen.getByText('Hoe sterk?')).toBeInTheDocument();
    expect(screen.getByText('Hoeveel?')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Boven IFRA cat. 4: je formule mag tot 15.0%.');
    expect(screen.getByRole('button', { name: /Extrait/ })).toHaveAttribute('title', 'Boven IFRA cat. 4');
    await user.click(screen.getByRole('button', { name: 'Zet op 15.0%' }));
    expect(screen.queryByText(/Binnen IFRA/)).toBeNull();
    expect(screen.getByText('Ethanol', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByText('Je weegt')).toBeInTheDocument();
    expect(screen.getByText('Je formule (2 grondstoffen)')).toBeInTheDocument();
    expect(screen.getByText('Samen')).toBeInTheDocument();
    expect(screen.getByText('Kosten (1 zonder prijs)')).toBeInTheDocument();
    expect(screen.getByText(/Te weinig voorraad: Bergamot \(\d\.\d\d g nodig, 0\.10 g over\)/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Gram in totaal' })).toHaveValue('10');
    expect(screen.getByText('g in totaal')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Flesjes' }));
    expect(screen.getByRole('textbox', { name: 'Aantal flesjes' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Milliliter per flesje' })).toBeInTheDocument();
    expect(screen.getByText('flesjes van')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Eigen sterkte in procent' })).toHaveAttribute('placeholder', '15.0');
    await user.click(screen.getByRole('button', { name: /^EDT/ }));
    expect(screen.getByRole('textbox', { name: 'Eigen sterkte in procent' })).toHaveAttribute('placeholder', 'eigen');
    await user.clear(screen.getByRole('textbox', { name: 'Aantal flesjes' }));
    expect(screen.getByText('Vul hierboven in hoeveel je maakt.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: N.bMake }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vul in hoeveel je maakt.');
    await user.type(screen.getByRole('textbox', { name: 'Aantal flesjes' }), '1');
    await user.click(screen.getByRole('button', { name: N.bMake }));
    await user.click(screen.getByRole('button', { name: N.bMakeAnyway }));
    expect(screen.getByRole('alert')).toHaveTextContent('Je formule bewaren lukte niet. Probeer opnieuw.');
    for (const text of ['Die drager vind ik niet bij je grondstoffen. Kies een andere.', 'Deze versie heeft nog geen grondstoffen.', 'De batch maken lukte niet (x). Probeer opnieuw.', 'De batch maken lukte niet. Probeer opnieuw.']) {
      await user.click(screen.getByRole('button', { name: N.bMakeAnyway }));
      expect(screen.getByRole('alert')).toHaveTextContent(text);
    }
    await user.click(kind('Proefje'));
    expect(screen.getByRole('textbox', { name: 'Gram formule' })).toBeInTheDocument();
    expect(screen.getByText('g formule')).toBeInTheDocument();
    await user.click(kind('Olie'));
    expect(screen.getByText(/Te weinig voorraad: .*Jojoba oil \(\d+\.\d g nodig\)/)).toBeInTheDocument();
    rerender({ nl: true, L: N, solvents: [], lines: [okLine('a', 'Bergamot', 2)] });
    expect(screen.getByText('Je weegt')).toBeInTheDocument();
    expect(screen.getByText(/Voeg een olie toe bij je grondstoffen/)).toBeInTheDocument();
    expect(screen.getByText('Drager')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: N.bMake }));
    expect(screen.getByRole('alert')).toHaveTextContent('Kies eerst een drager.');
    await user.click(kind('In huis'));
    expect(screen.getByText('Voeg een oplosmiddel toe bij je grondstoffen.')).toBeInTheDocument();
    await user.click(kind('Parfum'));
    expect(screen.getByText('Je hebt nog geen parfumalcohol bij je grondstoffen.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voeg parfumalcohol toe' })).toBeInTheDocument();
    rerender({ nl: true, L: N, lines: [okLine('a', 'Bergamot', 2)], solvents });
    expect(screen.queryByText(/Te weinig voorraad/)).toBeNull();
    expect(screen.getByText('Je formule (1 grondstof)')).toBeInTheDocument();
    expect(screen.getByText('Kosten')).toBeInTheDocument();
    await user.click(kind('In huis'));
    expect(screen.getByRole('combobox', { name: 'Drager' })).toBeInTheDocument();
    expect(screen.getByText('Aangevuld met')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gram' }));
    await user.click(screen.getByRole('button', { name: 'Annuleren' }));
  });

  test('Dutch busy label', async () => {
    acts.createBatch.mockImplementationOnce(() => new Promise(() => {}));
    ui({ nl: true, L: N });
    await userEvent.setup().click(screen.getByRole('button', { name: N.bMake }));
    expect(screen.getByRole('button', { name: 'Even geduld…' })).toBeInTheDocument();
  });
});
