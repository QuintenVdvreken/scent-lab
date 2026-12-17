// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
/* Keep the transition pending, so the tabs show what happens while the next page loads. */
vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return { ...real, useTransition: () => [true, (fn: () => void) => fn()] };
});

import RouteTabs from '@/components/ui/RouteTabs';

test('a pending switch shows the spinner and a skeleton instead of the old content', async () => {
  nav.reset();
  nav.pathname = '/app/a';
  render(<RouteTabs items={[{ href: '/app/a', label: 'A' }, { href: '/app/b', label: 'B' }]}><p>content</p></RouteTabs>);
  expect(screen.getByText('content')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'B' }));
  expect(screen.queryByText('content')).toBeNull();
  expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: 'B' }));
  expect(nav.router.push).toHaveBeenCalledTimes(1);
});
