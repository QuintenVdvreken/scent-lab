// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import { lText } from '@/lib/i18n/wp/m';
import type { MaterialRow } from '@/lib/types/materials';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);

const acts = vi.hoisted(() => ({
  saveVersion: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean }> => ({ ok: true })),
  newVersion: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; version?: number }> => ({ ok: true, version: 3 })),
  ensureAlcohol: vi.fn(async (): Promise<{ ok: boolean; id?: string }> => ({ ok: true, id: 'eth' })),
  patchMaterialMeta: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; before?: Record<string, unknown> }> => ({ ok: true, before: { odor_desc: null } })),
  saveUserAccords: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean }> => ({ ok: true })),
  saveScentIdeas: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean }> => ({ ok: true })),
}));
vi.mock('@/app/actions/formulas', () => acts);

const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));

const voice = vi.hoisted(() => ({ parse: vi.fn((..._a: unknown[]) => ({ commands: [] as unknown[], unknown: [] as string[] })) }));
vi.mock('@/lib/lab/voice', () => ({ parseVoice: voice.parse }));

/* Zware kinderen worden stand-ins die hun props bewaren, zodat de test hun callbacks direct kan aanroepen. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const kids = vi.hoisted(() => ({ choose: null as Any, whole: null as Any, jarvis: null as Any, round: null as Any, batch: null as Any }));
vi.mock('@/components/formulas/lab/ChooseScents', () => ({
  default: (p: Any) => {
    kids.choose = p;
    return p.open ? <div role="dialog" aria-label="choose" /> : null;
  },
}));
vi.mock('@/components/formulas/lab/LabWhole', async (orig) => ({
  ...(await orig<object>()),
  default: (p: Any) => {
    kids.whole = p;
    return <div data-testid="whole" />;
  },
}));
vi.mock('@/components/formulas/LabJarvisDrawer', async (orig) => ({
  ...(await orig<object>()),
  default: (p: Any) => {
    kids.jarvis = p;
    return <div data-testid="jarvis" data-open={String(p.open)} />;
  },
}));
vi.mock('@/components/rounds/RoundDialog', () => ({
  default: (p: Any) => {
    kids.round = p;
    return p.open ? <div data-testid="round" /> : null;
  },
}));
vi.mock('@/components/formulas/lab/BatchDialog', () => ({
  default: (p: Any) => {
    kids.batch = p;
    return p.open ? <div data-testid="batch" /> : null;
  },
}));
const ai = vi.hoisted(() => ({ requestAiNotice: vi.fn(async () => true) }));
vi.mock('@/components/ai/AiNotice', () => ai);

import LabEditor from '@/components/formulas/LabEditor';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import { ScentChoiceProvider, useScentChoice } from '@/components/atelier/ScentChoice';
import { nav } from '@/test/nav';
import { offerToPage } from '@/components/ai/useOffer';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
const l = lText(false);

const mat = (id: string, name: string, over: Partial<MaterialRow> = {}): MaterialRow => ({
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
  odor_desc: 'odour',
  family: null,
  note_position: null,
  tenacity_hours: null,
  strength: null,
  ifra: null,
  allergens: null,
  ...over,
});

const MATS: MaterialRow[] = [
  mat('berg', 'Bergamot', { cas: '8007-75-8', note_position: 'top', family: 'citrus', odor_desc: 'Fresh citrus', strength: 2, ifra: { '4': 0.4 }, price: 10, pack_g: 10, density: 0.85, tenacity_hours: 1, allergens: [{ cas: '5989-27-5', name: 'Limonene', pct: 30 }] }),
  mat('rose', 'Rose absolute', { note_position: 'heart', family: 'bloemig', dilution_pct: 10, odor_desc: null, strength: 3, tenacity_hours: 20 }),
  mat('iso', 'Iso E Super', { cas: '54464-57-2', note_position: 'base', family: 'houtig', ifra: { '4': 10 }, tenacity_hours: 200 }),
  mat('odd', 'Mystery base'),
  mat('child', 'Bergamot 10%', { parent_id: 'berg', dilution_pct: 10 }),
  mat('eth', 'Perfumer’s alcohol', { is_solvent: true, inci: 'ALCOHOL', price: 5, pack_g: 1000 }),
  mat('dpg', 'DPG', { is_solvent: true }),
  mat('jo', 'Jojoba oil', { is_solvent: true }),
];
const ITEMS = [
  { material_id: 'berg', grams: 1, flag: 'strong' as const },
  { material_id: 'rose', grams: 2, flag: 'weak' as const },
  { material_id: 'iso', grams: 5, flag: null },
  { material_id: 'odd', grams: 0.5, flag: null },
  { material_id: 'dpg', grams: 1, flag: null },
];
const VERSION = { id: 'v2', version: 2, notes: 'Rainy day', ifra_category: '4', created_at: '2026-12-01T10:00:00Z', target_concentrate_pct: 18, product_kind: 'spray', solvent: 'eth' };

type Props = React.ComponentProps<typeof LabEditor>;
let vseq = 0;
const base = (over: Partial<Props> = {}): Props => ({
  formula: { id: 'f1', code: 'F-1', name: 'Rain' },
  version: { ...VERSION, id: `v${++vseq}` },
  versions: [
    { id: 'v1', version: 1 },
    { id: 'v2', version: 2 },
  ],
  items: ITEMS,
  materials: MATS,
  refs: [{ cas: '5989-27-5', inci: 'LIMONENE', thresholdLeaveOn: 0.001, thresholdRinseOff: 0.01 }],
  stock: { berg: 0.5, iso: 100 },
  history: [{ version: 1, items: [{ material_id: 'berg', grams: 2 }, { material_id: 'iso', grams: 5 }] }],
  decimals: 3,
  currency: 'EUR',
  locale: 'en',
  L,
  lock: null,
  ...over,
});
const ui = (over: Partial<Props> = {}) => {
  const props = base(over);
  const view = render(<LabEditor {...props} />);
  return { ...view, props };
};
const grams = (name: string) => screen.getByRole('textbox', { name: `${L.colGrams}: ${name}` }) as HTMLInputElement;
const pct = (name: string) => screen.getByRole('textbox', { name: `${L.labPct}: ${name}` }) as HTMLInputElement;
const row = (name: string) => grams(name).closest('li')!;
const gone = (name: string) => expect(screen.queryByRole('textbox', { name: `${L.colGrams}: ${name}` })).not.toBeInTheDocument();
const undoBtn = () => screen.getByRole('button', { name: l.lUndo });
const redoBtn = () => screen.getByRole('button', { name: l.lRedo });
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));
/** Opent de details van een regel en drukt daar op een knop. */
const press = async (user: ReturnType<typeof userEvent.setup>, name: string, button: string) => {
  if (!within(row(name)).queryByText(l.lStock)) await user.click(within(row(name)).getByRole('button', { name: `More about ${name}` }));
  await user.click(within(row(name)).getByRole('button', { name: button }));
};
const menu = async (user: ReturnType<typeof userEvent.setup>, name: string, item: string) => {
  await user.click(screen.getByRole('button', { name }));
  await user.click(screen.getByRole('menuitem', { name: item }));
};
const wall = (name: string) => kids.choose.wall.find((s: Any) => s.name === name);
const put = (name: string, tier: string | null = null) => act(() => kids.choose.onPut(wall(name), tier));

beforeEach(() => {
  nav.reset();
  window.location.hash = '';
  ai.requestAiNotice.mockResolvedValue(true);
});

const CONSTITUENTS = {
  '5989-27-5': { label: 'Limonene', limits: { '4': 0.5 } },
  '78-70-6': { label: 'Linalool', limits: { '4': 0.095 } },
  A1: { label: 'Eugenol group', limits: { '4': 0.0075 } },
  A2: { label: 'Eugenol group', limits: { '4': 0.0075 } },
  B1: { label: 'Calm group', limits: { '4': 50 } },
  B2: { label: 'Calm group', limits: { '4': 50 } },
};
const ANNEX = {
  iso: [{ cas: '78-70-6', pct: 1 }],
  rose: [
    { cas: 'A1', pct: 1 },
    { cas: 'A2', pct: 1 },
    { cas: 'B1', pct: 1 },
    { cas: 'B2', pct: 1 },
    { cas: 'ZZ', pct: 1 },
  ],
  berg: [{ cas: 'B1', pct: 0.1 }],
};

describe('LabEditor: the formula', () => {
  test('one line per scent in its layer, with solvents and scents without a layer apart', async () => {
    ui();
    const names = (region: string) => within(screen.getByRole('region', { name: region })).getAllByRole('listitem').map((item) => item.getAttribute('data-row') && item.querySelector('.font-semibold')!.textContent);
    expect([L.noteTop, L.noteHeart, L.noteBase, l.lNoLayer, l.lSolvent].map(names)).toEqual([['Bergamot'], ['Rose absolute'], ['Iso E Super'], ['Mystery base'], ['DPG']]);
    expect(row('Bergamot')).toHaveTextContent('only 0.5 g in stock');
    expect(row('Bergamot')).toHaveTextContent(l.lTooStrong);
    expect(screen.getByRole('slider', { name: 'Amount of Iso E Super' })).toHaveAttribute('aria-valuemax', '6.5');
    expect(kids.whole).toMatchObject({ total: 9.5, category: '4', pct: 18, safety: { state: 'over' }, untracked: ['Rose absolute', 'Mystery base', 'DPG'] });
    expect(kids.whole.shortage).toEqual([{ key: 'i0', name: 'Bergamot', need: 1, left: 0.5 }]);
    expect(kids.whole.families.map((f: Any) => f.key)).toEqual(['houtig', 'citrus', 'bloemig']);
  });

  test('typing is one step to undo per line; undo and redo', async () => {
    const user = userEvent.setup();
    ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '12');
    await user.type(grams('Bergamot'), '5');
    expect(grams('Bergamot').value).toBe('15');
    await user.click(undoBtn());
    expect([grams('Bergamot').value, grams('Iso E Super').value]).toEqual(['1', '12']);
    await user.click(undoBtn());
    expect(grams('Iso E Super').value).toBe('5');
    await user.click(redoBtn());
    expect(grams('Iso E Super').value).toBe('12');
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), 'abc');
    expect(row('Iso E Super')).toHaveTextContent(L.errMatNum);
  });

  test('sliding keeps the scale still and is one step back', () => {
    ui();
    const slider = () => screen.getByRole('slider', { name: 'Amount of Iso E Super' });
    fireEvent.keyDown(slider(), { key: 'PageUp' });
    fireEvent.keyDown(slider(), { key: 'PageUp' });
    expect(grams('Iso E Super').value).toBe('6');
    expect(slider()).toHaveAttribute('aria-valuemax', '6.5');
    fireEvent.blur(slider());
    expect(slider()).toHaveAttribute('aria-valuemax', '7.8');
    fireEvent.click(undoBtn());
    expect(grams('Iso E Super').value).toBe('5');
  });

  test('details: nudges, layer, flag, leave out, remove', async () => {
    const user = userEvent.setup();
    ui({ dropsPerMl: 0 });
    await press(user, 'Bergamot', l.lMoreAmount);
    expect(grams('Bergamot').value).toBe('1.1');
    await press(user, 'Bergamot', l.lLess);
    await press(user, 'Bergamot', l.lDrop);
    expect(grams('Bergamot').value).toBe('1.84');
    await press(user, 'Bergamot', l.lFlagStrong);
    expect(row('Bergamot')).not.toHaveTextContent(l.lTooStrong);
    await press(user, 'Bergamot', L.noteHeart);
    expect(within(screen.getByRole('region', { name: L.noteHeart })).getAllByRole('textbox', { name: /Grams|gram/i }).length).toBeGreaterThan(1);
    expect(toast.flash).toHaveBeenLastCalledWith('Bergamot moved to Heart', expect.objectContaining({ label: l.lUndo }));
    /* Terug naar de laag van de grondstof zelf: er valt niets te onthouden. */
    await press(user, 'Bergamot', L.noteTop);
    act(() => toast.flash.mock.lastCall![1].run());
    expect(within(screen.getByRole('region', { name: L.noteHeart })).getByText('Bergamot')).toBeInTheDocument();
    await press(user, 'Bergamot', l.lLeaveOut);
    expect(row('Bergamot')).toHaveTextContent(l.lOff);
    expect(kids.jarvis.currentItems[0]).toMatchObject({ muted: true });
    expect(kids.whole.analysis.ifra.results.map((r: Any) => r.name)).not.toContain('Bergamot');
    await user.click(screen.getByRole('button', { name: 'Put 1 back in' }));
    await press(user, 'Bergamot', l.lLeaveOut);
    await press(user, 'Bergamot', l.lPutIn);
    await press(user, 'Bergamot', l.lLeaveOut);
    await press(user, 'Rose absolute', l.lLeaveOut);
    await press(user, 'Bergamot', l.lRemove);
    gone('Bergamot');
    expect(screen.getByRole('button', { name: 'Put 1 back in' })).toBeInTheDocument();
    expect(toast.flash).toHaveBeenLastCalledWith('Bergamot removed', expect.anything());
    /* Nog een keer op dezelfde regel drukken sluit hem. */
    const about = within(row('Rose absolute')).getByRole('button', { name: 'More about Rose absolute' });
    await user.click(about);
    expect(about).toHaveAttribute('aria-expanded', 'true');
    await user.click(about);
    expect(within(row('Rose absolute')).queryByText(l.lStock)).toBeNull();
  });

  test('lowering to the IFRA limit, one scent or all of them', async () => {
    const user = userEvent.setup();
    ui({
      materials: [...MATS, mat('oak', 'Oakmoss', { note_position: 'base', ifra: { '4': 0.1 } })],
      items: [...ITEMS, { material_id: 'oak', grams: 1, flag: null }],
      scentIdeas: [{ id: 'x', name: 'Bergamot 10%', position: 'top' }],
    });
    await user.click(within(row('Bergamot')).getByRole('button', { name: l.lLower }));
    expect(Number(grams('Bergamot').value)).toBeLessThan(1);
    await user.click(undoBtn());
    act(() => kids.whole.onLowerAll());
    expect(toast.flash).toHaveBeenLastCalledWith('Clamped 2 materials to IFRA 4');
    await user.click(undoBtn());
    await press(user, 'Oakmoss', l.lLeaveOut);
    act(() => kids.whole.onLowerAll());
    expect(toast.flash).toHaveBeenLastCalledWith('Clamped 1 material to IFRA 4');
    expect(grams('Oakmoss').value).toBe('1');
  });

  test('a carrier with its own limit has no line to lower', () => {
    const eff = { basis: 'ifra51' as const, limits: { '4': 1 }, indicative: false, prohibited: false, specification: false, matchedName: null, matchedCas: null, fcfHint: false, constituents: [], reason: null };
    ui({ materials: MATS.map((m) => (m.id === 'eth' ? { ...m, eff_ifra: eff } : m)), items: [{ material_id: 'odd', grams: 1, flag: null }] });
    act(() => kids.whole.onLowerAll());
    expect(toast.flash).not.toHaveBeenCalled();
  });

  test('a dilution, in the solvent of the formula or else ethanol', async () => {
    const user = userEvent.setup();
    for (const solvent of ['dpg', '']) {
      const view = ui({ version: { ...VERSION, id: 'dil', solvent } });
      await press(user, 'Bergamot', l.lDilute);
      expect(screen.getByRole('dialog', { name: 'Dilute Bergamot' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      view.unmount();
    }
  });

  test('lines of a material that is gone stay out of sight, and links point at the right limit', () => {
    ui({ items: [...ITEMS, { material_id: 'gone', grams: 1, flag: null }, { material_id: 'child', grams: 0, flag: null }] });
    expect(screen.getAllByRole('slider')).toHaveLength(6);
    expect(kids.whole.hrefOf('i0')).toBe('/app/materials/edit/berg#m-ifra');
    expect(kids.whole.hrefOf('i6')).toBe('/app/materials/edit/berg#m-ifra');
  });
});

describe('LabEditor: percent editing', () => {
  const open = async (over: Partial<Props> = {}) => {
    const user = userEvent.setup();
    ui(over);
    await user.click(screen.getByRole('button', { name: 'More about Iso E Super' }));
    return user;
  };

  test('a share moves only that scent; blur without a draft does nothing', async () => {
    const user = await open();
    expect(pct('Iso E Super').value).toBe('52.63');
    fireEvent.blur(pct('Iso E Super'));
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), '50{Enter}');
    expect(grams('Iso E Super').value).toBe('4.5');
    await user.click(undoBtn());
    expect(grams('Iso E Super').value).toBe('5');
  });

  test.each([
    ['x', L.bPctNan],
    ['150', L.bPctRange],
    ['100', L.bPctFull],
  ])('%s is refused with its own message', async (value, message) => {
    const user = await open();
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), value);
    await user.tab();
    expect(screen.getByText(message)).toBeInTheDocument();
    await user.type(pct('Iso E Super'), '1');
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  test('a single scent, or only empty others', async () => {
    let user = await open({ items: [{ material_id: 'iso', grams: 0, flag: null }] });
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), '40{Enter}');
    expect(screen.getByText(L.bPctSingle)).toBeInTheDocument();
    cleanup();
    user = await open({ items: [{ material_id: 'iso', grams: 0, flag: null }, { material_id: 'odd', grams: 0, flag: null }] });
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), '40{Enter}');
    expect(screen.getByText(L.bPctZeroOthers)).toBeInTheDocument();
  });

  test('empty weights count as nothing', async () => {
    const user = await open({ items: [{ material_id: 'iso', grams: 1, flag: null }, { material_id: 'rose', grams: 1, flag: null }], scentIdeas: [{ id: 'i', name: 'Bergamot', position: 'top' }] });
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), '75{Enter}');
    expect(grams('Iso E Super').value).toBe('3');
    await press(user, 'Bergamot', l.lDrop);
    await user.click(undoBtn());
    await user.type(pct('Bergamot'), '20{Enter}');
    expect(grams('Bergamot').value).toBe('1');
  });
});

describe('LabEditor: total, strength and versions', () => {
  test('a new total keeps the ratios; category and strength can be undone', async () => {
    const user = userEvent.setup();
    ui({ items: [...ITEMS, { material_id: 'child', grams: 0, flag: null }] });
    await user.click(screen.getByRole('button', { name: `9.5 g. ${l.lTotal}` }));
    await user.click(await screen.findByRole('button', { name: '20 g' }));
    expect(kids.whole.total).toBeCloseTo(20, 1);
    expect(grams('Bergamot 10%').value).toBe('0');
    await user.click(undoBtn());
    act(() => kids.whole.onCategory('5A'));
    act(() => kids.whole.onStrength(10));
    expect(kids.whole).toMatchObject({ category: '5A', pct: 10 });
    await user.click(undoBtn());
    await user.click(undoBtn());
    expect(kids.whole).toMatchObject({ category: '4', pct: 18 });
  });

  test('strengths: your own, plus the one of this version; defaults from the account, an EDP preset or 18%', () => {
    const bare = { product_kind: null, target_concentrate_pct: null, solvent: null, notes: null };
    ui({ version: { ...VERSION, id: 'vD1', ...bare }, defaults: { targetConcentratePct: 12 } as Any });
    expect(kids.jarvis).toMatchObject({ productPct: 12, hasBriefOrIdeas: true });
    cleanup();
    ui({ items: [], version: { id: 'vD2', version: 2, notes: ' ', ifra_category: '4', created_at: VERSION.created_at }, concentrations: [{ label: 'Light', pct: 7 }] });
    expect(kids.jarvis).toMatchObject({ productPct: 18, hasBriefOrIdeas: false });
    cleanup();
    ui({ concentrations: [{ label: 'Soft', pct: 7.5 }, { label: 'EDP', pct: 18 }], version: { ...VERSION, id: 'vD3', target_concentrate_pct: 18.5 } });
    expect(kids.whole.strengths.map((s: Any) => s.label)).toEqual(['Soft 7.5%', 'EDP 18%', '18.5%']);
    cleanup();
    ui({ concentrations: [{ label: 'EDP', pct: 18 }], version: { ...VERSION, id: 'vD4', target_concentrate_pct: 20 } });
    expect(kids.whole.strengths.map((s: Any) => s.label)).toEqual(['EDP 18%', '20%']);
  });

  test('another version opens after saving; a failed save keeps you here', async () => {
    const user = userEvent.setup();
    ui();
    await menu(user, 'Version 2', 'Version 1');
    expect(nav.router.push).toHaveBeenLastCalledWith('/app/atelier/f1?tab=lab&v=1');
    nav.router.push.mockClear();
    await user.type(grams('Iso E Super'), '1');
    acts.saveVersion.mockResolvedValueOnce({ ok: false });
    await menu(user, 'Version 2', 'Version 1');
    expect(nav.router.push).not.toHaveBeenCalled();
    await menu(user, 'Version 2', 'Version 1');
    await waitFor(() => expect(nav.router.push).toHaveBeenCalled());
  });

  test('a new version: straight away, after saving, or not at all', async () => {
    const user = userEvent.setup();
    ui();
    await menu(user, 'Version 2', l.lNewVersion);
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=3'));
    expect(toast.flash).toHaveBeenCalledWith(L.versionCreated.replace('{n}', '3'));
    expect(acts.saveVersion).not.toHaveBeenCalled();
    acts.newVersion.mockResolvedValueOnce({ ok: false });
    await menu(user, 'Version 2', l.lNewVersion);
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.formulaSaveFailed, 'bad'));
    acts.newVersion.mockClear();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), 'abc');
    await menu(user, 'Version 2', l.lNewVersion);
    expect(acts.newVersion).not.toHaveBeenCalled();
  });

  test('compares with an older version', async () => {
    const user = userEvent.setup();
    ui({ versions: [{ id: 'v0', version: 0 }, { id: 'v1', version: 1 }, { id: 'v2', version: 2 }], history: [{ version: 0, items: [] }, { version: 1, items: [{ material_id: 'berg', grams: 2 }] }] });
    await menu(user, 'Version 2', 'Compare with version 1');
    expect(screen.getByRole('dialog', { name: 'Version 2 compared with version 1' })).toHaveTextContent('Bergamot');
    await user.selectOptions(screen.getByRole('combobox', { name: L.diffPick }), '0');
    expect(screen.getByRole('dialog', { name: /version 0/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('an old formula with alcohol becomes a concentrate with a note; it is saved before a batch', async () => {
    const user = userEvent.setup();
    ui({ version: { ...VERSION, id: 'vOld', product_kind: null, target_concentrate_pct: null, solvent: null }, items: [...ITEMS, { material_id: 'eth', grams: 40, flag: null }] });
    expect(screen.getByText(/Perfumer’s alcohol was in your formula to top it up.*19\.2%/)).toBeInTheDocument();
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(await kids.round.beforeCreate()).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledWith('vOld', expect.objectContaining({ product: { kind: 'spray', pct: 19.2, carrierId: 'eth' } }));
    await user.click(screen.getByRole('button', { name: l.lGotIt }));
    acts.saveVersion.mockClear();
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(await kids.round.beforeCreate()).toBe(true);
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });
});

describe('LabEditor: a fixed version', () => {
  const lock = { lockedAt: '2026-12-01', reason: 'approved' as const };

  test('only looking: no changes by hand, keys, Lumen or the dialogs, and one way on', async () => {
    const user = userEvent.setup();
    ui({ lock, scentIdeas: [{ id: 'i', name: 'Bergamot 10%', position: 'top' }] });
    expect(screen.getByText(l.lLockedDone)).toBeInTheDocument();
    expect(grams('Bergamot')).toBeDisabled();
    gone('Bergamot 10%');
    expect(kids.batch.readOnly).toBe(true);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    let token: unknown;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'clear' }]);
    });
    expect(token).toBeUndefined();
    expect(toast.flash).toHaveBeenCalledWith(L.bLockedErr);
    expect([await kids.batch.beforeCreate(), await kids.round.beforeCreate()]).toEqual([true, true]);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: l.lContinue }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=3'));
  });

  test('a weighed batch gives its own reason; an empty fixed version says so', async () => {
    ui({ items: [], lock: { ...lock, reason: 'batch' }, lastBatch: { kind: 'spray', pct: 20, carrierId: 'eth' } });
    expect(screen.getByText(l.lLockedBatch)).toBeInTheDocument();
    expect(screen.getByText(l.lEmptyLocked)).toBeInTheDocument();
    expect(kids.batch.lastBatch).toEqual({ kind: 'spray', pct: 20, carrierId: 'eth' });
  });
});

describe('LabEditor: keyboard undo', () => {
  test('Ctrl+Z and Ctrl+Shift+Z outside fields; ignored with Alt, in fields, for other keys or empty stacks', async () => {
    const user = userEvent.setup();
    ui();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: 'z' });
    await press(user, 'Iso E Super', '+0.5 g');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, altKey: true });
    fireEvent.keyDown(grams('Iso E Super'), { key: 'z', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'y', metaKey: true });
    expect(grams('Iso E Super').value).toBe('5.5');
    fireEvent.keyDown(document.body, { key: 'Z', metaKey: true });
    expect(grams('Iso E Super').value).toBe('5');
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(grams('Iso E Super').value).toBe('5.5');
    /* Een oude melding waarvan de stap al terug is, doet niets meer. */
    act(() => kids.choose.onRemove('i0'));
    const { run } = toast.flash.mock.lastCall![1];
    act(() => run());
    act(() => run());
    act(() => run());
    expect(grams('Iso E Super').value).toBe('5');
  });
});

describe('LabEditor: choosing scents', () => {
  test('opens from the bar, a layer or a swap; what you add lights up afterwards and saves with its layer', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: l.lAdd }));
    expect(kids.choose).toMatchObject({ open: true, tier: null, swap: null, message: null, canUndo: false });
    put('Bergamot 10%', 'base');
    expect(kids.choose.message).toBe('Bergamot 10% added to Base');
    put('Bergamot 10%', 'base');
    expect(kids.choose.chosen.filter((s: Any) => s.name === 'Bergamot 10%')).toHaveLength(1);
    act(() => kids.choose.onClose());
    expect(row('Bergamot 10%')).toHaveClass('bg-tint/60');
    await waitFor(() => expect(row('Bergamot 10%')).not.toHaveClass('bg-tint/60'), { timeout: 3000 });
    expect(acts.saveVersion.mock.lastCall![1]).toMatchObject({ items: expect.arrayContaining([{ material_id: 'child', grams: 0, flag: null, layer: 'base' }]) });
    await user.click(screen.getByRole('button', { name: 'Add to Heart' }));
    expect(kids.choose.tier).toBe('heart');
    act(() => kids.choose.onClose());
  });

  test('moving and removing speak inside the dialog; wishes too; undo there', async () => {
    const user = userEvent.setup();
    ui({ scentIdeas: [{ id: 'w1', name: 'Cherry', position: 'heart' }, { id: 'w2', name: 'Plum', position: 'heart' }] });
    await user.click(screen.getByRole('button', { name: l.lAdd }));
    act(() => kids.choose.onMove('i0', 'base'));
    expect(kids.choose.message).toBe('Bergamot moved to Base');
    act(() => kids.choose.onMove('w:w1', 'top'));
    expect(kids.choose.chosen.find((s: Any) => s.name === 'Cherry').tier).toBe('top');
    /* Dezelfde laag, een oplosmiddel of iets dat er niet meer is: niets te doen. */
    for (const [key, tier] of [['w:w1', 'top'], ['i4', 'top'], ['nope', 'top']]) act(() => kids.choose.onMove(key, tier));
    act(() => kids.choose.onRemove('nope'));
    expect(kids.choose.message).toBe('Cherry moved to Top');
    act(() => kids.choose.onRemove('w:w1'));
    expect(kids.choose.message).toBe('Cherry removed');
    await act(async () => kids.choose.onUndo());
    expect(kids.choose.message).toBe(l.lUndone);
    expect(kids.choose.chosen.map((s: Any) => s.name)).toContain('Cherry');
    expect(toast.flash).not.toHaveBeenCalled();
    act(() => kids.choose.onClose());
    await user.click(screen.getByRole('button', { name: `${l.lRemove}: Plum` }));
    expect(toast.flash).toHaveBeenLastCalledWith('Plum removed', expect.anything());
  });

  test('scents you do not have yet, several at once, without a layer, and the maximum', async () => {
    const user = userEvent.setup();
    ui({ items: ITEMS.slice(0, 1) });
    await user.click(screen.getByRole('button', { name: l.lAdd }));
    const wish = { key: '', name: 'Sea glass', tier: null, family: null };
    act(() => kids.choose.onPut(wish, null));
    expect(kids.choose.message).toBe('Sea glass added to Heart');
    act(() => kids.choose.onPut(wish, 'top'));
    act(() => kids.choose.onPutAll([{ scent: wall('Mystery base'), tier: null }]));
    expect(kids.choose.message).toBe('Mystery base added');
    act(() => kids.choose.onPutAll([{ scent: wall('Iso E Super'), tier: 'base' }, { scent: { ...wish, name: 'Wet stone' }, tier: 'base' }]));
    expect(kids.choose.message).toBe('2 scents added');
    act(() => kids.choose.onPutAll(Array.from({ length: 60 }, (_, i) => ({ scent: { ...wish, name: `W${i}` }, tier: 'top' }))));
    expect(kids.choose.chosen.filter((s: Any) => !s.owned)).toHaveLength(60);
    act(() => kids.choose.onPut({ ...wish, name: 'Too much' }, 'top'));
    expect(kids.choose.message).toBe('You reached the maximum of 60 scents.');
  });

  test('no more than 80 lines, by hand or with an accord', () => {
    const many = Array.from({ length: 80 }, (_, i) => mat(`m${i}`, `Scent ${i}`));
    ui({ materials: [...many, ...MATS], items: many.map((m) => ({ material_id: m.id, grams: 1, flag: null })), scentIdeas: [{ id: 'i', name: 'Bergamot', position: 'top' }] });
    expect(kids.choose.chosen).toHaveLength(80);
    put('Iso E Super', 'base');
    expect(kids.choose.message).toBe('You reached the maximum of 80 scents.');
    act(() => kids.choose.onInsertAccord({ id: 'a', name: 'A', items: [{ material_id: 'iso', grams: 1 }], created_at: '' }, 1));
    expect(kids.choose.chosen).toHaveLength(80);
  });

  test('swapping keeps the amount and the place, clears your note, and can be undone', async () => {
    const user = userEvent.setup();
    ui();
    await press(user, 'Bergamot', l.lSwapFor);
    expect(kids.choose.swap).toMatchObject({ name: 'Bergamot' });
    act(() => kids.choose.onSwap(wall('Bergamot 10%')));
    expect(kids.choose.open).toBe(false);
    gone('Bergamot');
    expect(grams('Bergamot 10%').value).toBe('1');
    expect(within(screen.getByRole('region', { name: L.noteTop })).getByRole('button', { name: 'More about Bergamot 10%' })).toBeInTheDocument();
    expect(row('Bergamot 10%')).not.toHaveTextContent(l.lTooStrong);
    expect(toast.flash).toHaveBeenLastCalledWith('Bergamot swapped for Bergamot 10%, same amount', expect.anything());
    act(() => toast.flash.mock.lastCall![1].run());
    expect(grams('Bergamot').value).toBe('1');
    await press(user, 'Bergamot', l.lRemove);
    expect(kids.choose.swap).toBeNull();
  });

  test('what goes with your formula comes from your own shelf', () => {
    ui({ items: [{ material_id: 'berg', grams: 1, flag: null }], materials: [...MATS, mat('ros2', 'Rose oil', { note_position: 'heart', family: 'bloemig' })] });
    for (const pick of kids.choose.goesWith) expect(pick).toMatchObject({ id: expect.any(String), reason: expect.any(String) });
  });
});

describe('LabEditor: the scents of the idea', () => {
  const IDEAS = [{ id: 'i1', name: 'Bergamot', position: 'heart' as const }, { id: 'i2', name: 'Bergamot 10%', position: 'top' as const }, { id: 'i3', name: 'Cherry', position: 'heart' as const, family: 'fruitig' }];

  test('the newest version starts with them, without asking to save; saving keeps the idea in step', async () => {
    const user = userEvent.setup();
    ui({ scentIdeas: IDEAS });
    expect(grams('Bergamot 10%').value).toBe('');
    expect(within(screen.getByRole('region', { name: L.noteTop })).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: l.lAddOwn })[0]).toHaveAttribute('href', expect.stringContaining('returnTo=%2Fapp%2Fatelier%2Ff1%3Ftab%3Dlab%26v%3D2'));
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    await user.type(grams('Bergamot 10%'), '1');
    await waitFor(() => expect(acts.saveScentIdeas).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const { items } = acts.saveScentIdeas.mock.calls[0][1] as Any;
    expect(items.map((i: Any) => [i.name, i.position])).toEqual([['Bergamot', 'top'], ['Rose absolute', 'heart'], ['Iso E Super', 'base'], ['Bergamot 10%', 'top'], ['Cherry', 'heart']]);
    expect(items[0].id).toBe('i1');
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalledTimes(1));
    /* Alleen een gewicht wijzigen raakt het idee niet. */
    await user.type(grams('Bergamot 10%'), '2');
    await waitFor(() => expect(acts.saveVersion).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(acts.saveScentIdeas).toHaveBeenCalledTimes(1);
  });

  test('an older version stays as it was; only what you still want changes', async () => {
    const user = userEvent.setup();
    ui({ scentIdeas: IDEAS, version: { ...VERSION, id: 'old', version: 1 } });
    gone('Bergamot 10%');
    await user.click(screen.getByRole('button', { name: `${l.lRemove}: Cherry` }));
    await waitFor(() => expect(acts.saveScentIdeas).toHaveBeenCalledWith('f1', { items: IDEAS.slice(0, 2) }), { timeout: 2000 });
  });

  test('when the idea does not save, that shows too', async () => {
    const user = userEvent.setup();
    acts.saveScentIdeas.mockRejectedValueOnce(new Error('offline'));
    ui({ scentIdeas: IDEAS });
    await user.click(screen.getByRole('button', { name: `${l.lRemove}: Cherry` }));
    expect(await screen.findByRole('alert', {}, { timeout: 2000 })).toHaveTextContent(l.lSaveFailed);
  });

  test('Inspiration gets the same scents and controls the lab', async () => {
    let choice: Any;
    const Probe = () => {
      choice = useScentChoice();
      return null;
    };
    const props = base({ scentIdeas: IDEAS });
    render(
      <InspirationProvider formulaId="f1" formulaName="Rain" initialBrief="A new brief" initialTree={[]} initialBoard={{ notes: [] }} aiEnabled locale="en">
        <ScentChoiceProvider initial={{ chosen: [], locked: false, failed: false }}>
          <Probe />
          <LabEditor {...props} />
        </ScentChoiceProvider>
      </InspirationProvider>,
    );
    expect(choice.chosen.map((s: Any) => s.name)).toContain('Cherry');
    act(() => choice.actions.open());
    expect(kids.choose).toMatchObject({ open: true, tier: null });
    act(() => choice.actions.open('base'));
    expect(kids.choose.tier).toBe('base');
    act(() => kids.choose.onClose());
    act(() => choice.actions.move('i0', 'base'));
    act(() => choice.actions.remove('w:i3'));
    expect(choice.chosen.find((s: Any) => s.name === 'Bergamot').tier).toBe('base');
    acts.saveVersion.mockResolvedValueOnce({ ok: false });
    await waitFor(() => expect(choice.failed).toBe(true), { timeout: 2000 });
    expect(acts.saveVersion.mock.calls[0][1]).toMatchObject({ notes: 'A new brief' });
    await act(async () => choice.actions.retry());
    await waitFor(() => expect(choice.failed).toBe(false));
    act(() => choice.actions.continueInNewVersion());
    await waitFor(() => expect(nav.router.push).toHaveBeenCalled());
  });

  test('a fixed version cannot be changed from Inspiration either', () => {
    let choice: Any;
    const Probe = () => {
      choice = useScentChoice();
      return null;
    };
    render(
      <ScentChoiceProvider initial={{ chosen: [], locked: false, failed: false }}>
        <Probe />
        <LabEditor {...base({ lock: { lockedAt: 'x', reason: null } })} />
      </ScentChoiceProvider>,
    );
    expect(choice.locked).toBe('batch');
    act(() => choice.actions.open());
    expect(kids.choose.open).toBe(false);
    act(() => choice.actions.retry());
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });
});

describe('LabEditor: saving', () => {
  test('saves quietly 0.9 s after a change, with the chosen layers', async () => {
    const user = userEvent.setup();
    const { props } = ui({ items: ITEMS.map((item) => (item.material_id === 'berg' ? { ...item, layer: 'heart' as const } : item)), scentIdeas: [{ id: 'a', name: 'Bergamot', position: 'heart' }, { id: 'b', name: 'Rose absolute', position: 'heart' }, { id: 'c', name: 'Iso E Super', position: 'base' }] });
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '6');
    await waitFor(() => expect(acts.saveVersion).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(acts.saveVersion).toHaveBeenCalledWith(props.version.id, {
      notes: 'Rainy day',
      ifra_category: '4',
      items: [
        { material_id: 'berg', grams: 1, flag: 'strong', layer: 'heart' },
        { material_id: 'rose', grams: 2, flag: 'weak', layer: null },
        { material_id: 'iso', grams: 6, flag: null, layer: null },
        { material_id: 'odd', grams: 0.5, flag: null, layer: null },
        { material_id: 'dpg', grams: 1, flag: null, layer: null },
      ],
      product: { kind: 'spray', pct: 18, carrierId: 'eth' },
    });
    expect(toast.flash).not.toHaveBeenCalled();
  });

  test('a failed save stays in view and is not tried again until you change something or ask', async () => {
    const user = userEvent.setup();
    acts.saveVersion.mockRejectedValueOnce(new Error('offline'));
    ui({ version: { ...VERSION, id: 'vS', notes: null } });
    await user.type(grams('Iso E Super'), '1');
    expect(await screen.findByRole('alert', {}, { timeout: 2000 })).toHaveTextContent(l.lSaveFailed);
    expect(acts.saveVersion.mock.calls[0][1]).toMatchObject({ notes: '' });
    await wait(1100);
    expect(acts.saveVersion).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: l.lTryAgain }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(acts.saveVersion).toHaveBeenCalledTimes(2);
  });

  test('a change during saving is saved in another round', async () => {
    const user = userEvent.setup();
    let done!: (v: { ok: boolean }) => void;
    acts.saveVersion.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
    ui();
    await user.type(grams('Iso E Super'), '1');
    await waitFor(() => expect(acts.saveVersion).toHaveBeenCalledTimes(1), { timeout: 2000 });
    await user.type(grams('Iso E Super'), '2');
    await act(async () => done({ ok: true }));
    await waitFor(() => expect(acts.saveVersion).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(acts.saveVersion.mock.lastCall![1]).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ material_id: 'iso', grams: 512 })]) });
  });

  test('bad grams hold the save back; a line without a material asks for one', async () => {
    const user = userEvent.setup();
    ui({ items: [...ITEMS, { material_id: '', grams: 0, flag: null }] });
    await user.type(grams('Iso E Super'), '1');
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    let ok: unknown;
    await act(async () => {
      ok = await kids.batch.beforeCreate();
    });
    expect(ok).toBe(false);
    cleanup();
    ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '-1');
    await act(async () => void (await kids.batch.beforeCreate()));
    expect(row('Iso E Super')).toHaveTextContent(L.errMatNum);
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });

  test('the batch dialog holds the autosave and saves first; so does a trial round', async () => {
    const user = userEvent.setup();
    ui();
    await user.type(grams('Iso E Super'), '1');
    act(() => void window.dispatchEvent(new Event('scentlab:open-batch')));
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    let ok: unknown;
    await act(async () => {
      ok = await kids.batch.beforeCreate();
    });
    expect(ok).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledTimes(1);
    act(() => kids.batch.onClose());
    await user.type(grams('Iso E Super'), '1');
    await act(async () => void (await kids.round.beforeCreate()));
    expect(acts.saveVersion).toHaveBeenCalledTimes(2);
  });
});

describe('LabEditor: the whole perfume', () => {
  test('on a phone the bar opens it and goes to a scent; make a batch from there', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: /^The whole perfume: / }));
    expect(screen.getAllByTestId('whole')).toHaveLength(2);
    act(() => kids.whole.onFocusRow('i2'));
    await waitFor(() => expect(grams('Iso E Super')).toHaveFocus());
    act(() => kids.whole.onFocusRow('gone'));
    await wait(30);
    await user.click(screen.getByRole('button', { name: /^The whole perfume: / }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getAllByTestId('whole')).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: l.lMakeBatch }));
    expect(kids.batch.open).toBe(true);
  });

  test('the highest strength counts combined substances too', () => {
    ui({ constituents: CONSTITUENTS, annexByMaterial: ANNEX, materials: [...MATS, mat('kid', 'Rose 1%', { parent_id: 'rose', dilution_pct: 1 })], items: [...ITEMS.slice(1), { material_id: 'kid', grams: 0.5, flag: null }] });
    expect(kids.whole.cumulative.rows.map((r: Any) => r.label)).toContain('Linalool');
    expect(kids.whole.safeMax).toBeGreaterThan(0);
    expect(kids.whole.safeMax).toBeLessThan(18);
    cleanup();
    ui({ items: [{ material_id: 'iso', grams: 0.5, flag: null }, { material_id: 'dpg', grams: 10, flag: null }], constituents: CONSTITUENTS });
    expect(kids.whole).toMatchObject({ safety: { state: 'ok' } });
    cleanup();
    ui({ items: [], constituents: CONSTITUENTS, scentIdeas: [{ id: 'i', name: 'Rose absolute', position: 'heart' }] });
    expect(kids.whole).toMatchObject({ safeMax: null, total: 0, safety: { state: 'none' } });
  });
});

describe('LabEditor: Lumen', () => {
  const start = () => screen.getByRole('button', { name: 'Make a first version' });

  test('an empty formula: choose scents, or let Lumen begin; undo brings it back', async () => {
    const user = userEvent.setup();
    ui({ items: [], aiEnabled: false, lumenInitiative: 'quiet' });
    expect(screen.getByRole('heading', { name: l.lHero })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make a first version' })).toBeNull();
    expect(screen.queryByRole('button', { name: l.lUndo })).toBeNull();
    expect(kids.jarvis).toMatchObject({ aiEnabled: false, initiative: 'quiet', hasFormulaRows: false, queuedPrompt: null });
    expect(kids.choose.onAsk).toBeUndefined();
    expect(kids.jarvis.nameOf('nope')).toBe('–');
    await user.click(screen.getByRole('button', { name: l.lChoose }));
    put('Rose absolute', 'heart');
    act(() => kids.choose.onClose());
    expect(screen.queryByText(l.lAmountsNudge)).toBeNull();
    await press(user, 'Rose absolute', l.lRemove);
    await user.click(screen.getByRole('button', { name: l.lUndo }));
    expect(grams('Rose absolute')).toBeInTheDocument();
  });

  test('a first version: busy, failed, answered, applied and stopped', async () => {
    const user = userEvent.setup();
    ui({ items: [] });
    const text = screen.getByRole('textbox', { name: 'What do you want to make?' });
    expect(text).toHaveValue('Rainy day');
    await user.type(text, ' in May');
    await user.click(start());
    const first = kids.jarvis.queuedPrompt;
    expect([first.id, first.run.targetGrams]).toEqual([1, 5]);
    expect(first.text).toContain('Rainy day in May');
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(first.run.signal.aborted).toBe(true);
    act(() => first.run.onDone({ kind: 'stopped' }));
    await user.click(start());
    act(() => kids.jarvis.queuedPrompt.run.onDone({ kind: 'failed', message: 'Too busy' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Too busy');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    act(() => kids.jarvis.queuedPrompt.run.onDone({ kind: 'answered' }));
    expect(kids.jarvis.open).toBe(true);
    act(() => kids.jarvis.onOpenChange(false));
    await user.click(start());
    const last = kids.jarvis.queuedPrompt.run;
    await act(async () => void (await kids.jarvis.onApplyActions([{ t: 'set_formula', items: [{ material_id: 'rose', grams: 2 }] }])));
    expect(grams('Rose absolute').value).toBe('2');
    act(() => last.onDone({ kind: 'applied', count: 1 }));
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen put 1 material on the scale', expect.objectContaining({ label: 'Why these?' }));
    act(() => last.onDone({ kind: 'applied', count: 3 }));
    act(() => toast.flash.mock.lastCall![1].run());
    expect(kids.jarvis.open).toBe(true);
  });

  test('choosing yourself stops a running start', async () => {
    const user = userEvent.setup();
    ui({ items: [], version: { ...VERSION, id: 'vNo', notes: null } });
    await user.click(start());
    const { signal } = kids.jarvis.queuedPrompt.run;
    put('Rose absolute', 'heart');
    expect(signal.aborted).toBe(true);
  });

  test('amounts for the scents you chose, starting over, and closing stops it', async () => {
    const user = userEvent.setup();
    ui({ items: [], scentIdeas: [{ id: 'i', name: 'Rose absolute', position: 'heart' }] });
    expect(screen.getByText(l.lAmountsNudge)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: l.lAmountsGo }));
    expect(screen.getByRole('dialog', { name: l.lAmountsTitle })).toBeInTheDocument();
    await user.click(start());
    expect(kids.jarvis.queuedPrompt.text).toContain(l.lAmountsPrompt);
    const { signal, onDone } = kids.jarvis.queuedPrompt.run;
    await user.keyboard('{Escape}');
    expect(signal.aborted).toBe(true);
    act(() => onDone({ kind: 'stopped' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await menu(user, l.lMore, l.lStartOver);
    expect(screen.getByRole('dialog', { name: l.lStartOverTitle })).toHaveTextContent(l.lStartOverHelp);
    await user.click(start());
    expect(kids.jarvis.queuedPrompt.text).not.toContain(l.lAmountsPrompt);
    act(() => kids.jarvis.queuedPrompt.run.onDone({ kind: 'applied', count: 2 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: l.lAskLumen }));
    expect(kids.jarvis.open).toBe(true);
  });

  test('changes by Lumen keep the layer you chose and can be undone', async () => {
    const user = userEvent.setup();
    ui({ items: [{ ...ITEMS[0], layer: 'heart' as const }, ...ITEMS.slice(1), { material_id: 'berg', grams: 0, flag: null, layer: 'heart' as const }] });
    await press(user, 'Rose absolute', l.lLeaveOut);
    expect(kids.jarvis.currentItems[1]).toMatchObject({ material_id: 'rose', muted: true });
    expect(await kids.jarvis.onApplyActions([])).toBeUndefined();
    let token: Any;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([
        { t: 'upsert_line', material_id: 'child', grams: 2 },
        { t: 'remove_line', material_id: 'odd' },
        { t: 'set_category', category: '5A' },
        { t: 'set_concentrate', concentrate_pct: 99 },
        { t: 'set_concentrate', concentrate_pct: 20.04 },
        { t: 'fill_solvent' },
      ]);
    });
    expect(grams('Bergamot 10%').value).toBe('2');
    gone('Mystery base');
    expect(kids.whole).toMatchObject({ category: '5A', pct: 20 });
    expect(kids.choose.chosen.find((s: Any) => s.name === 'Bergamot').tier).toBe('heart');
    await act(async () => token.restore());
    expect(grams('Mystery base').value).toBe('0.5');
    expect(kids.jarvis.productPct).toBe(18);
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen change undone');
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'set_concentrate', concentrate_pct: 0.1 }]);
    });
    expect(kids.jarvis.productPct).toBe(18);
    await act(async () => token.restore());
  });

  test('what Lumen fills in about a material is applied, remembered and put back; failures are skipped', async () => {
    acts.patchMaterialMeta
      .mockResolvedValueOnce({ ok: true, before: { note_position: null } })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false });
    ui();
    let token: Any;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([
        { t: 'update_material', material_id: 'odd', patch: { note_position: 'heart' } },
        { t: 'update_material', material_id: 'odd', patch: { odor_desc: 'warm' } },
        { t: 'update_material', material_id: 'rose', patch: { odor_desc: 'rosy' } },
      ]);
    });
    expect(screen.queryByRole('region', { name: l.lNoLayer })).toBeNull();
    expect(kids.jarvis.hasMissingMeta).toBe(true);
    await act(async () => token.restore());
    expect(acts.patchMaterialMeta).toHaveBeenLastCalledWith('odd', { note_position: null });
    expect(screen.getByRole('region', { name: l.lNoLayer })).toBeInTheDocument();
    cleanup();
    ui({ materials: [mat('a', 'Full', { note_position: 'top' })], items: [{ material_id: 'a', grams: 1, flag: null }] });
    expect(kids.jarvis.hasMissingMeta).toBe(false);
  });
});

describe('LabEditor: asking Lumen for scents', () => {
  const fetchMock = vi.fn();
  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  const ask = async (text = 'warm') => {
    let out: Any;
    await act(async () => {
      out = await kids.choose.onAsk(text);
    });
    return out;
  };

  test('sends the scents you have with a layer, and gives back picks with a reason', async () => {
    ui();
    const notes = [{ name: 'Rose absolute', position: 'heart', family: null, reason: 'soft' }];
    reply(200, { notes, say: 'Here', reasoning: 'why', contextUsed: ['a'], model: 'm' });
    expect(await ask('w'.repeat(500))).toEqual({ picks: notes, note: { say: 'Here', reasoning: 'why', contextUsed: ['a'], model: 'm' } });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toMatchObject({ task: 'scent_tree', mode: 'suggest', formulaId: 'f1', brief: 'Rainy day', moodboardNotes: [] });
    expect(sent.instruction).toHaveLength(400);
    expect(sent.currentTree).toEqual([{ name: 'Bergamot', position: 'top', family: 'citrus' }, { name: 'Rose absolute', position: 'heart', family: 'bloemig' }, { name: 'Iso E Super', position: 'base', family: 'houtig' }]);
    reply(200, { notes });
    expect((await ask()).note).toEqual({ say: '', model: null });
  });

  test('no permission, an error, nothing found, no connection; without notes or a family', async () => {
    ui({ version: { ...VERSION, id: 'vq', notes: null }, items: [{ material_id: 'ros2', grams: 1, flag: null }], materials: [...MATS, mat('ros2', 'Plain', { note_position: 'heart' })] });
    ai.requestAiNotice.mockResolvedValueOnce(false);
    expect(await ask()).toBeNull();
    reply(429, 'not json');
    expect((await ask()).error).toEqual(expect.any(String));
    reply(200, { notes: [] });
    expect(await ask()).toEqual({ error: l.lAiNone });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await ask()).toEqual({ error: l.lAiOff });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ brief: '', currentTree: [{ family: null }] });
  });
});

describe('LabEditor: voice', () => {
  const say = async (commands: unknown[], unknown: string[] = []) => {
    voice.parse.mockReturnValueOnce({ commands, unknown });
    let out: Any;
    await act(async () => {
      out = await kids.jarvis.onVoice('spoken');
    });
    return out;
  };

  test('clear commands go straight onto the scale and can be undone', async () => {
    ui();
    const out = await say(
      [
        { t: 'add', id: 'iso', amount: 2, unit: 'g' },
        { t: 'add', id: 'child', amount: 500, unit: 'mg' },
        { t: 'add', id: 'berg', amount: 3, unit: 'drop' },
        { t: 'add', id: 'rose', amount: 1, unit: 'drop' },
        { t: 'set', id: 'odd', amount: 0, unit: 'g' },
        { t: 'set', id: 'dpg', amount: 2, unit: 'g' },
        { t: 'remove', id: 'dpg' },
      ],
      ['make it greener'],
    );
    expect(voice.parse).toHaveBeenCalledWith('spoken', expect.arrayContaining([{ id: 'iso', name: 'Iso E Super' }]), new Set(['berg', 'rose', 'iso', 'odd', 'dpg']));
    expect(out.applied).toEqual([
      '+2 g Iso E Super',
      '+500 mg Bergamot 10%',
      '+3 drops Bergamot',
      '+1 drop Rose absolute',
      'Mystery base at 0 g',
      'DPG at 2 g',
      'DPG removed',
    ]);
    expect(out.unknown).toEqual(['make it greener']);
    expect(grams('Iso E Super').value).toBe('7');
    expect(grams('Bergamot 10%').value).toBe('0.5');
    expect(grams('Bergamot').value).toBe('1.128');
    expect(grams('Rose absolute').value).toBe('2.045');
    gone('DPG');
    await act(async () => out.undo.restore());
    expect(toast.flash).toHaveBeenLastCalledWith('Spoken change undone');
    expect(grams('DPG').value).toBe('1');
  });

  test('scaling and product choices: presets, fallbacks, oil, plain percentages and out-of-range values', async () => {
    ui({ concentrations: [{ label: 'EDT', pct: 10 }, { label: 'Light', pct: 4 }] });
    let out = await say([{ t: 'scale', grams: 20 }]);
    expect(out.applied).toEqual(['Scaled to 20 g']);
    out = await say([{ t: 'product', preset: 'edt' }]);
    expect(out.applied).toEqual(['EDT 10%']);
    expect(kids.jarvis.productPct).toBe(10);
    out = await say([{ t: 'product', preset: 'edc' }, { t: 'product', kind: 'oil' }]);
    expect(out.applied).toEqual(['EDC 5%', 'Oil 20%']);
    expect(kids.batch.initial).toEqual({ kind: 'oil', pct: 20, carrierId: 'jo' });
    out = await say([{ t: 'product', pct: 80 }, { t: 'product', pct: 12.34 }, { t: 'product', kind: 'oil' }]);
    expect(out.applied).toEqual(['Oil 12.3%', 'Oil 12.3%']);
    out = await say([{ t: 'product', kind: 'spray' }]);
    expect(out.applied).toEqual(['Concentration 18%']);
    expect(kids.batch.initial).toEqual({ kind: 'spray', pct: 18, carrierId: 'eth' });
    out = await say([]);
    expect(out).toEqual({ applied: [], unknown: [], undo: undefined });
  });

  test('a carrier that no longer fits is swapped; none is left when nothing fits', async () => {
    ui({ materials: MATS.filter((m) => m.id !== 'jo') });
    let out = await say([{ t: 'product', kind: 'oil', pct: 15 }]);
    expect(kids.batch.initial).toEqual({ kind: 'oil', pct: 15, carrierId: null });
    out = await say([{ t: 'product', kind: 'spray' }]);
    expect(out.applied).toEqual(['Concentration 18%']);
    expect(kids.batch.initial.carrierId).toBe('eth');
  });
});

describe('LabEditor: what the batch and round dialogs get', () => {
  test('lines per material with effective IFRA, carriers, money and safe strength', async () => {
    ui({
      materials: [
        ...MATS,
        mat('srv', 'Server checked', { note_position: 'base', eff_ifra: { basis: 'ifra51', limits: { '4': 5 }, indicative: false, prohibited: false, specification: false, matchedName: 'X', matchedCas: null, fcfHint: false, constituents: [], reason: null } }),
        mat('nos', 'No standard', { note_position: 'base', ifra_amendment: 'none' } as Partial<MaterialRow>),
        mat('ban', 'Banned', { note_position: 'top', ifra: { '4': 0 } }),
      ],
      items: [
        ...ITEMS,
        { material_id: 'berg', grams: 0.5, flag: null },
        { material_id: 'srv', grams: 1, flag: null },
        { material_id: 'nos', grams: 1, flag: null },
        { material_id: 'ban', grams: 1, flag: null },
        { material_id: 'child', grams: 0, flag: null },
        { material_id: 'gone', grams: 1, flag: null },
      ],
      annexByMaterial: { berg: [{ cas: 'B1', pct: 1 }] },
      defaults: { defaultBottleMl: 50 } as Any,
    });
    const lines = kids.batch.lines as Any[];
    expect(lines.map((l) => [l.id, l.grams])).toEqual([
      ['berg', 1.5],
      ['rose', 2],
      ['iso', 5],
      ['odd', 0.5],
      ['dpg', 1],
      ['srv', 1],
      ['nos', 1],
      ['ban', 1],
    ]);
    const by = Object.fromEntries(lines.map((l) => [l.id, l]));
    expect(by.berg.eff.basis).toBe('yours');
    expect(by.berg.composition).toHaveLength(2);
    expect(by.rose.composition).toBeNull();
    expect(by.odd.eff).toMatchObject({ basis: 'not_verified', reason: 'no_match', prohibited: false });
    expect(by.nos.eff).toMatchObject({ basis: 'no_standard', reason: null });
    expect(by.srv.eff.matchedName).toBe('X');
    expect(by.ban.eff.prohibited).toBe(true);
    expect(kids.batch.zeroLines).toBe(1);
    expect(kids.batch.maxPct).toBe(0);
    expect(kids.batch.defaultBottleMl).toBe(50);
    expect(kids.batch.solvents).toEqual([
      { id: 'eth', name: 'Perfumer’s alcohol', pricePerG: 0.005, stock: null, inci: 'ALCOHOL' },
      { id: 'dpg', name: 'DPG', pricePerG: null, stock: null, inci: null },
      { id: 'jo', name: 'Jojoba oil', pricePerG: null, stock: null, inci: null },
    ]);
    expect(kids.batch.money(1.5)).toBe('€1.50');
    expect(kids.round.lines.map((l: Any) => [l.material_id, l.tier])).toEqual([
      ['berg', 'top'],
      ['rose', 'heart'],
      ['iso', 'base'],
      ['odd', null],
      ['dpg', null],
      ['srv', 'base'],
      ['nos', 'base'],
      ['ban', 'top'],
    ]);
    expect(kids.round.library.map((m: Any) => m.name).slice(0, 3)).toEqual(['Banned', 'Bergamot', 'Bergamot 10%']);
  });

  test('an unknown currency falls back to a plain number; a safe formula has no strength cap', () => {
    ui({ currency: 'NOPE!', items: [{ material_id: 'odd', grams: 0.1, flag: null }] });
    expect(kids.batch.money(2)).toBe('2.00');
    expect(kids.batch.maxPct).toBeNull();
    expect(kids.batch.defaultBottleMl).toBe(30);
  });

  test('adding perfumer’s alcohol from the batch dialog', async () => {
    ui({ materials: MATS.filter((m) => m.id !== 'eth'), version: { ...VERSION, id: 'vAlc', solvent: null } });
    expect(kids.batch.initial.carrierId).toBeNull();
    let id: unknown;
    await act(async () => {
      id = await kids.batch.onAddAlcohol();
    });
    expect(id).toBe('eth');
    expect(kids.batch.initial.carrierId).toBe('eth');
    expect(nav.router.refresh).toHaveBeenCalled();
    acts.ensureAlcohol.mockResolvedValueOnce({ ok: false });
    await act(async () => {
      id = await kids.batch.onAddAlcohol();
    });
    expect(id).toBeNull();
    expect(toast.flash).toHaveBeenLastCalledWith('Couldn’t add perfumer’s alcohol. Try again.', undefined, 'bad');
    acts.ensureAlcohol.mockResolvedValueOnce({ ok: true });
    await act(async () => {
      id = await kids.batch.onAddAlcohol();
    });
    expect(id).toBeNull();
  });
});

describe('LabEditor: window events', () => {
  test('#make-batch, hash changes and window events open the dialogs; Escape closes the batch dialog', async () => {
    window.location.hash = '#make-batch';
    ui();
    expect(screen.getByTestId('batch')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('batch')).not.toBeInTheDocument();
    window.location.hash = '#other';
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(screen.queryByTestId('batch')).not.toBeInTheDocument();
    window.location.hash = '#make-batch';
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(screen.getByTestId('batch')).toBeInTheDocument();
    act(() => kids.batch.onClose());
    act(() => void window.dispatchEvent(new Event('scentlab:open-batch')));
    expect(screen.getByTestId('batch')).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('scentlab:open-round')));
    expect(screen.getByTestId('round')).toBeInTheDocument();
    act(() => kids.round.onClose());
    expect(screen.queryByTestId('round')).not.toBeInTheDocument();
  });

  test('a batch offer from Lumen opens Make a batch, only for this formula', () => {
    ui();
    const tabs = vi.fn();
    window.addEventListener('scentlab:atelier-tab', tabs);
    act(() => void offerToPage({ kind: 'make_batch', formulaId: 'other' }));
    expect(kids.batch.open).toBe(false);
    act(() => void offerToPage({ kind: 'make_batch', formulaId: 'f1' }));
    expect(kids.batch.open).toBe(true);
    expect(tabs).toHaveBeenCalledTimes(1);
    window.removeEventListener('scentlab:atelier-tab', tabs);
  });
});

describe('LabEditor: saved accords', () => {
  const ACC = { id: 'a1', name: 'Woody base', items: [{ material_id: 'iso', grams: 3 }, { material_id: 'berg', grams: 1 }], created_at: '2026-12-01' };
  const save = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.type(screen.getByRole('textbox', { name: l.lAccName }), name);
    await user.click(screen.getByRole('button', { name: l.lSave }));
  };

  test('keeps the scents with a weight, without solvent; a failure leaves the dialog open', async () => {
    const user = userEvent.setup();
    ui({ savedAccords: [ACC] });
    await menu(user, l.lMore, l.lAccSave);
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await save(user, 'Mine');
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Could not save accord.', undefined, 'bad'));
    await user.click(screen.getByRole('button', { name: l.lSave }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const saved = acts.saveUserAccords.mock.lastCall![0] as Any[];
    expect(saved.map((a) => a.name)).toEqual(['Mine', 'Woody base']);
    expect(saved[0].items).toEqual([{ material_id: 'berg', grams: 1 }, { material_id: 'rose', grams: 2 }, { material_id: 'iso', grams: 5 }, { material_id: 'odd', grams: 0.5 }]);
    expect(kids.choose.accords).toHaveLength(2);
    expect(toast.flash).toHaveBeenLastCalledWith('Accord “Mine” saved');
  });

  test('without crypto.randomUUID it gets a time-based id; an emptied formula has nothing to keep', async () => {
    const user = userEvent.setup();
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      ui();
      await menu(user, l.lMore, l.lAccSave);
      await save(user, 'Old browser');
      await waitFor(() => expect(acts.saveUserAccords).toHaveBeenCalled());
      expect((acts.saveUserAccords.mock.calls[0][0] as Any[])[0].id).toMatch(/^acc_\d+$/);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
    }
    acts.saveUserAccords.mockClear();
    await menu(user, l.lMore, l.lAccSave);
    act(() => ['i0', 'i1', 'i2', 'i3'].forEach((key) => kids.choose.onRemove(key)));
    for (const key of ['i0', 'i1', 'i2', 'i3']) act(() => kids.choose.onRemove(key));
    await save(user, 'Nothing');
    expect(acts.saveUserAccords).not.toHaveBeenCalled();
  });

  test('adding one adds to scents you have and brings the rest', async () => {
    ui({ items: [{ material_id: 'iso', grams: 1, flag: null }, { material_id: 'odd', grams: 0, flag: null }], scentIdeas: [{ id: 'x', name: 'Bergamot 10%', position: 'top' }] });
    act(() => kids.choose.onInsertAccord({ ...ACC, items: [...ACC.items, { material_id: 'gone', grams: 2 }, { material_id: 'odd', grams: 0 }] }, 2));
    expect([grams('Iso E Super').value, grams('Bergamot').value]).toEqual(['2.5', '0.5']);
    expect(kids.choose.message).toBe('Woody base (2 g) added');
    act(() => kids.choose.onInsertAccord({ ...ACC, items: [{ material_id: 'child', grams: 1 }] }, 1));
    expect(grams('Bergamot 10%').value).toBe('1');
  });

  test('deleting one can be undone in the dialog; failures say so', async () => {
    ui({ savedAccords: [ACC] });
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await act(async () => kids.choose.onDeleteAccord('a1'));
    expect(kids.choose).toMatchObject({ message: l.lAccFail, accords: [ACC] });
    await act(async () => kids.choose.onDeleteAccord('a1'));
    expect(kids.choose).toMatchObject({ message: 'Accord “Woody base” deleted', accords: [], canUndo: true });
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await act(async () => kids.choose.onUndo());
    expect(kids.choose.accords).toEqual([]);
    await act(async () => kids.choose.onUndo());
    expect(kids.choose).toMatchObject({ message: l.lUndone, accords: [ACC], canUndo: false });
  });
});

describe('LabEditor: in Dutch', () => {
  const nlui = (over: Partial<Props> = {}) => ui({ locale: 'nl', L: N, ...over });

  test('the formula, clamping, a missing carrier and failures', async () => {
    nlui({ materials: MATS.filter((m) => m.id !== 'eth'), version: { ...VERSION, id: 'vE', solvent: null } });
    expect(screen.getByRole('region', { name: 'Oplosmiddel' })).toBeInTheDocument();
    act(() => kids.whole.onLowerAll());
    expect(toast.flash).toHaveBeenLastCalledWith('1 grondstof begrensd op IFRA 4');
    acts.ensureAlcohol.mockResolvedValueOnce({ ok: false });
    await act(async () => void (await kids.batch.onAddAlcohol()));
    expect(toast.flash).toHaveBeenLastCalledWith('Parfumalcohol toevoegen lukte niet. Probeer opnieuw.', undefined, 'bad');
    cleanup();
    nlui({ materials: [...MATS, mat('oak', 'Oakmoss', { note_position: 'base', ifra: { '4': 0.1 } })], items: [ITEMS[0], { material_id: 'oak', grams: 1, flag: null }] });
    act(() => kids.whole.onLowerAll());
    expect(toast.flash).toHaveBeenLastCalledWith('2 grondstoffen begrensd op IFRA 4');
  });

  test('voice, Lumen and accords speak Dutch', async () => {
    const user = userEvent.setup();
    nlui({ materials: MATS.filter((m) => m.id !== 'jo') });
    voice.parse.mockReturnValueOnce({
      commands: [
        { t: 'add', id: 'berg', amount: 1, unit: 'drop' },
        { t: 'add', id: 'rose', amount: 3, unit: 'drop' },
        { t: 'set', id: 'odd', amount: 1, unit: 'g' },
        { t: 'remove', id: 'dpg' },
        { t: 'scale', grams: 20 },
        { t: 'product', kind: 'oil' },
      ],
      unknown: [],
    });
    let out: Any;
    await act(async () => {
      out = await kids.jarvis.onVoice('x');
    });
    voice.parse.mockReturnValueOnce({ commands: [{ t: 'product', kind: 'spray' }], unknown: [] });
    let next: Any;
    await act(async () => {
      next = await kids.jarvis.onVoice('y');
    });
    expect([...out.applied, ...next.applied]).toEqual(['+1 druppel Bergamot', '+3 druppels Rose absolute', 'Mystery base op 1 g', 'DPG weg', 'Geschaald naar 20 g', 'Olie 20%', 'Concentratie 18%']);
    await act(async () => out.undo.restore());
    expect(toast.flash).toHaveBeenLastCalledWith('Ingesproken aanpassing teruggedraaid');
    let token: Any;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'set_category', category: '5A' }]);
    });
    await act(async () => token.restore());
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen-aanpassing teruggedraaid');
    await menu(user, 'Meer', 'Bewaar als akkoord…');
    await user.type(screen.getByRole('textbox', { name: 'Naam' }), 'Hout');
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: 'Bewaren' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Akkoord bewaren mislukt.', undefined, 'bad'));
    await user.click(screen.getByRole('button', { name: 'Bewaren' }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith('Akkoord “Hout” bewaard'));
  });
});

describe('LabEditor: odd data', () => {
  test('empty weights and double lines are fine for voice, Lumen and batches', async () => {
    ui({ items: [...ITEMS, { material_id: 'berg', grams: 0, flag: null }, { material_id: '', grams: 0, flag: null }], scentIdeas: [{ id: 'x', name: 'Bergamot 10%', position: 'top' }] });
    voice.parse.mockReturnValueOnce({ commands: [{ t: 'add', id: 'child', amount: 1, unit: 'g' }], unknown: ['x'] });
    await act(async () => void (await kids.jarvis.onVoice('x')));
    expect(grams('Bergamot 10%').value).toBe('1');
    await act(async () => void (await kids.jarvis.onApplyActions([{ t: 'set_flag', material_id: 'iso', flag: 'weak' }])));
    expect(screen.getAllByRole('textbox', { name: `${L.colGrams}: Bergamot` })).toHaveLength(2);
    expect(kids.batch.zeroLines).toBe(1);
  });

  test('a scent without any pure aroma has no share in the families; an empty allergen list is known, not missing', () => {
    ui({ materials: [mat('nil', 'Nothing in it', { family: 'citrus', dilution_pct: 0, allergens: [] })], items: [{ material_id: 'nil', grams: 1, flag: null }] });
    expect(kids.whole.families).toEqual([]);
    expect(kids.batch.lines[0].composition).toEqual([]);
  });
});
