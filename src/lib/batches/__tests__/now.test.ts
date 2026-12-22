import { describe, expect, test } from 'vitest';
import { batchSteps, mixMenu, nowFor, stageLabel, type NowCtx, type NowMix } from '@/lib/batches/now';
import type { BoardStage } from '@/lib/batches/calc';

const L: Record<string, string> = { bsPlanned: 'Planned', bsWeighed: 'Weighed', bsBottled: 'Bottled', bsMacerating: 'Macerating', bsReview: 'Review', bsFinished: 'Finished' };
const states = (steps: ReturnType<typeof batchSteps>) => steps.map((s) => `${s.label}:${s.state}`);

/* Verhuisd uit de stappenbalktests in small.test.tsx. */
describe('batchSteps', () => {
  test('a rejected batch: every step skipped in the bad tone', () => {
    const steps = batchSteps('rejected', null, undefined, L);
    expect(steps).toHaveLength(6);
    expect(steps.every((s) => s.state === 'skipped' && s.tone === 'bad')).toBe(true);
  });

  test('default board: done, now and todo; a finished batch is done', () => {
    expect(states(batchSteps('bottled', null, undefined, L))).toEqual(['Planned:done', 'Weighed:done', 'Bottled:now', 'Macerating:todo', 'Review:todo', 'Finished:todo']);
    expect(states(batchSteps('released', { finished_at: '2026-01-01' }, [], L)).at(-1)).toBe('Finished:done');
  });

  test('a custom board: own labels, a hidden current stage falls back, unknown status starts at planned', () => {
    const board: BoardStage[] = [{ key: 'planned', label: '  Plan  ' }, { key: 'weighed', hidden: true }, { key: 'bottled', label: ' ' }, { key: 'macerating', hidden: true }];
    expect(states(batchSteps('maturing', null, board, L))).toEqual(['Plan:done', 'Bottled:now']);
    expect(states(batchSteps('odd', null, board, { ...L, bsBottled: '' }))).toEqual(['Plan:now', 'bottled:todo']);
  });

  test('every stage hidden: the first one shows; a hidden stage with nothing visible before it', () => {
    const board: BoardStage[] = [{ key: 'weighed', hidden: true }, { key: 'planned', hidden: true }];
    expect(states(batchSteps('weighed', null, board, L))).toEqual(['Weighed:now']);
  });

  test('stageLabel: own name, then the standard name, then the key', () => {
    expect(stageLabel('weighed', [{ key: 'weighed', label: ' Done ' }], L)).toBe('Done');
    expect(stageLabel('weighed', [], L)).toBe('Weighed');
    expect(stageLabel('weighed', [], {})).toBe('weighed');
  });
});

const ctx = (over: Partial<NowCtx> = {}): NowCtx => ({
  rejected: false,
  locked: false,
  done: 0,
  total: 4,
  next: 1,
  maturationUntil: null,
  today: '2026-12-15',
  evalCount: 0,
  collectionOn: false,
  hasFormula: true,
  smellDue: null,
  nextFlow: 'weighed',
  checksOpen: 0,
  dayOf: null,
  ...over,
});

describe('nowFor', () => {
  test('planned: ready, checks to look at, resume; no lines; mark as weighed only with a next step and unlocked', () => {
    expect(nowFor('planned', ctx())).toMatchObject({ kind: 'weigh', headline: 'hReady', primary: { kind: 'weigh', done: 0, total: 4, next: 1 }, secondaries: ['markWeighed', 'print'], locked: false });
    expect(nowFor('planned', ctx({ checksOpen: 2 }))).toMatchObject({ headline: 'hChecksOpen', count: 2 });
    expect(nowFor('planned', ctx({ checksOpen: 2, nextFlow: null }))).toMatchObject({ secondaries: ['print'] });
    expect(nowFor('planned', ctx({ done: 2, next: 3 }))).toMatchObject({ headline: 'hResume', secondaries: ['markWeighed', 'print'] });
    expect(nowFor('planned', ctx({ done: 2, locked: true }))).toMatchObject({ primary: null, secondaries: ['print'], locked: true });
    expect(nowFor('planned', ctx({ nextFlow: null })).secondaries).toEqual(['print']);
    expect(nowFor('planned', ctx({ total: 0 }))).toMatchObject({ kind: 'empty', headline: 'hNoLines', primary: { kind: 'openEditor' }, secondaries: [] });
    expect(nowFor('planned', ctx()).count).toBeUndefined();
  });

  test('weighed, bottled', () => {
    expect(nowFor('weighed', ctx())).toMatchObject({ kind: 'concentrate', headline: 'hWeighDone', primary: { kind: 'bottle' }, secondaries: ['editWeights'] });
    expect(nowFor('weighed', ctx({ locked: true })).secondaries).toEqual([]);
    expect(nowFor('bottled', ctx())).toMatchObject({ kind: 'bottle', headline: 'hBottledTitle', primary: { kind: 'mature' }, secondaries: ['makeLabel'] });
  });

  test('maturing: a smell is due, matured, waiting with the day', () => {
    const until = '2026-12-30';
    expect(nowFor('macerating', ctx({ maturationUntil: until, smellDue: 7 }))).toMatchObject({ headline: 'hSmellDue', vars: { n: 7 }, primary: { kind: 'logSmell', day: 7 }, secondaries: ['calendar'] });
    expect(nowFor('macerating', ctx({ maturationUntil: until, smellDue: 7, notesOn: true }))).toMatchObject({ secondaries: ['quickNote', 'calendar'] });
    expect(nowFor('macerating', ctx({ maturationUntil: '2026-12-01' }))).toMatchObject({ headline: 'hMatured', primary: { kind: 'evaluate', move: true }, secondaries: ['logSmell', 'calendar'] });
    expect(nowFor('macerating', ctx({ maturationUntil: '2026-12-01', locked: true, notesOn: true }))).toMatchObject({ headline: 'hMatured', primary: null, secondaries: ['calendar'] });
    expect(nowFor('macerating', ctx({ maturationUntil: until, dayOf: { n: 9, total: 28 }, notesOn: true }))).toMatchObject({ headline: 'hDayOf', vars: { n: 9, total: 28 }, primary: null, secondaries: ['logSmellNow', 'quickNote', 'calendar'] });
    expect(nowFor('macerating', ctx({ maturationUntil: until, dayOf: { n: 9, total: 28 }, locked: true })).secondaries).toEqual(['calendar']);
  });

  test('bottled: a quick note when the notes column exists; review and finished: create from actual weights', () => {
    expect(nowFor('bottled', ctx()).secondaries).toEqual(['makeLabel']);
    expect(nowFor('bottled', ctx({ notesOn: true })).secondaries).toEqual(['makeLabel', 'quickNote']);
    expect(nowFor('bottled', ctx({ notesOn: true, locked: true })).secondaries).toEqual(['makeLabel']);
    expect(nowFor('review', ctx({ fromActuals: true })).secondaries).toEqual(['finishNoEval', 'fromActuals']);
    expect(nowFor('review', ctx({ evalCount: 2, fromActuals: true, collectionOn: true })).secondaries).toEqual(['evaluateAgain', 'fromActuals', 'collection']);
    expect(nowFor('finished', ctx({ fromActuals: true, locked: true, hasFormula: true })).secondaries).toEqual(['fromActuals', 'toggleIdea']);
  });

  test('review, finished, rejected and an unknown stage', () => {
    expect(nowFor('review', ctx())).toMatchObject({ kind: 'evaluate', headline: 'hEvalFirst', primary: { kind: 'evaluate', move: false }, secondaries: ['finishNoEval'] });
    expect(nowFor('review', ctx({ collectionOn: true, locked: true })).secondaries).toEqual(['collection']);
    expect(nowFor('review', ctx({ evalCount: 3, collectionOn: true }))).toMatchObject({ headline: 'hSmelledN', vars: { n: 3 }, primary: { kind: 'finish' }, secondaries: ['evaluateAgain', 'collection'] });
    expect(nowFor('review', ctx({ evalCount: 3, locked: true })).secondaries).toEqual([]);
    expect(nowFor('finished', ctx({ collectionOn: true }))).toMatchObject({ kind: 'finished', headline: 'bsFinished', primary: { kind: 'collection' }, secondaries: ['reopen', 'toggleIdea'] });
    expect(nowFor('finished', ctx({ locked: true, hasFormula: false })).secondaries).toEqual([]);
    expect(nowFor(null, ctx({ rejected: true }))).toMatchObject({ kind: 'rejected', headline: 'hRejected', primary: { kind: 'openEditor' } });
    expect(nowFor(null, ctx())).toMatchObject({ kind: 'none', headline: 'bsPlanned', primary: null });
  });
});

describe('going on with a mixed batch', () => {
  const mix = (o: Partial<NowMix> = {}): NowMix => ({ part: null, adding: null, carrier: false, variants: null, left: 4, editable: true, ...o });
  const at = (stage: Parameters<typeof nowFor>[0], m: NowMix | null, o: Partial<NowCtx> = {}) =>
    nowFor(stage, { rejected: false, locked: false, done: 0, total: 2, next: 1, maturationUntil: null, today: '2026-12-22', evalCount: 0, collectionOn: false, hasFormula: true, smellDue: null, nextFlow: 'bottled', checksOpen: 0, dayOf: null, mix: m, ...o });

  test('planned: pour the variant together, or weigh what was added', () => {
    expect(at('planned', mix({ part: { roundId: 'r' } }))).toMatchObject({ kind: 'part', primary: { kind: 'variants', roundId: 'r', weigh: true }, secondaries: ['print'] });
    expect(at('planned', mix({ adding: { started: false } }))).toMatchObject({ kind: 'weigh', vars: { add: 2 }, secondaries: ['cancelAdd', 'print'] });
    expect(at('planned', mix({ adding: { started: true } }), { done: 1 })).toMatchObject({ vars: { add: 1 }, secondaries: ['print'] });
  });
  test('weighed: split first; with alcohol bottling stays the main action', () => {
    expect(at('weighed', mix())).toMatchObject({ primary: { kind: 'split' }, secondaries: ['addAlcohol', 'editWeights'] });
    expect(at('weighed', mix(), { canRest: true }).secondaries).toEqual(['macerate', 'addAlcohol', 'editWeights']);
    expect(at('weighed', mix({ carrier: true, editable: false }))).toMatchObject({ primary: { kind: 'bottle' }, secondaries: ['split'] });
    expect(at('weighed', mix({ variants: { roundId: 'r' }, left: 0.27 }))).toMatchObject({ primary: { kind: 'variants', roundId: 'r', weigh: false }, secondaries: ['useLast'] });
    expect(at('weighed', mix({ variants: { roundId: 'r' }, left: 0.05 })).secondaries).toEqual([]);
    expect(at('weighed', null).secondaries).toEqual(['editWeights']);
    expect(at('weighed', mix(), { locked: true }).secondaries).toEqual([]);
  });
  test('a poured variant macerates on its own; without that step it is bottled', () => {
    const variantOf = { roundId: 'r' };
    expect(at('weighed', mix({ variantOf, editable: false }), { canRest: true })).toMatchObject({ primary: { kind: 'macerate' }, secondaries: ['addAlcohol', 'allVariants'] });
    expect(at('weighed', mix({ variantOf, carrier: true, editable: false }))).toMatchObject({ primary: { kind: 'bottle' }, secondaries: ['allVariants'] });
    expect(mixMenu('weighed', { rejected: false, locked: false, mix: mix({ variantOf }) })).toEqual(['split', 'bottleAsIs']);
    expect(mixMenu('weighed', { rejected: false, locked: false, mix: mix({ variantOf, carrier: true, left: 0 }) })).toEqual(['addAlcohol', 'bottleAsIs']);
  });
  test('the More menu has what the panel does not show', () => {
    const menu = (stage: Parameters<typeof mixMenu>[0], m: NowMix | null, o = {}) => mixMenu(stage, { rejected: false, locked: false, mix: m, ...o });
    expect(menu('planned', mix())).toEqual([]);
    expect(menu(null, mix())).toEqual([]);
    expect(menu('weighed', null)).toEqual([]);
    expect(menu('weighed', mix(), { locked: true })).toEqual([]);
    expect(menu('weighed', mix(), { rejected: true })).toEqual([]);
    expect(menu('weighed', mix())).toEqual(['bottleAsIs']);
    expect(menu('weighed', mix({ carrier: true }))).toEqual(['addAlcohol']);
    expect(menu('weighed', mix({ variants: { roundId: 'r' } }))).toEqual(['bottleLast']);
    expect(menu('weighed', mix({ variants: { roundId: 'r' }, left: 0 }))).toEqual([]);
    expect(menu('macerating', mix())).toEqual(['split', 'addSomething']);
    expect(menu('macerating', mix({ variants: { roundId: 'r' }, left: 0 }))).toEqual([]);
  });
});
