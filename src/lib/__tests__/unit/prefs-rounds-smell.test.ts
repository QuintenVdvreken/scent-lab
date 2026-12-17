import { describe, expect, test, vi } from 'vitest';
import { parseConcentrations, lumenStyleRule, withAccountDefaults, DEFAULT_PREFS } from '@/lib/prefs';
import { describeChange, suggestChanges, readRound } from '@/lib/rounds';
import { smellSchedule, currentSmellPoint, parseDrydown, drydownFlags, loadSmellData, openLogSmell, LOG_SMELL_EVENT } from '@/lib/smell';
import { createDb } from '@/test/supabase';

describe('prefs', () => {
  test('concentrations skip junk and default labels', () => {
    expect(parseConcentrations([null, 'x', { pct: 12, label: 5 }, { pct: 12, label: 'dup' }])).toEqual([{ label: '', pct: 12 }]);
  });
  test('lumen style rule covers every option', () => {
    const r = lumenStyleRule({ length: 'detailed', style: 'evocative', initiative: 'active' });
    expect(r).toContain('uitgebreider');
    expect(r).toContain('beeldend');
    expect(r).toContain('ongevraagd voorstel');
    const b = lumenStyleRule({ length: 'short', style: 'balanced', initiative: 'quiet' });
    expect(b).toContain('balans');
    expect(b).toContain('enkel wat gevraagd');
    expect(lumenStyleRule({ length: 'short', style: 'technical', initiative: 'normal' }).split('\n')).toHaveLength(2);
  });
  test('idea settings beat account defaults', () => {
    const acc = { ...DEFAULT_PREFS, defaultTargetG: 50, defaultBottleMl: 30, defaultMaturationDays: 14, tolerancePct: 2 };
    expect(withAccountDefaults({ defaultTargetG: null, defaultBottleMl: null, defaultMaturationDays: null, tolerancePct: null } as any, acc)).toMatchObject({ defaultTargetG: 50, defaultBottleMl: 30, defaultMaturationDays: 14, tolerancePct: 2 });
    expect(withAccountDefaults({ defaultTargetG: 5, defaultBottleMl: 5, defaultMaturationDays: 5, tolerancePct: 1 } as any, acc)).toMatchObject({ defaultTargetG: 5, tolerancePct: 1 });
  });
});

describe('rounds', () => {
  const name = (id: string) => id.toUpperCase();
  test('describe every change in both languages', () => {
    expect(describeChange({ kind: 'scale', material_id: 'a', factor: 1 }, name, true)).toBe('A ±0%');
    expect(describeChange({ kind: 'scale', material_id: 'a', factor: 0.75 }, name, false)).toBe('A −25%');
    expect(describeChange({ kind: 'remove', material_id: 'a' }, name, false)).toBe('Without A');
    expect(describeChange({ kind: 'remove', material_id: 'a' }, name, true)).toBe('Zonder A');
    expect(describeChange({ kind: 'add', material_id: 'a', grams: 0.5 }, name, true)).toMatch(/^Met A \(0,5/);
    expect(describeChange({ kind: 'add', material_id: 'a', grams: 0.5 }, name, false)).toMatch(/^With A \(0.5/);
  });
  test('suggestions for a big top and small base', () => {
    const lines = [
      { material_id: 'a', name: 'A', grams: 50, tier: 'top' as const },
      { material_id: 'b', name: 'B', grams: 30, tier: 'heart' as const },
      { material_id: 'c', name: 'C', grams: 10, tier: 'base' as const },
      { material_id: 'd', name: 'D', grams: 1, tier: null },
      { material_id: 'e', name: 'E', grams: 2, tier: null },
    ];
    const s = suggestChanges(lines);
    expect(s.find((x) => x.change.kind === 'tier' && x.change.tier === 'top')!.change).toMatchObject({ factor: 0.8 });
    expect(s.find((x) => x.change.kind === 'tier' && x.change.tier === 'base')!.change).toMatchObject({ factor: 1.3 });
    expect(s.at(-1)!.change).toEqual({ kind: 'remove', material_id: 'd' });
    expect(suggestChanges([{ material_id: 'x', name: 'X', grams: 0, tier: null }])).toEqual([]);
  });
  test('readRound tolerates odd fields', () => {
    expect(readRound(null)).toBeNull();
    expect(readRound({ round: 'x' })).toBeNull();
    expect(readRound({ round: { id: 'r', mod: 'Z' } })).toBeNull();
    expect(readRound({ round: { id: 'r', mod: 'A', change: 1, started_at: 2, dipped_at: 'd', winner: 'B' } })).toEqual({ id: 'r', mod: 'A', change: '', started_at: '', dipped_at: 'd', winner: 'B' });
    expect(readRound({ round: { id: 'r', mod: 'B', change: 'c', started_at: 's' } })).toEqual({ id: 'r', mod: 'B', change: 'c', started_at: 's', dipped_at: null, winner: null });
  });
});

describe('smell', () => {
  test('invalid evaluation dates are ignored; no open point gives null', () => {
    const pts = smellSchedule({ maturation_until: '2026-12-20', maturation_days: 28 }, [{ created_at: 'not a date' }], new Date('2026-12-10T10:00:00Z'));
    expect(pts.every((p) => p.state !== 'done')).toBe(true);
    expect(currentSmellPoint(pts.map((p) => ({ ...p, remind: false, state: 'done' as const })))).toBeNull();
  });
  test('parseDrydown keeps only valid values', () => {
    const d = parseDrydown({ day: 3, medium: 'skin', opening: ['a', 1], heart: 'x', longevityH: 6, projection: 3, rating: 9, items: { a: { balance: 'too_weak' }, b: null, c: { balance: 'meh' } }, offNotes: 'off', verdict: 'reject' })!;
    expect(d).toMatchObject({ day: 3, medium: 'skin', opening: ['a'], heart: [], longevityH: 6, projection: 3, rating: null, items: { a: { balance: 'too_weak' } }, offNotes: 'off', verdict: 'reject' });
    const e = parseDrydown({ day: '1', items: 'x', longevityH: Infinity, offNotes: 3, verdict: 'keep' })!;
    expect(e).toMatchObject({ medium: 'blotter', longevityH: null, offNotes: '', verdict: 'keep' });
    expect(parseDrydown({ day: 1, verdict: 'adjust' })!.verdict).toBe('adjust');
    expect(parseDrydown({ day: 1, verdict: 'nope' })!.verdict).toBeNull();
    expect(drydownFlags(d)).toEqual({ a: 'weak' });
  });
  test('loadSmellData', async () => {
    const db = createDb();
    db.on('evaluations', 'select', { data: [{ id: 'e1', drydown: { day: 1 } }, { id: 'e2', drydown: null }] }, { error: { message: 'x' } }, { data: null });
    db.on('batches', 'select', { data: { maturation_days: '14' } }, { error: { message: 'x' } }, { data: null });
    expect(await loadSmellData(db.client, 'b')).toMatchObject({ maturationDays: 14, drydowns: { e1: { day: 1 } } });
    expect(await loadSmellData(db.client, 'b')).toEqual({ drydowns: {}, maturationDays: null });
    expect(await loadSmellData(db.client, 'b')).toEqual({ drydowns: {}, maturationDays: null });
  });
  test('openLogSmell dispatches an event, and is a no-op without window', () => {
    const fn = vi.fn();
    vi.stubGlobal('window', new EventTarget());
    window.addEventListener(LOG_SMELL_EVENT, (e) => fn((e as CustomEvent).detail));
    openLogSmell('d7');
    openLogSmell();
    expect(fn.mock.calls).toEqual([['d7'], [null]]);
    vi.stubGlobal('window', undefined);
    expect(() => openLogSmell()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
