/**
 * A stand-in for next/navigation in component tests:
 *   vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
 * Read and steer it through `nav` (pathname, search params, router calls).
 */
import { vi } from 'vitest';
import { NotFoundError, RedirectError } from '@/test/next';

export const nav = {
  pathname: '/app',
  search: new URLSearchParams(),
  params: {} as Record<string, string>,
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  },
  reset() {
    nav.pathname = '/app';
    nav.search = new URLSearchParams();
    nav.params = {};
    for (const fn of Object.values(nav.router)) fn.mockReset();
  },
};

export const navigation = {
  usePathname: () => nav.pathname,
  useSearchParams: () => nav.search,
  useParams: () => nav.params,
  useRouter: () => nav.router,
  useSelectedLayoutSegment: () => null,
  useSelectedLayoutSegments: () => [],
  redirect: (url: string) => { throw new RedirectError(url); },
  permanentRedirect: (url: string) => { throw new RedirectError(url); },
  notFound: () => { throw new NotFoundError(); },
};
