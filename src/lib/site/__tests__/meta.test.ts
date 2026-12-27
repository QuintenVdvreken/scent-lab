import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page, resetPage } from '@/test/pages';

vi.mock('next/headers', async () => (await import('@/test/pages')).headersMock);

import manifest from '@/app/manifest';
import robots from '@/app/robots';
import { siteUrl, titled } from '@/lib/site/meta';

beforeEach(() => resetPage());
afterEach(() => vi.unstubAllEnvs());

test('a page title follows the language of the visitor', async () => {
  const meta = titled('matTitle');
  expect(await meta()).toEqual({ title: 'Raw materials' });
  page.locale = 'nl';
  expect(await meta()).toEqual({ title: 'Grondstoffen' });
});

test('the public address comes from the environment and survives a typo', () => {
  vi.stubEnv('APP_URL', 'https://lab.example');
  expect(siteUrl().href).toBe('https://lab.example/');
  vi.stubEnv('APP_URL', '');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://public.example');
  expect(siteUrl().href).toBe('https://public.example/');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
  expect(siteUrl().href).toBe('http://localhost:3000/');
  vi.stubEnv('APP_URL', 'lab example');
  expect(siteUrl().href).toBe('http://localhost:3000/');
});

test('search engines stay out of the app, and the phone icon opens it', () => {
  expect(robots().rules).toMatchObject({ allow: '/', disallow: expect.arrayContaining(['/app', '/api/']) });
  expect(manifest()).toMatchObject({ name: 'Scent Lab', start_url: '/app' });
  expect(manifest().icons).toHaveLength(2);
});
