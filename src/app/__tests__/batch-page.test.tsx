import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { eqOf } from '@/test/supabase';
import { findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  modules: { collection: true } as Record<string, boolean>,
  schema: { notes: false, position: false, lotCode: false, maturationDays: false },
  smell: { drydowns: {} as Record<string, unknown>, maturationDays: null as number | null },
  reconstructed: null as unknown,
  parts: [] as unknown[],
}));

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => h.schema }));
vi.mock('@/lib/batches/snapshotServer', () => ({ reconstructSnapshot: async () => h.reconstructed }));
vi.mock('@/lib/batches/parts', () => ({ loadParts: async () => h.parts }));
vi.mock('@/lib/smell', async (orig) => ({ ...(await orig<typeof import('@/lib/smell')>()), loadSmellData: async () => h.smell }));

import Link from 'next/link';
import { dict } from '@/lib/i18n/dict';
import BatchWeigh from '@/components/batches/BatchWeigh';
import WeighMode from '@/components/batches/weigh/WeighMode';
import { emptyWeigh } from '@/lib/batches/weigh';
import { addDays } from '@/lib/smell';
import { todayIso } from '@/lib/batches/primary';
import BatchComposition from '@/components/batches/BatchComposition';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchReviewCard from '@/components/batches/BatchReviewCard';
import { BatchCardPanel } from '@/components/batches/BatchCardPanel';
import BatchNotesCard from '@/components/batches/BatchNotesCard';
import BatchEvaluations from '@/components/batches/BatchEvaluations';
import EvaluationDrawer from '@/components/batches/EvaluationDrawer';
import BatchMoreMenu from '@/components/batches/BatchMoreMenu';
import BatchRecord from '@/components/batches/BatchRecord';
import MixPanels from '@/components/batches/mix/MixPanels';
import VariantList from '@/components/batches/mix/VariantList';
import BatchNow from '@/components/batches/now/BatchNow';
import BatchLabelPanel from '@/components/batches/BatchLabelPanel';
import { PageHeader } from '@/components/ui';

const ID = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';
const ALL = ['weighTable', 'composition', 'scentProfile', 'batchReview', 'batchNotes', 'lotNumbers', 'packagingQr', 'evaluations'];
const mat = (o: Any = {}) => ({ name: 'Iso E', inci: null, dilution_pct: 100, is_solvent: false, note_position: 'base', density: null, ...o });
const CARD = {
  ingredients: ['ALCOHOL', 'PARFUM'],
  allergens: ['LIMONENE'],
  kind: 'spray',
  conc_class: 'Eau de Parfum',
  concentrate_pct: 18,
  pyramid: { top: ['Bergamot'], heart: [], base: ['Iso E'] },
  projection: 3,
  longevity_hours: 8,
  version: 4,
  inspiration: 'Rain on stone',
  created_on: '2026-03-01',
};

interface Scenario {
  batch?: Any;
  items?: Any[] | null;
  profile?: Any;
  evals?: Any[] | null;
  version?: Any;
  /** E1: every version of the formula (the list query by formula_id). */
  versions?: Any[] | null;
  formula?: Any;
  card?: Any;
  feedback?: Any[] | null;
}
const BATCH = {
  id: ID,
  number: 'B-001',
  product_name: null,
  status: 'planned',
  locked: false,
  target_g: null,
  maturation_until: null,
  bottles: null,
  bottle_ml: null,
  label: null,
  ifra_category: '4',
  snapshot: null,
  public_token: 'tok',
  created_at: '2026-03-01T10:00:00Z',
  formula_version_id: null,
};

function setup(s: Scenario = {}) {
  page.db.reset();
  page.db.on('batches', 'select', { data: s.batch === null ? null : { ...BATCH, ...s.batch } });
  page.db.on('batch_items', 'select', { data: s.items === undefined ? [] : s.items });
  page.db.on('profiles', 'select', { data: s.profile ?? null });
  page.db.on('evaluations', 'select', { data: s.evals === undefined ? [] : s.evals });
  /* One version by id (.single()), or every version of the formula by formula_id (E1). */
  page.db.on('formula_versions', 'select', (q) => (eqOf(q, 'formula_id') ? { data: s.versions === undefined ? [] : s.versions } : { data: s.version ?? null }));
  page.db.on('formulas', 'select', { data: s.formula ?? null });
  page.db.on('batch_cards', 'select', { data: s.card ?? null });
  page.db.on('batch_feedback', 'select', { data: s.feedback === undefined ? [] : s.feedback });
}
/* Het dossier staat in tabbladen (BatchRecord krijgt ze als data); we kijken naar de pagina plus de inhoud van elk tabblad. */
const tabsOf = (tree: Any) => propsOf<{ tabs: { key: string; label: string; count?: number; content: Any }[]; initial: string }>(tree, BatchRecord);
const open = async (id = ID, tab?: string): Promise<Any> => {
  const page = (await import('@/app/app/batches/[id]/page')).default;
  const tree = await (tab === undefined ? page({ params: sp({ id }) }) : page({ params: sp({ id }), searchParams: sp({ tab }) }));
  return [tree, ...tabsOf(tree).tabs.map((tab) => tab.content)];
};
const nowOf = (tree: Any) => propsOf(tree, BatchNow);
const has = (tree: Any, type: Any) => findAll(tree, type).length > 0;

test('the tab shows the perfume and the batch number', async () => {
  const { generateMetadata } = await import('@/app/app/batches/[id]/page');
  const meta = () => generateMetadata({ params: sp({ id: ID }) });
  expect(await meta()).toEqual({});
  page.db.on('batches', 'select', { data: { number: 'B-1', product_name: 'Rose' } }, { data: { number: 'B-2', product_name: null } });
  expect(await meta()).toEqual({ title: 'Rose B-1' });
  expect(await meta()).toEqual({ title: 'B-2' });
});

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'k');
  resetPage();
  h.modules = { collection: true };
  h.schema = { notes: false, position: false, lotCode: false, maturationDays: false };
  h.smell = { drydowns: {}, maturationDays: null };
  h.reconstructed = null;
  h.parts = [];
});

describe('batch page', () => {
  test('bad ids and missing batches are not found', async () => {
    await expect(open('nope')).rejects.toBeInstanceOf(NotFoundError);
    setup({ batch: null });
    await expect(open()).rejects.toBeInstanceOf(NotFoundError);
  });

  test('a planned batch shows the weigh list and notes only', async () => {
    setup({
      items: [
        { id: 'i1', material_id: 'm1', planned_g: '2', actual_g: null, materials: mat() },
        { id: 'i2', material_id: 'm2', planned_g: 0, actual_g: null, materials: mat({ name: 'Zero' }) },
        { id: 'i3', material_id: 'm3', planned_g: 0, actual_g: '0.5', lot_code: 'L1', materials: mat({ name: 'Late', density: '0.9' }) },
      ],
      evals: null,
    });
    const tree = await open();
    // Wegen en notities als tabbladen; een geplande batch opent op Wegen.
    expect(tabsOf(tree[0]).tabs.map((tab) => [tab.key, tab.label])).toEqual([['lines', dict.en.hTabWeighing], ['notes', dict.en.hTabNotes]]);
    expect(tabsOf(tree[0]).initial).toBe('lines');
    const weigh = propsOf(tree, BatchWeigh);
    expect(weigh).toMatchObject({ stageNum: 0, locked: false, showLotNumbers: false, tolerance: 1, decimals: 3, weighMode: 'g3', dropsPerMl: 20, unmeasured: [], weigh: emptyWeigh() });
    expect(weigh).not.toHaveProperty('notes');
    expect(weigh).not.toHaveProperty('showNotes');
    expect(weigh).not.toHaveProperty('printLabel');
    /* The weigh mode is mounted once before bottling, with the same lines and settings as the table. */
    const mode = propsOf(tree, WeighMode);
    expect(mode).toMatchObject({ batchId: ID, number: 'B-001', status: 'planned', unmeasured: [], weigh: emptyWeigh(), tareSet: false, tolerance: 1, weighMode: 'g3', dropsPerMl: 20, showLots: false, locale: 'en' });
    expect(mode.items).toBe(weigh.items);
    expect(weigh.items).toEqual([
      { id: 'i1', name: 'Iso E', dilution: 100, isSolvent: false, planned: 2, actual: null, lot: null, density: null },
      { id: 'i3', name: 'Late', dilution: 100, isSolvent: false, planned: 0, actual: 0.5, lot: 'L1', density: 0.9 },
    ]);
    expect(has(tree, BatchNotesCard)).toBe(true);
    for (const T of [BatchComposition, BatchScentProfile, BatchReviewCard, BatchCardPanel, BatchEvaluations, BatchLabelPanel]) expect(has(tree, T)).toBe(false);
    /* The Now panel: resume weighing at line 1 (the open one), with the live totals. */
    const now = nowOf(tree);
    expect(now.now).toMatchObject({ kind: 'weigh', headline: 'hResume', primary: { kind: 'weigh', done: 1, total: 2, next: 1 }, secondaries: ['markWeighed', 'print'] });
    expect(now).toMatchObject({ collectionOn: true, formula: null, evalCount: 0, pack: null, missing: null, decimals: 3, tolerance: 1, checks: [], purpose: null, dayOf: null });
    expect(now.weigh).toMatchObject({ done: 1, total: 2, grams: 0.5, target: 2, lastAt: null, tare: 'line', weighedMaterials: ['m3'] });
    expect(now.steps.map((st: Any) => st.state)).toEqual(['now', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(propsOf(tree, BatchMoreMenu)).toMatchObject({ label: null, status: 'planned', locked: false, workflow: { activeStage: 'planned', hasOverride: false } });
    const header = propsOf(tree, PageHeader);
    expect(findAll(header.title, 'span')[0].props.className).toContain('font-mono text-2xl');
    expect(textOf(header.sub)).toBe(`${dict.en.hIfraCat.replace('{cat}', '4')} · 1 Mar 2026`);
    expect(findAll(header.sub, Link)).toHaveLength(0);
    expect(findAll(header.children, Link).length).toBe(1);
  });

  test('a bottled batch with a full snapshot: label, card, QR, preflight and round', async () => {
    page.locale = 'nl';
    page.headers.set('x-forwarded-host', 'lab.example.com');
    page.headers.set('x-forwarded-proto', 'https');
    h.schema = { notes: true, position: true, lotCode: true, maturationDays: true };
    h.smell = { drydowns: { a: {} }, maturationDays: 21 };
    h.modules = { collection: false };
    setup({
      batch: {
        status: 'bottled',
        locked: true,
        notes: 'shake',
        target_g: '10',
        maturation_until: '2026-04-01',
        bottles: '2',
        bottle_ml: '30',
        product_name: 'Regen',
        formula_version_id: 'v1',
        label: { unmeasured: ['m1'], review: { score: 4 }, workflow: { modules: { bottled: ALL } } },
        snapshot: {
          formula_name: 'Rain',
          version: 3,
          notes: 'old notes',
          inci_list: ['PARFUM'],
          public: CARD,
          round: { id: 'r1', mod: 'A' },
          preflight: { checks: [{ code: 'ifra_prohibited', level: 'block', name: 'Oakmoss' }], purpose: 'sale' },
          reconstructed: true,
        },
      },
      items: [
        { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 2.1, materials: mat() },
        { id: 'i2', material_id: 'm2', planned_g: 8, actual_g: 8, materials: mat({ name: 'Ethanol', is_solvent: true }) },
      ],
      profile: { weigh_mode: 'g2', layout: { prefs: { tolerancePct: 2, defaultMaturationDays: 30 } }, ai_enabled: false, drops_per_ml: '25' },
      evals: [{ id: 'e1', timepoint_min: '15', intensity: '3', notes: 'n', created_at: 'c' }, { id: 'e2', timepoint_min: 60, intensity: null, notes: null, created_at: 'd' }],
      version: { formula_id: 'f1', version: 3 },
      formula: { id: 'f1', status: 'testing', board_stages: null },
      card: { story: 'A story', maker: 'Q', feedback_open: false },
      feedback: [{ id: 'fb1', name: 'Ann', rating: 5, words: 'nice', created_at: 'x' }],
    });
    const tree = await open();
    // Na het afvullen opent de pagina op Etiket & kaart; Ruiken telt de beoordelingen, de kaart de reacties.
    expect(tabsOf(tree[0]).initial).toBe('card');
    expect(tabsOf(tree[0]).tabs.map((tab) => tab.key)).toEqual(['lines', 'smell', 'card', 'notes']);
    expect(tabsOf(tree[0]).tabs.map((tab) => tab.label)).toEqual([dict.nl.hTabComposition, dict.nl.hTabSmell, dict.nl.hTabLabel, dict.nl.hTabNotes]);
    expect(tabsOf(tree[0]).tabs.find((tab) => tab.key === 'card')?.count).toBe(1);

    const now = nowOf(tree);
    expect(now).toMatchObject({ collectionOn: false, formula: { id: 'f1', status: 'testing' }, evalCount: 2, locale: 'nl', pack: null, decimals: 2, tolerance: 2 });
    /* Locked: the bottled body, no primary. */
    expect(now.now).toMatchObject({ kind: 'bottle', primary: null, locked: true });
    expect(now.missing).toEqual(expect.any(Array));
    const panel = propsOf(tree, BatchLabelPanel);
    expect(panel).toMatchObject({ showPack: true, reconstructed: true, locale: 'nl', batch: { id: ID, locked: true, bottles: '2', bottle_ml: '30' } });
    expect(panel.suggestion).toEqual({ ingredients: CARD.ingredients, allergens: CARD.allergens, missing: expect.any(Array) });
    expect(panel.preflight.summary).toContain(dict.nl.bPurposeSale);
    expect(panel.preflight.items.join(' ')).toContain('Oakmoss');
    const studio = panel.labelModal.studio;
    expect(panel.labelModal.title).toBe(dict.nl.labelFor.replace('{number}', 'B-001'));
    expect(now.labelModal).toBe(panel.labelModal);
    expect(studio).toMatchObject({ productName: 'Regen', version: 4, bottleMl: 30, bottles: 2, concentratePct: 18, concentrationLabel: 'Eau de Parfum', publicUrl: '/b/tok', locale: 'nl' });
    expect(studio.qrSize).toBeGreaterThan(20);
    expect(studio.qrPath).toMatch(/^M\d+,\d+h1v1h-1z/);
    expect(propsOf(tree, BatchMoreMenu).label).toMatchObject({ text: dict.nl.labelOpen });
    expect(propsOf(tree, BatchMoreMenu)).toMatchObject({ status: 'bottled', locked: true, workflow: { hasOverride: true } });

    const round = findAll(propsOf(tree, PageHeader).sub, Link)[0];
    expect(round.props.href).toBe('/app/rounds/r1');
    expect(textOf(round)).toBe('Proefronde, strip A');

    expect(propsOf(tree, BatchWeigh)).toMatchObject({ locked: true, showLotNumbers: true, tolerance: 2, decimals: 2, weighMode: 'g2', dropsPerMl: 25, unmeasured: ['m1'] });
    expect(has(tree, WeighMode)).toBe(false);
    expect(propsOf(tree, BatchReviewCard)).toMatchObject({ initialReview: { score: 4 }, formulaVersion: 3, hasFormula: true, aiEnabled: false, evalCount: 2 });
    expect(propsOf(tree, BatchReviewCard).items[0]).toEqual({ id: 'i1', materialId: 'm1', name: 'Iso E', dilution: 100, isSolvent: false, notePosition: 'base', grams: 2.1 });
    expect(propsOf(tree, BatchComposition)).toMatchObject({ concentratePct: 18, showLotNumbers: true, decimals: 2 });
    expect(propsOf(tree, BatchScentProfile)).toMatchObject({ pyramid: CARD.pyramid, concLabel: 'Eau de Parfum', projection: 3, longevityHours: 8 });
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ story: 'A story', maker: 'Q', feedbackOpen: false, fallbackStory: 'Rain on stone', evalCount: 2, locale: 'nl', publicPath: '/b/tok' });
    expect(propsOf(tree, BatchCardPanel).feedback).toHaveLength(1);
    expect(propsOf(tree, BatchNotesCard)).toMatchObject({ initialNotes: 'shake', locked: true });

    const ev = propsOf(tree, BatchEvaluations);
    expect(ev.rows).toEqual([
      { id: 'e1', timepoint_min: 15, intensity: 3, notes: 'n', created_at: 'c' },
      { id: 'e2', timepoint_min: 60, intensity: null, notes: null, created_at: 'd' },
    ]);
    expect(ev.drydowns).toEqual({ a: {} });
    expect(ev.schedule).toEqual({ maturationUntil: '2026-04-01', maturationDays: 21, defaultDays: 30, items: [{ id: 'm1', name: 'Iso E' }], nextVersion: 4, pastMaturing: false });
    /* Bottled: the schedule is in the Now panel, not twice in the tab. */
    expect(ev.showSchedule).toBe(false);

    const header = propsOf(tree, PageHeader);
    expect(textOf(header.children)).toContain('Rain');
    expect(textOf(header.sub)).toContain('Rain v3 · 10 g · IFRA-cat. 4');
  });

  test('older batches are rebuilt once; QR host falls back through the headers', async () => {
    page.headers.set('host', 'localhost:4000');
    h.reconstructed = { inci_list: ['X'], public: { ...CARD, kind: 'trial', concentrate_pct: null, version: null }, notes: 'from formula', preflight: { open: ['empty'], purpose: 'gift' } };
    setup({
      batch: { status: 'maturing', product_name: 'Prod', bottles: null, target_g: '12', formula_version_id: 'v9' },
      version: { formula_id: null, version: 7 },
    });
    let tree = await open();
    const panel = propsOf(tree, BatchLabelPanel);
    expect(panel.labelModal.studio).toMatchObject({ productName: 'Prod', version: null, bottles: null, concentrationLabel: 'Concentrate, not for skin' });
    expect(panel.labelModal.studio.bottleMl).toBeGreaterThan(0);
    expect(panel.preflight.summary).toContain(dict.en.bPurposeGift);
    expect(panel.preflight.items.join(' ')).toContain(dict.en.bEmptyHelp);
    expect(panel.reconstructed).toBe(false);
    /* Maturing without an end date: Evaluate, no day count. */
    expect(nowOf(tree).now).toMatchObject({ kind: 'maturing', headline: 'hMatured', primary: { kind: 'evaluate', move: true } });
    expect(nowOf(tree).dayOf).toBeNull();
    expect(tabsOf(tree[0]).initial).toBe('smell');
    /* Macerating: the evaluations show even though the module is off; no formula means no next version. */
    const ev = propsOf(tree, BatchEvaluations);
    expect(ev.schedule).toMatchObject({ defaultDays: null, items: [], nextVersion: 8 });
    /* While maturing the schedule is the Now panel's context: the tab leaves it out (never twice on one screen). */
    expect(ev.showSchedule).toBe(false);
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ story: '', maker: '', feedbackOpen: true, fallbackStory: 'Rain on stone', evalCount: 0, feedback: [] });
    /* F17: before your own first evaluation the card tab shows no count. */
    expect(tabsOf(tree[0]).tabs.find((tab) => tab.key === 'card')?.count).toBeUndefined();
    /* The one evaluation drawer sits in the Smelling tab; without an end date the day counts from creation. */
    expect(propsOf(tree, EvaluationDrawer)).toMatchObject({ batchId: ID, points: [], start: '2026-03-01', items: [] });

    /* Not even a host header: localhost:3000. No reconstruction possible: the empty snapshot stays. */
    resetPage();
    h.reconstructed = null;
    setup({ batch: { status: 'bottled', snapshot: { preflight: { purpose: 'none', open: ['empty'] }, formula_name: 'Old', version: 2, notes: 'n' } }, feedback: null });
    tree = await open();
    const p2 = propsOf(tree, BatchLabelPanel);
    expect(p2.labelModal.studio).toMatchObject({ productName: 'Old', version: 2, bottleMl: expect.any(Number) });
    expect(p2.preflight.summary).not.toContain(' · ');
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ fallbackStory: 'n', feedback: [] });
    expect(propsOf(tree, BatchEvaluations).schedule.nextVersion).toBeNull();
  });

  test('a public host without a proto gets https; without a public token there is no card', async () => {
    page.headers.set('host', 'lab.example.com');
    setup({ batch: { status: 'bottled', snapshot: { formula_name: 'F' } } });
    let tree = await open();
    expect(propsOf(tree, BatchLabelPanel).labelModal).toBeDefined();
    expect(propsOf(tree, BatchMoreMenu).label).not.toBeNull();

    setup({ batch: { status: 'bottled', public_token: '' } });
    tree = await open();
    expect(propsOf(tree, BatchLabelPanel).labelModal).toBeUndefined();
    expect(has(tree, BatchCardPanel)).toBe(false);
    expect(propsOf(tree, BatchLabelPanel).suggestion).not.toBeNull();
  });

  test('released batches in review, finished batches and rejected ones', async () => {
    setup({
      batch: { status: 'released', target_g: 5, label: { ingredients: [] } },
      profile: { drops_per_ml: 0, weigh_mode: null, ai_enabled: null, layout: null },
      items: [{ id: 'i1', material_id: 'm1', planned_g: 1, actual_g: null, materials: mat() }],
    });
    let tree = await open();
    expect(tabsOf(tree[0]).initial).toBe('smell');
    expect(tabsOf(tree[0]).tabs.find((tab) => tab.key === 'smell')?.count).toBe(0);
    expect(propsOf(tree, BatchReviewCard)).toMatchObject({ initialReview: null, formulaVersion: null, hasFormula: false, aiEnabled: true, evalCount: 0 });
    expect(has(tree, BatchWeigh)).toBe(false);
    expect(propsOf(tree, BatchEvaluations).schedule).toMatchObject({ nextVersion: null });
    expect(propsOf(tree, BatchCardPanel).evalCount).toBe(0);
    expect(textOf(propsOf(tree, PageHeader).sub)).toContain('5 g · ');
    expect(nowOf(tree).now).toMatchObject({ kind: 'evaluate', headline: 'hEvalFirst', primary: { kind: 'evaluate', move: false } });

    setup({ batch: { status: 'finished' } });
    tree = await open();
    expect(propsOf(tree, BatchMoreMenu).workflow.activeStage).toBe('finished');
    expect(tabsOf(tree[0]).initial).toBe('lines');
    expect(nowOf(tree).now).toMatchObject({ kind: 'finished', primary: { kind: 'collection' } });

    /* Rejected: no stage, the review modules apply; the QR (and the Label & card tab) only with label ingredients. */
    setup({ batch: { status: 'rejected', label: { ingredients: ['PARFUM'] } }, profile: { drops_per_ml: '18', weigh_mode: 'g3' } });
    tree = await open();
    expect(propsOf(tree, BatchMoreMenu).workflow.activeStage).toBeNull();
    expect(propsOf(tree, BatchEvaluations).schedule).toBeUndefined();
    expect(has(tree, BatchCardPanel)).toBe(true);
    expect(propsOf(tree, BatchLabelPanel)).toMatchObject({ showPack: false, suggestion: expect.any(Object) });
    expect(nowOf(tree).now).toMatchObject({ kind: 'rejected', primary: null });
    expect(nowOf(tree).steps.every((st: Any) => st.tone === 'bad')).toBe(true);
    expect(tabsOf(tree[0]).tabs.find((tab) => tab.key === 'lines')?.label).toBe(dict.en.hTabComposition);

    setup({ batch: { status: 'rejected' } });
    tree = await open();
    expect(has(tree, BatchCardPanel)).toBe(false);
    expect(has(tree, BatchLabelPanel)).toBe(false);
    expect(nowOf(tree).missing).toBeNull();
  });

  test('the weigh list honours a positive drops-per-ml and the scent profile falls back to an empty pyramid', async () => {
    setup({
      batch: { status: 'weighed', label: { weigh: { tare: 'cumulative' }, workflow: { modules: { weighed: ['weighTable', 'scentProfile', 'lotNumbers'] } } } },
      profile: { drops_per_ml: '18' },
    });
    h.schema = { notes: false, position: false, lotCode: true, maturationDays: false };
    let tree = await open();
    expect(propsOf(tree, BatchWeigh).dropsPerMl).toBe(18);
    /* Weighed and open: weigh mode stays mounted (Edit weights); the stored tare counts as chosen. */
    expect(propsOf(tree, WeighMode)).toMatchObject({ dropsPerMl: 18, tareSet: true, showLots: true, weigh: { ...emptyWeigh(), tare: 'cumulative' } });
    expect(nowOf(tree).now).toMatchObject({ kind: 'concentrate', primary: { kind: 'bottle' }, secondaries: ['editWeights'] });
    /* A locked batch never mounts it. */
    setup({ batch: { status: 'planned', locked: true } });
    tree = await open();
    expect(has(tree, BatchWeigh)).toBe(true);
    expect(has(tree, WeighMode)).toBe(false);
    /* No lines: the empty Now body. */
    expect(nowOf(tree).now).toMatchObject({ kind: 'empty', primary: null, locked: true });
    setup({ batch: { status: 'weighed', label: { workflow: { modules: { weighed: ['weighTable', 'scentProfile'] } } } }, profile: { drops_per_ml: '18' } });
    tree = await open();
    expect(propsOf(tree, BatchScentProfile)).toMatchObject({ pyramid: { top: [], heart: [], base: [] }, projection: null, longevityHours: null });
  });

  test('idea links, next versions and a round in English', async () => {
    const link = (tree: Any) => textOf(findAll(propsOf(tree, PageHeader).children, Link)[1]);
    setup({
      batch: { status: 'released', formula_version_id: 'v2', product_name: 'P', snapshot: { round: { id: 'r2', mod: 'B' }, version: 5 } },
      version: { formula_id: 'f2', version: null },
      evals: null,
    });
    let tree = await open();
    expect(link(tree)).toBe('P');
    expect(textOf(findAll(propsOf(tree, PageHeader).sub, Link)[0])).toBe('Trial round, blotter B');
    expect(propsOf(tree, BatchEvaluations)).toMatchObject({ rows: [], schedule: { nextVersion: 6 }, showSchedule: true });
    expect(propsOf(tree, BatchReviewCard)).toMatchObject({ formulaVersion: 5, evalCount: 0 });

    setup({ batch: { status: 'released', formula_version_id: 'v2' }, version: { formula_id: 'f2', version: null } });
    tree = await open();
    expect(link(tree)).toBe(dict.en.factsTitle);
    expect(propsOf(tree, BatchEvaluations).schedule.nextVersion).toBe(1);
  });

  test('missing item rows count as an empty list', async () => {
    setup({ items: null });
    expect(propsOf(await open(), BatchWeigh).items).toEqual([]);
  });

  test('?tab= is read on the server: old keys alias to lines, a tab that is not there falls back to the stage tab', async () => {
    setup({ batch: { status: 'planned' } });
    expect(tabsOf((await open(ID, 'weigh'))[0]).initial).toBe('lines');
    expect(tabsOf((await open(ID, 'notes'))[0]).initial).toBe('notes');
    /* The card tab only exists from bottling on. */
    expect(tabsOf((await open(ID, 'card'))[0]).initial).toBe('lines');
    setup({ batch: { status: 'bottled' } });
    expect(tabsOf((await open(ID, 'recipe'))[0]).initial).toBe('lines');
    expect(tabsOf((await open(ID, 'nope'))[0]).initial).toBe('card');
    /* Bottled without the card tab: lines. */
    setup({ batch: { status: 'bottled', public_token: '', label: { workflow: { modules: { bottled: ['composition'] } } } } });
    expect(tabsOf((await open())[0]).initial).toBe('lines');
  });

  test('the Now panel gets the deviations, the checks and the maturing schedule', async () => {
    const until = addDays(todayIso(), 10);
    h.smell = { drydowns: {}, maturationDays: 28 };
    setup({
      batch: {
        status: 'weighed',
        bottles: 2,
        bottle_ml: '15',
        label: { unmeasured: ['i4'], weigh: { skips: { i3: 'stock' }, tol: { i2: 10 }, events: [{ type: 'confirm', id: 'i1', at: '2026-12-17T14:32:00Z' }] } },
        snapshot: { preflight: { checks: [{ code: 'stock', level: 'warn', name: 'Iso E', materialId: 'm1', have: 1, need: 2 }], purpose: 'gift' } },
      },
      items: [
        { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 2.3, materials: mat() },
        { id: 'i2', material_id: 'm2', planned_g: 2, actual_g: 2.1, materials: mat({ name: 'Hedione' }) },
        { id: 'i3', material_id: 'm3', planned_g: 1, actual_g: 0, materials: mat({ name: 'Oakmoss' }) },
        { id: 'i4', material_id: 'm4', planned_g: 1, actual_g: 1, materials: mat({ name: 'Musk' }) },
      ],
    });
    let tree = await open();
    let now = nowOf(tree);
    expect(now.concentrate).toMatchObject({ unmeasured: 1, skipped: 1, out: [{ id: 'i1', name: 'Iso E' }] });
    expect(now.concentrate.out[0].dg).toBeCloseTo(0.3);
    expect(now.weigh).toMatchObject({ done: 4, total: 4, lastAt: '2026-12-17T14:32:00Z' });
    expect(now.checks).toEqual([{ text: expect.stringContaining('Iso E'), materialId: 'm1' }]);
    expect(now.purpose).toBe(dict.en.bPurposeGift);
    expect(now.pack).toEqual({ bottles: 2, ml: 15 });
    expect(now.concentrate.carrier).toBeNull();
    /* With a carrier: its grams apart (B8); one carrier is named, two are "carrier". */
    const withCarrier = (n: number) =>
      setup({
        batch: { status: 'weighed' },
        items: [
          { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 2, materials: mat() },
          ...Array.from({ length: n }, (_, k) => ({ id: `s${k}`, material_id: `e${k}`, planned_g: 8, actual_g: k ? null : 8.1, materials: mat({ name: `Ethanol ${k}`, is_solvent: true }) })),
        ],
      });
    withCarrier(1);
    expect(nowOf(await open()).concentrate.carrier).toEqual({ grams: 8.1, name: 'Ethanol 0', plannedPct: 20 });
    withCarrier(2);
    expect(nowOf(await open()).concentrate.carrier).toEqual({ grams: 8.1, name: null, plannedPct: expect.closeTo(100 / 9, 6) });

    setup({ batch: { status: 'maturing', maturation_until: until } });
    tree = await open();
    now = nowOf(tree);
    expect(now.dayOf).toEqual({ n: 18, total: 28, until });
    expect(now.smell.points.map((pt: Any) => pt.key)).toEqual(['d1', 'd7', 'd14', 'end']);
    /* The drawer counts the day from the start of maturing. */
    expect(propsOf(tree, EvaluationDrawer).start).toBe(addDays(todayIso(), -18));
    expect(propsOf(tree, EvaluationDrawer).points).toBe(now.smell.points);
    expect(now.smell.next).toMatchObject({ key: 'end' });
    expect(now.now).toMatchObject({ kind: 'maturing', headline: 'hDayOf', primary: null, vars: { n: 18, total: 28 } });

    /* Day 7 is today: log smell is the primary. */
    setup({ batch: { status: 'maturing', maturation_until: addDays(todayIso(), 21) } });
    now = nowOf(await open());
    expect(now.now).toMatchObject({ headline: 'hSmellDue', primary: { kind: 'logSmell', day: 7 } });
    expect(now.smell.next).toBeNull();
  });

  test('quick notes only with the notes column and an open batch; weigh mode gets the notes too', async () => {
    h.schema = { notes: true, position: false, lotCode: false, maturationDays: false };
    setup({ batch: { status: 'planned', notes: 'n1' }, items: [{ id: 'i1', material_id: 'm1', planned_g: 1, actual_g: null, materials: mat() }] });
    let tree = await open();
    expect(nowOf(tree).notes).toBe('n1');
    expect(propsOf(tree, WeighMode).notes).toBe('n1');
    setup({ batch: { status: 'bottled', notes: null } });
    tree = await open();
    expect(nowOf(tree).notes).toBe('');
    setup({ batch: { status: 'planned', notes: null }, items: [{ id: 'i1', material_id: 'm1', planned_g: 1, actual_g: null, materials: mat() }] });
    expect(propsOf(await open(), WeighMode).notes).toBe('');
    expect(nowOf(tree).now.secondaries).toEqual(['makeLabel', 'quickNote']);
    setup({ batch: { status: 'bottled', locked: true } });
    tree = await open();
    expect(nowOf(tree).notes).toBeNull();
    h.schema = { notes: false, position: false, lotCode: false, maturationDays: false };
    setup({ batch: { status: 'planned' }, items: [{ id: 'i1', material_id: 'm1', planned_g: 1, actual_g: null, materials: mat() }] });
    tree = await open();
    expect(nowOf(tree).notes).toBeNull();
    expect(propsOf(tree, WeighMode).notes).toBeNull();
  });

  test('E1: v{n} is the next free version of the formula; a version made from this batch is opened, not made again', async () => {
    const snapshot = {
      inci_list: [],
      public: CARD,
      version: 3,
      items: [{ material_id: 'm1', name: 'Iso E', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false }],
    };
    const base = {
      batch: { status: 'finished', formula_version_id: 'v2', snapshot },
      version: { formula_id: 'f2', version: 3 },
      formula: { id: 'f2', status: 'testing', board_stages: null },
      items: [{ id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 3, materials: mat() }],
    };
    /* Another batch of v3 already made v4 (with a note from batch B-002): this batch offers v5, nothing made yet. */
    setup({ ...base, versions: [{ version: 3, notes: null }, { version: 4, notes: '[AI B-002]: Made from the actual weights of batch B-002.' }] });
    let tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ next: 5, made: null });
    expect(findAll(tree, BatchMoreMenu).map((m: Any) => m.props.fromActuals)).toEqual([null]);
    /* This batch made v4 (Dutch note), and v5 was cloned from v4 later (it carries the note too): open v4. */
    setup({
      ...base,
      versions: [
        { version: 5, notes: 'x\n\n[AI B-001]: Gemaakt van de gewogen gewichten van batch B-001.' },
        { version: 3, notes: 'Greener' },
        { version: 4, notes: '[AI B-001]: Gemaakt van de gewogen gewichten van batch B-001.' },
        { version: null, notes: null },
      ],
    });
    tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ next: 6, made: { version: 4, href: '/app/atelier/f2?tab=lab&v=4' } });
    expect(propsOf(tree, BatchMoreMenu).fromActuals).toMatchObject({ made: { version: 4 } });
    /* The list query failed: the batch's own version + 1, as before. */
    setup({ ...base, versions: null });
    tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ next: 4, made: null });
  });

  test('Create v{n} from actual weights: computed from the original snapshot, skipped lines named in the note', async () => {
    const snapshot = {
      inci_list: [],
      public: CARD,
      version: 3,
      items: [
        { material_id: 'm1', name: 'Iso E', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false },
        { material_id: 'm2', name: 'Oakmoss', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false },
        { material_id: 'm3', name: 'Musk', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false },
      ],
    };
    setup({
      batch: { status: 'released', formula_version_id: 'v2', snapshot, label: { unmeasured: ['i3', 'gone'], weigh: { skips: { i2: 'stock' } } } },
      version: { formula_id: 'f2', version: 3 },
      formula: { id: 'f2', status: 'testing', board_stages: null },
      items: [
        { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 3, materials: mat() },
        { id: 'i2', material_id: 'm2', planned_g: 2, actual_g: 0, materials: mat({ name: 'Oakmoss' }) },
        { id: 'i3', material_id: 'm3', planned_g: 2, actual_g: 2, materials: mat({ name: 'Musk' }) },
      ],
      feedback: [{ id: 'fb1', name: 'Ann', rating: 5, words: 'nice', created_at: 'x' }],
    });
    let tree = await open();
    const now = nowOf(tree);
    expect(now.fromActuals).toEqual({
      items: [{ material_id: 'm1', grams: 1.5 }],
      changes: [{ name: 'Iso E', from: 1, to: 1.5, batchFrom: 2, batchTo: 3 }],
      kept: 0,
      allWithin: false,
      all: null,
      note: 'Made from the actual weights of batch B-001. Skipped and left unchanged: Oakmoss.',
      next: 4,
      made: null,
    });
    expect(now.now.secondaries).toContain('fromActuals');
    expect(now.testerNotes).toBe(1);
    /* No skipped lines: the note is one sentence. Without a formula row: no button. */
    setup({ batch: { status: 'finished', formula_version_id: 'v2', snapshot }, version: { formula_id: 'f2', version: null }, formula: { id: 'f2', status: 'testing', board_stages: null } });
    tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ items: [], note: 'Made from the actual weights of batch B-001.', next: 4 });
    setup({ batch: { status: 'finished', formula_version_id: 'v2', snapshot: { ...snapshot, version: undefined } }, version: { formula_id: 'f2', version: null }, formula: { id: 'f2', status: 'testing', board_stages: null } });
    tree = await open();
    expect(nowOf(tree).fromActuals.next).toBe(1);
    setup({ batch: { status: 'finished', formula_version_id: 'v2', snapshot }, version: { formula_id: 'f2', version: 3 } });
    tree = await open();
    expect(nowOf(tree).fromActuals).toBeNull();
    expect(nowOf(tree).now.secondaries).not.toContain('fromActuals');
    /* B15: only the line out of tolerance changes by default; "from all weights" in More changes the pipette noise too. */
    const two = (a1: number, a3: number) =>
      setup({
        batch: { status: 'released', formula_version_id: 'v2', snapshot },
        version: { formula_id: 'f2', version: 3 },
        formula: { id: 'f2', status: 'testing', board_stages: null },
        items: [
          { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: a1, materials: mat() },
          { id: 'i3', material_id: 'm3', planned_g: 2, actual_g: a3, materials: mat({ name: 'Musk' }) },
        ],
      });
    two(3, 2.01);
    tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ items: [{ material_id: 'm1', grams: 1.5 }], kept: 1, allWithin: false, all: { items: [{ material_id: 'm1', grams: 1.5 }, { material_id: 'm3', grams: 1.005 }], kept: 0 } });
    expect(propsOf(tree, BatchMoreMenu).fromActuals).toMatchObject({ all: { kept: 0 } });
    /* Everything within tolerance: the button still offers the weighed weights, and says so. */
    two(2.01, 2.01);
    tree = await open();
    expect(nowOf(tree).fromActuals).toMatchObject({ items: [{ material_id: 'm1', grams: 1.005 }, { material_id: 'm3', grams: 1.005 }], allWithin: true, all: null });
    expect(propsOf(tree, BatchMoreMenu).fromActuals).toBeNull();
  });

  test('C1: after a rescale the Now panel flags the line that was not topped up, and v{n} takes the rescale off first', async () => {
    const snap3 = {
      inci_list: [],
      public: CARD,
      version: 3,
      items: [
        { material_id: 'm1', name: 'Iso E', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false },
        { material_id: 'm2', name: 'Hedione', grams: 1, planned_g: 2, dilution_pct: 100, is_solvent: false },
      ],
    };
    /* Hedione weighed 2 at plan, Iso E 2.2 (over) → rescale ×1.1; Hedione was not topped up. */
    setup({
      batch: { status: 'released', formula_version_id: 'v2', snapshot: snap3, label: { weigh: { rescales: [{ after: 'i1', factor: 1.1, at: 't' }] } } },
      version: { formula_id: 'f2', version: 3 },
      formula: { id: 'f2', status: 'testing', board_stages: null },
      items: [
        { id: 'i2', material_id: 'm2', planned_g: 2, actual_g: 2, materials: mat({ name: 'Hedione' }) },
        { id: 'i1', material_id: 'm1', planned_g: 2, actual_g: 2.2, materials: mat() },
      ],
    });
    const tree = await open();
    const now = nowOf(tree);
    expect(now.concentrate.notToppedUp).toBe(1);
    expect(now.concentrate.out).toEqual([{ id: 'i2', name: 'Hedione', dg: expect.closeTo(-0.2, 9), dpct: expect.closeTo(-9.0909, 3), topup: true }]);
    /* Iso E is the new plan; Hedione loses its share in the next version (2 / 1.1 / 2 × 1 g). */
    expect(now.fromActuals.items).toEqual([{ material_id: 'm2', grams: 0.909 }]);
    expect(now.fromActuals.changes[0]).toMatchObject({ name: 'Hedione', batchFrom: expect.closeTo(2.2, 9), batchTo: 2 });
    /* From review on, missed smell points are "missed". */
    expect(propsOf(tree, BatchEvaluations).schedule).toMatchObject({ pastMaturing: true });
  });
});


describe('going on with a mixed batch', () => {
  const card = { inci_list: ['A'], public: CARD };
  const line = (id: string, actual_g: number | null, o: Any = {}) => ({ id, material_id: `m-${id}`, planned_g: 2, actual_g, materials: mat({ name: id }), ...o });
  const part = (o: Any = {}) => ({ id: 'v1', number: 'B-002', status: 'planned', taken_g: 1, poured_at: null, poured_g: 0, round: { id: 'r1', mod: 'A', change: 'Fresher' }, ...o });
  const version = { version: { formula_id: 'f1', version: 2 }, formula: { id: 'f1', status: 'testing', board_stages: null } };

  test('a mixed batch: split, add, and what the panels need', async () => {
    setup({ batch: { status: 'weighed', formula_version_id: 'v', snapshot: { ...card, trial: true } }, items: [line('a', 2.01), line('b', 2.01)], profile: { weigh_mode: 'g2', layout: null }, ...version });
    const tree = await open();
    expect(nowOf(tree).now.primary).toEqual({ kind: 'split' });
    expect(propsOf(tree, BatchMoreMenu)).toMatchObject({ mix: ['bottleAsIs'], left: 4.02 });
    expect(propsOf<Any>(tree, MixPanels).info).toMatchObject({
      batchId: ID, items: 2, left: 4.02, product: null, purpose: 'me', specConfirmed: [], defaultPct: 18, labHref: '/app/atelier/f1?tab=lab&v=2', step: 0.01, canAdd: true, canSplit: true,
      glass: { oil: 4.02, carrier: 0, lines: [{ name: 'a', grams: 2.01 }, { name: 'b' }] },
    });
    expect(has(tree, VariantList)).toBe(false);
  });

  test('alcohol in it; own strengths without an EdP; no formula', async () => {
    const snapshot = { ...card, purpose: 'gift', preflight: { specConfirmed: ['m1'] }, product: { kind: 'oil', pct: 20, carrier_id: 'm-b' }, items: [{ item_id: 'a', material_id: 'm-a', name: 'a', planned_g: 2 }, { item_id: 'b', material_id: 'm-b', name: 'b', planned_g: 2, carrier: true }] };
    setup({ batch: { status: 'weighed', snapshot }, items: [line('a', 2), line('b', 2)], profile: { layout: { prefs: { concentrations: [{ label: 'Mine', pct: 15 }] } } } });
    const { info } = propsOf<Any>(await open(), MixPanels);
    expect(info).toMatchObject({ product: { kind: 'oil', carrierId: 'm-b' }, purpose: 'gift', specConfirmed: ['m1'], labHref: null, step: 0.001, defaultPct: 18 });
    /* An old spray has the alcohol as a formula line. */
    setup({ batch: { status: 'weighed', snapshot: { ...card, items: [{ material_id: 'm-a', name: 'a', planned_g: 2 }, { material_id: 'm-b', name: 'b', planned_g: 8, is_solvent: true }] } }, items: [line('a', 2), line('b', 8)] });
    expect(propsOf<Any>(await open(), MixPanels).info.product).toEqual({ kind: 'spray', carrierId: 'm-b' });
  });

  test('split already: the variants, what is left, and no more weighing here', async () => {
    h.parts = [part(), part({ id: 'v2', status: 'rejected', poured_at: 'x', poured_g: 1.1, round: null })];
    setup({ batch: { status: 'weighed', snapshot: card }, items: [line('a', 4)] });
    const tree = await open();
    expect(nowOf(tree).now.primary).toEqual({ kind: 'variants', roundId: 'r1', weigh: false });
    expect(nowOf(tree).mix).toEqual({ left: 1.9, total: 4, split: true, part: null });
    expect(propsOf<Any>(tree, VariantList)).toMatchObject({ left: '1.9 g', rows: [{ id: 'v1', mod: 'A', change: 'Fresher', status: 'Planned', grams: '1 g' }, { id: 'v2', mod: '', change: '', status: 'Rejected', grams: '1.1 g' }] });
    expect(propsOf<Any>(tree, BatchWeigh)).toMatchObject({ locked: true, lockedNote: 'Already poured into variants' });
    expect(propsOf<Any>(tree, MixPanels).info).toMatchObject({ canAdd: false, canSplit: true });
    expect(has(tree, WeighMode)).toBe(false);
    /* Only rejected variants: their round still opens; without any round there is nothing to open. */
    h.parts = [part({ status: 'rejected' })];
    expect(nowOf(await open()).now.primary).toMatchObject({ roundId: 'r1' });
    h.parts = [part({ round: null })];
    expect(nowOf(await open()).now.primary).toEqual({ kind: 'split' });
  });

  test('a variant that still has to be poured, and one on its own', async () => {
    const base = { batch_id: 'p', number: 'B-000', taken_g: 2, poured_at: null, item_ids: ['a'] };
    const round = { id: 'r1', mod: 'B', change: 'x', split: true };
    setup({ batch: { snapshot: { ...card, base, round } }, items: [line('a', null)] });
    let tree = await open();
    expect(nowOf(tree).now).toMatchObject({ kind: 'part', primary: { kind: 'variants', roundId: 'r1', weigh: true } });
    expect(nowOf(tree).mix.part).toEqual({ number: 'B-000', mod: 'B', roundId: 'r1' });
    expect(propsOf<Any>(tree, BatchWeigh)).toMatchObject({ locked: true, lockedNote: 'Weigh this on the variants sheet' });
    expect(has(tree, WeighMode)).toBe(false);
    expect(has(tree, MixPanels)).toBe(false);
    expect(textOf(propsOf<Any>(tree, PageHeader).sub)).toContain('From B-000 · Variant B');
    setup({ batch: { snapshot: { ...card, base, round: { ...round, solo: true } } }, items: [line('a', null)] });
    tree = await open();
    expect(textOf(propsOf<Any>(tree, PageHeader).sub)).not.toContain('Variant B');
  });

  test('a poured variant: its wish, what was added when splitting, and macerating as the next step', async () => {
    const base = { batch_id: 'p', number: 'B-000', taken_g: 2, poured_at: 'now', item_ids: ['a'] };
    const items = [{ item_id: 'a', material_id: 'm-a', name: 'a', planned_g: 2 }, { item_id: 'c', material_id: 'm-c', name: 'c', planned_g: 8, carrier: true }];
    setup({ batch: { status: 'weighed', snapshot: { ...card, base, items, round: { id: 'r1', mod: 'B', change: 'sweeter', split: true } } }, items: [line('a', 2), line('b', 0.05), line('c', 8)], evals: [
      { id: 'e1', timepoint_min: 0, intensity: null, notes: 'a bit sharp', created_at: '2026-12-22T10:00:00Z' },
      { id: 'e2', timepoint_min: 0, intensity: null, notes: null, created_at: '2026-12-22T11:00:00Z' },
    ] });
    const now = nowOf(await open());
    expect(now.now.primary).toEqual({ kind: 'macerate' });
    expect(now.now.secondaries).toContain('allVariants');
    expect(now.tune).toEqual({ wish: 'sweeter', log: ['0.05 g b', 'a bit sharp'] });
    /* What you smelled while adjusting is not a review of the matured batch. */
    expect(now.evalCount).toBe(0);
  });

  test('an addition: only the new lines count, the rest is in the mix', async () => {
    const adds = [{ id: 'add1', at: 't', done_at: null, item_ids: ['b'], mixed_ids: ['a'], version_id: null, before: { status: 'weighed' } }];
    setup({ batch: { snapshot: { ...card, adds } }, items: [line('a', 2.1), line('b', null)] });
    const tree = await open();
    expect(nowOf(tree).now).toMatchObject({ kind: 'weigh', vars: { add: 1 }, secondaries: ['cancelAdd', 'print'] });
    expect(propsOf<Any>(tree, BatchWeigh)).toMatchObject({ locked: false, mixed: ['a'], lockedNote: undefined });
    /* What is in the mix is its own plan: a deviation does not count twice. */
    expect(propsOf<Any>(tree, BatchWeigh).items[0]).toMatchObject({ planned: 2.1, actual: 2.1 });
    expect(propsOf<Any>(tree, WeighMode).mixed).toEqual(['a']);
  });
});
