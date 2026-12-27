import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  modules: { collection: true, mixlab: true } as Record<string, boolean>,
  coverage: null as null | { total: number; verified: number; notVerified: number; estimated: number; pct: number },
  next: undefined as unknown,
}));

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const schema = vi.hoisted(() => ({ position: true }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => ({ notes: true, position: schema.position, lotCode: true, maturationDays: true }) }));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/lib/ifra/effective', async (orig) => {
  const real = await orig<typeof import('@/lib/ifra/effective')>();
  return { ...real, ifraCoverage: (rows: Any) => h.coverage ?? real.ifraCoverage(rows) };
});
vi.mock('@/lib/milestones', async (orig) => {
  const real = await orig<typeof import('@/lib/milestones')>();
  return { ...real, nextMilestone: (list: Any) => (h.next === undefined ? real.nextMilestone(list) : h.next) };
});

import Link from 'next/link';
import { dict } from '@/lib/i18n/dict';
import DashboardGrid from '@/components/dashboard/DashboardGrid';
import { ButtonLink, PageHeader } from '@/components/ui';
import FirstRunCard from '@/components/dashboard/FirstRunCard';
import { en as lEn, nl as lNl } from '@/lib/i18n/wp/l';

const NOW = new Date('2026-06-15T12:00:00');
const day = (n: number) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

interface Scenario {
  profile?: Any;
  formulas?: Any[] | null;
  batches?: Any[] | null;
  evals?: Any[] | null;
  materials?: Any[] | null;
  lots?: Any[] | null;
  items?: Any[] | null;
  evalCount?: number | null;
  perfumeCount?: number | null;
  perfumes?: Any[] | null;
  mixes?: Any[] | null;
  /** The drydown query of the latest evaluations (C9); `drydownError` simulates a database without the column. */
  drydowns?: Any[] | null;
  drydownError?: boolean;
  errors?: Partial<Record<'formulas' | 'batches' | 'evals' | 'materials', boolean>>;
}
function setup(s: Scenario = {}) {
  const err = (k: keyof NonNullable<Scenario['errors']>) => (s.errors?.[k] ? { message: 'x' } : null);
  page.db.reset();
  page.db.on('profiles', 'select', { data: s.profile ?? null });
  page.db.on('formulas', 'select', { data: s.formulas === undefined ? [] : s.formulas, error: err('formulas') });
  page.db.on('batches', 'select', { data: s.batches === undefined ? [] : s.batches, error: err('batches') });
  page.db.on('evaluations', 'select', (q) =>
    q.columns === 'id'
      ? { count: s.evalCount ?? null }
      : q.columns === 'id,drydown'
        ? { data: s.drydowns ?? null, error: s.drydownError ? { message: 'no column' } : null }
        : { data: s.evals ?? null, error: err('evals') },
  );
  page.db.on('materials', 'select', { data: s.materials === undefined ? [] : s.materials, error: err('materials') });
  page.db.on('material_lots', 'select', { data: s.lots ?? null });
  page.db.on('perfumes', 'select', (q) => (q.columns === 'id' ? { count: s.perfumeCount ?? null } : { data: s.perfumes ?? null }));
  page.db.on('mixes', 'select', { data: s.mixes ?? null });
  page.db.on('batch_items', 'select', { data: s.items === undefined ? [] : s.items });
}
const open = async (q: Record<string, string> = {}) => (await import('@/app/app/page')).default({ searchParams: sp(q) });
const blocks = (tree: Any): Record<string, Any> => Object.fromEntries(propsOf(tree, DashboardGrid).blocks.map((b: Any) => [b.key, b.node]));

const B = (id: string, o: Any = {}) => ({ id, number: id.toUpperCase(), product_name: null, status: 'planned', target_g: null, maturation_until: null, created_at: day(-5), released_at: null, label: null, formula_version_id: null, ...o });
const M = (id: string, o: Any = {}) => ({ id, name: id, cas: null, is_solvent: false, parent_id: null, family: null, dilution_pct: 100, ifra: null, ifra_amendment: null, low_stock_g: null, created_at: day(-30), ...o });

beforeEach(() => {
  schema.position = true;
  resetPage();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  h.modules = { collection: true, mixlab: true };
  h.coverage = null;
  h.next = undefined;
});
afterEach(() => vi.useRealTimers());

describe('dashboard', () => {
  test('a new account is welcomed and sees only the first steps', async () => {
    page.user = { id: 'u', user_metadata: { experience: 'pro' } };
    setup();
    let tree = await open();
    expect(propsOf(tree, PageHeader)).toMatchObject({ title: lEn.lWelcomeNoName, sub: lEn.lWelcomeSub });
    expect(propsOf(tree, FirstRunCard)).toMatchObject({ level: 'pro', ideaId: null, run: { now: 'library', count: 0 } });
    expect(findAll(tree, DashboardGrid)).toHaveLength(0);
    page.user = null;
    page.locale = 'nl';
    setup({ profile: { display_name: 'Q' }, batches: null, formulas: null, materials: null });
    tree = await open();
    expect(propsOf(tree, PageHeader).title).toBe('Welkom, Q');
    expect(propsOf(tree, FirstRunCard).level).toBeUndefined();
    page.locale = 'en';
  });

  test('before the first batch the figures and batch blocks stay away', async () => {
    setup({ profile: { display_name: 'Q' }, materials: [M('m1')], formulas: [{ id: 'f1', code: 'A', name: 'Rose', status: 'draft', created_at: day(-1), formula_versions: [] }] });
    const tree = await open();
    const b = blocks(tree);
    expect(propsOf(tree, PageHeader).title).toBe('Welcome, Q');
    expect(propsOf(b.start, FirstRunCard)).toMatchObject({ ideaId: 'f1', run: { now: 'batch', count: 2 } });
    for (const key of ['kpis', 'today', 'maturation', 'evals', 'continue']) expect(b[key]).toBeNull();
    expect(textOf(b.stock)).toContain(lEn.lStockUntrackedHelp);
  });

  test('the first steps make way for someone who knows the way, and when loading fails', async () => {
    setup({ batches: [B('b1'), B('b2'), B('b3'), B('b4')] });
    expect(blocks(await open()).start).toBeUndefined();
    setup({ errors: { materials: true } });
    const tree = await open();
    expect(findAll(tree, FirstRunCard)).toHaveLength(0);
    expect(blocks(tree).start).toBeUndefined();
  });

  test('stock is only "at level" once you track it', async () => {
    const some = { materials: [M('m1')], batches: [B('b1'), B('b2'), B('b3'), B('b4')] };
    setup(some);
    expect(textOf(blocks(await open()).kpis)).toContain(lEn.lStockUntracked);
    page.locale = 'nl';
    setup({ ...some, lots: [{ material_id: 'm1', qty_g: 50 }] });
    const b = blocks(await open());
    expect(textOf(b.kpis)).toContain('Alles op peil');
    expect(textOf(b.kpis)).not.toContain(lNl.lStockUntracked);
    expect(textOf(b.stock)).toContain('Niets is op of bijna op.');
    page.locale = 'en';
    setup({ ...some, lots: [{ material_id: 'm1', qty_g: 50 }] });
    const c = blocks(await open());
    expect(textOf(c.kpis)).toContain('All stocked');
    expect(textOf(c.stock)).toContain('Nothing is out or running low.');
  });

  test('a busy lab: queue, maturation, evaluations, stock, ideas, milestones and activity', async () => {
    h.coverage = { total: 3, verified: 2, notVerified: 1, estimated: 0, pct: 67 };
    setup({
      profile: { display_name: 'Q', layout: { prefs: { playful: true } }, low_stock_g: '5' },
      formulas: [
        { id: 'f1', code: 'A1', name: 'Rose', status: 'draft', created_at: day(-20), updated_at: day(-1), formula_versions: [{ id: 'v1', version: 1, created_at: day(-20) }, { id: 'v2', version: 2, created_at: day(-3) }] },
        { id: 'f2', code: 'A2', name: 'Done', status: 'approved', created_at: day(-40), updated_at: null, formula_versions: [{ id: 'v3', version: 1, created_at: day(-40) }] },
        { id: 'f3', code: 'A3', name: 'Old', status: 'archived', created_at: day(-60) },
        { id: 'f4', code: 'A4', name: 'Odd', status: 'weird', created_at: day(-10), formula_versions: [] },
        { id: 'f5', code: 'A5', name: 'Fresh', status: 'testing', created_at: day(-2), formula_versions: [{ id: 'v5', version: 1, created_at: day(-2) }] },
      ],
      batches: [
        B('b1', { product_name: 'Rose', target_g: '10', formula_version_id: 'v1', created_at: day(-1) }),
        B('b2', { formula_version_id: 'v1', created_at: day(-9) }),
        B('b5', { status: 'maturing', maturation_until: day(-1), created_at: day(-30) }),
        B('b6', { status: 'maturing', maturation_until: day(1), product_name: 'Six' }),
        B('b7', { status: 'maturing', maturation_until: day(10) }),
        B('b8', { status: 'maturing', created_at: day(-3) }),
        B('b9', { status: 'released', released_at: day(-2) }),
        B('b10', { status: 'released', label: { finished_at: day(-1) } }),
        B('b11', { status: 'rejected' }),
      ],
      items: [
        { batch_id: 'b1', material_id: 'm3', planned_g: 5, actual_g: 1 },
        { batch_id: 'b1', material_id: 'm1', planned_g: 1.5, actual_g: null },
      ],
      evals: [
        { id: 'e1', batch_id: 'b1', timepoint_min: 0, intensity: 3, notes: 'Bright', created_at: day(-1), batches: { id: 'b1', number: 'B1', product_name: 'Rose' } },
        { id: 'e2', batch_id: 'b2', timepoint_min: 90, intensity: null, notes: null, created_at: day(-2), batches: [{ id: 'b2', number: 'B2', product_name: null }] },
        { id: 'e3', batch_id: null, timepoint_min: 60, intensity: 1, notes: null, created_at: day(-3), batches: null },
      ],
      materials: [M('m1', { low_stock_g: '2' }), M('m2'), M('m3'), M('m4')],
      lots: [{ material_id: 'm1', qty_g: '1' }, { material_id: 'm2', qty_g: null }, { material_id: 'm3', qty_g: 3 }, { material_id: 'm4', qty_g: 50 }],
      evalCount: 12,
      perfumeCount: 2,
      perfumes: [{ id: 'p1', name: 'Bought', house: 'H', created_at: day(-4) }],
      mixes: [{ id: 'x1', name: 'Mix', created_at: day(-6) }],
    });
    const tree = await open({ edit: '1' });
    expect(propsOf(tree, PageHeader).title).toBe(`${dict.en.welcome}, Q`);
    expect(propsOf(tree, DashboardGrid)).toMatchObject({ nl: false, startEditing: true });
    const b = blocks(tree);

    const kpi = findAll(b.kpis, Link).map((l) => textOf(l.props.children));
    expect(kpi[0]).toBe('7Active batches3 to weigh, 4 maturing');
    expect(kpi[1]).toBe('2To evaluateReady to smell');
    expect(kpi[2]).toBe('3Stock1 out, 2 low');
    expect(kpi[3]).toContain('5Ideas');

    const queue = findAll(b.today, 'li').map((li) => textOf(li));
    expect(queue.slice(0, 2)).toEqual(['B9Evaluate', 'B5maturation completeEvaluate']);
    expect(queue[2]).toContain('Six');
    expect(queue[2]).toContain('B6');
    expect(queue[3]).toBe('RoseB1, 1 of 2 weighed, 10 gResume · line 2 of 2');
    expect(queue[4]).toBe(`B2${dict.en.bsPlanned.toLowerCase()}Weigh`);
    expect(queue).toHaveLength(6);

    const mat = findAll(b.maturation, 'li').map((li) => textOf(li));
    expect(mat[0]).toContain('Ready for review');
    expect(mat[1]).toContain('1d left');
    expect(mat[2]).toContain('10d left');
    expect(mat[3]).toBe('B83d');

    const ev = findAll(b.evals, 'li').map((li) => textOf(li));
    expect(ev[0]).toBe('RoseB1Brightright away, 3/5');
    expect(ev[1]).toBe(`B2${dict.en.evalAt.replace('{h}', '1.5')}`);
    expect(ev[2]).toBe(`${dict.en.evalAt.replace('{h}', '1')}, 1/5`);

    expect(textOf(b.continue)).toBe(`A1Rose${dict.en.version} 2, ${dict.en.stDraft.toLowerCase()}Open The LabOpen idea`);
    expect(findAll(b.continue, ButtonLink)[0].props.href).toBe('/app/atelier/f1?tab=lab&v=2');
    expect(findAll(b.recent, 'li').map((li) => textOf(li))).toEqual([
      `DoneA2, ${dict.en.stApproved.toLowerCase()}`,
      `OldA3, ${dict.en.stArchived.toLowerCase()}`,
      `OddA4, ${dict.en.stDraft.toLowerCase()}`,
      `FreshA5, ${dict.en.stTesting.toLowerCase()}`,
    ]);

    expect(textOf(b.milestones)).toContain('/10');
    expect(textOf(b.stock)).toContain(dict.en.dIfraNotVerified.replace('{n}', '1'));
    expect(findAll(b.stock, 'li').map((li) => textOf(li))).toEqual([
      `m20 g, ${dict.en.stockAlertOut}`,
      `m11 g, ${dict.en.stockAlertShort}`,
      /* m3 is already weighed for the planned batch: nothing is short any more. */
      `m33 g, ${dict.en.stockAlertLow}`,
    ]);
    expect(findAll(b.activity, 'li').length).toBe(5);
  });

  test('in Dutch, a quiet lab with failed activity and modules off', async () => {
    page.locale = 'nl';
    h.modules = { collection: false, mixlab: false };
    setup({
      formulas: [{ id: 'f1', code: 'A1', name: 'Done', status: 'approved', created_at: day(-9) }, { id: 'f0', code: 'A0', name: 'Gone', status: 'archived', created_at: day(-1) }, { id: 'f2', code: 'A2', name: 'Older', status: 'approved', created_at: day(-19) }],
      batches: [B('b3', { status: 'weighed', target_g: 4 }), B('b4', { status: 'bottled', product_name: 'Four' }), B('b9', { status: 'released' })],
      evals: [],
      lots: [{ material_id: 'x', qty_g: 2 }],
      errors: { formulas: true },
    });
    const tree = await open();
    expect(propsOf(tree, PageHeader).title).toBe(dict.nl.dashboard);
    expect(propsOf(tree, DashboardGrid)).toMatchObject({ nl: true, startEditing: false });
    const b = blocks(tree);
    const kpi = findAll(b.kpis, Link).map((l) => textOf(l.props.children));
    expect(kpi.slice(0, 3)).toEqual(['2Actieve batches0 te wegen, 0 rijpen', '1Te beoordelenKlaar om te ruiken', '0VoorraadAlles op peil']);
    expect(findAll(b.today, 'li').map((li) => textOf(li))).toEqual([
      'B9Beoordelen',
      `B3${dict.nl.bsWeighed.toLowerCase()}, 4 gAfvullen`,
      `FourB4, ${dict.nl.bsBottled.toLowerCase()}Laten rijpen`,
    ]);
    expect(textOf(b.maturation)).toContain('Er rijpt nu geen batch');
    expect(textOf(b.evals)).toBe(dict.nl.dashEvalsNone);
    expect(textOf(b.continue)).toBe(`A1Done${dict.nl.version} 1, ${dict.nl.stApproved.toLowerCase()}Naar The LabIdee openen`);
    expect(textOf(b.recent.props.actions)).toBe('Alles');
    expect(b.milestones).toBeUndefined();
    expect(textOf(b.stock)).toBe(dict.nl.dIfraEmpty + 'Niets is op of bijna op.');
    expect(textOf(b.activity)).toBe(dict.nl.dActivityError);
  });

  test('milestones in Dutch and English, nothing to do, everything earned', async () => {
    page.locale = 'nl';
    h.coverage = { total: 2, verified: 2, notVerified: 0, estimated: 0, pct: 100 };
    setup({
      profile: { layout: { prefs: { playful: true } } },
      batches: [B('b8', { status: 'maturing', maturation_until: day(5), maturation_days: 10, product_name: 'Eight' }), B('b10', { status: 'released', label: { finished_at: day(-1) } })],
      materials: [M('m1')],
      lots: [{ material_id: 'm1', qty_g: 0 }],
      evals: [{ id: 'e1', batch_id: 'b8', timepoint_min: 0, intensity: null, notes: null, created_at: day(-1), batches: { id: 'b8', number: 'B8', product_name: null } }],
    });
    let tree = await open();
    let b = blocks(tree);
    const kpi = findAll(b.kpis, Link).map((l) => textOf(l.props.children));
    expect(kpi.slice(1, 3)).toEqual(['0Te beoordelenNiets te doen', '1Voorraad1 op, 0 bijna op']);
    expect(textOf(b.today)).toBe(dict.nl.dashNextNone);
    expect(textOf(findAll(b.maturation, 'li')[0])).toContain('Nog 5 d');
    expect(textOf(findAll(b.maturation, 'li')[0])).toContain('Dag 5 van 10');
    expect(textOf(findAll(b.evals, 'li')[0])).toBe('B8meteen');
    expect(b.continue).toBeNull();
    expect(textOf(b.milestones)).toContain('/');
    expect(textOf(b.stock)).not.toContain(dict.nl.dIfraShow);

    page.locale = 'en';
    h.next = null;
    h.modules = { collection: false, mixlab: true };
    tree = await open();
    b = blocks(tree);
    expect(textOf(b.milestones)).toContain('You have them all.');
    expect(textOf(b.milestones)).not.toContain('Collector');
  });

  test('the queue in Dutch', async () => {
    page.locale = 'nl';
    h.next = null;
    setup({
      profile: { layout: { prefs: { playful: true } } },
      batches: [
        B('b1', { product_name: 'Een' }),
        B('b2', { status: 'maturing', maturation_until: day(0) }),
        B('b3', { status: 'maturing', maturation_until: day(2) }),
        B('b4', { status: 'maturing', maturation_until: day(7), maturation_days: 14, product_name: 'Vier' }),
      ],
      items: [{ batch_id: 'b1', material_id: 'm1', planned_g: 1, actual_g: 1 }],
    });
    schema.position = false;
    const b = blocks(await open());
    /* A smell that is due today: Log smell with Day n of N, like the Now panel (B6). */
    const smell = findAll(b.today, 'li').find((li) => textOf(li).includes('Vier'))!;
    expect(textOf(smell)).toBe('VierB4, dag 7 van 14Ruiken noteren');
    expect(textOf(smell)).toContain(dict.nl.fLogSmell);
    expect(findAll(smell, ButtonLink)[0].props.href).toBe('/app/batches/b4#log-smell');
    expect(findAll(b.today, 'li').map((li) => textOf(li))).toEqual([
      'B2rijping voltooidBeoordelen',
      expect.stringContaining('B3' + dict.nl.dDaysLeft.replace('{n}', '2').charAt(0).toLowerCase()),
      'VierB4, dag 7 van 14Ruiken noteren',
      'EenB1, 1 van 1 gewogenWegen · 1 van 1',
    ]);
    expect(textOf(findAll(b.maturation, 'li')[0])).toContain('Klaar om te beoordelen');
    expect(textOf(b.milestones)).toContain('Je hebt ze allemaal.');
  });

  test('a small English lab: weighing and bottling, an odd status, unlinked activity', async () => {
    setup({
      formulas: [{ id: 'f1', code: 'A1', name: 'Odd', status: 'weird', created_at: day(-9), formula_versions: [] }],
      batches: [B('b3', { status: 'weighed', created_at: day(-20) }), B('b4', { status: 'bottled', created_at: day(-20) }), B('b1', { created_at: day(-20) })],
      items: null,
      evals: [{ id: 'e1', batch_id: null, timepoint_min: 30, intensity: null, notes: null, created_at: day(-1), batches: null }],
      materials: [M('m1')],
      lots: [{ material_id: 'm1', qty_g: 20 }],
    });
    const b = blocks(await open());
    expect(findAll(b.today, 'li').map((li) => textOf(li))).toEqual([
      `B1${dict.en.bsPlanned.toLowerCase()}Weigh`,
      `B3${dict.en.bsWeighed.toLowerCase()}Bottle`,
      `B4${dict.en.bsBottled.toLowerCase()}Start maturing`,
    ]);
    expect(textOf(b.maturation)).toContain('Nothing is maturing');
    expect(textOf(b.continue)).toContain(`${dict.en.version} 1, ${dict.en.stDraft.toLowerCase()}`);
    expect(textOf(b.stock)).toContain('Nothing is out or running low.');
    const first = findAll(b.activity, 'li')[0];
    expect(findAll(first, 'span')).toHaveLength(1);
    expect(textOf(first)).toContain('batch');
  });

  test('C9: quick smell logs read "Day 7 · 2/5" like the batch page, without the stored English summary', async () => {
    const evals = [
      { id: 'e1', batch_id: 'b1', timepoint_min: 0, intensity: null, notes: 'Blotter · Rating 2/5', created_at: day(-1), batches: { id: 'b1', number: 'B1', product_name: null } },
      { id: 'e2', batch_id: 'b1', timepoint_min: 0, intensity: null, notes: 'Skin · Off notes: sour', created_at: day(-2), batches: { id: 'b1', number: 'B1', product_name: null } },
      { id: 'e3', batch_id: 'b1', timepoint_min: 60, intensity: 2, notes: 'timed', created_at: day(-3), batches: { id: 'b1', number: 'B1', product_name: null } },
    ];
    const drydowns = [{ id: 'e1', drydown: { day: 7, rating: 2 } }, { id: 'e2', drydown: { day: 14, offNotes: 'sour' } }, { id: 'e3', drydown: null }];
    setup({ batches: [B('b1', { status: 'released' })], evals, drydowns });
    let ev = findAll(blocks(await open()).evals, 'li').map((li) => textOf(li));
    expect(ev).toEqual(['B1Day 7 · 2/5', 'B1sourDay 14', `B1timed${dict.en.evalAt.replace('{h}', '1')}, 2/5`]);
    page.locale = 'nl';
    setup({ batches: [B('b1', { status: 'released' })], evals, drydowns });
    ev = findAll(blocks(await open()).evals, 'li').map((li) => textOf(li));
    expect(ev[0]).toBe('B1Dag 7 · 2/5');
    /* Without the drydown column: the old display. */
    page.locale = 'en';
    setup({ batches: [B('b1', { status: 'released' })], evals, drydowns, drydownError: true });
    ev = findAll(blocks(await open()).evals, 'li').map((li) => textOf(li));
    expect(ev[0]).toBe('B1Blotter · Rating 2/5right away');
  });

  test('missing evaluation rows read as none', async () => {
    setup({ batches: [B('b1')], evals: null, formulas: null, materials: null });
    expect(textOf(blocks(await open()).evals)).toBe(dict.en.dashEvalsNone);
  });
});
