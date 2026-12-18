import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  modules: { collection: true } as Record<string, boolean>,
  schema: { notes: false, position: false, lotCode: false, maturationDays: false },
  smell: { drydowns: {} as Record<string, unknown>, maturationDays: null as number | null },
  reconstructed: null as unknown,
}));

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => h.schema }));
vi.mock('@/lib/batches/snapshotServer', () => ({ reconstructSnapshot: async () => h.reconstructed }));
vi.mock('@/lib/smell', async (orig) => ({ ...(await orig<typeof import('@/lib/smell')>()), loadSmellData: async () => h.smell }));

import Link from 'next/link';
import { dict } from '@/lib/i18n/dict';
import BatchWeigh from '@/components/batches/BatchWeigh';
import WeighMode from '@/components/batches/weigh/WeighMode';
import { emptyWeigh } from '@/lib/batches/weigh';
import BatchComposition from '@/components/batches/BatchComposition';
import BatchScentProfile from '@/components/batches/BatchScentProfile';
import BatchReviewCard from '@/components/batches/BatchReviewCard';
import { BatchCardPanel } from '@/components/batches/BatchCardPanel';
import BatchNotesCard from '@/components/batches/BatchNotesCard';
import BatchActions from '@/components/batches/BatchActions';
import BatchEvaluations from '@/components/batches/BatchEvaluations';
import BatchMoreMenu from '@/components/batches/BatchMoreMenu';
import BatchTabs from '@/components/batches/BatchTabs';
import { ButtonLink, Notice, PageHeader, Pill } from '@/components/ui';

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
  page.db.on('formula_versions', 'select', { data: s.version ?? null });
  page.db.on('formulas', 'select', { data: s.formula ?? null });
  page.db.on('batch_cards', 'select', { data: s.card ?? null });
  page.db.on('batch_feedback', 'select', { data: s.feedback === undefined ? [] : s.feedback });
}
/* De hoofdkolom staat in tabbladen (BatchTabs krijgt ze als data); we kijken naar de pagina plus de inhoud van elk tabblad. */
const tabsOf = (tree: Any) => propsOf<{ tabs: { key: string; label: string; count?: number; content: Any }[]; initial: string }>(tree, BatchTabs);
const open = async (id = ID): Promise<Any> => {
  const tree = await (await import('@/app/app/batches/[id]/page')).default({ params: sp({ id }) });
  return [tree, ...tabsOf(tree).tabs.map((tab) => tab.content)];
};
const has = (tree: Any, type: Any) => findAll(tree, type).length > 0;

beforeEach(() => {
  resetPage();
  h.modules = { collection: true };
  h.schema = { notes: false, position: false, lotCode: false, maturationDays: false };
  h.smell = { drydowns: {}, maturationDays: null };
  h.reconstructed = null;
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
    expect(tabsOf(tree[0]).tabs.map((tab) => tab.key)).toEqual(['weigh', 'notes']);
    expect(tabsOf(tree[0]).initial).toBe('weigh');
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
    for (const T of [BatchComposition, BatchScentProfile, BatchReviewCard, BatchCardPanel, BatchEvaluations, Notice, Pill, ButtonLink]) expect(has(tree, T)).toBe(false);
    const actions = propsOf(tree, BatchActions);
    expect(actions).toMatchObject({ collectionOn: true, suggestion: null, weighProgress: { weighed: 1, total: 2 }, totalGrams: 2.5, labelModal: undefined, formula: null, defaultMaturationDays: null, evalCount: 0, showPackaging: false });
    expect(propsOf(tree, BatchMoreMenu)).toMatchObject({ label: null, workflow: { activeStage: 'planned', hasOverride: false } });
    const header = propsOf(tree, PageHeader);
    expect(textOf(header.sub)).toContain(', ');
    expect(findAll(header.sub, 'span')).toHaveLength(0);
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
    // Na het bottelen opent de pagina op Samenstelling; Ruiken telt de beoordelingen, Geurkaart de reacties.
    expect(tabsOf(tree[0]).initial).toBe('recipe');
    expect(tabsOf(tree[0]).tabs.map((tab) => tab.label)).toContain(dict.nl.gTabCard);

    const actions = propsOf(tree, BatchActions);
    expect(actions).toMatchObject({ collectionOn: false, formula: { id: 'f1', status: 'testing' }, evalCount: 2, showPackaging: true, locale: 'nl' });
    expect(actions.suggestion).toEqual({ ingredients: CARD.ingredients, allergens: CARD.allergens, missing: expect.any(Array) });
    const studio = actions.labelModal.studio;
    expect(actions.labelModal.title).toBe(dict.nl.labelFor.replace('{number}', 'B-001'));
    expect(studio).toMatchObject({ productName: 'Regen', version: 4, bottleMl: 30, bottles: 2, concentratePct: 18, concentrationLabel: 'Eau de Parfum', publicUrl: '/b/tok', locale: 'nl' });
    expect(studio.qrSize).toBeGreaterThan(20);
    expect(studio.qrPath).toMatch(/^M\d+,\d+h1v1h-1z/);
    expect(propsOf(tree, BatchMoreMenu).label).toMatchObject({ text: dict.nl.labelOpen });
    expect(propsOf(tree, BatchMoreMenu).workflow.hasOverride).toBe(true);

    expect(propsOf(tree, ButtonLink)).toMatchObject({ href: '/app/rounds/r1', children: 'Proefronde, strip A' });
    const notice = textOf(findAll(tree, Notice)[0]);
    expect(notice).toContain(dict.nl.bPurposeSale);
    expect(notice).toContain('Oakmoss');
    expect(textOf(propsOf(tree, Pill).children)).toBe(dict.nl.bReconstructed);

    expect(propsOf(tree, BatchWeigh)).toMatchObject({ locked: true, showLotNumbers: true, tolerance: 2, decimals: 2, weighMode: 'g2', dropsPerMl: 25, unmeasured: ['m1'] });
    expect(has(tree, WeighMode)).toBe(false);
    expect(propsOf(tree, BatchReviewCard)).toMatchObject({ initialReview: { score: 4 }, formulaVersion: 3, hasFormula: true, aiEnabled: false, evalCount: 2 });
    expect(propsOf(tree, BatchReviewCard).items[0]).toEqual({ id: 'i1', materialId: 'm1', name: 'Iso E', dilution: 100, isSolvent: false, notePosition: 'base', grams: 2.1 });
    expect(propsOf(tree, BatchComposition)).toMatchObject({ concentratePct: 18, showLotNumbers: true, decimals: 2 });
    expect(propsOf(tree, BatchScentProfile)).toMatchObject({ pyramid: CARD.pyramid, concLabel: 'Eau de Parfum', projection: 3, longevityHours: 8 });
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ story: 'A story', maker: 'Q', feedbackOpen: false, fallbackStory: 'Rain on stone', canReact: true, nl: true, publicPath: '/b/tok' });
    expect(propsOf(tree, BatchCardPanel).feedback).toHaveLength(1);
    expect(propsOf(tree, BatchNotesCard)).toMatchObject({ initialNotes: 'shake', locked: true });

    const ev = propsOf(tree, BatchEvaluations);
    expect(ev.rows).toEqual([
      { id: 'e1', timepoint_min: 15, intensity: 3, notes: 'n', created_at: 'c' },
      { id: 'e2', timepoint_min: 60, intensity: null, notes: null, created_at: 'd' },
    ]);
    expect(ev.drydowns).toEqual({ a: {} });
    expect(ev.schedule).toEqual({ maturationUntil: '2026-04-01', maturationDays: 21, defaultDays: 30, items: [{ id: 'm1', name: 'Iso E' }], nextVersion: 4 });

    const header = propsOf(tree, PageHeader);
    expect(textOf(header.children)).toContain('Rain');
    expect(textOf(header.sub)).toContain('Rain');
  });

  test('older batches are rebuilt once; QR host falls back through the headers', async () => {
    page.headers.set('host', 'localhost:4000');
    h.reconstructed = { inci_list: ['X'], public: { ...CARD, kind: 'trial', concentrate_pct: null, version: null }, notes: 'from formula', preflight: { open: ['empty'], purpose: 'gift' } };
    setup({
      batch: { status: 'maturing', product_name: 'Prod', bottles: null, target_g: '12', formula_version_id: 'v9' },
      version: { formula_id: null, version: 7 },
    });
    let tree = await open();
    const studio = propsOf(tree, BatchActions).labelModal.studio;
    expect(studio).toMatchObject({ productName: 'Prod', version: null, bottles: null, concentrationLabel: 'Concentrate, not for skin' });
    expect(studio.bottleMl).toBeGreaterThan(0);
    expect(textOf(findAll(tree, Notice)[0])).toContain(dict.en.bPurposeGift);
    expect(textOf(findAll(tree, Notice)[0])).toContain(dict.en.bEmptyHelp);
    expect(has(tree, Pill)).toBe(false);
    /* Macerating: the evaluations show even though the module is off; no formula means no next version. */
    const ev = propsOf(tree, BatchEvaluations);
    expect(ev.schedule).toMatchObject({ defaultDays: null, items: [], nextVersion: 8 });
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ story: '', maker: '', feedbackOpen: true, fallbackStory: 'Rain on stone', canReact: true, feedback: [] });

    /* Not even a host header: localhost:3000. No reconstruction possible: the empty snapshot stays. */
    resetPage();
    h.reconstructed = null;
    setup({ batch: { status: 'bottled', snapshot: { preflight: { purpose: 'none', open: ['empty'] }, formula_name: 'Old', version: 2, notes: 'n' } }, feedback: null });
    tree = await open();
    const s2 = propsOf(tree, BatchActions).labelModal.studio;
    expect(s2).toMatchObject({ productName: 'Old', version: 2, bottleMl: expect.any(Number) });
    expect(textOf(findAll(tree, Notice)[0])).not.toContain(' · ' + dict.en.bMadeFor.split('{p}')[0]);
    expect(propsOf(tree, BatchCardPanel)).toMatchObject({ fallbackStory: 'n', feedback: [] });
    expect(propsOf(tree, BatchEvaluations).schedule.nextVersion).toBeNull();
  });

  test('a public host without a proto gets https; without a public token there is no card', async () => {
    page.headers.set('host', 'lab.example.com');
    setup({ batch: { status: 'bottled', snapshot: { formula_name: 'F' } } });
    let tree = await open();
    expect(propsOf(tree, BatchActions).labelModal).toBeDefined();
    expect(propsOf(tree, BatchMoreMenu).label).not.toBeNull();

    setup({ batch: { status: 'bottled', public_token: '' } });
    tree = await open();
    expect(propsOf(tree, BatchActions).labelModal).toBeUndefined();
    expect(has(tree, BatchCardPanel)).toBe(false);
    expect(propsOf(tree, BatchActions).suggestion).not.toBeNull();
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
    expect(propsOf(tree, BatchCardPanel).canReact).toBe(true);
    expect(findAll(propsOf(tree, PageHeader).sub, 'span')).toHaveLength(1);

    setup({ batch: { status: 'finished' } });
    tree = await open();
    expect(propsOf(tree, BatchMoreMenu).workflow.activeStage).toBe('finished');
    expect(propsOf(tree, BatchCardPanel).canReact).toBe(false);

    /* Rejected: no stage, the review modules apply; the QR comes only with label ingredients. */
    setup({ batch: { status: 'rejected', label: { ingredients: ['PARFUM'] } }, profile: { drops_per_ml: '18', weigh_mode: 'g3' } });
    tree = await open();
    expect(propsOf(tree, BatchMoreMenu).workflow.activeStage).toBeNull();
    expect(propsOf(tree, BatchEvaluations).schedule).toBeUndefined();
    expect(has(tree, BatchCardPanel)).toBe(true);
    expect(propsOf(tree, BatchActions).suggestion).not.toBeNull();

    setup({ batch: { status: 'rejected' } });
    tree = await open();
    expect(has(tree, BatchCardPanel)).toBe(false);
    expect(propsOf(tree, BatchActions).suggestion).toBeNull();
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
    /* A locked batch never mounts it. */
    setup({ batch: { status: 'planned', locked: true } });
    tree = await open();
    expect(has(tree, BatchWeigh)).toBe(true);
    expect(has(tree, WeighMode)).toBe(false);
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
    expect(propsOf(tree, ButtonLink).children).toBe('Trial round, blotter B');
    expect(propsOf(tree, BatchEvaluations)).toMatchObject({ rows: [], schedule: { nextVersion: 6 } });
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
});
