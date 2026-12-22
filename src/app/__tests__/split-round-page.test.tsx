import { beforeEach, describe, expect, test, vi } from 'vitest';
import { page, resetPage, sp } from '@/test/pages';
import { propsOf, textOf } from '@/test/tree';
import { eqOf } from '@/test/supabase';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const h = vi.hoisted(() => ({ parts: [] as unknown[], days: true }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => ({ maturationDays: h.days }) }));
vi.mock('@/lib/batches/parts', () => ({ loadParts: async () => h.parts }));

import { addText } from '@/lib/batches/add';
import { wishOf } from '@/lib/rounds';
import RoundSession from '@/components/rounds/RoundSession';
import { PageHeader } from '@/components/ui';

const ID = '00000000-0000-4000-8000-000000000030';
const round = (mod: string) => ({ id: ID, mod, change: mod, started_at: 'x', split: true });
const base = (item_ids: string[], poured_at: string | null = null) => ({ batch_id: 'p', number: 'FIG-01', taken_g: 1.25, poured_at, item_ids });
const batches = (snapA: Any = {}) => [
  { id: 'b', number: 'FIG-03', status: 'planned', formula_version_id: 'v1', snapshot: { round: round('B'), base: base(['b1']), items: [] } },
  { id: 'a', number: 'FIG-02', status: 'planned', formula_version_id: 'v1', snapshot: { round: round('A'), base: base(['a1', 'a2'], 'now'), product: { pct: 18 }, items: [{ item_id: 'a2', carrier: true }, { item_id: 'a4', carrier: true }, { item_id: 'a1' }, { carrier: true }], ...snapA } },
];
const item = (id: string, batch_id: string, planned_g: number, actual_g: number | null = null, materials: Any = { name: `M ${id}` }) => ({ id, batch_id, material_id: `m-${id}`, planned_g, actual_g, materials });

function setup(rows: Any[], o: { parent?: Any; parentItems?: Any; profile?: Any } = {}) {
  page.db.reset();
  page.db.on('batches', 'select', (q) => ({ data: eqOf(q, 'id') ? (o.parent ?? null) : rows }));
  page.db.on('batch_items', 'select', (q) =>
    eqOf(q, 'batch_id')
      ? { data: o.parentItems ?? null }
      : { data: [item('a1', 'a', 1, 1.02), item('a2', 'a', 0.25, 0.25), item('a3', 'a', 0.05, 0.05), item('a4', 'a', 4, null), item('b1', 'b', 1.25), item('b2', 'b', 0.1, null, null)] },
  );
  page.db.on('formula_versions', 'select', { data: [{ id: 'v1', formula_id: 'f', version: 2 }] });
  page.db.on('formulas', 'select', { data: { id: 'f', name: 'Fig', code: 'FIG' } });
  page.db.on('profiles', 'select', { data: o.profile ?? null });
}
const open = async () => (await import('@/app/app/rounds/[id]/page')).default({ params: sp({ id: ID }) });
beforeEach(() => { resetPage(); h.parts = []; h.days = true; });

describe('a round of variants from one batch', () => {
  test('per variant what you pour and what you add, and what is left', async () => {
    h.parts = [{ status: 'planned', taken_g: 1.25, poured_at: 'x', poured_g: 1.27 }, { status: 'planned', taken_g: 1.25, poured_at: null, poured_g: 0 }];
    setup(batches(), { parent: { snapshot: { trial: true } }, parentItems: [{ id: 'p1', material_id: 'm', planned_g: 4, actual_g: 4.02 }], profile: { weigh_mode: 'g2', layout: { prefs: { tolerancePct: 2 } } } });
    const tree = await open();
    expect(textOf(tree)).toContain('FIG-01');
    expect(propsOf<Any>(tree, PageHeader)).toMatchObject({ title: 'Variants', sub: 'From FIG-01' });
    const { split } = propsOf<Any>(tree, RoundSession);
    expect(split).toMatchObject({ parent: { id: 'p', number: 'FIG-01' }, left: 1.5, step: 0.01, solo: false });
    expect(split.strips).toEqual([
      { batchId: 'a', mod: 'A', change: 'A', pour: { planned: 1.25, actual: 1.27, oil: 1 }, pct: 18, lines: [
        { id: 'a3', material_id: 'm-a3', name: 'M a3', planned_g: 0.05, actual_g: 0.05, carrier: false },
        { id: 'a4', material_id: 'm-a4', name: 'M a4', planned_g: 4, actual_g: null, carrier: true },
      ] },
      { batchId: 'b', mod: 'B', change: 'B', pour: { planned: 1.25, actual: null, oil: 1.25 }, pct: null, lines: [{ id: 'b2', material_id: 'm-b2', name: '?', planned_g: 0.1, actual_g: null, carrier: false }] },
    ]);
  });
  test('the batch itself is gone; defaults for the scale', async () => {
    setup(batches({ items: undefined }));
    const { split } = propsOf<Any>(await open(), RoundSession);
    expect(split).toMatchObject({ left: 0, tolerance: 1, step: 0.001 });
    page.locale = 'nl';
    setup(batches());
    expect(propsOf<Any>(await open(), PageHeader).title).toBe('Varianten');
  });
  describe('the board, once everything is weighed', () => {
    const settled = (over: Any = {}) => {
      const [b, a] = batches({ items: [{ item_id: 'a2', carrier: true }, { item_id: 'a4', carrier: true }], adds: [{ id: 'x', at: '2026-12-22T10:00:00Z', why: 'fresher', item_ids: ['a3'], mixed_ids: [] }] });
      return [{ ...b, status: 'weighed', ifra_category: '4', label: null, ...over }, { ...a, ifra_category: '4', label: null }];
    };
    const boardOf = async () => propsOf<Any>(await open(), RoundSession).split.board;
    test('each variant: what it is, where it is, and what you did', async () => {
      setup(settled(), { profile: { weigh_mode: 'g3', ai_enabled: false, layout: { prefs: { defaultMaturationDays: 21 } } } });
      page.db.on('evaluations', 'select', { data: [{ batch_id: 'b', timepoint_min: 0, notes: 'soft', created_at: '2026-12-22T11:00:00Z' }, { batch_id: 'b', timepoint_min: 0, notes: 'greener', created_at: '2026-12-22T09:00:00Z' }, { batch_id: 'b', timepoint_min: 60, notes: 'later', created_at: '2026-12-22T12:00:00Z' }] });
      const board = await boardOf();
      expect(board).toMatchObject({ defaultDays: 21, aiEnabled: false });
      expect(board.cards).toEqual([
        expect.objectContaining({ batchId: 'a', state: 'weigh', stage: 'Planned', made: '1.32 g · 81.1%', log: ['fresher: 0.05 g M a3'], day: null, picked: false }),
        expect.objectContaining({ batchId: 'b', state: 'ready', stage: 'Weighed', made: '0 g · only oil', log: ['0.1 g ?', 'greener', 'soft'] }),
      ]);
      expect(board.cards[1].info).toMatchObject({ batchId: 'b', items: 2, canAdd: true, labHref: '/app/atelier/f?tab=lab&v=2' });
    });
    test('a wish is not what was already added; a line that is gone is skipped', () => {
      expect(['+0.05 g Bergamot', 'Unchanged', 'sweeter'].map(wishOf)).toEqual(['', '', 'sweeter']);
      expect(addText({ item_ids: ['gone'], why: 'fresher' }, new Map(), String, 'en')).toBe('fresher');
    });
    test('macerating, rejected, locked and split again', async () => {
      const at = async (over: Any) => { setup(settled(over)); return (await boardOf()).cards[1]; };
      const until = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
      expect(await at({ status: 'maturing', maturation_until: until, maturation_days: 14 })).toMatchObject({ state: 'later', stage: 'Maturing', day: { total: 14 } });
      h.days = false;
      expect((await at({ status: 'maturing', maturation_until: until })).day).toMatchObject({ total: 28 });
      expect((await at({ status: 'maturing', maturation_until: null })).day).toBeNull();
      expect(await at({ status: 'rejected' })).toMatchObject({ state: 'later', stage: 'Rejected' });
      expect(await at({ locked: true })).toMatchObject({ state: 'later' });
      h.parts = [{ status: 'planned', taken_g: 1, poured_at: null, poured_g: 0 }];
      const again = await at({ formula_version_id: null });
      expect(again.info).toMatchObject({ canAdd: false, labHref: null });
    });
    test('the last bit on its own has no board', async () => {
      const [b] = settled();
      setup([{ ...b, snapshot: { ...b.snapshot, round: { ...b.snapshot.round, solo: true } } }]);
      expect(await boardOf()).toBeNull();
    });
  });
  test('a split round without an origin is an ordinary round', async () => {
    setup([{ ...batches()[1], snapshot: { round: round('A') } }]);
    expect(propsOf<Any>(await open(), RoundSession).split).toBeNull();
  });
});
