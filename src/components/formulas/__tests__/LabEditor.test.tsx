// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import type { MaterialRow } from '@/lib/types/materials';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);

const acts = vi.hoisted(() => ({
  saveVersion: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean }> => ({ ok: true })),
  newVersion: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; version?: number }> => ({ ok: true, version: 3 })),
  ensureAlcohol: vi.fn(async (): Promise<{ ok: boolean; id?: string }> => ({ ok: true, id: 'eth' })),
  patchMaterialMeta: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean; before?: Record<string, unknown> }> => ({ ok: true, before: { odor_desc: null } })),
  saveUserAccords: vi.fn(async (..._a: unknown[]): Promise<{ ok: boolean }> => ({ ok: true })),
  labVersionState: vi.fn(async (..._a: unknown[]) => ({ lockedAt: null as string | null, reason: null as 'approved' | 'batch' | null })),
}));
vi.mock('@/app/actions/formulas', () => acts);

const toast = vi.hoisted(() => ({ flash: vi.fn() }));
vi.mock('@/components/common/useToast', () => ({ useToast: () => ({ flash: toast.flash, node: null }) }));

const voice = vi.hoisted(() => ({ parse: vi.fn((..._a: unknown[]) => ({ commands: [] as unknown[], unknown: [] as string[] })) }));
vi.mock('@/lib/lab/voice', () => ({ parseVoice: voice.parse }));

/* Zware kinderen worden stand-ins die hun props bewaren, zodat de test hun callbacks direct kan aanroepen. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const kids = vi.hoisted(() => ({
  organ: null as Any,
  jarvis: null as Any,
  accords: null as Any,
  round: null as Any,
  batch: null as Any,
  timeline: null as Any,
  pyramid: null as Any,
  pickers: {} as Record<string, Any>,
}));
vi.mock('@/components/formulas/MaterialOrgan', async (orig) => ({
  ...(await orig<object>()),
  default: (p: Any) => {
    kids.organ = p;
    return <div data-testid="organ" />;
  },
}));
vi.mock('@/components/formulas/LabJarvisDrawer', async (orig) => ({
  ...(await orig<object>()),
  default: (p: Any) => {
    kids.jarvis = p;
    return <div data-testid="jarvis" data-open={String(p.open)} />;
  },
}));
vi.mock('@/components/formulas/AccordsDialog', () => ({
  default: (p: Any) => {
    kids.accords = p;
    return p.open ? <div data-testid="accords" /> : null;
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
vi.mock('@/components/formulas/EvaporationTimeline', () => ({
  default: (p: Any) => {
    kids.timeline = p;
    return <div data-testid="timeline" />;
  },
}));
vi.mock('@/components/formulas/lab/NotesPyramid', () => ({
  default: (p: Any) => {
    kids.pyramid = p;
    return <div data-testid="pyramid" />;
  },
}));
vi.mock('@/components/materials/MaterialPicker', () => ({
  default: (p: Any) => {
    kids.pickers[p.id] = p;
    return (
      <span>
        <select aria-label={`picker ${p.id}`} value={p.value} onChange={(e) => p.onChange(e.target.value)}>
          <option value="">-</option>
          {p.options.map((o: Any) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={p.onCancel}>
          cancel {p.id}
        </button>
      </span>
    );
  },
}));

import LabEditor from '@/components/formulas/LabEditor';
import { nav } from '@/test/nav';
import { offerToPage } from '@/components/ai/useOffer';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;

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
const undoBtn = () => screen.getByRole('button', { name: 'Undo' });
const redoBtn = () => screen.getByRole('button', { name: 'Redo' });
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

beforeEach(() => {
  nav.reset();
  window.location.hash = '';
  for (const k of Object.keys(kids.pickers)) delete kids.pickers[k];
});

describe('LabEditor: the scale', () => {
  test('groups rows by tier with totals, flags, stock shortage and an IFRA clamp', async () => {
    const user = userEvent.setup();
    ui();
    expect(screen.getByRole('heading', { name: L.labBoardTitle })).toBeInTheDocument();
    expect(screen.getByText('Top notes')).toBeInTheDocument();
    expect(screen.getByText('Heart notes')).toBeInTheDocument();
    expect(screen.getByText('Base notes')).toBeInTheDocument();
    expect(screen.getByText('No position')).toBeInTheDocument();
    expect(screen.getByText('Solvent')).toBeInTheDocument();
    expect(grams('Bergamot').value).toBe('1');
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(screen.getByText(/short \(0\.50g\)/)).toBeInTheDocument();
    // IFRA over: clamp button on the row
    const clamp = screen.getByRole('button', { name: /^Clamp \d/ });
    await user.click(clamp);
    expect(Number(grams('Bergamot').value)).toBeLessThan(1);
    await user.click(undoBtn());
    expect(grams('Bergamot').value).toBe('1');
    await user.click(redoBtn());
    expect(Number(grams('Bergamot').value)).toBeLessThan(1);
    // clear the flag
    await user.click(screen.getByRole('button', { name: new RegExp(`^${L.flagWeak}`) }));
    expect(screen.queryByRole('button', { name: new RegExp(`^${L.flagWeak}`) })).not.toBeInTheDocument();
  });

  test('photos view: a tap goes to the row, plus opens the organ on that layer; the largest share comes first', async () => {
    const user = userEvent.setup();
    ui({ items: [{ material_id: 'child', grams: 0, flag: null }, ...ITEMS, { material_id: 'berg', grams: 0, flag: null }] });
    await user.click(screen.getByRole('button', { name: 'Photos' }));
    const pyramid = screen.getByRole('region', { name: 'Scent pyramid' });
    const [first, ...rest] = within(pyramid).getAllByRole('button', { name: /Bergamot/ });
    expect(first).toHaveTextContent('16%');
    expect(rest.map((b) => b.textContent)).toEqual(['Bergamot 10%bergamotnot weighed yet', 'Bergamotbergamotnot weighed yet']);
    await user.click(within(pyramid).getByRole('button', { name: /Iso E Super/ }));
    await wait(30);
    expect(document.activeElement).toBe(grams('Iso E Super'));
    await user.click(within(pyramid).getByRole('button', { name: `Add a scent to ${L.noteBase}` }));
    expect(kids.organ).toMatchObject({ tierFilter: 'base', startView: 'photos' });
    expect(screen.getByText('Top notes')).toBeInTheDocument();
    /* Eén gekozen: het paneel gaat dicht en je typt meteen de grammen. */
    act(() => kids.organ.onAdd('odd'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toHaveAttribute('id', expect.stringMatching(/^lab-g-l/)));
    expect(document.cookie).toContain('lab-view=photos');
  });

  test('typing grams is one step to undo, per line', async () => {
    const user = userEvent.setup();
    ui({ initialView: 'list' });
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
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
  });

  test('list view shows the tier inline; editing grams validates on blur', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Top notes')).not.toBeInTheDocument();
    expect(screen.getAllByText(L.noteTop).length).toBeGreaterThan(0);
    const g = grams('Iso E Super');
    await user.clear(g);
    await user.type(g, 'abc');
    await user.tab();
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
    expect(g).toHaveAttribute('aria-invalid', 'true');
    await user.clear(g);
    await user.type(g, '4');
    expect(screen.queryByText(L.errMatNum)).not.toBeInTheDocument();
    await user.tab();
    expect(g).toHaveAttribute('aria-invalid', 'false');
  });

  test('row details: odour, strength, stock, IFRA max, typical dose, nudges and set position', async () => {
    const user = userEvent.setup();
    ui({ dropsPerMl: 0 });
    const toggles = screen.getAllByRole('button', { name: 'Toggle details' });
    await user.click(toggles[0]); // Bergamot (top tier first)
    expect(screen.getByText('Fresh citrus')).toBeInTheDocument();
    expect(screen.getByText(L.strength)).toBeInTheDocument();
    expect(screen.getByText(/Stock: 0\.50g/)).toBeInTheDocument();
    expect(screen.getByText(/IFRA max/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+10%' }));
    expect(grams('Bergamot').value).toBe('1.1');
    await user.click(screen.getByRole('button', { name: '−10%' }));
    expect(grams('Bergamot').value).toBe('0.99');
    await user.click(screen.getByRole('button', { name: '+1 drop' }));
    expect(grams('Bergamot').value).toBe('1.84');
    await user.click(screen.getByRole('button', { name: '+0.1 g' }));
    await user.click(screen.getByRole('button', { name: '+0.5 g' }));
    expect(grams('Bergamot').value).toBe('2.44');
    // collapse, open Mystery base: no position link
    await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[0]);
    expect(screen.queryByText('Fresh citrus')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[3]);
    expect(screen.getByRole('link', { name: 'Set position' })).toHaveAttribute('href', '/app/materials/edit/odd');
  });

  test('a row makes a dilution, in the solvent of the formula or else ethanol', async () => {
    const user = userEvent.setup();
    for (const solvent of ['dpg', '']) {
      const view = ui({ version: { ...VERSION, id: 'dil', solvent } });
      await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[0]);
      await user.click(screen.getByRole('button', { name: 'Make a dilution…' }));
      expect(screen.getByRole('dialog', { name: 'Dilute Bergamot' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      view.unmount();
    }
  });

  test('mute and unmute rows; remove a row', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getAllByRole('button', { name: 'Mute' })[0]);
    expect(screen.getByText('muted')).toBeInTheDocument();
    expect(pct('Bergamot')).toBeDisabled();
    expect(pct('Bergamot').value).toBe('0');
    await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[0]);
    expect(screen.queryByText('Quick nudge:')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(screen.queryByText('muted')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Mute' })[1]);
    await user.click(screen.getByRole('button', { name: /1 muted \(unmute all\)/ }));
    expect(screen.queryByText('muted')).not.toBeInTheDocument();
    // remove a muted, focused row
    await user.click(screen.getAllByRole('button', { name: 'Mute' })[0]);
    await user.click(screen.getByRole('button', { name: `${L.removeLine}: Bergamot` }));
    expect(screen.queryByRole('textbox', { name: `${L.colGrams}: Bergamot` })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${L.removeLine}: Rose absolute` }));
    expect(screen.queryByText('muted')).not.toBeInTheDocument();
  });
});

describe('LabEditor: version lock', () => {
  test('without props it asks the server; an approved version is read-only', async () => {
    acts.labVersionState.mockResolvedValueOnce({ lockedAt: '2026-12-01', reason: 'approved' });
    ui({ lock: undefined });
    expect(await screen.findByText(L.bLockedApproved)).toBeInTheDocument();
    expect(acts.labVersionState).toHaveBeenCalledWith(expect.stringMatching(/^v/));
    expect(kids.batch.readOnly).toBe(true);
    expect(screen.getAllByRole('button', { name: L.newVersion })).toHaveLength(1);
    expect(grams('Bergamot')).toBeDisabled();
    /* Kijken mag altijd. */
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    expect(screen.getByRole('button', { name: 'Photos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /Add a scent to/ })).toBeNull();
    // Lumen and the organ refuse changes
    let token: unknown;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'clear' }]);
    });
    expect(token).toBeUndefined();
    expect(toast.flash).toHaveBeenCalledWith(L.bLockedErr);
    toast.flash.mockClear();
    await userEvent.setup().click(screen.getByRole('button', { name: /Scent organ/ }));
    act(() => kids.organ.onAdd('child'));
    expect(toast.flash).toHaveBeenCalledWith(L.bLockedErr);
    // dialogs never save a locked version
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(await kids.round.beforeCreate()).toBe(true);
  });

  test('a lock from a weighed batch: a given lock is not asked for', async () => {
    ui({ lock: { lockedAt: '2026-12-02', reason: 'batch' }, lastBatch: { kind: 'spray', pct: 20, carrierId: 'eth' } });
    expect(screen.getByText(L.bLockedBatch)).toBeInTheDocument();
    expect(acts.labVersionState).not.toHaveBeenCalled();
    expect(kids.batch.lastBatch).toEqual({ kind: 'spray', pct: 20, carrierId: 'eth' });
  });

  test('a failed or late answer changes nothing', async () => {
    acts.labVersionState.mockRejectedValueOnce(new Error('offline'));
    ui({ lock: undefined });
    await wait(10);
    expect(screen.queryByText(L.bLockedBatch)).not.toBeInTheDocument();
    cleanup();
    let resolve!: (v: { lockedAt: string; reason: 'batch' }) => void;
    acts.labVersionState.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { unmount } = ui({ lock: undefined });
    unmount();
    await act(async () => resolve({ lockedAt: 'x', reason: 'batch' }));
  });

  test('a lock arriving while you edit: no autosave, the new-version button explains, percent edits are dropped', async () => {
    const user = userEvent.setup();
    let resolve!: (v: { lockedAt: string; reason: 'approved' }) => void;
    acts.labVersionState.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    ui({ lock: undefined });
    await user.clear(pct('Rose absolute'));
    await user.type(pct('Rose absolute'), '30');
    await act(async () => resolve({ lockedAt: 'x', reason: 'approved' }));
    fireEvent.blur(pct('Rose absolute'));
    expect(grams('Rose absolute').value).toBe('2');
    // something marks the formula changed (adding alcohol from the batch dialog): autosave stays quiet
    await act(async () => void (await kids.batch.onAddAlcohol()));
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    toast.flash.mockClear();
    await user.click(screen.getByRole('button', { name: L.bNewVersion }));
    expect(toast.flash).toHaveBeenCalledWith(L.bLockedErr);
    expect(acts.newVersion).not.toHaveBeenCalled();
  });
});

describe('LabEditor: undo, keyboard and window events', () => {
  test('Ctrl+Z and Ctrl+Shift+Z outside fields; ignored with Alt, in fields, for other keys or empty stacks', async () => {
    const user = userEvent.setup();
    ui();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: 'z' });
    await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[2]);
    await user.click(screen.getByRole('button', { name: '+0.5 g' }));
    expect(grams('Iso E Super').value).toBe('5.5');
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, altKey: true });
    fireEvent.keyDown(grams('Iso E Super'), { key: 'z', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'y', metaKey: true });
    expect(grams('Iso E Super').value).toBe('5.5');
    fireEvent.keyDown(document.body, { key: 'Z', metaKey: true });
    expect(grams('Iso E Super').value).toBe('5');
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(grams('Iso E Super').value).toBe('5.5');
    // two presses before a render: the second finds an empty stack
    act(() => {
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    });
    expect(grams('Iso E Super').value).toBe('5');
    act(() => {
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
      fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true, shiftKey: true });
    });
    expect(grams('Iso E Super').value).toBe('5.5');
  });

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
});

describe('LabEditor: the scent organ and adding materials', () => {
  test('open from the ribbon or a tier; add, focus existing, collapse, Escape', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: /Scent organ/ }));
    expect(kids.organ.tierFilter).toBe('all');
    expect(kids.jarvis.hidden).toBe(true);
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(kids.jarvis.hidden).toBe(false);
    await user.click(screen.getByRole('button', { name: L.noteHeart }));
    expect(kids.organ.tierFilter).toBe('heart');
    await wait(80);
    act(() => kids.organ.onTierFilterChange('base'));
    expect(kids.organ.tierFilter).toBe('base');
    act(() => kids.organ.onFocusExisting('nope'));
    expect(kids.jarvis.hidden).toBe(true);
    act(() => kids.organ.onFocusExisting('iso'));
    expect(kids.jarvis.hidden).toBe(false);
    await wait(30);
    expect(document.activeElement).toBe(grams('Iso E Super'));
    await user.click(screen.getByRole('button', { name: /Scent organ/ }));
    act(() => kids.organ.onCollapse());
    expect(kids.jarvis.hidden).toBe(false);
    // the organ item list knows what is in the formula, stock and knowledge hints
    const iso = kids.organ.items.find((i: Any) => i.id === 'iso');
    expect(iso).toMatchObject({ inFormula: true, formulaGrams: 5, stock: 100, familyLabel: 'Woody' });
    expect(iso.roleHint).toMatch(/^backbone · typ\. 5–30% — /);
    expect(kids.organ.items.find((i: Any) => i.id === 'odd')).toMatchObject({ roleHint: null, stock: null, inFormula: true });
  });

  test('quick add and the organ add a row and focus it; the highlight fades', async () => {
    const user = userEvent.setup();
    ui();
    await user.selectOptions(screen.getByRole('combobox', { name: 'picker lab-pick' }), 'child');
    await user.click(screen.getByRole('button', { name: /Scent organ/ }));
    act(() => kids.organ.onAdd('jo'));
    act(() => kids.organ.onCollapse());
    act(() => kids.pickers['lab-pick'].onChange(''));
    expect(grams('Bergamot 10%').value).toBe('');
    expect(grams('Jojoba oil')).toBeInTheDocument();
    await wait(1900);
    // empty grams show no percent
    expect(pct('Bergamot 10%').value).toBe('');
  });

  test('swap a material: open the picker by name, cancel, choose another', async () => {
    const user = userEvent.setup();
    ui({ items: [...ITEMS, { material_id: '', grams: 0, flag: null }, { material_id: 'gone', grams: 1, flag: null }] });
    // an empty row is a picker straight away; cancelling keeps it open
    const empty = Object.keys(kids.pickers).find((k) => k !== 'lab-pick')!;
    await user.click(screen.getByRole('button', { name: `cancel ${empty}` }));
    expect(kids.pickers[empty]).toBeDefined();
    // unknown material shows the placeholder name
    expect(screen.getAllByText(L.pickMaterial).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /^Mystery base/ }));
    const id = Object.keys(kids.pickers).find((k) => kids.pickers[k].value === 'odd')!;
    expect(kids.pickers[id].autoFocus).toBe(true);
    await user.click(screen.getByRole('button', { name: `cancel ${id}` }));
    expect(screen.queryByRole('button', { name: `cancel ${id}` })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Mystery base/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: `picker ${id}` }), 'child');
    expect(grams('Bergamot 10%').value).toBe('0.5');
    // the empty row blocks saving
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });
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

describe('LabEditor: ribbon, scaling and versions', () => {
  test('scale presets and a custom weight keep the ratios; invalid custom is ignored', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: '10 g' }));
    expect(screen.getByRole('button', { name: '10 g' })).toHaveAttribute('aria-pressed', 'true');
    const custom = screen.getByRole('textbox', { name: 'Scale to custom weight in grams' });
    await user.type(custom, 'x{Enter}');
    expect(custom).toHaveValue('x');
    await user.clear(custom);
    await user.type(custom, '19{Enter}');
    expect(custom).toHaveValue('');
    expect(screen.getByText(/^Your materials/).textContent).toMatch(/^Your materials 19(\.00\d)? g, /);
  });

  test('IFRA category and strength choices are undoable; the ribbon clamps every over', async () => {
    const user = userEvent.setup();
    ui();
    await user.selectOptions(screen.getByRole('combobox', { name: L.ifraCategory }), '5A');
    expect(screen.getByRole('combobox', { name: L.ifraCategory })).toHaveValue('5A');
    await user.click(undoBtn());
    expect(screen.getByRole('combobox', { name: L.ifraCategory })).toHaveValue('4');
    const strength = screen.getByRole('combobox', { name: 'IFRA checked at strength' });
    await user.selectOptions(strength, '10');
    expect(kids.jarvis.productPct).toBe(10);
    await user.click(undoBtn());
    expect(kids.jarvis.productPct).toBe(18);
    const ribbon = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon).getByRole('button', { name: /IFRA/ }));
    expect(screen.getByRole('tab', { name: /Safety/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(ribbon).getByRole('button', { name: 'Clamp' }));
    expect(toast.flash).toHaveBeenCalledWith('Clamped 1 material to IFRA 4');
    expect(Number(grams('Bergamot').value)).toBeLessThan(1);
  });

  test('clamping two overs, skipping muted, solvent, empty and unlimited rows', async () => {
    const user = userEvent.setup();
    ui({
      materials: [...MATS, mat('oak', 'Oakmoss', { note_position: 'base', ifra: { '4': 0.1 } }), mat('cou', 'Coumarin', { note_position: 'base', ifra: { '4': 0.1 } })],
      items: [...ITEMS, { material_id: 'oak', grams: 1, flag: null }, { material_id: 'cou', grams: 1, flag: null }, { material_id: 'child', grams: 0, flag: null }],
    });
    await user.click(screen.getAllByRole('button', { name: 'Mute' })[0]); // Bergamot muted
    const ribbon = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon).getByRole('button', { name: 'Clamp' }));
    expect(toast.flash).toHaveBeenCalledWith('Clamped 2 materials to IFRA 4');
    expect(grams('Bergamot').value).toBe('1');
  });

  test('switch version and compare with an older one', async () => {
    const user = userEvent.setup();
    ui();
    expect(screen.getByText(/Dec 2026|1 Dec|12\/1/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: L.version }), '1');
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=1'));
    /* C7: rows with other grams apart from rows whose share only shifts. */
    const toggle = screen.getByRole('button', { name: L.r2DiffSplit.replace('{n}', '4').replace('{m}', '1') });
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('columnheader', { name: 'v1' })).toBeInTheDocument();
    expect(screen.getByText(L.diffTotal)).toBeInTheDocument();
    expect(screen.getByText('+2.500g')).toBeInTheDocument();
    expect(screen.getByText(/^[-−]1\.000g$/)).toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByText(L.diffTotal)).not.toBeInTheDocument();
  });

  test('versions: newest compares to a newer one, unknown history, identical history, a single version', async () => {
    const user = userEvent.setup();
    ui({ version: { ...VERSION, id: 'vA', version: 1 }, history: [] });
    expect(screen.getByRole('combobox', { name: L.diffPick })).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: L.labDiffRows.replace('{n}', '5') }));
    expect(screen.getByText('+9.500g')).toBeInTheDocument();
    cleanup();
    const same = ITEMS.map(({ material_id, grams: g }) => ({ material_id, grams: g }));
    ui({ history: [{ version: 1, items: same }], versions: [{ id: 'v1', version: 1 }, { id: 'v2', version: 2 }, { id: 'v3', version: 3 }] });
    const same1 = screen.getByRole('button', { name: L.labDiffSame.replace('{n}', '1') });
    await user.click(same1);
    expect(screen.queryByText(L.diffTotal)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: L.diffPick }), '3');
    expect(screen.getByRole('button', { name: L.labDiffRows.replace('{n}', '5') })).toBeInTheDocument();
    cleanup();
    ui({ versions: [{ id: 'v2', version: 2 }] });
    expect(screen.queryByRole('combobox', { name: L.version })).not.toBeInTheDocument();
    expect(screen.getByText(`${L.version} 2`)).toBeInTheDocument();
  });

  test('an old formula with alcohol becomes a concentrate with a note; saving it happens before a batch', async () => {
    const user = userEvent.setup();
    ui({
      version: { ...VERSION, id: 'vOld', product_kind: null, target_concentrate_pct: null, solvent: null },
      items: [...ITEMS, { material_id: 'eth', grams: 40, flag: null }],
    });
    expect(screen.getByText(/Perfumer’s alcohol was in your formula to top it up/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.getByText(/at 19\.2%/)).toBeInTheDocument();
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledWith('vOld', expect.objectContaining({ product: { kind: 'spray', pct: 19.2, carrierId: 'eth' } }));
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText(/was in your formula/)).not.toBeInTheDocument();
    expect(await kids.round.beforeCreate()).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledTimes(1);
  });

  test('defaults: the account strength, else an EDP preset, else 18%', () => {
    ui({ version: { ...VERSION, id: 'vD1', product_kind: null, target_concentrate_pct: null, solvent: null, notes: null }, defaults: { targetConcentratePct: 12 } as Any });
    expect(kids.jarvis.productPct).toBe(12);
    expect(kids.jarvis.hasBriefOrIdeas).toBe(false);
    cleanup();
    ui({ version: { id: 'vD2', version: 2, notes: ' ', ifra_category: '4', created_at: VERSION.created_at }, concentrations: [{ label: 'Light', pct: 7 }], scentIdeas: [] });
    expect(kids.jarvis.productPct).toBe(18);
    expect(kids.jarvis.hasBriefOrIdeas).toBe(false);
    expect(screen.getByRole('combobox', { name: 'IFRA checked at strength' })).toHaveTextContent('Light 7%18%');
    cleanup();
    ui({ concentrations: [{ label: 'Soft', pct: 7.5 }, { label: 'EDP', pct: 18 }], version: { ...VERSION, id: 'vD3', target_concentrate_pct: 18.5 } });
    expect(screen.getByRole('combobox', { name: 'IFRA checked at strength' })).toHaveTextContent('Soft 7.5%EDP 18%18.5%');
  });
});

describe('LabEditor: scent ideas strip', () => {
  test('loads ready ideas one by one or all; missing ideas link to a new material', async () => {
    const user = userEvent.setup();
    ui({
      scentIdeas: [
        { id: 'i1', name: 'Bergamot', position: 'top' },
        { id: 'i2', name: 'ambroxan', position: 'base', family: 'amber' },
        { id: 'i3', name: 'Jojoba oil', position: 'base' },
        { id: 'i4', name: ' bergamot 10% ', position: 'heart' },
        { id: 'i5', name: 'Vanilla', position: 'heart', family: null },
      ],
    });
    const toggle = screen.getByRole('button', { name: new RegExp(L.labPyramidTitle) });
    expect(toggle).toHaveTextContent('(2)');
    expect(toggle).toHaveTextContent(L.labPyramidMissing.replace('{n}', '2'));
    await user.click(toggle);
    const amb = screen.getByRole('link', { name: /ambroxan/ });
    expect(amb.getAttribute('href')).toContain('family=amber');
    expect(amb.getAttribute('href')).toContain('returnTo=%2Fapp%2Fatelier%2Ff1%3Ftab%3Dlab%26v%3D2');
    expect(screen.getByRole('link', { name: /Vanilla/ }).getAttribute('href')).not.toContain('family=');
    await user.click(screen.getByRole('button', { name: /Bergamot 10%/ }));
    expect(grams('Bergamot 10%')).toBeInTheDocument();
    expect(toggle).toHaveTextContent('(1)');
    await user.click(screen.getByRole('button', { name: L.labPyramidLoadAll.replace('{n}', '1') }));
    expect(grams('Jojoba oil')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Load all/ })).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.queryByRole('link', { name: /Vanilla/ })).not.toBeInTheDocument();
  });

  test('only missing ideas: no load button and no count', () => {
    ui({ scentIdeas: [{ id: 'i2', name: 'ambroxan', position: 'base' }] });
    expect(screen.getByRole('button', { name: new RegExp(L.labPyramidTitle) })).not.toHaveTextContent('(');
    expect(kids.jarvis.hasBriefOrIdeas).toBe(true);
  });
});

describe('LabEditor: percent editing', () => {
  test('a share of the concentrate moves only that row; Enter applies; blur without a draft does nothing', async () => {
    const user = userEvent.setup();
    ui();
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
    const user = userEvent.setup();
    ui();
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), value);
    await user.tab();
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(pct('Iso E Super')).toHaveAttribute('aria-invalid', 'true');
    await user.type(pct('Iso E Super'), '1');
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });

  test('a single line or only empty others', async () => {
    const user = userEvent.setup();
    ui({ items: [{ material_id: 'iso', grams: 0, flag: null }] });
    await user.type(pct('Iso E Super'), '40');
    await user.tab();
    expect(screen.getByText(L.bPctSingle)).toBeInTheDocument();
    cleanup();
    ui({ items: [{ material_id: 'iso', grams: 0, flag: null }, { material_id: 'odd', grams: 0, flag: null }] });
    await user.type(pct('Iso E Super'), '40');
    await user.tab();
    expect(screen.getByText(L.bPctZeroOthers)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${L.removeLine}: Iso E Super` }));
    expect(screen.queryByText(L.bPctZeroOthers)).not.toBeInTheDocument();
  });
});

describe('LabEditor: saving', () => {
  test('autosaves quietly 0.9 s after a change', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '6');
    await waitFor(() => expect(acts.saveVersion).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(acts.saveVersion).toHaveBeenCalledWith(props.version.id, {
      notes: 'Rainy day',
      ifra_category: '4',
      items: [
        { material_id: 'berg', grams: 1, flag: 'strong' },
        { material_id: 'rose', grams: 2, flag: 'weak' },
        { material_id: 'iso', grams: 6, flag: null },
        { material_id: 'odd', grams: 0.5, flag: null },
        { material_id: 'dpg', grams: 1, flag: null },
      ],
      product: { kind: 'spray', pct: 18, carrierId: 'eth' },
    });
    expect(toast.flash).not.toHaveBeenCalled();
    expect(nav.router.refresh).not.toHaveBeenCalled();
  });

  test('a failed autosave offers a retry that saves loudly', async () => {
    const user = userEvent.setup();
    acts.saveVersion.mockResolvedValueOnce({ ok: false });
    ui({ version: { ...VERSION, id: 'vS', notes: null } });
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '7');
    await waitFor(() => expect(toast.flash).toHaveBeenCalled(), { timeout: 2000 });
    const [msg, action, tone] = toast.flash.mock.calls[0];
    expect([msg, action.label, tone]).toEqual([L.formulaSaveFailed, L.retrySave, 'bad']);
    expect(acts.saveVersion.mock.calls[0][1]).toMatchObject({ notes: '' });
    await act(async () => action.run());
    expect(toast.flash).toHaveBeenLastCalledWith(L.formulaSaved.replace('{n}', '2'));
    expect(nav.router.refresh).toHaveBeenCalled();
  });

  test('a new version saves first, then opens it', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('button', { name: L.newVersion }));
    await waitFor(() => expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/f1?tab=lab&v=3'));
    expect(toast.flash).toHaveBeenCalledWith(L.versionCreated.replace('{n}', '3'));
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });

  test('a new version with unsaved changes: save fails, or new version fails, or it has no number', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getAllByRole('button', { name: 'Toggle details' })[2]);
    await user.click(screen.getByRole('button', { name: '+0.5 g' }));
    acts.saveVersion.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.newVersion }));
    expect(acts.newVersion).not.toHaveBeenCalled();
    acts.newVersion.mockResolvedValueOnce({ ok: false });
    await user.click(screen.getByRole('button', { name: L.newVersion }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.formulaSaveFailed));
    acts.newVersion.mockResolvedValueOnce({ ok: true });
    await user.click(screen.getByRole('button', { name: L.newVersion }));
    await waitFor(() => expect(toast.flash).toHaveBeenLastCalledWith(L.versionCreated.replace('{n}', '')));
  });

  test('a row with bad grams blocks the save and shows its error', async () => {
    const user = userEvent.setup();
    ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '-1');
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: L.newVersion }));
    expect(screen.getByText(L.errMatNum)).toBeInTheDocument();
    expect(acts.newVersion).not.toHaveBeenCalled();
  });

  test('the batch dialog saves pending changes first and pauses autosave while open', async () => {
    const user = userEvent.setup();
    ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '6');
    act(() => void window.dispatchEvent(new Event('scentlab:open-batch')));
    await wait(1000);
    expect(acts.saveVersion).not.toHaveBeenCalled();
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledTimes(1);
  });

  test('the round dialog saves pending changes first', async () => {
    const user = userEvent.setup();
    ui();
    await user.clear(grams('Iso E Super'));
    await user.type(grams('Iso E Super'), '6');
    expect(await kids.round.beforeCreate()).toBe(true);
    expect(acts.saveVersion).toHaveBeenCalledTimes(1);
  });
});

describe('LabEditor: the analysis panel', () => {
  test('balance: notes pyramid with concentration; a row focus from the pyramid', async () => {
    ui();
    expect(screen.getByRole('heading', { name: L.fNotesTitle })).toBeInTheDocument();
    expect(kids.pyramid.familyProfile.map((f: Any) => f.key)).toEqual(['houtig', 'citrus', 'bloemig']);
    act(() => kids.pyramid.onFocusRow('missing'));
    await wait(30);
    const isoKey = grams('Iso E Super').id.replace('lab-g-', '');
    act(() => kids.pyramid.onFocusRow(isoKey));
    await wait(30);
    expect(document.activeElement).toBe(grams('Iso E Super'));
  });

  test('curve: timeline, influence, projection and longevity; nothing without notes', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getByRole('tab', { name: 'Curve' }));
    expect(screen.getByText('Evaporation timeline')).toBeInTheDocument();
    expect(kids.timeline.points.length).toBeGreaterThan(0);
    expect(screen.getByText(L.influenceTitle)).toBeInTheDocument();
    expect(screen.getByText(L.longevityEst)).toBeInTheDocument();
    cleanup();
    ui({ items: [{ material_id: 'dpg', grams: 1, flag: null }] });
    await user.click(screen.getByRole('tab', { name: 'Curve' }));
    expect(screen.queryByText('Evaporation timeline')).not.toBeInTheDocument();
    expect(screen.getByText(L.noNotes)).toBeInTheDocument();
  });

  test('safety: IFRA issues, unknowns, stock, cumulative constituents and allergens', async () => {
    const user = userEvent.setup();
    ui({
      constituents: CONSTITUENTS,
      annexByMaterial: ANNEX,
      materials: [...MATS, mat('kid', 'Mystery 10%', { parent_id: 'odd', dilution_pct: 10 })],
      items: [...ITEMS, { material_id: 'kid', grams: 0.5, flag: null }],
    });
    const tab = screen.getByRole('tab', { name: /Safety/ });
    await user.click(tab);
    expect(screen.getByRole('heading', { name: /IFRA.*4\s*at 18%/ })).toBeInTheDocument();
    expect(screen.getByText(/Your formula may go up to/)).toBeInTheDocument();
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((i) => i.querySelector('span')!.textContent)).toEqual(['Bergamot', 'Iso E Super', 'Limonene', 'Linalool', 'Eugenol group']);
    expect(items[2]).toHaveTextContent(/Bergamot .*%/);
    expect(items[4]).toHaveTextContent(L.cumGroup);
    await user.click(within(items[1]).getByRole('button', { name: L.labIfraFocus }));
    expect(within(items[0]).getByRole('link', { name: new RegExp(L.labIfraRuleLink) })).toHaveAttribute('href', '/app/materials/edit/berg#m-ifra');
    // unknown: the diluted base points at its parent's rule
    const unknown = screen.getByText(`${L.labIfraUnknown.replace('{n}', '3')}:`);
    expect(unknown.parentElement!.querySelectorAll('a')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Mystery 10%' })).toHaveAttribute('href', '/app/materials/edit/odd#m-ifra');
    expect(screen.getByText(L.stockMissing.replace('{n}', '1'))).toBeInTheDocument();
    expect(screen.getByText(L.cumTitle).closest('details')).toHaveAttribute('open');
    expect(screen.getByText(L.cumUnchecked.replace('{n}', '1'))).toBeInTheDocument();
    expect(screen.getAllByText('Calm group')).toHaveLength(3);
    expect(screen.getByText('LIMONENE')).toBeInTheDocument();
    expect(screen.getByText(L.allergenMissing.split('{names}')[0].trim(), { exact: false })).toBeInTheDocument();
    expect(tab).toHaveTextContent(/Safety\d+/);
    await user.click(screen.getAllByRole('button', { name: 'Clamp' }).at(-1)!);
    expect(toast.flash).toHaveBeenCalled();
  });

  test('safety: clean formula at any strength, stock fine, no allergens', async () => {
    const user = userEvent.setup();
    ui({ items: [{ material_id: 'iso', grams: 0.5, flag: null }, { material_id: 'dpg', grams: 10, flag: null }], constituents: CONSTITUENTS, stock: { iso: 10 } });
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.getByText('Your formula is fine at any usual strength.')).toBeInTheDocument();
    expect(screen.getByText(L.ifraOk)).toBeInTheDocument();
    expect(screen.getByText(L.stockOk)).toBeInTheDocument();
    expect(screen.getByText(L.allergenNone)).toBeInTheDocument();
    expect(screen.queryByText(L.cumTitle)).not.toBeInTheDocument();
  });

  test('safety: a prohibited material with cumulative values in range, a warning-only group, an empty formula', async () => {
    const user = userEvent.setup();
    ui({
      materials: [...MATS, mat('ban', 'Banned', { note_position: 'top', ifra: { '4': 0 } })],
      items: [{ material_id: 'ban', grams: 1, flag: null }, { material_id: 'rose', grams: 2, flag: null }],
      constituents: { A1: { label: 'G', limits: { '4': 50 } }, A2: { label: 'G', limits: { '4': 50 } } },
      annexByMaterial: { rose: [{ cas: 'A1', pct: 1 }, { cas: 'A2', pct: 1 }] },
    });
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.getByText('Even at 0.5% your formula is over IFRA cat. 4.')).toBeInTheDocument();
    expect(screen.getByText(L.cumTitle).closest('details')).not.toHaveAttribute('open');
    cleanup();
    ui({
      items: [{ material_id: 'rose', grams: 2, flag: null }],
      constituents: { A1: { label: 'G', limits: { '4': 0.038 } }, A2: { label: 'G', limits: { '4': 0.038 } } },
      annexByMaterial: { rose: [{ cas: 'A1', pct: 1 }, { cas: 'A2', pct: 1 }] },
    });
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.getByText(L.cumTitle).closest('details')).toHaveAttribute('open');
    expect(screen.getByRole('tab', { name: /Safety/ })).toHaveTextContent(/^Safety1$/);
    cleanup();
    ui({ items: [], lock: { lockedAt: '2026-12-02', reason: 'batch' } });
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.getAllByText(L.ifraNone)).toHaveLength(2);
  });
});

describe('LabEditor: empty formula and Lumen', () => {
  const start = () => screen.getByRole('button', { name: 'Make a first version' });

  test('a locked empty version shows its empty scale, never the start screen', () => {
    ui({ items: [], lock: { lockedAt: '2026-12-02', reason: 'batch' } });
    expect(screen.getByText(L.emptyFormula)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'How do you want to start?' })).not.toBeInTheDocument();
  });

  test('without AI you pick materials yourself; undo brings the start screen back', async () => {
    const user = userEvent.setup();
    ui({ items: [], aiEnabled: false, lumenInitiative: 'quiet' });
    expect(screen.queryByRole('button', { name: 'Make a first version' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(kids.jarvis).toMatchObject({ aiEnabled: false, initiative: 'quiet', hasFormulaRows: false, currentItems: [], queuedPrompt: null });
    await user.click(screen.getByRole('button', { name: 'Open the scent organ' }));
    expect(kids.jarvis.hidden).toBe(true);
    expect(kids.jarvis.nameOf('nope')).toBe('–');
    act(() => kids.organ.onAdd('rose'));
    act(() => kids.organ.onCollapse());
    await waitFor(() => expect(grams('Rose absolute').value).toBe(''));
    await user.click(undoBtn());
    expect(screen.getByRole('heading', { name: 'How do you want to start?' })).toBeInTheDocument();
    act(() => kids.pickers['start-pick'].onChange('rose'));
    await user.click(screen.getByRole('button', { name: `${L.removeLine}: Rose absolute` }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(grams('Rose absolute')).toBeInTheDocument();
  });

  test('chosen scents with a photo, and all of them on the scale at once; otherwise what you own, without solvents', async () => {
    const user = userEvent.setup();
    ui({ items: [], scentIdeas: [{ id: 'i1', name: 'rose absolute', position: 'heart' }, { id: 'i2', name: 'Bergamot', position: 'top' }, { id: 'i3', name: 'Cherry', position: 'heart', family: 'fruitig' }] });
    const card = within(screen.getByRole('region', { name: 'Your chosen scents' }));
    expect(card.getAllByRole('button').map((b) => b.textContent)).toEqual(['Put all on the scale', `bergamot${L.noteTop}`, `roseRose absolute${L.noteHeart}`]);
    expect(card.getByRole('link', { name: /cherry/ })).toHaveAttribute('href', expect.stringContaining('name=Cherry&pos=heart&lookup=1&returnTo='));
    await user.click(card.getByRole('button', { name: 'Put all on the scale' }));
    expect(grams('Bergamot').value).toBe('');
    expect(grams('Rose absolute').value).toBe('');
    cleanup();
    ui({ items: [] });
    const chips = within(screen.getByRole('group', { name: 'From your materials' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips.slice(0, 2)).toEqual(['Bergamot', 'Iso E Super']);
    expect(chips).not.toContain('DPG');
  });

  test('Lumen makes a first version: busy, failed, answered, applied and stopped', async () => {
    const user = userEvent.setup();
    ui({ items: [] });
    const text = screen.getByRole('textbox', { name: 'What do you want to make?' });
    expect(text).toHaveValue('Rainy day');
    await user.type(text, ' in May');
    await user.click(start());
    const first = kids.jarvis.queuedPrompt;
    expect(first.id).toBe(1);
    expect(first.run.targetGrams).toBe(5);
    expect(first.text).toContain('weigh 5 g of oil');
    expect(first.text).toContain('Rainy day in May');
    expect(screen.getByRole('status')).toHaveTextContent('Lumen is weighing up your materials');

    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(first.run.signal.aborted).toBe(true);
    act(() => first.run.onDone({ kind: 'stopped' }));
    await user.click(start());
    act(() => kids.jarvis.queuedPrompt.run.onDone({ kind: 'failed', message: 'Too busy' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Too busy');
    expect(screen.getByRole('textbox', { name: 'What do you want to make?' })).toHaveValue('Rainy day in May');

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(kids.jarvis.queuedPrompt.id).toBe(3);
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
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen put 3 materials on the scale', expect.anything());
    act(() => toast.flash.mock.lastCall![1].run());
    expect(kids.jarvis.open).toBe(true);
  });

  test('picking a material yourself stops Lumen', async () => {
    const user = userEvent.setup();
    ui({ items: [], version: { ...VERSION, id: 'vNo', notes: null } });
    expect(screen.getByRole('textbox', { name: 'What do you want to make?' })).toHaveValue('');
    await user.click(start());
    const { signal } = kids.jarvis.queuedPrompt.run;
    act(() => kids.pickers['start-pick'].onChange('rose'));
    expect(grams('Rose absolute')).toBeInTheDocument();
    expect(signal.aborted).toBe(true);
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

  test('Lumen actions change the formula with one-click undo; muted rows travel along', async () => {
    const user = userEvent.setup();
    ui();
    await user.click(screen.getAllByRole('button', { name: 'Mute' })[0]);
    expect(kids.jarvis.currentItems[0]).toMatchObject({ material_id: 'berg', muted: true });
    expect(kids.jarvis.currentItems[1].muted).toBeUndefined();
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
    expect(screen.queryByRole('textbox', { name: `${L.colGrams}: Mystery base` })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: L.ifraCategory })).toHaveValue('5A');
    expect(kids.jarvis.productPct).toBe(20);
    expect(screen.queryByText('muted')).not.toBeInTheDocument();
    await act(async () => token.restore());
    expect(grams('Mystery base').value).toBe('0.5');
    expect(kids.jarvis.productPct).toBe(18);
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen change undone');
    // the Lumen change also sits on the undo stack
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'set_concentrate', concentrate_pct: 0.1 }]);
    });
    expect(kids.jarvis.productPct).toBe(18);
    await act(async () => token.restore());
  });

  test('Lumen material updates: applied, remembered and reverted; failures are skipped', async () => {
    acts.patchMaterialMeta
      .mockResolvedValueOnce({ ok: true, before: { note_position: null } })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, before: { odor_desc: 'x' } });
    ui();
    let token: Any;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([
        { t: 'update_material', material_id: 'odd', patch: { note_position: 'heart' } },
        { t: 'update_material', material_id: 'odd', patch: { odor_desc: 'warm' } },
        { t: 'update_material', material_id: 'rose', patch: { odor_desc: 'rosy' } },
      ]);
    });
    expect(screen.queryByText('No position')).not.toBeInTheDocument();
    expect(kids.jarvis.hasMissingMeta).toBe(true);
    await act(async () => token.restore());
    expect(acts.patchMaterialMeta).toHaveBeenLastCalledWith('odd', { note_position: null });
    expect(screen.getByText('No position')).toBeInTheDocument();
    expect(grams('Iso E Super').value).toBe('5');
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
    expect(screen.queryByRole('textbox', { name: `${L.colGrams}: DPG` })).not.toBeInTheDocument();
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

describe('LabEditor: accords', () => {
  const ACC = { id: 'a1', name: 'Woody base', items: [{ material_id: 'iso', grams: 3 }, { material_id: 'berg', grams: 1 }], created_at: '2026-12-01' };

  test('save the active aromatic rows as an accord; failures and empty formulas', async () => {
    const user = userEvent.setup();
    ui({ savedAccords: [ACC] });
    await user.click(screen.getByRole('button', { name: /Accords\s*1/ }));
    expect(screen.getByTestId('accords')).toBeInTheDocument();
    expect(kids.accords).toMatchObject({ canSaveCurrent: true, currentAromaticCount: 4, busy: false });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await kids.accords.onSaveCurrent('Mine');
    });
    expect(ok).toBe(true);
    const saved = acts.saveUserAccords.mock.calls[0][0] as Any[];
    expect(saved.map((a) => a.name)).toEqual(['Mine', 'Woody base']);
    expect(saved[0].items).toEqual([
      { material_id: 'berg', grams: 1 },
      { material_id: 'rose', grams: 2 },
      { material_id: 'iso', grams: 5 },
      { material_id: 'odd', grams: 0.5 },
    ]);
    expect(toast.flash).toHaveBeenLastCalledWith('Accord “Mine” saved');
    expect(kids.accords.accords).toHaveLength(2);
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await act(async () => {
      ok = await kids.accords.onSaveCurrent('Again');
    });
    expect(ok).toBe(false);
    expect(toast.flash).toHaveBeenLastCalledWith('Could not save accord.', undefined, 'bad');
    act(() => kids.accords.onClose());
    expect(screen.queryByTestId('accords')).not.toBeInTheDocument();
    cleanup();
    ui({ items: [{ material_id: 'dpg', grams: 1, flag: null }] });
    expect(kids.accords.canSaveCurrent).toBe(false);
    expect(await kids.accords.onSaveCurrent('Nothing')).toBe(false);
  });

  test('without crypto.randomUUID the accord gets a time-based id', async () => {
    const real = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      ui();
      await act(async () => void (await kids.accords.onSaveCurrent('Old browser')));
      expect((acts.saveUserAccords.mock.calls[0][0] as Any[])[0].id).toMatch(/^acc_\d+$/);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: real, configurable: true });
    }
  });

  test('insert an accord at a weight: adds to existing rows and new ones; invalid inserts do nothing', async () => {
    ui({ items: [{ material_id: 'iso', grams: 1, flag: null }, { material_id: 'odd', grams: 0, flag: null }] });
    act(() => kids.accords.onInsertAccord({ ...ACC, items: [...ACC.items, { material_id: 'gone', grams: 2 }, { material_id: 'odd', grams: 0 }] }, 2));
    expect(grams('Iso E Super').value).toBe('2.5');
    expect(grams('Bergamot').value).toBe('0.5');
    expect(toast.flash).toHaveBeenLastCalledWith('Added accord “Woody base” (+2.000g)');
    toast.flash.mockClear();
    act(() => kids.accords.onInsertAccord(ACC, 0));
    act(() => kids.accords.onInsertAccord({ ...ACC, items: [{ material_id: 'gone', grams: 1 }] }, 2));
    act(() => kids.accords.onInsertAccord({ ...ACC, items: [] }, 2));
    expect(toast.flash).not.toHaveBeenCalled();
    act(() => kids.accords.onInsertAccord({ ...ACC, items: [{ material_id: 'odd', grams: 1 }] }, 1));
    expect(grams('Mystery base').value).toBe('1');
  });

  test('delete an accord; a failed delete keeps it', async () => {
    ui({ savedAccords: [ACC] });
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await act(async () => kids.accords.onDeleteAccord('a1'));
    expect(kids.accords.accords).toHaveLength(1);
    await act(async () => kids.accords.onDeleteAccord('a1'));
    expect(kids.accords.accords).toHaveLength(0);
    expect(screen.getByRole('button', { name: /^Accords$/ })).toBeInTheDocument();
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

describe('LabEditor: edge data', () => {
  test('rows without a valid weight are safe everywhere: scale, clamp, nudge, Lumen, voice, accords, percent', async () => {
    const user = userEvent.setup();
    ui({
      materials: [...MATS, mat('oak', 'Oakmoss', { note_position: 'base', ifra: { '4': 0.1 } })],
      items: [...ITEMS, { material_id: 'oak', grams: 1, flag: null }, { material_id: 'berg', grams: 0, flag: null }],
    });
    await user.click(screen.getByRole('button', { name: /Scent organ/ }));
    act(() => kids.organ.onAdd('child'));
    act(() => kids.organ.onCollapse());
    // a new row opens its details; nudge the empty row by a drop
    expect(screen.queryByRole('button', { name: '+10%' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+1 drop' }));
    expect(grams('Bergamot 10%').value).toBe('0.042');
    await user.click(undoBtn());
    expect(grams('Bergamot 10%').value).toBe('');
    // percent on an empty row
    await user.type(pct('Bergamot 10%'), '10{Enter}');
    expect(Number(grams('Bergamot 10%').value)).toBeGreaterThan(1);
    await user.click(undoBtn());
    // percent on another row while this one is still empty
    await user.clear(pct('Iso E Super'));
    await user.type(pct('Iso E Super'), '10{Enter}');
    expect(grams('Bergamot 10%').value).toBe('');
    await user.click(undoBtn());
    // clamp skips it; scaling leaves empty rows alone
    const ribbon = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon).getByRole('button', { name: 'Clamp' }));
    expect(toast.flash).toHaveBeenLastCalledWith('Clamped 2 materials to IFRA 4');
    await user.click(screen.getByRole('button', { name: '20 g' }));
    expect(grams('Bergamot 10%').value).toBe('');
    // accords add to an empty row
    act(() => kids.accords.onInsertAccord({ id: 'x', name: 'X', items: [{ material_id: 'child', grams: 1 }], created_at: '' }, 1));
    expect(grams('Bergamot 10%').value).toBe('1');
    await user.click(undoBtn());
    // voice and Lumen read an empty weight as 0 g; duplicate rows keep their keys
    voice.parse.mockReturnValueOnce({ commands: [{ t: 'add', id: 'child', amount: 1, unit: 'g' }], unknown: [] });
    await act(async () => void (await kids.jarvis.onVoice('x')));
    expect(grams('Bergamot 10%').value).toBe('1');
    await act(async () => void (await kids.jarvis.onApplyActions([{ t: 'set_flag', material_id: 'iso', flag: 'weak' }])));
    expect(screen.getAllByRole('textbox', { name: `${L.colGrams}: Bergamot` })).toHaveLength(2);
  });

  test('editing a row and removing it; an empty row from an old version', async () => {
    const user = userEvent.setup();
    ui({ items: [...ITEMS, { material_id: '', grams: 0, flag: null }] });
    voice.parse.mockReturnValueOnce({ commands: [], unknown: ['x'] });
    let out: Any;
    await act(async () => {
      out = await kids.jarvis.onVoice('x');
    });
    expect(out.unknown).toEqual(['x']);
    expect(kids.jarvis.currentItems).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: /^Mystery base/ }));
    await user.click(screen.getByRole('button', { name: `${L.removeLine}: Mystery base` }));
    expect(screen.queryByRole('button', { name: /^Mystery base/ })).not.toBeInTheDocument();
  });

  test('history with removed materials and a smaller new version; three versions sort; Escape on the organ', async () => {
    const user = userEvent.setup();
    ui({
      version: { ...VERSION, id: 'v3x', version: 3 },
      versions: [{ id: 'v1', version: 1 }, { id: 'v2', version: 2 }, { id: 'v3', version: 3 }],
      history: [{ version: 2, items: [{ material_id: 'gone', grams: 50 }] }],
    });
    expect(screen.getByRole('combobox', { name: L.diffPick })).toHaveValue('2');
    await user.click(screen.getByRole('button', { name: L.labDiffRows.replace('{n}', '6') }));
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText(/^[-−]40\.500g$/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Scent organ/ }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(kids.jarvis.hidden).toBe(false));
  });

  test('a list of versions without another number to compare', () => {
    ui({ versions: [{ id: 'a', version: 2 }, { id: 'b', version: 2 }] });
    expect(within(screen.getByRole('combobox', { name: L.diffPick })).queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Matches v' })).toBeInTheDocument();
  });

  test('a carrier with its own IFRA limit: listed without a row, not clamped', async () => {
    const user = userEvent.setup();
    const eff = { basis: 'ifra51' as const, limits: { '4': 1 }, indicative: false, prohibited: false, specification: false, matchedName: null, matchedCas: null, fcfHint: false, constituents: [], reason: null };
    ui({
      materials: MATS.map((m) => (m.id === 'eth' ? { ...m, eff_ifra: eff } : m)),
      items: [{ material_id: 'odd', grams: 1, flag: null }],
    });
    const ribbon = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon).getByRole('button', { name: 'Clamp' }));
    expect(toast.flash).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Perfumer’s alcohol');
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
    expect(within(item).queryByRole('link')).not.toBeInTheDocument();
  });

  test('row details cover each kind of hint on its own', async () => {
    const user = userEvent.setup();
    ui({
      materials: [
        mat('p1', 'Stocked', { odor_desc: null, note_position: 'base' }),
        mat('p2', 'Limited', { odor_desc: null, note_position: 'base', ifra: { '4': 5 } }),
        mat('p3', 'Cashmeran', { odor_desc: null, note_position: 'base' }),
        mat('p4', 'Unplaced', { odor_desc: null }),
        mat('p5', 'Strong', { odor_desc: null, note_position: 'base', strength: 7, ifra: { '4': 100 } }),
        mat('p6', 'Zero', { odor_desc: null, note_position: 'base', family: 'amber', dilution_pct: 0 }),
        mat('dpg', 'DPG', { is_solvent: true, odor_desc: null }),
      ],
      items: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'dpg'].map((id) => ({ material_id: id, grams: 10, flag: null })),
      stock: { p1: 5 },
    });
    const details = async (name: string) => {
      const row = grams(name).closest('.group\\/row') as HTMLElement;
      await user.click(within(row).getByRole('button', { name: 'Toggle details' }));
      return row;
    };
    expect(await details('Stocked')).toHaveTextContent('Stock: 5.00g');
    expect(await details('Limited')).toHaveTextContent(/IFRA max [\d.]+g \([\d.]+%\)/);
    expect(await details('Cashmeran')).toHaveTextContent('typ. 0.5–5%');
    expect(await details('Unplaced')).toHaveTextContent('Set position');
    expect((await details('Strong')).textContent).not.toMatch(/Strength|IFRA max/);
    expect((await details('DPG')).querySelector('.text-muted.flex-wrap')).toBeNull();
    expect(kids.pyramid.familyProfile).toEqual([]);
    expect(await kids.batch.beforeCreate()).toBe(true);
    expect(await kids.round.beforeCreate()).toBe(true);
    expect(acts.saveVersion).not.toHaveBeenCalled();
  });

  test('an empty formula with constituent data; allergens listed as an empty array', async () => {
    const user = userEvent.setup();
    ui({ items: [], constituents: CONSTITUENTS, lock: { lockedAt: '2026-12-02', reason: 'batch' } });
    await user.click(screen.getByRole('tab', { name: /Safety/ }));
    expect(screen.queryByText(L.cumTitle)).not.toBeInTheDocument();
    cleanup();
    ui({ materials: [mat('e', 'Empty list', { allergens: [] })], items: [{ material_id: 'e', grams: 1, flag: null }] });
    expect(kids.batch.lines[0].composition).toEqual([]);
  });
});

describe('LabEditor: in Dutch', () => {
  const nlui = (over: Partial<Props> = {}) => ui({ locale: 'nl', L: N, ...over });
  const g = (name: string) => screen.getByRole('textbox', { name: `${N.colGrams}: ${name}` }) as HTMLInputElement;

  test('the scale: tiers, shortage, details, muting, clamping and the organ', async () => {
    const user = userEvent.setup();
    nlui();
    for (const t of ['Topnoten', 'Hartnoten', 'Basisnoten', 'Zonder positie']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Oplosmiddel').length).toBeGreaterThan(0);
    expect(screen.getByText(/tekort/)).toBeInTheDocument();
    expect(screen.getByText('Je grondstoffen')).toBeInTheDocument();
    expect(screen.getByText(/, waarvan .* g zuivere geurstof/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ongedaan maken' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opnieuw' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Akkoorden/ })).toBeInTheDocument();
    // details with stock and the nudges
    await user.click(screen.getAllByRole('button', { name: 'Details tonen' })[0]);
    expect(screen.getByText(/Voorraad:/)).toBeInTheDocument();
    expect(screen.getByText('Snelle bijsturing:')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+1 dr' }));
    const odd = g('Mystery base').closest('.group\\/row') as HTMLElement;
    await user.click(within(odd).getByRole('button', { name: 'Details tonen' }));
    expect(within(odd).getByRole('link', { name: 'Positie instellen' })).toBeInTheDocument();
    // muting
    await user.click(screen.getAllByRole('button', { name: 'Dempen' })[0]);
    expect(screen.getAllByText('gedempt').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Dempen opheffen' }));
    await user.click(screen.getAllByRole('button', { name: 'Dempen' })[1]);
    await user.click(screen.getByRole('button', { name: /1 gedempt \(alles aan\)/ }));
    // one material clamped
    const ribbon = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon).getByRole('button', { name: 'Begrens' }));
    expect(toast.flash).toHaveBeenLastCalledWith('1 grondstof begrensd op IFRA 4');
    // the organ
    await user.click(screen.getByRole('button', { name: /Geurenorgel/ }));
    act(() => kids.organ.onCollapse());
    cleanup();
    nlui({
      materials: [...MATS, mat('oak', 'Oakmoss', { note_position: 'base', ifra: { '4': 0.1 } })],
      items: [{ material_id: 'berg', grams: 1, flag: null }, { material_id: 'oak', grams: 1, flag: null }, { material_id: 'dpg', grams: 12, flag: null }],
      stock: { dpg: 10 },
    });
    expect(screen.getByText('Nog leeg — kies uit geurenorgel')).toBeInTheDocument();
    expect(screen.getByText(/tekort \(10,0g\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lijst' }));
    expect(screen.getAllByText('Oplosmiddel').length).toBeGreaterThan(0);
    const ribbon2 = screen.getAllByRole('status').find((el) => el.textContent?.includes('IFRA'))!;
    await user.click(within(ribbon2).getByRole('button', { name: 'Begrens' }));
    expect(toast.flash).toHaveBeenLastCalledWith('2 grondstoffen begrensd op IFRA 4');
  });

  test('the analysis tabs: curve and every safety summary', async () => {
    const user = userEvent.setup();
    nlui();
    await user.click(screen.getByRole('tab', { name: 'Verloop' }));
    expect(screen.getByText('Geurtijdlijn')).toBeInTheDocument();
    expect(screen.getByText('Huidinschatting o.b.v. concentraat % & verdamping')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Veiligheid/ }));
    expect(screen.getByText(/Je formule mag tot/)).toBeInTheDocument();
    expect(screen.getByText(/op 18%/)).toBeInTheDocument();
    cleanup();
    nlui({ items: [{ material_id: 'iso', grams: 0.5, flag: null }, { material_id: 'dpg', grams: 10, flag: null }] });
    await user.click(screen.getByRole('tab', { name: /Veiligheid/ }));
    expect(screen.getByText('Je formule mag in elke gangbare sterkte.')).toBeInTheDocument();
    cleanup();
    nlui({
      materials: [...MATS, mat('ban', 'Banned', { note_position: 'top', ifra: { '4': 0 } })],
      items: [{ material_id: 'ban', grams: 1, flag: null }],
    });
    await user.click(screen.getByRole('tab', { name: /Veiligheid/ }));
    expect(screen.getByText(/Zelfs op .* zit je formule boven IFRA cat\. 4\./)).toBeInTheDocument();
  });

  test('an empty formula, an old formula with alcohol and saving', async () => {
    const user = userEvent.setup();
    nlui({ items: [], materials: MATS.filter((m) => m.id !== 'eth'), version: { ...VERSION, id: 'vE', solvent: null } });
    expect(screen.getByRole('button', { name: 'Open het geurenorgel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Maak een eerste versie' })).toBeInTheDocument();
    expect(kids.batch.initial.carrierId).toBeNull();
    acts.ensureAlcohol.mockResolvedValueOnce({ ok: false });
    await act(async () => void (await kids.batch.onAddAlcohol()));
    expect(toast.flash).toHaveBeenLastCalledWith('Parfumalcohol toevoegen lukte niet. Probeer opnieuw.', undefined, 'bad');
    cleanup();
    nlui({ items: [], lock: { lockedAt: '2026-12-02', reason: 'batch' } });
    expect(screen.getByText(/Je grondstoffen zoals je ze afweegt/)).toBeInTheDocument();
    cleanup();
    nlui({
      version: { ...VERSION, id: 'vOldNl', product_kind: null, target_concentrate_pct: null, solvent: null },
      items: [...ITEMS, { material_id: 'eth', grams: 40, flag: null }],
    });
    expect(screen.getByText(/stond in je formule om aan te vullen tot parfum/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Veiligheid/ }));
    expect(screen.getByText(/op 19,2%/)).toBeInTheDocument();
    expect(screen.getByText('Dit wordt bewaard bij je volgende aanpassing.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Begrepen' }));
    cleanup();
    let done: (v: Any) => void = () => {};
    acts.saveVersion.mockReturnValueOnce(new Promise((r) => (done = r)));
    nlui();
    await user.clear(g('Iso E Super'));
    await user.type(g('Iso E Super'), '6');
    expect(await screen.findByText('Bewaren…', {}, { timeout: 2000 })).toBeInTheDocument();
    await act(async () => done({ ok: true }));
  });

  test('voice, Lumen and accords speak Dutch', async () => {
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
    expect(kids.batch.initial.carrierId).toBeNull();
    voice.parse.mockReturnValueOnce({ commands: [{ t: 'product', kind: 'spray' }], unknown: [] });
    let out2: Any;
    await act(async () => {
      out2 = await kids.jarvis.onVoice('y');
    });
    out.applied.push(...out2.applied);
    expect(out.applied).toEqual([
      '+1 druppel Bergamot',
      '+3 druppels Rose absolute',
      'Mystery base op 1 g',
      'DPG weg',
      'Geschaald naar 20 g',
      'Olie 20%',
      'Concentratie 18%',
    ]);
    await act(async () => out.undo.restore());
    expect(toast.flash).toHaveBeenLastCalledWith('Ingesproken aanpassing teruggedraaid');
    let token: Any;
    await act(async () => {
      token = await kids.jarvis.onApplyActions([{ t: 'set_category', category: '5A' }]);
    });
    await act(async () => token.restore());
    expect(toast.flash).toHaveBeenLastCalledWith('Lumen-aanpassing teruggedraaid');
    await act(async () => void (await kids.accords.onSaveCurrent('Mijn')));
    expect(toast.flash).toHaveBeenLastCalledWith('Akkoord “Mijn” bewaard');
    acts.saveUserAccords.mockResolvedValueOnce({ ok: false });
    await act(async () => void (await kids.accords.onSaveCurrent('Weer')));
    expect(toast.flash).toHaveBeenLastCalledWith('Akkoord bewaren mislukt.', undefined, 'bad');
    act(() => kids.accords.onInsertAccord({ id: 'a', name: 'Hout', items: [{ material_id: 'iso', grams: 1 }], created_at: '' }, 2));
    expect(toast.flash).toHaveBeenLastCalledWith(expect.stringMatching(/^Akkoord “Hout” \(\+2[.,]000g\) toegevoegd$/));
  });
});
