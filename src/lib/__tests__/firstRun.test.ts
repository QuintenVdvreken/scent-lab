import { expect, test } from 'vitest';
import { firstRun } from '../firstRun';

const none = { materials: 0, ideas: 0, batches: 0, evaluations: 0, finished: 0 };

test('the first step that is not done is the one to do now', () => {
  expect(firstRun(none)).toMatchObject({ now: 'library', count: 0 });
  expect(firstRun({ ...none, materials: 53 })).toMatchObject({ now: 'idea', count: 1 });
  expect(firstRun({ ...none, ideas: 1 })).toMatchObject({ now: 'library', count: 1, done: { idea: true } });
  expect(firstRun({ materials: 53, ideas: 1, batches: 1, evaluations: 1, finished: 0 })).toMatchObject({ now: 'finish', count: 4 });
});

test('the list leaves when everything is done, or after four batches', () => {
  expect(firstRun({ materials: 1, ideas: 1, batches: 1, evaluations: 1, finished: 1 })).toBeNull();
  expect(firstRun({ ...none, batches: 3 })).not.toBeNull();
  expect(firstRun({ ...none, batches: 4 })).toBeNull();
});
