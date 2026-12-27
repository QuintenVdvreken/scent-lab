import { beforeEach, describe, expect, test, vi } from 'vitest';
import Link from 'next/link';
import { NotFoundError } from '@/test/next';
import { page, redirected, resetPage, sp } from '@/test/pages';
import { findAll, propsOf } from '@/test/tree';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
const h = vi.hoisted(() => ({
  modules: { mixlab: true } as Record<string, boolean>,
  tags: vi.fn(async (..._a: unknown[]) => true),
  email: vi.fn(() => true),
  reconstruct: vi.fn(async (..._a: unknown[]): Promise<Any> => null),
}));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/lib/materials/tags', async (orig) => ({ ...(await orig<object>()), materialsHaveTags: h.tags }));
vi.mock('@/lib/notifyEmail', () => ({ emailConfigured: h.email }));
vi.mock('@/lib/batches/snapshotServer', () => ({ reconstructSnapshot: h.reconstruct }));

import { dict } from '@/lib/i18n/dict';
import { Empty, PageHeader } from '@/components/ui';
import { SettingsForm, AccountSettings } from '@/components/common/SettingsForms';
import { FamilyTagSettings } from '@/components/settings/CustomLists';
import MixLab from '@/components/MixLab';
import LogList from '@/components/LogList';
import TurnOnModule from '@/components/modules/TurnOnModule';
import BottleLabelStudio from '@/components/batches/BottleLabelStudio';
import RoundSession from '@/components/rounds/RoundSession';

const ID = '0b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f10';
const ID2 = '1b0e8c8e-5f6a-4c1e-9c39-6d1b7d8a9f11';
beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'k');
  resetPage();
  h.modules = { mixlab: true };
  h.tags.mockResolvedValue(true);
});

describe('settings', () => {
  test('without a session or profile you leave', async () => {
    const Page = (await import('@/app/app/settings/page')).default;
    page.db.setUser(null);
    expect(await redirected(Page)).toBe('/login');
    page.db.setUser({ id: 'u1' });
    expect(await redirected(Page)).toBe('/app');
  });

  test('shows your profile, calendar link, level, lists and tags', async () => {
    const Page = (await import('@/app/app/settings/page')).default;
    page.headers = new Headers({ host: 'lab.test' });
    page.db.setUser({ id: 'u1', email: 'me@x.be', user_metadata: { experience: 'hobby' } } as Any);
    page.db.on('profiles', 'select', { data: { id: 'u1', calendar_token: 'tok', layout: { families: [{ label: 'Rose' }] } } });
    page.db.on('materials', 'select', { data: [{ tags: ['a', 'b'] }, { tags: ['a'] }, { tags: null }] });
    let tree = await Page();
    expect(propsOf(tree, SettingsForm)).toMatchObject({ level: 'hobby', calendarUrl: 'https://lab.test/api/calendar/tok.ics', emailReady: true, p: { locale: 'en' } });
    expect(propsOf(tree, FamilyTagSettings).tagsReady).toBe(true);
    expect(propsOf(tree, FamilyTagSettings).families.map((f: Any) => f.label)).toEqual(['Rose']);
    expect(propsOf(tree, FamilyTagSettings).tags.length).toBe(2);
    expect(propsOf(tree, AccountSettings).email).toBe('me@x.be');

    h.tags.mockResolvedValue(false);
    page.db.setUser({ id: 'u1', user_metadata: { experience: 'nope' } } as Any);
    page.db.on('profiles', 'select', { data: { id: 'u1', calendar_token: 't' } });
    page.locale = 'nl';
    tree = await Page();
    expect(propsOf(tree, SettingsForm).level).toBe('');
    expect(propsOf(tree, FamilyTagSettings)).toMatchObject({ tagsReady: false, tags: [] });
    expect(propsOf(tree, AccountSettings)).toMatchObject({ email: '', nl: true });
    expect(propsOf(tree, PageHeader).sub).toBe('Alles wordt meteen bewaard.');
    page.db.on('materials', 'select', { data: null });
    h.tags.mockResolvedValue(true);
    expect(propsOf(await Page(), FamilyTagSettings).tags).toEqual([]);
    page.db.setUser({ id: 'u1' });
    expect(propsOf(await Page(), SettingsForm).level).toBe('');
  });
});

describe('mixlab', () => {
  test('turned off it offers to turn it on', async () => {
    h.modules = { mixlab: false };
    const tree = await (await import('@/app/app/mixlab/page')).default({ searchParams: sp({}) });
    expect(findAll(tree, Empty)).toHaveLength(1);
    expect(propsOf(tree, TurnOnModule).module).toBe('mixlab');
  });

  test('loads perfumes, chat, a saved mix and the list of mixes', async () => {
    const Page = (await import('@/app/app/mixlab/page')).default;
    page.db.on('perfumes', 'select', { data: [{ id: 'p1', name: 'Rose' }, { id: 'p2', name: 'Oud' }] });
    page.db.on('profiles', 'select', { data: { ai_enabled: false } });
    page.db.on('chat_messages', 'select', { data: [{ role: 'assistant', content: 'Hi' }, { role: 'user', content: 7 }] });
    page.db.on('mixes', 'select', { data: [{ id: 'mx' }] }, { data: { items: [{ perfume_id: 'p1', sprays: 2 }, { perfume_id: 'gone', sprays: 1 }] } });
    let tree = await Page({ searchParams: sp({ mix: ID }) });
    expect(propsOf(tree, MixLab)).toMatchObject({ initialMix: { p1: 2 }, initialMsgs: [{ r: 'u', t: '7' }, { r: 'a', t: 'Hi' }], aiEnabled: false });
    expect(propsOf(tree, LogList)).toMatchObject({ names: { p1: 'Rose', p2: 'Oud' }, locale: 'en' });

    page.db.reset();
    page.locale = 'nl';
    tree = await Page({ searchParams: sp({ mix: 'bad' }) });
    expect(propsOf(tree, MixLab)).toMatchObject({ perfumes: [], initialMix: {}, initialMsgs: [], aiEnabled: true });
    expect(findAll(tree, LogList)).toHaveLength(0);
    page.db.on('mixes', 'select', { data: [{ id: 'mx' }] }, { data: null });
    tree = await Page({ searchParams: sp({ mix: ID }) });
    expect(propsOf(tree, MixLab).initialMix).toEqual({});
    expect(findAll(tree, 'h2').map((e) => e.props.children)).toContain('Bewaarde mixen');
  });
});

describe('label page', () => {
  const Page = async () => (await import('@/app/app/batches/[id]/label/page')).default;
  const full = { inci_list: ['ALCOHOL'], public: { version: 3, concentrate_pct: 18, conc_class: 'Eau de Parfum', kind: 'product' }, formula_name: 'Rose' };

  test('only a valid, bottled batch has a label', async () => {
    const P = await Page();
    await expect(P({ params: sp({ id: 'x' }) })).rejects.toBeInstanceOf(NotFoundError);
    await expect(P({ params: sp({ id: ID }) })).rejects.toBeInstanceOf(NotFoundError);
    page.db.on('batches', 'select', { data: { id: ID, status: 'weighed' } });
    await expect(P({ params: sp({ id: ID }) })).rejects.toBeInstanceOf(NotFoundError);
  });

  test('reads the snapshot and makes a QR code for the public page', async () => {
    const P = await Page();
    page.headers = new Headers({ 'x-forwarded-host': 'lab.test', 'x-forwarded-proto': 'https' });
    page.db.on('batches', 'select', { data: { id: ID, number: 'B-1', product_name: 'Prod', status: 'bottled', bottle_ml: '30', bottles: '4', public_token: 'tok', snapshot: full } });
    let p = propsOf(await P({ params: sp({ id: ID }) }), BottleLabelStudio);
    expect(p).toMatchObject({ batchId: ID, productName: 'Prod', version: 3, bottleMl: 30, bottles: 4, concentratePct: 18, concentrationLabel: 'Eau de Parfum', publicUrl: '/b/tok', locale: 'en' });
    expect(p.qrSize).toBeGreaterThan(20);
    expect(p.qrPath).toMatch(/^M\d+,\d+h1v1h-1z/);
    expect(h.reconstruct).not.toHaveBeenCalled();

    /* An older batch without a full snapshot is rebuilt once; no bottle size uses the planned grams. */
    h.reconstruct.mockResolvedValueOnce({ ...full, public: { kind: 'trial' }, version: 2, items: [{ planned_g: 8 }, { planned_g: null }] });
    page.headers = new Headers({ host: 'localhost:3000' });
    page.locale = 'nl';
    page.db.on('batches', 'select', { data: { id: ID, number: 'B-1', product_name: null, status: 'bottled', bottle_ml: null, bottles: null, target_g: 50, public_token: 't', snapshot: null } });
    p = propsOf(await P({ params: sp({ id: ID }) }), BottleLabelStudio);
    expect(p).toMatchObject({ productName: 'Rose', version: 2, bottles: null, concentratePct: null, concentrationLabel: 'Concentraat, niet voor de huid', locale: 'nl' });
    expect(p.bottleMl).toBeGreaterThan(5);

    /* Nothing to rebuild and nothing planned: the target weight decides; a forwarded host without protocol is https. */
    page.headers = new Headers({ 'x-forwarded-host': 'lab.test' });
    page.db.on('batches', 'select', { data: { id: ID, number: 'B-2', product_name: null, status: 'bottled', bottle_ml: null, target_g: null, public_token: 't', snapshot: {} } });
    p = propsOf(await P({ params: sp({ id: ID }) }), BottleLabelStudio);
    expect(p).toMatchObject({ productName: 'B-2', version: null, concentrationLabel: null });
    expect(p.bottleMl).toBeGreaterThan(0);
    page.headers = new Headers();
    expect(propsOf(await P({ params: sp({ id: ID }) }), BottleLabelStudio).publicUrl).toBe('/b/t');
  });
});

describe('trial round', () => {
  const Page = async () => (await import('@/app/app/rounds/[id]/page')).default;
  const round = (mod: string, extra: object = {}) => ({ round: { id: ID, mod, change: `change ${mod}`, ...extra } });

  test('the tab title follows your language', async () => {
    const { generateMetadata } = await import('@/app/app/rounds/[id]/page');
    expect(await generateMetadata()).toEqual({ title: 'Trial round' });
    page.locale = 'nl';
    expect(await generateMetadata()).toEqual({ title: 'Proefronde' });
  });

  test('unknown rounds are not found', async () => {
    const P = await Page();
    await expect(P({ params: sp({ id: 'x' }) })).rejects.toBeInstanceOf(NotFoundError);
    await expect(P({ params: sp({ id: ID }) })).rejects.toBeInstanceOf(NotFoundError);
    page.db.on('batches', 'select', { data: [{ id: 'b', snapshot: { round: { id: ID2, mod: 'A' } } }, { id: 'c', snapshot: null }] });
    await expect(P({ params: sp({ id: ID }) })).rejects.toBeInstanceOf(NotFoundError);
  });

  test('shows the strips in order with their formula, weighing and evaluations', async () => {
    const P = await Page();
    page.db.on('batches', 'select', {
      data: [
        { id: 'b2', number: 'B-2', status: 'weighed', snapshot: round('B'), formula_version_id: 'v2' },
        { id: 'b1', number: 'B-1', status: 'planned', snapshot: round('A', { dipped_at: '2026-12-01', winner: 'b2' }), formula_version_id: 'v1' },
        { id: 'b3', number: 'B-3', status: 'planned', snapshot: round('C'), formula_version_id: null },
      ],
    });
    page.db.on('formula_versions', 'select', { data: [{ id: 'v1', formula_id: 'f1', version: 4 }, { id: 'v2', formula_id: 'f1', version: 5 }] });
    page.db.on('batch_items', 'select', {
      data: [
        { batch_id: 'b2', material_id: 'm1', planned_g: '1.5', actual_g: 1.4, materials: { name: 'Iso E' } },
        { batch_id: 'b1', material_id: 'm1', planned_g: 2, actual_g: null, materials: null },
      ],
    });
    page.db.on('evaluations', 'select', { data: [{ batch_id: 'b1', intensity: 3 }] });
    page.db.on('formulas', 'select', { data: { id: 'f1', name: 'Rose', code: 'R' } });
    let tree = await P({ params: sp({ id: ID }) });
    const p = propsOf(tree, RoundSession);
    expect(p.strips.map((s: Any) => [s.mod, s.version, s.weighed])).toEqual([
      ['A', 4, false],
      ['B', 5, true],
      ['C', null, false],
    ]);
    expect(p.strips[0].items).toEqual([{ material_id: 'm1', name: '?', planned_g: 2 }]);
    expect(p).toMatchObject({ formulaId: 'f1', dippedAt: '2026-12-01', winner: 'b2', evaluations: [{ batch_id: 'b1', intensity: 3 }], nl: false });
    expect(propsOf(tree, PageHeader).sub).toBe('Rose, from version 4');
    expect(findAll(tree, Link).map((l) => l.props.href)).toContain('/app/atelier/f1?tab=lab');

    page.locale = 'nl';
    tree = await P({ params: sp({ id: ID }) });
    expect(propsOf(tree, PageHeader)).toMatchObject({ title: 'Proefronde', sub: 'Rose, vanaf versie 4' });
  });

  test('a round without a known formula still works', async () => {
    const P = await Page();
    page.db.on('batches', 'select', { data: [{ id: 'b1', number: 'B-1', status: 'planned', snapshot: round('A'), formula_version_id: null }] });
    const tree = await P({ params: sp({ id: ID }) });
    const p = propsOf(tree, RoundSession);
    expect(p).toMatchObject({ formulaId: null, dippedAt: null, winner: null, evaluations: [] });
    expect(p.strips[0]).toMatchObject({ weighed: false, items: [], version: null });
    expect(propsOf(tree, PageHeader).sub).toBeUndefined();
    expect(findAll(tree, Link)).toHaveLength(0);
  });
});
