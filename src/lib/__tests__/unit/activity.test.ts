import { describe, expect, test } from 'vitest';
import { buildActivity, activityDays, bestStreak, streak, GROUP_OF, type ActivitySource } from '@/lib/activity';

const src: ActivitySource = {
  formulas: [{ id: 'f', name: 'Dusk', code: 'F1', created_at: '2026-12-01T10:00:00Z' }],
  versions: [
    { id: 'v1', formula_id: 'f', version: 1, created_at: '2026-12-01T10:00:00Z' },
    { id: 'v2', formula_id: 'f', version: 2, created_at: '2026-12-02T10:00:00Z' },
    { id: 'vx', formula_id: 'missing', version: 3, created_at: '2026-12-02T10:00:00Z' },
  ],
  batches: [
    { id: 'b1', number: 'B-1', product_name: 'Named', created_at: '2026-12-03T10:00:00Z', released_at: '2026-12-04T10:00:00Z', formula_version_id: 'v2' },
    { id: 'b2', number: 'B-2', product_name: null, created_at: '2026-12-03T10:00:00Z', released_at: null, formula_version_id: 'v2' },
    { id: 'b3', number: 'B-3', product_name: null, created_at: '2026-12-03T11:00:00Z', released_at: null, formula_version_id: null },
    { id: 'b4', number: 'B-4', product_name: null, created_at: '2026-12-03T12:00:00Z', released_at: null, formula_version_id: 'gone' },
  ],
  evaluations: [
    { id: 'e0', batch_id: 'b1', timepoint_min: 0, intensity: 3, notes: 'fresh', created_at: '2026-12-05T10:00:00Z' },
    { id: 'e1', batch_id: 'b3', timepoint_min: 90, intensity: null, notes: null, created_at: '2026-12-05T11:00:00Z' },
    { id: 'e2', batch_id: null, timepoint_min: 60 * 48, intensity: null, notes: 'late', created_at: '2026-12-05T12:00:00Z' },
    { id: 'e3', batch_id: 'unknown', timepoint_min: 0, intensity: null, notes: null, created_at: '2026-12-05T13:00:00Z' },
  ],
  materials: [
    ...['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, name: id.toUpperCase(), created_at: `2026-12-06T1${i}:00:00Z` })),
    { id: 'z', name: 'Late', created_at: '2026-12-06T09:00:00Z' },
    { id: 'q', name: 'Q', created_at: '2026-12-07T09:00:00Z' },
    { id: 'r', name: 'R', created_at: '2026-12-08T09:00:00Z' },
    { id: 's', name: 'S', created_at: '2026-12-08T08:00:00Z' },
  ],
  perfumes: [
    { id: 'p1', name: 'Terre', house: 'Hermès', created_at: '2026-12-09T10:00:00Z' },
    { id: 'p2', name: 'Plain', house: null, created_at: '2026-12-09T10:00:00Z' },
  ],
  mixes: [{ id: 'm', name: 'Mixy', created_at: '2026-12-10T10:00:00Z' }],
};

describe('buildActivity', () => {
  test.each([true, false])('all event kinds (nl=%s)', (nl) => {
    const events = buildActivity(src, nl);
    const by = (id: string) => events.find((e) => e.id === id)!;
    expect(by('ff').title).toBe(nl ? 'Nieuw idee: Dusk' : 'New idea: Dusk');
    expect(by('vv2').href).toBe('/app/atelier/f?tab=lab&v=2');
    expect(events.some((e) => e.id === 'vvx')).toBe(false);
    expect(by('bb1').title).toContain('Named');
    expect(by('bb2').title).toContain('Dusk');
    expect(by('bb3').title).toContain('B-3');
    expect(by('bb4').title).toContain('B-4');
    expect(by('rb1').title).toBe(nl ? 'Klaar om te beoordelen: Named' : 'Ready for review: Named');
    expect(by('ee0')).toMatchObject({ detail: '3/5, fresh', href: '/app/batches/b1' });
    expect(by('ee0').title).toContain(nl ? 'Meteen' : 'straight away');
    expect(by('ee1').title).toBe(nl ? 'Beoordeeld na 1.5 u: B-3' : 'Evaluated after 1.5 h: B-3');
    expect(by('ee1').detail).toBeUndefined();
    expect(by('ee2')).toMatchObject({ detail: 'late', href: undefined });
    expect(by('ee2').title).toContain('2 d: batch');
    expect(by('ee3').title).toContain('batch');
    const multi = by('m2026-12-06');
    expect(multi.title).toBe(nl ? '6 grondstoffen toegevoegd' : '6 materials added');
    expect(multi.detail).toBe('A, B, C, D…');
    expect(multi.at).toBe('2026-12-06T14:00:00Z');
    expect(by('m2026-12-07')).toMatchObject({ title: nl ? 'Grondstof toegevoegd: Q' : 'Material added: Q', href: '/app/materials/edit/q', detail: undefined });
    expect(by('m2026-12-08')).toMatchObject({ detail: 'R, S', href: '/app/materials' });
    expect(by('pp1').detail).toBe('Hermès');
    expect(by('pp2').detail).toBeUndefined();
    expect(by('xm').title).toBe(nl ? 'Mix bewaard: Mixy' : 'Mix saved: Mixy');
    expect(events[0].id).toBe('xm');
    expect(events.at(-1)!.id).toBe('ff');
  });
});

test('activity days, streaks', () => {
  const ev = (at: string) => ({ id: at, kind: 'idea' as const, at, title: '' });
  const days = activityDays([ev('2026-12-09T10:00:00Z'), ev('2026-12-09T11:00:00Z'), ev('2026-12-10T10:00:00Z')], 3, new Date('2026-12-10T12:00:00Z'));
  expect(days).toEqual([{ date: '2026-12-08', count: 0 }, { date: '2026-12-09', count: 2 }, { date: '2026-12-10', count: 1 }]);
  expect(bestStreak(days)).toBe(2);
  expect(bestStreak([])).toBe(0);
  expect(streak(days)).toBe(2);
  expect(streak([])).toBe(0);
  expect(streak([{ date: 'a', count: 1 }, { date: 'b', count: 0 }])).toBe(1);
  expect(GROUP_OF.mix).toBe('library');
});
