import { expect, test, vi } from 'vitest';
import { readRest, readTune, restPrompt, tuneChoices, tunePrompt, type TuneGlass } from '@/lib/ai/tune';

const mat = (id: string, o: object = {}) => ({ id, name: `M ${id}`, dilutionPct: 100, position: null, odor: null, stock: null, isSolvent: false, ...o });
const choices = tuneChoices([mat('van', { stock: 1, position: 'base', odor: 'sweet,\n creamy' }), mat('gone', { stock: 0 }), mat('eth', { isSolvent: true }), mat('berg', { dilutionPct: 10 })]);
const glass: TuneGlass = { oil: 4, carrier: 0, lines: [{ material_id: 'van', name: 'M van', grams: 4, carrier: false }, { material_id: 'eth', name: 'Eth', grams: 1, carrier: true }], adds: ['sweeter: 0.04 g Vanillin'], smelled: ['a bit sharp'] };

test('only what you have and can add', () => {
  expect([...choices].map(([code, m]) => [code, m.id])).toEqual([['m1', 'van'], ['m2', 'berg']]);
});

test('the question holds the glass, your materials and what you did before', () => {
  const { system, prompt } = tunePrompt('Dutch', glass, choices, 'zoeter', 0.01);
  expect(system).toContain('Answer in Dutch');
  expect(system).toContain('steps of 0.01 g; stay at or above 0.05 g');
  expect(prompt).toContain('4 g of oil, no alcohol yet\n- M van: 4 g (100.00%)\nAdjusted before: sweeter: 0.04 g Vanillin\nSmelled before: a bit sharp');
  expect(prompt).toContain('[m1] M van, 100% strength, base, sweet, creamy, 1 g in stock\n[m2] M berg, 10% strength\n');
  expect(prompt).toContain('<person_says>\nzoeter\n</person_says>');
  expect(restPrompt('English', { ...glass, carrier: 1 }).prompt).toContain('4 g of oil and 1 g of alcohol');
});

test('an answer is checked: own materials, your scale, a sane amount, no limit exceeded', () => {
  const option = (lines: unknown, o: object = {}) => ({ title: ' Round ', why: 'Soft.', lines, ...o });
  const read = (options: unknown, over = vi.fn(() => false)) => readTune({ say: ' Hi. ', options }, choices, 4, 0.01, over);
  expect(read([option([{ material: 'm1', g: 0.043 }])])).toEqual({ say: 'Hi.', dropped: 0, options: [{ title: 'Round', why: 'Soft.', lines: [{ materialId: 'van', name: 'M van', g: 0.04 }] }] });
  expect(read([option([{ material: 'm1', g: 0.1 }, { material: 'm2', g: 0.2 }], { title: '' })]).options[0].title).toBe('M van + M berg');
  const wrong = [
    [{ material: 'm9', g: 0.1 }],
    [{ material: 'm1', g: 0.1 }, { material: 'm9', g: 0.1 }],
    [{ material: 'm1', g: 0.001 }],
    [{ material: 'm1', g: 'x' }],
    [{ material: 'm1', g: 1.5 }],
    [{ material: 'm2', g: 2.5 }],
    [{ material: 'm1', g: 0.1 }, { material: 'm1', g: 0.1 }],
    [],
    null,
  ];
  for (const lines of wrong) expect(read([option(lines)])).toMatchObject({ options: [], dropped: 1 });
  expect(read([option([{ material: 'm1', g: 0.1 }])], vi.fn(() => true))).toMatchObject({ options: [], dropped: 1 });
  expect(read([null])).toMatchObject({ options: [], dropped: 1 });
  expect(readTune(null, choices, 4, 0.01, () => false)).toEqual({ say: '', options: [], dropped: 0 });
});

test('days are whole and within a year', () => {
  expect(readRest({ say: 'x', days: 27.6 })).toEqual({ say: 'x', days: 28 });
  for (const days of [0, 400, 'soon']) expect(readRest({ days }).days).toBeNull();
  expect(readRest(null)).toEqual({ say: '', days: null });
});
