import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NotFoundError } from '@/test/next';
import { page, resetPage, sp } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);

import { Pill } from '@/components/ui';
import { FeedbackForm } from '@/components/batches/FeedbackForm';

const TOKEN = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';
beforeEach(() => resetPage());
const Page = async () => (await import('@/app/b/[token]/page')).default;
const card = (o: object = {}) => ({ number: 'B-1', product_name: 'Rose', volume_ml: 30, released_at: '2026-12-01', created_at: '2026-11-01', status: 'released', ifra_category: '4', version: 2, public: null, story: '', maker: null, feedback_open: true, ...o });
const open = async (row: object | null) => {
  page.db.on('rpc:public_card', 'rpc', { data: row });
  return (await Page())({ params: sp({ token: TOKEN }) });
};

describe('public batch page', () => {
  test('unknown codes and unbottled batches are not found', async () => {
    const P = await Page();
    await expect(P({ params: sp({ token: 'x' }) })).rejects.toBeInstanceOf(NotFoundError);
    await expect(open(null)).rejects.toBeInstanceOf(NotFoundError);
    await expect(open(card({ status: 'planned' }))).rejects.toBeInstanceOf(NotFoundError);
  });

  test('the tab and a shared link carry the name, search engines stay out', async () => {
    const { generateMetadata } = await import('@/app/b/[token]/page');
    const meta = (token = TOKEN) => generateMetadata({ params: sp({ token }) });
    const hidden = { robots: { index: false, follow: false } };
    expect(await meta('x')).toEqual(hidden);
    expect(await meta()).toEqual(hidden);
    page.db.on('rpc:public_card', 'rpc', { data: card({ status: 'planned' }) }, { data: card() }, { data: card({ product_name: null }) });
    expect(await meta()).toEqual(hidden);
    expect(await meta()).toMatchObject({ ...hidden, title: 'Rose', openGraph: { title: 'Rose' }, description: expect.stringContaining('Rose') });
    page.locale = 'nl';
    expect(await meta()).toMatchObject({ title: 'B-1', description: expect.stringContaining('De geurkaart van B-1') });
  });

  test('a full card: class, pyramid, profile, story, allergens and feedback', async () => {
    const tree = await open(
      card({
        public: {
          version: 3,
          kind: 'product',
          conc_class: 'Eau de Parfum',
          concentrate_pct: 18,
          created_on: '2026-12-10',
          pyramid: { top: ['Bergamot'], heart: [], base: ['Musk', 'Amber'] },
          projection: 3.6,
          longevity_hours: 20,
          ingredients: ['ALCOHOL', 'PARFUM'],
          allergens: ['LIMONENE'],
        },
        story: '  Rain on stone  ',
        maker: ' Quinn ',
      }),
    );
    const text = textOf(tree);
    expect(text).toContain('Eau de Parfum · 18%');
    expect(text).toContain('30 ml');
    expect(text).toContain('Cat. 4');
    expect(text).toContain('Rain on stone');
    expect(text).toContain('— Quinn');
    expect(text).toContain('Bergamot');
    expect(text).toContain('3.6 / 5');
    expect(text).toContain('ALCOHOL, PARFUM');
    expect(findAll(tree, Pill).map((p) => p.props.tone)).toEqual(['accent', 'neutral', 'warn']);
    expect(propsOf(tree, FeedbackForm)).toEqual({ token: TOKEN, maker: 'Quinn', nl: false });
    const bars = findAll(tree, 'div').filter((d) => d.props.style?.width);
    expect(bars[0].props.style.width).toBe('100%');
  });

  test('an old or sparse card still shows what it can', async () => {
    let tree = await open(card({ product_name: null, volume_ml: null, ifra_category: null, version: null, released_at: null, created_at: null, story: null, maker: '  ', feedback_open: false, public: { legacy: true, concentrate_pct: 18 } }));
    let text = textOf(tree);
    expect(text).toContain('B-1');
    expect(text).toContain('Eau de Parfum · 18%');
    expect(text).toContain('—');
    expect(findAll(tree, FeedbackForm)).toHaveLength(0);
    expect(findAll(tree, Pill)).toHaveLength(1);

    /* No class and no volume: no subtitle; only a profile, no pyramid. */
    page.locale = 'nl';
    tree = await open(card({ status: 'bottled', volume_ml: null, public: { kind: null, conc_class: null, pyramid: { top: [], heart: [], base: [] }, longevity_hours: 4 } }));
    text = textOf(tree);
    expect(findAll(tree, 'h1')[0].props.children).toBe('Rose');
    expect(findAll(tree, 'p').some((p) => String(p.props.className).includes('mt-1.5 mb-0'))).toBe(false);
    expect(findAll(tree, 'div').filter((d) => d.props.style?.width)[0].props.style.width).toBe('33%');
    expect(propsOf(tree, FeedbackForm).nl).toBe(true);

    /* Only a pyramid; a trial is a concentrate; volume without class. */
    tree = await open(card({ status: 'maturing', public: { kind: 'trial', pyramid: { top: [], heart: ['Rose'], base: [] }, projection: 1 } }));
    expect(textOf(tree)).toContain('Concentraat, niet voor de huid');
    tree = await open(card({ public: { concentrate_pct: 0 } }));
    expect(textOf(tree)).toContain('30 ml');
    tree = await open(card({ public: { kind: 'product', conc_class: 'Eau de Toilette', concentrate_pct: null } }));
    expect(textOf(tree)).toContain('Eau de Toilette');
    expect(textOf(tree)).not.toContain('Eau de Toilette ·');
    tree = await open(card({ public: null, maker: undefined, feedback_open: undefined }));
    expect(propsOf(tree, FeedbackForm).maker).toBeNull();
  });

  test('the weigh session, the review and the notes never reach the public card (G8)', async () => {
    /* The page shows only what the RPC returns; even a row that wrongly carried private data shows none of it. */
    const tree = await open(
      card({
        public: { kind: 'product', conc_class: 'Eau de Parfum', ingredients: ['PARFUM'], weigh: { events: [{ type: 'confirm', at: 'SECRET-WEIGH' }] }, review: { summary: 'SECRET-REVIEW' }, notes: 'SECRET-NOTES' },
        label: { weigh: { tare: 'cumulative', events: [{ type: 'kept', at: 'SECRET-WEIGH' }] }, review: { summary: 'SECRET-REVIEW' } },
        notes: 'SECRET-NOTES',
      }),
    );
    const json = JSON.stringify(tree, (_key, value) => (typeof value === 'function' || typeof value === 'symbol' ? undefined : value));
    for (const secret of ['SECRET-WEIGH', 'SECRET-REVIEW', 'SECRET-NOTES', 'cumulative']) expect(json).not.toContain(secret);
    /* The RPC itself: the newest definition of public_card builds a whitelist and never passes label.weigh, review or notes. */
    const dir = join(process.cwd(), 'supabase/migrations');
    const sql = readdirSync(dir)
      .sort()
      .map((file) => readFileSync(join(dir, file), 'utf8'))
      .filter((text) => text.includes('function public.public_card'))
      .at(-1)!;
    const body = sql.slice(sql.indexOf('function public.public_card'), sql.indexOf('$$;', sql.indexOf('function public.public_card')));
    expect(body).toContain("'ingredients', b.label -> 'ingredients'");
    expect(body).not.toMatch(/'label',\s*b\.label/);
    expect(body).not.toMatch(/label\s*->\s*'(weigh|review|notes)'/);
    expect(body).not.toMatch(/b\.notes/);
  });
});
