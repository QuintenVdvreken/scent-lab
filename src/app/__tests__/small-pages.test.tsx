// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { cookieJar, RedirectError } from '@/test/next';
import { findAll, propsOf, textOf } from '@/test/tree';

const h = vi.hoisted(() => ({ jar: null as null | ReturnType<typeof import('@/test/next').cookieJar>, user: null as null | { id: string } }));
vi.mock('next/headers', () => ({ cookies: async () => h.jar, headers: async () => new Headers() }));
vi.mock('next/navigation', async () => {
  const { RedirectError: R } = await import('@/test/next');
  return {
    redirect: (url: string) => {
      throw new R(url);
    },
  };
});
vi.mock('@/lib/db/server', () => ({ getUser: async () => h.user, createClient: async () => ({}) }));

import { dict } from '@/lib/i18n/dict';
import { AuthShell } from '@/components/AuthShell';
import AuthForm from '@/components/AuthForm';
import LoadingPage from '@/components/ui/LoadingPage';
import ModuleGate from '@/components/modules/ModuleGate';
import NoseTabs from '@/components/modules/NoseTabs';
import { ErrorState } from '@/components/ui/ErrorState';
import { LegalSection } from '@/components/landing/LegalPage';
import { ToastProvider } from '@/components/ui/ToastProvider';

beforeEach(() => {
  h.jar = cookieJar();
  h.user = null;
});
const sp = <T,>(v: T) => Promise.resolve(v);

describe('sign-in pages', () => {
  test('log in passes a notice and only a page inside the app', async () => {
    const Login = (await import('@/app/login/page')).default;
    let tree = await Login({ searchParams: sp({}) });
    expect(propsOf(tree, AuthShell).l).toBe('en');
    expect(propsOf(tree, AuthForm)).toMatchObject({ mode: 'login', L: dict.en, notice: undefined, next: undefined });
    tree = await Login({ searchParams: sp({ error: 'oauth', next: '/app/batches' }) });
    expect(propsOf(tree, AuthForm)).toMatchObject({ notice: dict.en.errOauth, next: '/app/batches' });
    tree = await Login({ searchParams: sp({ error: 'link', next: '/elsewhere' }) });
    expect(propsOf(tree, AuthForm)).toMatchObject({ notice: dict.en.errLink, next: undefined });
    h.jar = cookieJar({ locale: 'nl' });
    tree = await Login({ searchParams: undefined as never });
    expect(propsOf(tree, AuthForm).L).toBe(dict.nl);
  });

  test('sign up is wide, forgot is plain, reset knows when the link expired', async () => {
    const tree = await (await import('@/app/signup/page')).default();
    expect(propsOf(tree, AuthShell).wide).toBe(true);
    expect(propsOf(tree, AuthForm).mode).toBe('signup');
    expect(propsOf(await (await import('@/app/forgot/page')).default(), AuthForm).mode).toBe('forgot');
    const Reset = (await import('@/app/reset/page')).default;
    expect(propsOf(await Reset(), AuthForm)).toMatchObject({ mode: 'reset', expired: true });
    h.user = { id: 'u' };
    expect(propsOf(await Reset(), AuthForm).expired).toBe(false);
  });
});

describe('frames around the app', () => {
  test('every loading screen uses the shared skeleton', async () => {
    const root = join(process.cwd(), 'src/app');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name === 'loading.tsx') files.push(p);
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const mod = await import(/* @vite-ignore */ `@/app/${relative(root, file).replace(/\.tsx$/, '')}`);
      const el = mod.default();
      expect(el.type).toBe(LoadingPage);
      expect(typeof el.props.kind).toBe('string');
    }
  });

  test('module gates, tabs and the page template', async () => {
    const kid = <p>child</p>;
    expect(propsOf((await import('@/app/app/collection/layout')).default({ children: kid }), ModuleGate).module).toBe('collection');
    expect(propsOf((await import('@/app/app/mixlab/layout')).default({ children: kid }), ModuleGate).module).toBe('collection');
    for (const name of ['blind', 'journal', 'training']) {
      const tree = (await import(/* @vite-ignore */ `@/app/app/${name}/layout`)).default({ children: kid });
      expect(propsOf(tree, ModuleGate).module).toBeTruthy();
      expect(findAll(tree, NoseTabs).length + findAll(tree, 'p').length).toBeGreaterThan(0);
    }
    const t = (await import('@/app/app/template')).default({ children: kid });
    expect(t.props.className).toBe('page-enter');
  });

  test('error screens pass the digest and retry', async () => {
    const reset = () => {};
    const err = Object.assign(new Error('x'), { digest: 'd1' });
    expect(propsOf((await import('@/app/app/error')).default({ error: err, reset }), ErrorState)).toEqual({ reset, digest: 'd1' });
    const g = (await import('@/app/global-error')).default({ error: err, reset });
    expect(g.props.lang).toBe('en');
    expect(propsOf(g, ErrorState).digest).toBe('d1');
  });

  test('not found speaks your language', async () => {
    const NotFound = (await import('@/app/not-found')).default;
    render(await NotFound());
    expect(screen.getByRole('heading', { name: 'This page doesn’t exist' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the homepage' })).toHaveAttribute('href', '/');
    h.user = { id: 'u' };
    render(await NotFound());
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute('href', '/app');
    h.jar = cookieJar({ locale: 'nl' });
    render(await NotFound());
    expect(screen.getByRole('heading', { name: 'Deze pagina bestaat niet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Naar het dashboard' })).toBeInTheDocument();
  });

  test('the old formula page sends you to The Lab', async () => {
    const Legacy = (await import('@/app/app/atelier/[id]/edit/page')).default;
    const go = async (v?: string) => {
      try {
        await Legacy({ params: sp({ id: 'a b' }), searchParams: sp({ v }) });
      } catch (e) {
        return (e as RedirectError).url;
      }
    };
    expect(await go('3')).toBe('/app/atelier/a%20b?tab=lab&v=3');
    expect(await go('0')).toBe('/app/atelier/a%20b?tab=lab');
    expect(await go()).toBe('/app/atelier/a%20b?tab=lab');
  });
});

describe('root layout', () => {
  test('reads theme, accent, density, look and rail from cookies', async () => {
    const mod = await import('@/app/layout');
    expect(await mod.generateMetadata()).toMatchObject({ title: { default: dict.en.title, template: '%s · Scent Lab' }, description: expect.stringContaining('perfume') });
    let html = await mod.default({ children: <p /> });
    expect(html.props).toMatchObject({ lang: 'en', 'data-theme': 'system', 'data-accent': 'blue', 'data-density': 'comfortable', 'data-look': 'classic', 'data-rail': '0' });
    expect(findAll(html, ToastProvider)).toHaveLength(1);
    h.jar = cookieJar({ locale: 'nl', theme: 'dark', accent: 'rose', density: 'compact', look: 'liquid', rail: '1' });
    html = await mod.default({ children: <p /> });
    expect(html.props).toMatchObject({ lang: 'nl', 'data-theme': 'dark', 'data-accent': 'rose', 'data-density': 'compact', 'data-rail': '1', 'data-look': 'liquid' });
  });
});

describe('legal pages', () => {
  test('terms and privacy list their sections', async () => {
    for (const name of ['terms', 'privacy']) {
      const mod = await import(/* @vite-ignore */ `@/app/${name}/page`);
      expect((await mod.generateMetadata()).title).toMatch(/^(Terms|Privacy)/);
      const tree = await mod.default();
      expect(findAll(tree, LegalSection).length).toBeGreaterThan(3);
      expect(textOf(tree).length).toBeGreaterThan(0);
      h.jar = cookieJar({ locale: 'nl' });
      expect(findAll(await mod.default(), LegalSection).length).toBeGreaterThan(3);
      h.jar = cookieJar();
    }
  });
});
