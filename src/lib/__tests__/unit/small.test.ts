import { describe, expect, test, vi } from 'vitest';
import { LEVELS, INTENTS, LEVEL_LABEL, LEVEL_DESC, INTENT_LABEL, isLevel, isIntent } from '@/lib/experience';
import { buildIcs } from '@/lib/ics';
import { hasModuleChoice, parseModules, enableModule, MODULE_ROUTES } from '@/lib/modules';
import { DEFAULT_DASHBOARD, PHONE_ORDER, phoneOrder, parseDashboard, moveSlot, switchColumn } from '@/lib/dashboard';
import { milestones, nextMilestone } from '@/lib/milestones';
import { ok, fail } from '@/lib/services/result';
import { CONTACT_EMAIL, CONTACT_IS_PLACEHOLDER, LEGAL_UPDATED } from '@/lib/site/legal';
import { STAGES } from '@/lib/types/batches';
import { MATERIAL_COLS } from '@/lib/types/materials';
import { PERFUME_COLS, COLORS } from '@/lib/types/perfumes';
import * as typesIndex from '@/lib/types';
import { plural } from '@/lib/utils/i18n/plural';
import { planDilution, dilutionName, takePlan, DILUTION_PRESETS } from '@/lib/stock/dilution';
import { mediaPath, ownsMediaPath, MEDIA_TYPES } from '@/lib/media/paths';
import { validTimeZone, dayIn, isDateOnly, DEFAULT_TZ } from '@/lib/utils/tz';

describe('experience', () => {
  test('labels exist for every level and intent', () => {
    for (const l of LEVELS) { expect(LEVEL_LABEL[l]).toBeTruthy(); expect(LEVEL_DESC[l]).toBeTruthy(); }
    for (const i of INTENTS) expect(INTENT_LABEL[i]).toBeTruthy();
  });
  test('guards', () => {
    expect(isLevel('pro')).toBe(true);
    expect(isLevel('nope')).toBe(false);
    expect(isLevel(3)).toBe(false);
    expect(isIntent('gift')).toBe(true);
    expect(isIntent('x')).toBe(false);
    expect(isIntent(null)).toBe(false);
  });
});

describe('ics', () => {
  test('escapes, folds and adds descriptions only when given', () => {
    const long = 'x'.repeat(200);
    const out = buildIcs([
      { uid: 'a', date: '2026-12-31', summary: 'A; b, c\\d\ne', description: long },
      { uid: 'b', date: '2026-01-01', summary: 'Plain' },
    ], 'Cal, name', new Date('2026-01-02T03:04:05.678Z'));
    expect(out).toContain('X-WR-CALNAME:Cal\\, name');
    expect(out).toContain('SUMMARY:A\\; b\\, c\\\\d\\ne');
    expect(out).toContain('DTSTART;VALUE=DATE:20261231');
    expect(out).toContain('DTEND;VALUE=DATE:20270101');
    expect(out).toContain('DTSTAMP:20260102T030405Z');
    expect(out).toContain('\r\n x');
    expect(out.match(/DESCRIPTION/g)).toHaveLength(1);
    expect(out.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('modules', () => {
  test('choice detection', () => {
    expect(hasModuleChoice(null)).toBe(false);
    expect(hasModuleChoice(undefined)).toBe(false);
    expect(hasModuleChoice({ app_modules: null })).toBe(false);
    expect(hasModuleChoice({ app_modules: 'x' })).toBe(false);
    expect(hasModuleChoice({ app_modules: {} })).toBe(true);
  });
  test('explicit choice wins', () => {
    expect(parseModules({ app_modules: { nose: true, collection: true, mixlab: true } })).toEqual({ nose: true, collection: true, mixlab: true });
    expect(parseModules({ app_modules: { nose: 1, collection: false, mixlab: true } }, { nose: true, collection: true })).toEqual({ nose: false, collection: false, mixlab: false });
  });
  test('without a choice falls back to usage and legacy mixlab flag', () => {
    expect(parseModules(null)).toEqual({ nose: false, collection: false, mixlab: false });
    expect(parseModules(undefined, { nose: true, collection: false })).toEqual({ nose: true, collection: false, mixlab: false });
    expect(parseModules({ mixlab: true })).toEqual({ nose: false, collection: true, mixlab: true });
    expect(parseModules({}, { nose: false, collection: true })).toEqual({ nose: false, collection: true, mixlab: false });
  });
  test('enable', () => {
    const base = { nose: false, collection: false, mixlab: false };
    expect(enableModule(base, 'mixlab')).toEqual({ nose: false, collection: true, mixlab: true });
    expect(enableModule(base, 'nose')).toEqual({ nose: true, collection: false, mixlab: false });
    expect(MODULE_ROUTES.nose).toContain('/app/journal');
  });
});

describe('dashboard', () => {
  test('phone order for default and custom layouts', () => {
    expect(phoneOrder(DEFAULT_DASHBOARD)).toEqual(PHONE_ORDER);
    const custom = switchColumn(DEFAULT_DASHBOARD, 'today');
    expect(phoneOrder(custom).slice(0, 2)).toEqual(['start', 'kpis']);
    expect(phoneOrder(custom).at(-1)).toBe('today');
    /* A block that is not offered now does not count as moved. */
    expect(phoneOrder(DEFAULT_DASHBOARD.filter((s) => s.key !== 'start' && s.key !== 'milestones'))).toEqual(PHONE_ORDER.filter((key) => key !== 'start' && key !== 'milestones'));
  });
  test('parse skips junk, dedupes and fills in defaults', () => {
    expect(parseDashboard(null)).toEqual(DEFAULT_DASHBOARD);
    expect(parseDashboard({ dashboard: 'nope' })).toEqual(DEFAULT_DASHBOARD);
    const out = parseDashboard({ dashboard: [null, 1, { key: 'bogus' }, { key: 'stock', col: 'main', hidden: true }, { key: 'stock' }, { key: 'kpis', col: 'side' }, { key: 'recent', col: 'side' }] });
    expect(out[0]).toEqual({ key: 'stock', col: 'main', hidden: true });
    expect(out[1]).toEqual({ key: 'kpis', col: 'top', hidden: false });
    expect(out[2]).toEqual({ key: 'recent', col: 'side', hidden: false });
    expect(out).toHaveLength(DEFAULT_DASHBOARD.length);
  });
  test('move within a column', () => {
    expect(moveSlot(DEFAULT_DASHBOARD, 'maturation', -1).map((s) => s.key).slice(2, 4)).toEqual(['maturation', 'today']);
    expect(moveSlot(DEFAULT_DASHBOARD, 'today', -1)).toBe(DEFAULT_DASHBOARD);
    expect(moveSlot(DEFAULT_DASHBOARD.slice(2), 'kpis', 1).length).toBe(8);
  });
  test('switch column', () => {
    expect(switchColumn(DEFAULT_DASHBOARD, 'kpis')).toBe(DEFAULT_DASHBOARD);
    expect(switchColumn(DEFAULT_DASHBOARD.slice(2), 'kpis')).toHaveLength(8);
    expect(switchColumn(DEFAULT_DASHBOARD, 'stock').at(-1)).toEqual({ key: 'stock', col: 'main', hidden: false });
  });
});

describe('milestones', () => {
  const zero = { ideas: 0, materials: 0, batches: 0, evaluations: 0, finished: 0, perfumes: 0, maxVersions: 0 };
  test('labels per language and capped values', () => {
    const nl = milestones({ ...zero, materials: 30 }, true);
    expect(nl[0].label).toBe('Eerste idee');
    expect(nl.find((m) => m.key === 'library-10')).toMatchObject({ value: 10, earned: true });
    expect(milestones(zero, false)[0].label).toBe('First idea');
  });
  test('next milestone picks the relatively closest, or null', () => {
    expect(nextMilestone(milestones({ ...zero, materials: 45 }, false))?.key).toBe('library-50');
    const all = { ideas: 9, materials: 99, batches: 99, evaluations: 99, finished: 9, perfumes: 9, maxVersions: 9 };
    expect(nextMilestone(milestones(all, false))).toBeNull();
  });
});

test('result helpers', () => {
  expect(ok(1)).toEqual({ ok: true, data: 1 });
  expect(fail('x', 'f')).toEqual({ ok: false, error: 'x', field: 'f' });
});

test('constants', () => {
  expect(CONTACT_IS_PLACEHOLDER).toBe(CONTACT_EMAIL.endsWith('.example'));
  expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(STAGES[0]).toBe('planned');
  expect(MATERIAL_COLS).toContain('low_stock_g');
  expect(PERFUME_COLS).toContain('pyramid');
  expect(COLORS.length).toBeGreaterThan(5);
  expect(typesIndex.COLORS).toBe(COLORS);
  expect(DILUTION_PRESETS).toContain(10);
});

test('plural', () => {
  expect(plural({ x: '{n} items', x1: 'one item' }, 'x', 1)).toBe('one item');
  expect(plural({ x: '{n} items' }, 'x', 1)).toBe('1 items');
  expect(plural({ x: '{n} items' }, 'x', 3)).toBe('3 items');
  expect(plural({}, 'x', 3)).toBe('');
});

describe('dilution', () => {
  test('plan', () => {
    expect(planDilution(10, 10)).toEqual({ pureG: 1, solventG: 9 });
    expect(planDilution(0, 10)).toBeNull();
    expect(planDilution(10, 0)).toBeNull();
    expect(planDilution(10, 100)).toBeNull();
  });
  test('name', () => {
    expect(dilutionName('Ambroxan', 10, 'ethanol')).toBe('Ambroxan 10% in ethanol');
    expect(dilutionName('A', 2.555, 'DPG')).toBe('A 2.56% in DPG');
    expect(dilutionName('x'.repeat(200), 1, 'y')).toHaveLength(160);
  });
  test('take from lots, oldest first', () => {
    expect(takePlan([{ id: 'a', qty_g: 0 }, { id: 'b', qty_g: 2 }, { id: 'c', qty_g: 5 }, { id: 'd', qty_g: 5 }], 4)).toEqual({ updates: [{ id: 'b', qty_g: 0 }, { id: 'c', qty_g: 3 }], short: 0 });
    expect(takePlan([{ id: 'a', qty_g: 1 }, { id: 'n', qty_g: undefined as unknown as number }], 3)).toEqual({ updates: [{ id: 'a', qty_g: 0 }], short: 2 });
  });
});

describe('media paths', () => {
  test('mediaPath uses the right extension', () => {
    expect(mediaPath('u', 'journal', 'image/png')).toMatch(/^u\/journal\/.+\.png$/);
    expect(mediaPath('u', 'board', 'image/gif')).toMatch(/\.jpg$/);
    expect(MEDIA_TYPES).toContain('image/webp');
  });
  test('ownership', () => {
    expect(ownsMediaPath('u', 'u/a.jpg')).toBe(true);
    expect(ownsMediaPath('u', 'v/a.jpg')).toBe(false);
    expect(ownsMediaPath('u', 'u/../v')).toBe(false);
    expect(ownsMediaPath('u', null)).toBe(false);
    expect(ownsMediaPath('u', 'u/' + 'x'.repeat(400))).toBe(false);
  });
});

describe('tz', () => {
  test('valid zones', () => {
    expect(validTimeZone('Europe/Brussels')).toBe(true);
    expect(validTimeZone('Mars/Base')).toBe(false);
    expect(validTimeZone('')).toBe(false);
    expect(validTimeZone(null)).toBe(false);
  });
  test('day in zone', () => {
    expect(dayIn('2026-12-31T23:30:00Z', DEFAULT_TZ)).toBe('2027-01-01');
    expect(dayIn(new Date('2026-06-01T12:00:00Z'), 'UTC')).toBe('2026-06-01');
    expect(dayIn('garbage-date', 'UTC')).toBe('garbage-da');
  });
  test('date only', () => {
    expect(isDateOnly('2026-01-01')).toBe(true);
    expect(isDateOnly('2026-01-01T00:00:00Z')).toBe(true);
    expect(isDateOnly('2026-01-01T00:00:00.000+00:00')).toBe(true);
    expect(isDateOnly('2026-01-01T10:00:00Z')).toBe(false);
  });
});
