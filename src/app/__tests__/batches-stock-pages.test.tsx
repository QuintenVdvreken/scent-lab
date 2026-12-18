import { beforeEach, describe, expect, test, vi } from 'vitest';
import Link from 'next/link';
import { page, resetPage } from '@/test/pages';
import { elements, findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const schema = vi.hoisted(() => ({ position: true }));
vi.mock('@/lib/batches/schema', () => ({ batchSchema: async () => ({ notes: true, position: schema.position, lotCode: true, maturationDays: true }) }));
const h = vi.hoisted(() => ({ overview: null as Any, args: [] as unknown[] }));
vi.mock('@/lib/formulas/stock', async (orig) => {
  const real = await orig<typeof import('@/lib/formulas/stock')>();
  return {
    ...real,
    stockOverview: (...a: Parameters<typeof real.stockOverview>) => {
      h.args = a;
      return h.overview ?? real.stockOverview(...a);
    },
  };
});

import { dict } from '@/lib/i18n/dict';
import { Empty, PageHeader, Pill } from '@/components/ui';
import BatchBoard from '@/components/batches/BatchBoard';
import NewBatchButton from '@/components/batches/NewBatchButton';
import { BatchWorkflowButton } from '@/components/batches/BatchWorkflowDialog';

beforeEach(() => {
  schema.position = true;
  resetPage();
  h.overview = null;
});

describe('batches board', () => {
  const Page = async () => (await import('@/app/app/batches/page')).default;

  test('no batches: one sentence and a way to the atelier', async () => {
    const tree = await (await Page())();
    expect(findAll(tree, Empty)).toHaveLength(1);
    expect(textOf(tree)).toContain(dict.en.boardEmpty);
    expect(textOf(tree)).toContain(dict.en.batchGoAtelier);
    expect(textOf(tree)).not.toContain(dict.en.batchEmptyList);
    expect(findAll(tree, NewBatchButton)).toHaveLength(0);
    expect(findAll(tree, 'section')).toHaveLength(0);
    expect(propsOf(tree, BatchWorkflowButton).stages.length).toBeGreaterThan(0);
  });

  test('no batches but an idea with a formula: the empty state starts a batch directly', async () => {
    page.db.on('formulas', 'select', {
      data: [{ id: 'f1', code: 'R', name: 'Rose', status: 'active', created_at: '2026-01-01', updated_at: null, formula_versions: [{ id: 'v1', version: 1 }] }],
    });
    page.db.on('formula_items', 'select', { data: [{ version_id: 'v1', grams: 2 }] });
    const tree = await (await Page())();
    const empty = findAll(tree, Empty);
    expect(empty).toHaveLength(1);
    expect(findAll(empty[0], NewBatchButton)).toHaveLength(1);
    expect(textOf(empty[0])).not.toContain(dict.en.batchGoAtelier);
  });

  test('builds the board, the ideas for a new batch and the rejected list', async () => {
    page.db.on('batches', 'select', {
      data: [
        { id: 'b1', number: 'B-1', product_name: 'Prod', status: 'weighed', target_g: '20', snapshot: { formula_name: 'Rose', version: 2 }, label: null, maturation_until: null },
        { id: 'b2', number: 'B-2', product_name: null, status: 'planned', target_g: null, snapshot: null, label: null, maturation_until: '2027-01-01' },
        { id: 'b3', number: 'B-3', product_name: 'Old', status: 'rejected', snapshot: null },
        { id: 'b4', number: 'B-4', product_name: null, status: 'rejected', snapshot: { formula_name: 'Oud' } },
        { id: 'b5', number: 'B-5', product_name: null, status: 'rejected', snapshot: null },
        { id: 'b6', number: 'B-6', product_name: 'Mat', status: 'maturing', target_g: null, snapshot: null, label: null, maturation_until: '2099-01-29', maturation_days: 28 },
      ],
    });
    page.db.on('evaluations', 'select', { data: [{ batch_id: 'b6', created_at: '2026-12-01T10:00:00Z', drydown: null }, { batch_id: null, created_at: '2026-12-01T10:00:00Z' }] });
    page.db.on('profiles', 'select', { data: { layout: null } });
    page.db.on('formulas', 'select', {
      data: [
        { id: 'f1', code: 'R', name: 'Rose', status: 'active', created_at: '2026-01-01', updated_at: '2026-12-01', formula_versions: [{ id: 'v1', version: 1 }, { id: 'v2', version: 2 }] },
        { id: 'f2', code: 'O', name: 'Oud', status: 'idea', created_at: '2026-06-01', updated_at: null, formula_versions: [{ id: 'v3', version: 1 }] },
        { id: 'f3', code: 'E', name: 'Empty', status: 'idea', created_at: '2026-01-01', updated_at: null, formula_versions: [] },
        { id: 'f4', code: 'A', name: 'Arch', status: 'archived', created_at: '2026-01-01', updated_at: null, formula_versions: [{ id: 'v9', version: 1 }] },
      ],
    });
    page.db.on('formula_items', 'select', { data: [{ version_id: 'v2', grams: 1 }, { version_id: 'v2', grams: '2' }, { version_id: 'v2', grams: 0 }, { version_id: 'v3', grams: null }] });
    page.db.on('batch_items', 'select', { data: [{ batch_id: 'b1', planned_g: 1, actual_g: 1 }, { batch_id: 'b1', planned_g: 2, actual_g: null }, { batch_id: 'b1', planned_g: 0, actual_g: null }] });
    page.locale = 'nl';
    const tree = await (await Page())();
    const board = propsOf(tree, BatchBoard);
    expect(board.loc).toBe('nl-BE');
    expect(board.items).toEqual([
      { id: 'b1', number: 'B-1', name: 'Rose', version: 2, status: 'weighed', label: null, target: 20, done: 1, total: 2, maturationUntil: null, next: 2, dayOf: null, smellDue: null },
      { id: 'b2', number: 'B-2', name: 'B-2', version: undefined, status: 'planned', label: null, target: null, done: 0, total: 0, maturationUntil: '2027-01-01', next: null, dayOf: null, smellDue: null },
      /* Maturing: Day n of N counted from the start of maturation, like the Now panel (B6). */
      { id: 'b6', number: 'B-6', name: 'Mat', version: undefined, status: 'maturing', label: null, target: null, done: 0, total: 0, maturationUntil: '2099-01-29', next: null, dayOf: { n: 0, total: 28, until: '2099-01-29' }, smellDue: null },
    ]);
    expect(propsOf(tree, NewBatchButton).ideas).toEqual([
      { id: 'f1', code: 'R', name: 'Rose', status: 'active', version: 2, lines: 2 },
      { id: 'f2', code: 'O', name: 'Oud', status: 'idea', version: 1, lines: 0 },
    ]);
    const rejected = findAll(tree, Link);
    expect(rejected.map((l) => textOf(l))).toEqual([`B-3Old${dict.nl.bsRejected}`, `B-4Oud${dict.nl.bsRejected}`, `B-5${dict.nl.bsRejected}`]);
    expect(propsOf(tree, Pill).children).toBe(3);
    /* Without the position column the lines come in table order; the counts stay the same. */
    schema.position = false;
    expect(propsOf(await (await Page())(), BatchBoard).items[0]).toMatchObject({ done: 1, total: 2, next: 2 });
  });

  test('in English with only rejected batches the board is empty', async () => {
    page.db.on('batches', 'select', { data: [{ id: 'b3', number: 'B-3', status: 'rejected', snapshot: null, product_name: null }] });
    const tree = await (await Page())();
    expect(findAll(tree, Empty)).toHaveLength(1);
    expect(findAll(tree, Link)).toHaveLength(1);
    page.db.on('batches', 'select', { data: [{ id: 'b1', number: 'B-1', status: 'planned', snapshot: null, product_name: null }] });
    page.db.on('batch_items', 'select', { data: null });
    expect(propsOf(await (await Page())(), BatchBoard).loc).toBe('en-GB');
  });
});

describe('stock', () => {
  const Page = async () => (await import('@/app/app/stock/page')).default;
  /* StockBadge is a small component in the page file: run it to see what it shows. */
  const badges = (tree: Any) => elements(tree).filter((e) => (e.type as Any)?.name === 'StockBadge').map((e) => (e.type as Any)(e.props));

  test('without lots it sends you to the materials', async () => {
    page.db.on('batches', 'select', { data: [{ id: 'b1' }] });
    page.db.on('batch_items', 'select', { data: null });
    const tree = await (await Page())();
    expect(findAll(tree, Empty)).toHaveLength(1);
    expect(h.args[2]).toEqual([]);
    expect(h.args[3]).toBeUndefined();
  });

  test('shows stock, needs, value and a shopping list', async () => {
    page.db.on('materials', 'select', { data: [{ id: 'm1', name: 'Iso E', price: '10', pack_g: '100', low_stock_g: '5' }, { id: 'm2', name: 'Ambrox', price: null, pack_g: null, low_stock_g: null }, { id: 'm3', name: 'X', price: 3, pack_g: 0, low_stock_g: null }] });
    page.db.on('material_lots', 'select', { data: [{ material_id: 'm1', qty_g: '3' }, { material_id: 'm1', qty_g: null }] });
    page.db.on('batches', 'select', { data: [{ id: 'b1' }] });
    page.db.on('batch_items', 'select', { data: [{ material_id: 'm1', planned_g: '2' }] });
    page.db.on('profiles', 'select', { data: { currency: 'USD', low_stock_g: '7' } });
    const row = (o: object) => ({ id: 'm', name: 'M', tracked: true, stock: 1, need: 0, short: 0, value: null, status: 'ok', ...o });
    h.overview = {
      rows: [
        row({ id: 'r1', name: 'Out', stock: 0, status: 'out', need: 2, short: 2, value: 0 }),
        row({ id: 'r2', name: 'Low', status: 'low', value: 1.5 }),
        row({ id: 'r3', name: 'Short', status: 'short', need: 3, short: 1 }),
        row({ id: 'r4', name: 'Fine', status: 'ok' }),
        row({ id: 'r5', name: 'Free', tracked: false, status: 'untracked', need: 1 }),
        row({ id: 'r6', name: 'Hidden', tracked: false, status: 'untracked' }),
      ],
      shopping: [
        { id: 'r1', name: 'Out', short: 2, status: 'out', limit: 5, buy: 100, cost: 10 },
        { id: 'r2', name: 'Low', short: 0, status: 'low', limit: 5, buy: 50, cost: null },
        { id: 'r7', name: 'Empty', short: 0, status: 'out', limit: 5, buy: null, cost: null },
      ],
      totalCost: 10,
      unknownPrice: true,
    };
    let tree = await (await Page())();
    expect(h.args[0]).toEqual([
      { id: 'm1', name: 'Iso E', pricePerG: 0.1, packG: 100, limit: 5 },
      { id: 'm2', name: 'Ambrox', pricePerG: null, packG: null, limit: null },
      { id: 'm3', name: 'X', pricePerG: null, packG: 0, limit: null },
    ]);
    expect(h.args.slice(1)).toEqual([{ m1: 3 }, [{ material_id: 'm1', grams: 2 }], 7]);
    const links = findAll(tree, Link).map((l) => l.props.href);
    expect(links).toContain('/app/materials/edit/r5#m-stock');
    expect(links).not.toContain('/app/materials/edit/r6#m-stock');
    const text = textOf(tree);
    for (const k of ['stockReasonShort', 'stockReasonOut', 'stockBuyPack', 'stockBuyUnknown', 'stockShopUnknownPrice', 'stockUntracked'] as const) expect(text).toContain(dict.en[k]);
    expect(text).toContain(dict.en.stockReasonLow.replace('{n}', '5'));
    expect(text).toContain('$');
    const shown = badges(tree);
    expect(shown.map((b: Any) => textOf(b) || textOf(b.props.children))).toHaveLength(5);
    expect(shown.filter((b: Any) => b.type === Pill).map((b: Any) => b.props.tone)).toEqual(['bad', 'warn', 'bad']);

    /* Nothing worth showing, nothing to buy, no value known. */
    page.db.on('batches', 'select', { data: null });
    page.db.on('profiles', 'select', { data: null });
    h.overview = { rows: [row({ tracked: false, status: 'untracked' })], shopping: [], totalCost: 0, unknownPrice: false };
    tree = await (await Page())();
    expect(textOf(tree)).toContain(dict.en.stockShopNone);
    expect(textOf(tree)).toContain('—');
    expect(h.args[2]).toEqual([]);
    expect(h.args[3]).toBeUndefined();
  });
});
