/**
 * Shared state and module stand-ins for page tests (server components that read cookies and Supabase).
 *
 *   vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);
 *   vi.mock('next/navigation', async () => (await import('@/test/pages')).navigationMock);
 *   vi.mock('@/lib/db/server', async () => (await import('@/test/pages')).dbMock);
 *
 * Then call `resetPage()` in beforeEach and set `page.locale`, `page.user` or register responses on `page.db`.
 */
import { cookieJar, NotFoundError, RedirectError } from './next';
import { createDb, type Db } from './supabase';

type User = { id: string; email?: string; user_metadata?: Record<string, unknown> } | null;

export const page = {
  jar: cookieJar(),
  headers: new Headers(),
  db: createDb() as Db,
  user: { id: 'user-1', email: 'me@example.com', user_metadata: {} } as User,
  set locale(l: 'en' | 'nl') {
    this.jar.store.set('locale', l);
  },
};

export function resetPage() {
  page.jar = cookieJar();
  page.headers = new Headers();
  page.db = createDb();
  page.user = { id: 'user-1', email: 'me@example.com', user_metadata: {} };
}

export const headersMock = { cookies: async () => page.jar, headers: async () => page.headers };
export const navigationMock = {
  redirect: (url: string) => {
    throw new RedirectError(url);
  },
  permanentRedirect: (url: string) => {
    throw new RedirectError(url);
  },
  notFound: () => {
    throw new NotFoundError();
  },
};
export const dbMock = { createClient: async () => page.db.client, getUser: async () => page.user };

/** The url a page redirected to (or undefined when it rendered). */
export async function redirected(run: () => unknown): Promise<string | undefined> {
  try {
    await run();
  } catch (e) {
    if (e instanceof RedirectError) return e.url;
    throw e;
  }
  return undefined;
}
export const sp = <T,>(v: T) => Promise.resolve(v);
