import { expect, test } from 'vitest';
import { ideaName } from '../ideaName';

test('the first line with text, cut on a whole word', () => {
  expect(ideaName('')).toBe('');
  expect(ideaName('\n  Salt and skin \nmore')).toBe('Salt and skin');
  expect(ideaName(`${'word '.repeat(20)}`)).toBe(`${'word '.repeat(11).trim()}…`);
  expect(ideaName('x'.repeat(80))).toBe(`${'x'.repeat(59)}…`);
});
