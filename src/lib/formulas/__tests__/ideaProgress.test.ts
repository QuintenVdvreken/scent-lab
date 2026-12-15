import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countEvaluationsAfterSmell,
  ideaStepStates,
  openingTab,
  openingVersion,
  smellDateReached,
  withStates,
  type IdeaProgressInput,
} from '@/lib/formulas/ideaProgress';

const base: IdeaProgressInput = {
  hasIdea: false,
  notes: 0,
  lines: 0,
  batchStatuses: [],
  evaluations: 0,
  status: 'draft',
  smellDateReached: false,
  evaluationsAfterSmell: 0,
};
const states = (input: Partial<IdeaProgressInput>) => ideaStepStates({ ...base, ...input }).map((step) => step.state);

test('stappenbalk: houdt alle zeven stappen', () => {
  assert.deepEqual(
    ideaStepStates(base).map((step) => step.id),
    ['idea', 'notes', 'formula', 'batch', 'mature', 'evaluate', 'done'],
  );
  assert.deepEqual(states({}), ['now', 'todo', 'todo', 'todo', 'todo', 'todo', 'todo']);
});

test('stappenbalk: afgerond met open stappen geeft streepjes, nooit vinkjes', () => {
  assert.deepEqual(states({ status: 'approved' }), ['skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'done']);
  assert.deepEqual(states({ status: 'approved', hasIdea: true, notes: 3 }), ['done', 'done', 'skipped', 'skipped', 'skipped', 'skipped', 'done']);
});

test('stappenbalk: formule zonder noten slaat noten over', () => {
  assert.deepEqual(states({ hasIdea: true, lines: 2 }), ['done', 'skipped', 'done', 'now', 'todo', 'todo', 'todo']);
});

test('stappenbalk: formule vraagt twee regels met gram', () => {
  assert.equal(states({ hasIdea: true, notes: 3, lines: 1 })[2], 'now');
  assert.equal(states({ hasIdea: true, notes: 3, lines: 2 })[2], 'done');
});

test('stappenbalk: proefbatch telt pas vanaf gewogen, afgekeurd telt niet', () => {
  const ready = { hasIdea: true, notes: 3, lines: 2 };
  assert.equal(states({ ...ready, batchStatuses: ['planned'] })[3], 'now');
  assert.equal(states({ ...ready, batchStatuses: ['rejected'] })[3], 'now');
  assert.equal(states({ ...ready, batchStatuses: ['weighed'] })[3], 'done');
});

test('stappenbalk: rijpen klaar pas op de ruikdatum of bij vrijgave', () => {
  const ready = { hasIdea: true, notes: 3, lines: 2 };
  assert.equal(states({ ...ready, batchStatuses: ['maturing'], smellDateReached: false })[4], 'now');
  assert.equal(states({ ...ready, batchStatuses: ['maturing'], smellDateReached: true })[4], 'done');
  assert.equal(states({ ...ready, batchStatuses: ['released'], smellDateReached: false })[4], 'done');
});

test('stappenbalk: een vroege beoordeling telt niet als beoordelen', () => {
  const ready = { hasIdea: true, notes: 3, lines: 2, batchStatuses: ['maturing'], smellDateReached: true };
  assert.equal(states({ ...ready, evaluations: 2, evaluationsAfterSmell: 0 })[5], 'now');
  assert.deepEqual(states({ ...ready, evaluations: 2, evaluationsAfterSmell: 1 }), ['done', 'done', 'done', 'done', 'done', 'done', 'now']);
});

test('stappenbalk: withStates werkt op elke lijst', () => {
  assert.deepEqual(
    withStates([{ done: true }, { done: false }, { done: true }, { done: false }]).map((s) => s.state),
    ['done', 'skipped', 'done', 'now'],
  );
  assert.deepEqual(withStates([{ done: true }, { done: true }]).map((s) => s.state), ['done', 'done']);
});

test('ruikdatum: vandaag telt, morgen niet, afgekeurd nooit', () => {
  const b = (status: string, maturationUntil: string | null) => ({ id: status + maturationUntil, status, maturationUntil });
  assert.equal(smellDateReached([b('maturing', '2026-12-15')], '2026-12-15'), true);
  assert.equal(smellDateReached([b('maturing', '2026-12-16')], '2026-12-15'), false);
  assert.equal(smellDateReached([b('rejected', '2026-12-01')], '2026-12-15'), false);
  assert.equal(smellDateReached([b('released', null)], '2026-12-15'), true);
  assert.equal(smellDateReached([b('weighed', null)], '2026-12-15'), false);
});

test('beoordelingen na de ruikdatum: per batch, anders de vroegste datum', () => {
  const batches = [
    { id: 'a', status: 'maturing', maturationUntil: '2026-12-10' },
    { id: 'b', status: 'maturing', maturationUntil: '2026-12-20' },
  ];
  const evals = [
    { batchId: 'a', createdAt: '2026-12-09T10:00:00Z' }, // te vroeg
    { batchId: 'a', createdAt: '2026-12-10T08:00:00Z' }, // op de dag
    { batchId: 'b', createdAt: '2026-12-15T08:00:00Z' }, // te vroeg voor b
    { batchId: null, createdAt: '2026-12-12T08:00:00Z' }, // na de vroegste datum
  ];
  assert.equal(countEvaluationsAfterSmell(evals, batches), 2);
  /* Zonder ruikdatum ergens telt elke beoordeling. */
  assert.equal(countEvaluationsAfterSmell([{ batchId: null, createdAt: '2026-01-01' }], []), 1);
});

test('openingstab volgt de fase', () => {
  assert.equal(openingTab('approved', null), 'lab');
  assert.equal(openingTab('archived', 'notes'), 'lab');
  assert.equal(openingTab('draft', 'idea'), 'inspiration');
  assert.equal(openingTab('draft', 'notes'), 'inspiration');
  assert.equal(openingTab('draft', 'formula'), 'lab');
  assert.equal(openingTab('testing', 'batch'), 'lab');
  assert.equal(openingTab('testing', 'mature'), 'iterations');
  assert.equal(openingTab('testing', 'evaluate'), 'iterations');
});

test('openingsversie: afgerond idee opent op de versie met de gemaakte batch', () => {
  const versions = [{ id: 'v1', version: 1 }, { id: 'v2', version: 2 }, { id: 'v3', version: 3 }];
  const batches = [
    { versionId: 'v1', status: 'released', createdAt: '2026-11-01' },
    { versionId: 'v2', status: 'released', createdAt: '2026-11-20' },
    { versionId: 'v3', status: 'planned', createdAt: '2026-12-01' },
  ];
  assert.equal(openingVersion(versions, 'approved', batches).id, 'v2');
  assert.equal(openingVersion(versions, 'testing', batches).id, 'v3');
  assert.equal(openingVersion(versions, 'approved', []).id, 'v3');
});
