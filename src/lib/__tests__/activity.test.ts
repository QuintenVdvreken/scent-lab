import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityDays, buildActivity, streak } from '@/lib/activity';

const empty = { formulas: [], versions: [], batches: [], evaluations: [], materials: [], perfumes: [], mixes: [] };

test('materials added on one day become one event', () => {
  const events = buildActivity(
    {
      ...empty,
      materials: [
        { id: 'a', name: 'Iso E Super', created_at: '2026-12-01T10:00:00Z' },
        { id: 'b', name: 'Ambroxan', created_at: '2026-12-01T11:00:00Z' },
        { id: 'c', name: 'Hedione', created_at: '2026-12-02T09:00:00Z' },
      ],
    },
    true,
  );
  assert.equal(events.length, 2);
  assert.equal(events[1].title, '2 grondstoffen toegevoegd');
  assert.equal(events[0].title, 'Grondstof toegevoegd: Hedione');
});

test('first versions are not separate events, later ones are', () => {
  const events = buildActivity(
    {
      ...empty,
      formulas: [{ id: 'f', name: 'Zomeravond', code: 'F-1', created_at: '2026-12-01T10:00:00Z' }],
      versions: [
        { id: 'v1', formula_id: 'f', version: 1, created_at: '2026-12-01T10:00:00Z' },
        { id: 'v2', formula_id: 'f', version: 2, created_at: '2026-12-03T10:00:00Z' },
      ],
    },
    false,
  );
  assert.deepEqual(events.map((event) => event.kind), ['version', 'idea']);
});

test('streak counts consecutive active days and forgives an empty today', () => {
  const at = (date: string) => ({ id: date, kind: 'idea' as const, at: `${date}T12:00:00Z`, title: '' });
  const days = activityDays([at('2026-12-08'), at('2026-12-09'), at('2026-12-10')], 7, new Date('2026-12-11T08:00:00Z'));
  assert.equal(days.length, 7);
  assert.equal(days[6].date, '2026-12-11');
  assert.equal(streak(days), 3);
  assert.equal(streak(activityDays([at('2026-12-09')], 7, new Date('2026-12-11T08:00:00Z'))), 0);
});

import { milestones, nextMilestone } from '@/lib/milestones';

test('milestones are earned at their goal and the closest open one comes next', () => {
  const list = milestones({ ideas: 2, materials: 8, batches: 0, evaluations: 0, finished: 0, perfumes: 0, maxVersions: 1 }, true);
  assert.equal(list.find((item) => item.key === 'first-idea')?.earned, true);
  assert.equal(list.find((item) => item.key === 'library-10')?.value, 8);
  assert.equal(nextMilestone(list)?.key, 'library-10');
});
