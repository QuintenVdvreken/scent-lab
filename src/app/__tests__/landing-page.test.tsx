import { beforeEach, expect, test, vi } from 'vitest';
import { page, resetPage } from '@/test/pages';
import { findAll, propsOf, textOf } from '@/test/tree';

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);

import { ButtonLink } from '@/components/ui';
import { FirstSteps } from '@/components/landing/FirstSteps';
import { BoardShot } from '@/components/landing/Shots';

beforeEach(() => resetPage());

test('the landing page tells the process and features in your language', async () => {
  const Landing = (await import('@/app/page')).default;
  let tree = await Landing();
  expect(textOf(tree)).toContain('From a memory to a perfume.');
  expect(findAll(tree, 'li').length).toBeGreaterThan(20);
  expect(findAll(tree, ButtonLink).map((b) => b.props.href)).toEqual(['/signup', '/signup']);
  expect(propsOf(tree, FirstSteps).nl).toBe(false);
  expect(findAll(tree, BoardShot)).toHaveLength(1);
  expect(findAll(tree, 'h3').map((h) => textOf(h))).toContain('Mature');

  page.locale = 'nl';
  tree = await Landing();
  expect(textOf(tree)).toContain('Van een herinnering naar een parfum.');
  expect(findAll(tree, 'h3').map((h) => textOf(h))).toEqual(expect.arrayContaining(['Rijpen', 'Grondstoffenbibliotheek']));
  expect(propsOf(tree, FirstSteps).nl).toBe(true);
});
