import { describe, expect, test, vi } from 'vitest';
import { buildNotifications, loadNotifications, type NotifyItem } from '@/lib/notifications';
import { buildDigestEmail, freshItems, emailConfigured } from '@/lib/notifyEmail';
import { DEFAULT_PREFS } from '@/lib/prefs';
import { createDb } from '@/test/supabase';

const prefs = { ...DEFAULT_PREFS.notify };
const today = new Date('2026-12-10T10:00:00Z');

describe('buildNotifications', () => {
  test.each([true, false])('mature, smell and stock items (nl=%s)', (nl) => {
    const items = buildNotifications({
      nl, today, prefs: { ...prefs, soonDays: 3 },
      batches: [
        { id: 'ready', number: 'B1', product_name: 'Dusk', status: 'maturing', maturation_until: '2026-12-09', maturation_days: 1 },
        { id: 'one', number: 'B2', product_name: null, status: 'maturing', maturation_until: '2026-12-11' },
        { id: 'two', number: 'B3', product_name: null, status: 'maturing', maturation_until: '2026-12-12' },
        { id: 'far', number: 'B4', product_name: null, status: 'maturing', maturation_until: '2027-01-30' },
        { id: 'planned', number: 'B5', product_name: null, status: 'planned', maturation_until: null },
        { id: 'nodate', number: 'B6', product_name: null, status: 'maturing', maturation_until: null },
        { id: 'smellend', number: 'B7', product_name: null, status: 'maturing', maturation_until: '2026-12-10', maturation_days: 28 },
      ],
      evals: [{ batch_id: 'smellend', created_at: '2026-11-20T10:00:00Z' }],
      alerts: [
        { id: 'm1', name: 'Out', stock: 0, need: 0, reason: 'out' },
        { id: 'm2', name: 'Short', stock: 1, need: 3, reason: 'short' },
        { id: 'm3', name: 'Low', stock: 2, need: 0, reason: 'low' },
      ],
    });
    const ids = items.map((i) => i.id);
    expect(ids.some((id) => id.startsWith('mature-ready'))).toBe(false);
    expect(ids).toContain('mature-one-2026-12-11-soon');
    expect(ids).toContain('mature-two-2026-12-12-soon');
    expect(ids.some((id) => id.includes('far'))).toBe(false);
    expect(ids.some((id) => id.startsWith('mature-smellend'))).toBe(false);
    expect(ids).toContain('smell:smellend:end');
    const one = items.find((i) => i.id.startsWith('mature-one'))!;
    expect(one.body).toContain(nl ? '1 dag ' : '1 day.');
    const two = items.find((i) => i.id.startsWith('mature-two'))!;
    expect(two.body).toContain(nl ? '2 dagen' : '2 days');
    const off = buildNotifications({ nl, today, prefs: { ...prefs, smell: false }, alerts: [], batches: [{ id: 'ready', number: 'B1', product_name: 'Dusk', status: 'maturing', maturation_until: '2026-12-09' }] });
    expect(off[0]).toMatchObject({ id: 'mature-ready-2026-12-09-ready' });
    expect(off[0].body).toBe(nl ? 'Dusk (B1) is uitgerijpt.' : 'Dusk (B1) has finished maturing.');
    expect(items[0].tone).toBe('bad');
    expect(items.at(-1)!.tone).toBe('warn');
    const short = items.find((i) => i.id === 'stock-m2-short')!;
    expect(short.body).toMatch(nl ? /^Nog/ : /left, not enough/);
    expect(items.find((i) => i.id === 'stock-m1-out')!.body).toMatch(nl ? /^Op\./ : /^Out of stock/);
    expect(items.find((i) => i.id === 'stock-m3-low')!.body).toMatch(nl ? /^Bijna op/ : /^Running low/);
  });
  test('smell day reminders and default days, prefs off', () => {
    const batches = [{ id: 'b', number: 'B', product_name: null, status: 'maturing', maturation_until: '2026-12-16', maturation_days: null }];
    const items = buildNotifications({ nl: false, today, prefs: { ...prefs, mature: false, stock: false }, batches, alerts: [], defaultDays: 7 });
    expect(items.map((i) => i.id)).toEqual(['smell:b:d1']);
    expect(items[0].title).toContain('1');
    expect(buildNotifications({ nl: false, today, prefs: { ...prefs, smell: false, mature: false, stock: false }, batches, alerts: [] })).toEqual([]);
  });
});

describe('loadNotifications', () => {
  test('returns nothing when every notification is off', async () => {
    const db = createDb();
    db.on('profiles', 'select', { data: { layout: { prefs: { notify: { mature: false, stock: false, smell: false } } } } });
    expect(await loadNotifications(db.client, { nl: true })).toEqual([]);
  });
  test('session mode with fallbacks for missing columns', async () => {
    const db = createDb();
    db.on('profiles', 'select', { data: { low_stock_g: 10, layout: null } });
    db.on('materials', 'select', { data: [{ id: 'm1', name: 'Amb', low_stock_g: null }, { id: 'm2', name: 'Iso', low_stock_g: 1 }] });
    db.on('material_lots', 'select', { data: [{ material_id: 'm1', qty_g: 2 }, { material_id: 'm1', qty_g: null }, { material_id: 'm2', qty_g: 0.5 }] });
    db.on('batches', 'select', { error: { message: 'no maturation_days' } }, { data: [
      { id: 'b1', number: 'B1', product_name: null, status: 'maturing', maturation_until: '2026-12-09' },
      { id: 'b2', number: 'B2', product_name: null, status: 'planned', maturation_until: null },
    ] });
    db.on('evaluations', 'select', { error: { message: 'no drydown' } }, { data: [{ batch_id: 'b1', created_at: '2026-12-01T10:00:00Z' }] });
    db.on('batch_items', 'select', { data: [{ material_id: 'm2', planned_g: 3 }] });
    const items = await loadNotifications(db.client, { nl: false });
    expect(items.map((i) => i.id)).toEqual(expect.arrayContaining(['stock-m2-short', 'stock-m1-low']));
    expect(db.find('batches')[1].columns).toBe('id,number,product_name,status,label,maturation_until,base:snapshot->base');
    expect(db.find('evaluations')).toHaveLength(2);
  });
  test('service mode filters on the user id', async () => {
    const db = createDb();
    db.on('profiles', 'select', { data: { layout: { prefs: { notify: { stock: false } } } } });
    db.on('batches', 'select', { data: [{ id: 'b1', number: 'B1', product_name: null, status: 'maturing', maturation_until: '2026-12-09' }] });
    db.on('evaluations', 'select', { data: [{ batch_id: 'b1', created_at: '2026-12-01T10:00:00Z', drydown: { day: 1 } }] });
    await loadNotifications(db.client, { nl: true, userId: 'u9' });
    for (const t of ['profiles', 'materials', 'material_lots', 'batches', 'evaluations'])
      expect(db.find(t)[0].chain.some((c) => c[0] === 'eq' && c[2] === 'u9')).toBe(true);
    expect(db.find('batch_items')).toHaveLength(0);
  });
  test('handles empty data', async () => {
    const db = createDb();
    db.on('profiles', 'select', { data: null });
    db.on('batches', 'select', { data: null });
    expect(await loadNotifications(db.client, { nl: true })).toEqual([]);
    const db2 = createDb();
    db2.on('batches', 'select', { data: [{ id: 'b', number: 'B', product_name: null, status: 'maturing', maturation_until: '2026-12-09' }, { id: 'p', number: 'P', product_name: null, status: 'planned', maturation_until: null }] });
    db2.on('evaluations', 'select', { data: null });
    db2.on('batch_items', 'select', { data: null });
    expect(Array.isArray(await loadNotifications(db2.client, { nl: true, userId: 'u' }))).toBe(true);
  });
});

describe('digest email', () => {
  const it = (id: string, kind: NotifyItem['kind'], title = 'T<', body = 'B&'): NotifyItem => ({ id, kind, tone: 'info', title, body, href: `/x/${id}` });
  test.each([true, false])('subjects (nl=%s)', (nl) => {
    const s = (items: NotifyItem[], name?: string | null) => buildDigestEmail(items, { nl, name, origin: 'https://o' });
    expect(s([it('a', 'mature'), it('b', 'stock')]).subject).toMatch(nl ? /1 batch en 1 grondstof vragen/ : /1 batch and 1 material need/);
    expect(s([it('a', 'mature'), it('c', 'smell'), it('b', 'stock'), it('d', 'stock')]).subject).toMatch(nl ? /2 batches en 2 grondstoffen/ : /2 batches and 2 materials/);
    expect(s([it('a', 'mature', 'Ready', 'Dusk')]).subject).toBe('Ready: Dusk');
    expect(s([it('a', 'mature'), it('c', 'smell')]).subject).toMatch(nl ? /zijn \(bijna\) klaar/ : /are \(almost\) ready/);
    expect(s([it('b', 'stock')]).subject).toMatch(nl ? /1 grondstof raken/ : /1 material running/);
    expect(s([it('b', 'stock'), it('d', 'stock')]).subject).toMatch(nl ? /2 grondstoffen/ : /2 materials/);
    const named = s([it('a', 'mature')], 'Q"');
    expect(named.html).toContain(nl ? 'Dag Q&quot;,' : 'Hi Q&quot;,');
    expect(named.html).toContain('T&lt;');
    expect(named.html).not.toContain(nl ? 'Voorraad' : '>Stock<');
    expect(named.text).toContain('https://o/x/a');
    expect(s([it('b', 'stock')], null).text.split('\n')[0]).toBe(nl ? 'Dag,' : 'Hi,');
  });
  test('fresh items and config', () => {
    expect(freshItems([it('a', 'stock'), it('b', 'stock')], ['a', 3])).toHaveLength(1);
    expect(freshItems([it('a', 'stock')], 'x')).toHaveLength(1);
    vi.stubEnv('RESEND_API_KEY', 'k'); vi.stubEnv('NOTIFY_FROM_EMAIL', 'f'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 's');
    expect(emailConfigured()).toBe(true);
    vi.stubEnv('NOTIFY_FROM_EMAIL', '');
    expect(emailConfigured()).toBe(false);
    vi.unstubAllEnvs();
  });
});
