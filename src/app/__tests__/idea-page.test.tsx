import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { propsOf } from '@/test/tree';
import type { Query } from '@/test/supabase';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);

import { dict } from '@/lib/i18n/dict';
import IdeaWorkspace from '@/components/atelier/IdeaWorkspace';
import IdeaJourney from '@/components/atelier/IdeaJourney';
import LabEditor from '@/components/formulas/LabEditor';
import { InspirationProvider } from '@/components/atelier/InspirationContext';
import { NoteReasons } from '@/components/atelier/IdeaBoard';
import { ScentChoiceProvider } from '@/components/atelier/ScentChoice';
import IterationList from '@/components/atelier/IterationList';
import IdeaSettingsPanel from '@/components/atelier/IdeaSettingsPanel';
import SavedToast from '@/components/ui/SavedToast';

const ID = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';
const past = '2026-01-01';
const future = '2099-01-01';
beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'k');
  resetPage();
});

interface Scenario {
  formula?: Any;
  versions?: Any[];
  items?: Any[];
  allItems?: Any[];
  made?: Any[];
  batches?: Any[];
  batchItems?: Any[] | null;
  evals?: Any[];
  evalDates?: Any[];
  profile?: Any;
  materials?: Any[] | null;
  lots?: Any[] | null;
  refs?: Any[] | null;
}
const V1 = { id: 'v1', version: 1, notes: null, ifra_category: '4', created_at: '2026-01-01T10:00:00Z' };
const V2 = { id: 'v2', version: 2, notes: ' rain ', ifra_category: '4', created_at: '2026-02-01T10:00:00Z', target_concentrate_pct: 18, product_kind: 'edp', solvent: 'ethanol' };
const ideas = (...names: string[]) => names.map((name) => ({ id: `s-${name}`, name, position: 'heart' }));
const lines = (version_id: string, n: number) => Array.from({ length: n }, (_, i) => ({ version_id, material_id: `m${i}`, grams: 1 }));

function setup(s: Scenario = {}) {
  const val = <K extends keyof Scenario>(k: K, d: unknown) => (k in s ? s[k] : d);
  const has = (q: Query, name: string) => q.chain.some((c) => c[0] === name);
  page.db.reset();
  page.db.on('formulas', 'select', { data: s.formula === undefined ? { id: ID, code: 'R', name: 'Rose', status: 'draft', board: null, scent_ideas: null, board_stages: null } : s.formula });
  page.db.on('formula_versions', 'select', { data: s.versions ?? [V1] });
  page.db.on('formula_items', 'select', (q) => ({ data: has(q, 'in') ? val('allItems', []) : val('items', []) }));
  page.db.on('batches', 'select', (q) => ({ data: String(q.columns).startsWith('id,') ? val('batches', []) : val('made', []) }));
  page.db.on('evaluations', 'select', (q) => ({ data: String(q.columns).startsWith('batch_id') ? val('evalDates', []) : val('evals', []) }));
  page.db.on('batch_items', 'select', { data: s.batchItems === undefined ? [] : s.batchItems });
  page.db.on('profiles', 'select', { data: s.profile ?? null });
  page.db.on('materials', 'select', { data: s.materials === undefined ? [] : s.materials });
  page.db.on('material_lots', 'select', { data: s.lots === undefined ? [] : s.lots });
  page.db.on('allergen_refs', 'select', { data: s.refs === undefined ? [] : s.refs });
}
const open = async (q: Record<string, string> = {}) => (await import('@/app/app/atelier/[id]/page')).default({ params: sp({ id: ID }), searchParams: sp(q) });
const next = (tree: Any) => propsOf(tree, IdeaJourney).next;
const ws = (tree: Any) => propsOf(tree, IdeaWorkspace);

describe('idea page', () => {
  test('without an AI service on the server, Lumen stays out of sight', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    setup();
    const tree = await open();
    expect(propsOf(tree, InspirationProvider).aiEnabled).toBe(false);
    expect(propsOf(ws(tree).labPanel, LabEditor).aiEnabled).toBe(false);
  });

  test('the tab shows the name of the idea', async () => {
    const { generateMetadata } = await import('@/app/app/atelier/[id]/page');
    expect(await generateMetadata({ params: sp({ id: ID }) })).toEqual({});
    page.db.on('formulas', 'select', { data: { name: 'Fig Leaf' } });
    expect(await generateMetadata({ params: sp({ id: ID }) })).toEqual({ title: 'Fig Leaf' });
  });

  test('unknown ideas are not found', async () => {
    const P = (await import('@/app/app/atelier/[id]/page')).default;
    await expect(P({ params: sp({ id: 'x' }), searchParams: sp({}) })).rejects.toBeInstanceOf(NotFoundError);
    setup({ formula: null });
    await expect(open()).rejects.toBeInstanceOf(NotFoundError);
    setup({ versions: [] });
    await expect(open()).rejects.toBeInstanceOf(NotFoundError);
  });

  test('a new idea starts at the idea and passes everything to its panels', async () => {
    setup({
      materials: [{ id: 'm1', name: 'Iso E', note_position: 'base', family: 'Woody', is_solvent: false, odor_desc: 'Velvet' }, { id: 'm2', name: 'DPG' }],
      lots: [{ material_id: 'm1', qty_g: '5' }, { material_id: 'm1', qty_g: null }],
      refs: null,
    });
    const tree = await open({ saved: 'Rose' });
    expect(next(tree)).toMatchObject({ cta: 'To inspiration', action: { kind: 'tab', tab: 'inspiration' } });
    expect(ws(tree)).toMatchObject({ initialTab: 'inspiration', closed: false, lines: 0, finishMode: 'more', finishNeedsConfirm: true, versionNumber: 1 });
    expect(ws(tree).sub).toMatch(/^Draft, version 1 from /);
    expect(propsOf(tree, SavedToast).message).toBe(dict.en.perfumeSaved.replace('{name}', 'Rose'));
    expect(propsOf(ws(tree).inspirationPanel, NoteReasons).materials).toEqual([
      { id: 'm1', name: 'Iso E', position: 'base', family: 'Woody', isSolvent: false, stock: 5, odorDesc: 'Velvet', cas: null },
      { id: 'm2', name: 'DPG', position: null, family: null, isSolvent: false, stock: null, odorDesc: null, cas: null },
    ]);
    expect(propsOf(tree, ScentChoiceProvider).initial).toEqual({ chosen: [], locked: false, failed: false });
    expect(propsOf(tree, InspirationProvider)).toMatchObject({ initialBrief: '', initialTree: [], aiEnabled: true });
    const lab = propsOf(ws(tree).labPanel, LabEditor);
    expect(lab).toMatchObject({ decimals: 3, dropsPerMl: 20, aiEnabled: true, currency: 'EUR', stock: { m1: 5 } });
    expect(lab.version).toMatchObject({ target_concentrate_pct: null, product_kind: null, solvent: null });
    expect(lab.refs.length).toBeGreaterThan(0);
    expect(propsOf(ws(tree).iterationsPanel, IterationList)).toMatchObject({ items: [], loc: 'en-GB' });
    expect(propsOf(ws(tree).settingsPanel, IdeaSettingsPanel).formula).toEqual({ id: ID, code: 'R', name: 'Rose', status: 'draft' });
  });

  test('a new batch starts like your newest batch that was not rejected', async () => {
    const product = { kind: 'spray', pct: 20, carrier_id: 'eth' };
    const row = (id: string, status: string, snapshot: Any) => ({ id, number: id, status, snapshot, created_at: '2026-03-01T10:00:00Z', formula_version_id: 'v1' });
    setup({ batches: [row('b3', 'rejected', { trial: true }), row('b2', 'released', { product }), row('b1', 'released', { trial: true })] });
    expect(propsOf(ws(await open()).labPanel, LabEditor).lastBatch).toEqual({ kind: 'spray', pct: 20, carrierId: 'eth' });
    setup({ batches: [row('b1', 'planned', { trial: true })] });
    expect(propsOf(ws(await open()).labPanel, LabEditor).lastBatch).toBeNull();
  });

  test('Inspiration shows the same scents as the lab: the lines of the version, then what you chose with the idea', async () => {
    const formula = { id: ID, code: 'R', name: 'Rose', status: 'draft', board: null, scent_ideas: { items: ideas('Iso E', 'Rose', 'Cherry', 'DPG') }, board_stages: null };
    const materials = [{ id: 'm1', name: 'Iso E', note_position: 'base' }, { id: 'm2', name: 'DPG', is_solvent: true }, { id: 'm3', name: 'Rose', note_position: 'heart' }];
    const versions = [{ ...V1, id: '10000000-0000-4000-8000-000000000001' }, { ...V2, id: '10000000-0000-4000-8000-000000000002' }];
    const scene = { formula, materials, versions, items: [{ material_id: 'm1', grams: 1, flag: null, layer: 'top' }] };
    const read = (tree: Any) => {
      const { chosen, locked } = propsOf(tree, ScentChoiceProvider).initial;
      return { locked, chosen: chosen.map((c: Any) => [c.name, c.tier, c.owned]) };
    };
    setup(scene);
    let tree = await open();
    expect(read(tree)).toEqual({ locked: false, chosen: [['Iso E', 'top', true], ['Rose', 'heart', true], ['Cherry', 'heart', false], ['DPG', 'heart', false]] });
    expect(propsOf(tree, ScentChoiceProvider).initial.chosen[2].href).toContain('v%3D2');
    expect(propsOf(ws(tree).labPanel, LabEditor)).toMatchObject({ scentIdeas: formula.scent_ideas.items, lock: { reason: null } });

    /* Een oudere of vaste versie krijgt niets bij. */
    expect(read(await open({ v: '1' })).chosen).toHaveLength(3);
    for (const [locked_reason, locked] of [['approved', 'approved'], [null, 'batch']]) {
      setup(scene);
      page.db.on('formula_versions', 'select', (q) => ({ data: String(q.columns).includes('locked_at') ? { locked_at: '2026-12-01', locked_reason } : versions }));
      tree = await open();
      expect(read(tree)).toMatchObject({ locked });
      expect(read(tree).chosen).toHaveLength(3);
    }
  });

  test('walks the journey: notes, formula, test batch', async () => {
    setup({ versions: [V1, V2], profile: { currency: 'USD', weigh_mode: 'g2', drops_per_ml: '25', ai_enabled: false, layout: { board_questions: null } } });
    let tree = await open();
    expect(next(tree).cta).toBe('Pick scents');
    const lab = propsOf(ws(tree).labPanel, LabEditor);
    expect(lab).toMatchObject({ decimals: 2, dropsPerMl: 25, aiEnabled: false, currency: 'USD' });
    expect(lab.version).toMatchObject({ target_concentrate_pct: 18, product_kind: 'edp', solvent: 'ethanol' });

    /* Answers on the board count as an idea too; three scents chosen. */
    setup({
      formula: { id: ID, code: 'R', name: 'Rose', status: 'testing', board: { notes: [{ text: ' ' }], answers: { a: ' sea ', b: undefined } }, scent_ideas: { items: ideas('Fig', 'Rose', 'Moss') }, board_stages: null },
      profile: { drops_per_ml: 0 },
    });
    tree = await open();
    expect(next(tree).cta).toBe('Start the formula');
    expect(propsOf(ws(tree).journey, IdeaJourney).quietOn).toBe('lab');
    expect(propsOf(ws(tree).labPanel, LabEditor).dropsPerMl).toBe(20);

    setup({ formula: { id: ID, code: 'R', name: 'Rose', status: 'draft', board: { notes: [{ q: 'why' }] }, scent_ideas: { items: ideas('Fig', 'Rose', 'Moss') } }, allItems: lines('v1', 2), items: [{ grams: 1 }, { grams: 0 }] });
    tree = await open();
    expect(next(tree)).toMatchObject({ cta: dict.en.batchNew, action: { kind: 'batch' } });
    expect(ws(tree)).toMatchObject({ lines: 1, initialTab: 'lab' });

    setup({ allItems: lines('v1', 2), batches: [{ id: 'b0', number: 'B-0', status: 'rejected', snapshot: null }, { id: 'b1', number: 'B-1', status: 'planned', target_g: '10', created_at: '2026-03-01', snapshot: { version: 1 }, label: null }], batchItems: [{ batch_id: 'b1', actual_g: null }, { batch_id: 'b1', actual_g: 2 }] });
    tree = await open();
    expect(next(tree)).toMatchObject({ cta: 'Weigh', action: { kind: 'href', href: '/app/batches/b1' } });
    expect(propsOf(ws(tree).iterationsPanel, IterationList).items).toEqual([{ id: 'b1', number: 'B-1', name: 'Rose', version: 1, status: 'planned', label: null, target: 10, done: 1, total: 2, createdAt: '2026-03-01' }]);
  });

  test('then mature, evaluate and finish', async () => {
    /* A filtered batch is weighed but not in the weighed list: the first live batch is used. */
    setup({ batches: [{ id: 'b1', number: 'B-1', status: 'filtered', target_g: null, created_at: 'x', snapshot: null, label: null, maturation_until: future }], batchItems: null });
    let tree = await open();
    expect(next(tree)).toMatchObject({ cta: 'Open batch', action: { href: '/app/batches/b1' } });
    expect(ws(tree).finishMode).toBe('more');
    setup({ batches: [{ id: 'b2', number: 'B-2', status: 'weighed', maturation_until: future }] });
    expect(next(await open()).action.href).toBe('/app/batches/b2');

    /* Matured by date on a bottled batch: evaluate on the first live batch; with a maturing one, that one. */
    setup({ batches: [{ id: 'b3', number: 'B-3', status: 'bottled', maturation_until: past }] });
    tree = await open();
    expect(next(tree)).toMatchObject({ cta: 'Evaluate', action: { href: '/app/batches/b3' } });
    expect(ws(tree)).toMatchObject({ finishMode: 'direct', initialTab: 'iterations' });
    setup({ batches: [{ id: 'b3', number: 'B-3', status: 'bottled', maturation_until: past }, { id: 'b4', number: 'B-4', status: 'maturing', maturation_until: past }] });
    expect(next(await open()).action.href).toBe('/app/batches/b4');

    /* Evaluated after the smell date: finishing is next, without its own button in the header. */
    setup({ batches: [{ id: 'b5', number: 'B-5', status: 'released', maturation_until: past }], evalDates: [{ batch_id: 'b5', created_at: '2026-06-01T10:00:00Z' }], evals: [{ timepoint_min: 60 }] });
    tree = await open();
    expect(next(tree)).toMatchObject({ cta: dict.en.ideaCloseBtn, action: { kind: 'finish' } });
    expect(ws(tree)).toMatchObject({ finishMode: 'hidden', finishNeedsConfirm: false });
    expect(propsOf(ws(tree).iterationsPanel, IterationList).evaluations).toEqual([{ timepoint_min: 60 }]);
  });

  test('copes with empty answers from the database', async () => {
    setup({ formula: { id: ID, code: 'R', name: 'Rose', status: 'approved', board: { notes: null }, scent_ideas: { items: null } }, versions: [V1, V2], made: null as Any, items: null as Any, allItems: null as Any, batches: null as Any, evals: null as Any, evalDates: null as Any, materials: null, lots: null });
    const tree = await open();
    expect(ws(tree)).toMatchObject({ versionNumber: 2, lines: 0 });
    expect(propsOf(ws(tree).labPanel, LabEditor)).toMatchObject({ items: [], materials: [], history: [{ version: 1, items: [] }, { version: 2, items: [] }] });
    page.db.reset();
    page.db.on('formulas', 'select', { data: { id: ID, status: 'draft' } });
    page.db.on('formula_versions', 'select', { data: null });
    await expect(open()).rejects.toBeInstanceOf(NotFoundError);
  });

  test('a running trial round leads back to the smelling session', async () => {
    const round = (o: object) => ({ round: { id: 'r1', mod: 'A', ...o } });
    setup({ batches: [{ id: 'b1', number: 'B-1', status: 'planned', snapshot: round({}) }] });
    let tree = await open();
    expect(next(tree)).toMatchObject({ text: 'A trial round is running. The samples still need weighing or dipping.', action: { href: '/app/rounds/r1' } });
    setup({ batches: [{ id: 'b1', number: 'B-1', status: 'released', maturation_until: past, snapshot: round({ dipped_at: past }) }, { id: 'b2', number: 'B-2', status: 'planned', snapshot: round({ id: 'r0', winner: 'b9' }) }], evalDates: [{ batch_id: null, created_at: '2026-06-01T10:00:00Z' }] });
    tree = await open();
    expect(next(tree).text).toBe('A trial round is running. Your blotters are ready to smell.');
    expect(ws(tree).finishMode).toBe('direct');
  });

  test('a finished idea opens on its made version and is closed', async () => {
    setup({
      formula: { id: ID, code: 'R', name: 'Rose', status: 'approved', board: null, scent_ideas: null, board_stages: { inheritWorkflow: false, stages: [{ key: 'planned', label: 'Plan' }] } },
      versions: [V1, V2],
      made: [{ formula_version_id: 'v1', status: 'weighed', created_at: '2026-03-01' }],
    });
    let tree = await open();
    expect(ws(tree)).toMatchObject({ versionNumber: 1, closed: true, finishMode: 'hidden', initialTab: 'lab' });
    expect(next(tree)).toMatchObject({ action: { kind: 'none' } });
    expect(ws(tree).sub).toMatch(/^Approved/);

    /* ?v picks a version directly, ?tab a tab; archived is closed too; an unknown status shows as is. */
    setup({ formula: { id: ID, code: 'R', name: 'Rose', status: 'archived', board_stages: { inheritWorkflow: false } }, versions: [V1, V2], made: null as Any });
    tree = await open({ v: '1', tab: 'settings' });
    expect(ws(tree)).toMatchObject({ versionNumber: 1, initialTab: 'settings', closed: true });
    for (const tab of ['inspiration', 'lab', 'iterations']) expect(ws(await open({ tab })).initialTab).toBe(tab);
    setup({ formula: { id: ID, code: 'R', name: 'Rose', status: 'mystery' } });
    expect(ws(await open({ tab: 'nope' })).sub).toMatch(/^mystery, version 1/);
  });

  test('in Dutch', async () => {
    page.locale = 'nl';
    const texts: string[] = [];
    const run = async (s: Scenario) => {
      setup(s);
      const tree = await open();
      texts.push(next(tree).text, next(tree).cta ?? '');
      return tree;
    };
    const tree = await run({});
    expect(ws(tree).sub).toMatch(/ van /);
    expect(propsOf(ws(tree).iterationsPanel, IterationList).loc).toBe('nl-BE');
    await run({ versions: [V2] });
    await run({ versions: [V2], formula: { id: ID, code: 'R', name: 'Rose', status: 'draft', scent_ideas: { items: ideas('Fig', 'Rose', 'Moss') } } });
    await run({ allItems: lines('v1', 2) });
    await run({ allItems: lines('v1', 2), batches: [{ id: 'b1', number: 'B-1', status: 'planned' }] });
    await run({ batches: [{ id: 'b1', number: 'B-1', status: 'weighed', maturation_until: future }] });
    await run({ batches: [{ id: 'b1', number: 'B-1', status: 'released' }] });
    await run({ formula: { id: ID, code: 'R', name: 'Rose', status: 'approved' } });
    await run({ batches: [{ id: 'b1', number: 'B-1', status: 'released' }], evalDates: [{ batch_id: 'b1', created_at: '2026-06-01T10:00:00Z' }] });
    const round = { round: { id: 'r1', mod: 'A' } };
    await run({ batches: [{ id: 'b1', number: 'B-1', status: 'planned', snapshot: round }] });
    await run({ batches: [{ id: 'b1', number: 'B-1', status: 'planned', snapshot: { round: { ...round.round, dipped_at: past } } }] });
    expect(texts).toEqual(
      expect.arrayContaining([
        dict.nl.ideaCloseBtn, 'Naar inspiratie', 'Geuren kiezen', 'Begin de formule', 'Afwegen', 'Open batch', 'Beoordelen', 'Naar de proefronde',
        'Maak een kleine proefbatch.',
        'Deze geur is afgerond. Wil je verder schaven, open dan het idee opnieuw.',
        'Er loopt een proefronde. Je strips liggen klaar om te ruiken.',
      ]),
    );
  });
});
