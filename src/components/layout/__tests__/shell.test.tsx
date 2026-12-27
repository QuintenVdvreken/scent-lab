// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { nav } from '@/test/nav';

const h = vi.hoisted(() => ({ locale: 'en' as 'en' | 'nl', user: null as unknown, modules: { nose: true, collection: true, mixlab: false } as Record<string, boolean>, turnOn: vi.fn() }));
vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
vi.mock('@/lib/i18n', async (orig) => {
  const real = await orig<typeof import('@/lib/i18n')>();
  const { dict } = await import('@/lib/i18n/dict');
  return { ...real, getT: async () => ({ l: h.locale, t: (k: string) => (dict[h.locale] as Record<string, string>)[k] ?? k }) };
});
vi.mock('@/lib/db/server', () => ({ getUser: async () => h.user }));
vi.mock('@/app/actions/prefs', () => ({ setLocale: vi.fn() }));
vi.mock('@/app/actions/auth', () => ({ logout: vi.fn() }));
vi.mock('@/app/actions/modules', () => ({ turnOnModule: (...a: unknown[]) => h.turnOn(...a) }));
vi.mock('@/lib/modules-server', () => ({ loadModules: async () => h.modules }));
vi.mock('@/components/formulas/NewIdeaDialog', () => ({ NewIdeaLink: ({ children, className }: { children: React.ReactNode; className?: string }) => <a href="/app/atelier/new" className={className}>{children}</a> }));

import LookSync from '@/components/layout/LookSync';
import { LangSwitch } from '@/components/layout/LangSwitch';
import UserMenu from '@/components/layout/UserMenu';
import { SiteHeader } from '@/components/layout/SiteHeader';
import NotificationBell from '@/components/layout/NotificationBell';
import AppSidebar from '@/components/layout/AppSidebar';
import CollectionTabs from '@/components/modules/CollectionTabs';
import NoseTabs from '@/components/modules/NoseTabs';
import ModuleGate from '@/components/modules/ModuleGate';
import TurnOnModule from '@/components/modules/TurnOnModule';
import { Faq } from '@/components/landing/Faq';
import { SiteFooter } from '@/components/landing/Footer';
import { FirstSteps, firstSteps } from '@/components/landing/FirstSteps';
import { LegalPage, LegalSection, LegalTable, legalStrings, withEmail } from '@/components/landing/LegalPage';
import { BatchShot, BoardShot, HeroWindow, JourneyBar, LabShot, PyramidCard } from '@/components/landing/Shots';
import { AuthShell } from '@/components/auth/AuthShell';
import type { NotifyItem } from '@/lib/notifications';
import { renderServer } from '@/test/server';

beforeEach(() => {
  nav.reset();
  h.locale = 'en';
  h.user = null;
  localStorage.clear();
  document.documentElement.dataset.look = '';
  document.documentElement.dataset.rail = '';
});

const L = { settings: 'Settings', logout: 'Log out' };

describe('layout', () => {
  test('LookSync sets the look once', () => {
    const { rerender } = render(<LookSync look="liquid" glass={65} />);
    expect(document.documentElement.dataset.look).toBe('liquid');
    expect(document.cookie).toContain('look=liquid');
    document.cookie = 'look=; max-age=0; path=/';
    rerender(<LookSync look="liquid" glass={65} />);
    expect(document.cookie).not.toContain('look=liquid');
  });

  test('LookSync leaves a matching look alone', () => {
    document.documentElement.dataset.look = 'classic';
    render(<LookSync look="classic" glass={65} />);
    expect(document.cookie).not.toContain('look=classic');
  });

  test('LookSync sets the glass strength once', () => {
    const root = document.documentElement;
    root.style.removeProperty('--glass-k');
    document.cookie = 'glass=; max-age=0; path=/';
    const { rerender } = render(<LookSync look="classic" glass={40} />);
    expect(root.style.getPropertyValue('--glass-k')).toBe('0.4');
    expect(document.cookie).toContain('glass=40');
    document.cookie = 'glass=; max-age=0; path=/';
    rerender(<LookSync look="classic" glass={40} />);
    expect(document.cookie).not.toContain('glass=40');
    /* Al goed op <html> (bv. door de root-layout): geen cookie. */
    root.style.setProperty('--glass-k', '0.8');
    rerender(<LookSync look="classic" glass={80} />);
    expect(document.cookie).not.toContain('glass=80');
  });

  test('LangSwitch marks the current locale', async () => {
    h.locale = 'nl';
    render(await LangSwitch());
    expect(screen.getByRole('button', { name: 'NL' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('UserMenu initials', () => {
    const { rerender } = render(<UserMenu name=" ann " email="a@x" locale="en" L={L} />);
    expect(screen.getByText('A')).toBeInTheDocument();
    rerender(<UserMenu name="" email="zed@x" locale="en" L={L} />);
    expect(screen.getByText('Z')).toBeInTheDocument();
    rerender(<UserMenu name="  " email="" locale="en" L={L} />);
    expect(screen.getByText('?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
  });

  test('SiteHeader for guests and members, both languages', async () => {
    const { unmount } = await renderServer(<SiteHeader />);
    expect(screen.getByText('How it works')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/login', '/signup']));
    unmount();
    h.user = { id: 'u' };
    h.locale = 'nl';
    await renderServer(<SiteHeader />);
    expect(screen.getByText('Zo werkt het')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/app');
  });
});

const items: NotifyItem[] = [
  { id: 'a', kind: 'mature', tone: 'info', title: 'Batch ready', body: 'B1', href: '/app/batches/1' },
  { id: 'b', kind: 'stock', tone: 'warn', title: 'Low stock', body: 'Rose', href: '/app/stock' },
  { id: 'c', kind: 'stock', tone: 'bad', title: 'Empty', body: 'Iris', href: '/app/stock' },
] as NotifyItem[];

describe('notification bell', () => {
  test('lists, dismisses, marks all read, remembers in storage', async () => {
    const user = userEvent.setup();
    localStorage.setItem('scent-notifications-hidden', JSON.stringify(['c', 'gone', 5]));
    const { rerender } = render(<NotificationBell items={items} nl={false} />);
    const bell = await screen.findByRole('button', { name: /2/ });
    await user.click(bell);
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByText('Empty')).toBeNull();
    expect(JSON.parse(localStorage.getItem('scent-notifications-hidden')!)).toEqual(['c']);
    await user.click(screen.getAllByRole('button', { name: 'Dismiss notification' })[0]);
    expect(screen.queryByText('Batch ready')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.getByText('Nothing needs attention.')).toBeInTheDocument();
    rerender(<NotificationBell items={items} nl align="right" />);
    expect(screen.getByText('Niets dat aandacht vraagt.')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Meldingen instellen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('mark all read, escape, outside click, link click, 99+', async () => {
    const user = userEvent.setup();
    render(<><NotificationBell items={items} nl /><p>outside</p></>);
    const bell = await screen.findByRole('button', { name: /3/ });
    await user.click(bell);
    await user.click(screen.getByRole('button', { name: 'Alles gelezen' }));
    expect(screen.getByText('Niets dat aandacht vraagt.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(bell);
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Enter}');
  });

  test('a link closes the list; many items; broken storage', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 120 }, (_, i) => ({ ...items[0], id: `n${i}` }));
    localStorage.setItem('scent-notifications-hidden', '{nope');
    render(<NotificationBell items={many} nl={false} />);
    await user.click(await screen.findByRole('button', { name: /120/ }));
    expect(screen.getByText('99+')).toBeInTheDocument();
    await user.click(screen.getAllByRole('link', { name: /Batch ready/ })[0]);
    expect(screen.queryByRole('dialog')).toBeNull();
    localStorage.setItem('scent-notifications-hidden', JSON.stringify({ not: 'an array' }));
    render(<NotificationBell items={[]} nl={false} />);
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  test('storage that throws', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    render(<NotificationBell items={items} nl={false} />);
    expect(await screen.findByRole('button', { name: /3/ })).toBeInTheDocument();
    get.mockRestore(); set.mockRestore();
  });
});

describe('app sidebar', () => {
  const groups = [
    { label: 'Work', items: [
      { href: '/app', label: 'Home', icon: 'grid', exact: true },
      { href: '/app/atelier', label: 'Ideas', icon: 'flask' },
      { href: '/app/materials', label: 'Materials', icon: 'list', quiet: true },
      { href: '/app/batches', label: 'Batches', icon: 'beaker' },
    ] },
    { label: 'More', items: [{ href: '/app/soon', label: 'Soon', icon: 'spark', disabled: true }, { href: '/app/settings', label: 'Settings', icon: 'sliders' }] },
  ];
  const account = { name: 'Ann', email: 'a@x', locale: 'en' as const, L };
  test('dock, menu drawer, search, rail toggle', async () => {
    const user = userEvent.setup();
    nav.pathname = '/app/settings';
    const onSearch = vi.fn();
    window.addEventListener('scentlab:search', onSearch);
    render(<AppSidebar brand="Scent Lab" groups={groups} account={account} newLabel="New idea" searchLabel="Search" notifications={items} />);
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.className).toContain('bg-accent/12');
    expect(screen.getAllByText('Soon')[0].closest('[aria-disabled]')).not.toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Search' })[0]);
    expect(onSearch).toHaveBeenCalled();
    await user.click(more);
    expect(await screen.findByText('Menu')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Ideas' });
    await user.click(links[links.length - 1]);
    await user.click(more);
    await screen.findByText('Menu');
    await user.keyboard('{Escape}');
    await user.click(screen.getByTitle('Collapse or expand the sidebar'));
    expect(document.documentElement.dataset.rail).toBe('1');
    expect(document.cookie).toContain('rail=1');
    await user.click(screen.getByTitle('Collapse or expand the sidebar'));
    expect(document.documentElement.dataset.rail).toBe('0');
    window.removeEventListener('scentlab:search', onSearch);
  });

  test('Dutch labels, active dock item, defaults', async () => {
    nav.pathname = '/app';
    render(<AppSidebar brand="Geurlab" groups={groups} account={{ ...account, locale: 'nl' }} newLabel="Nieuw" searchLabel="Zoeken" />);
    const more = screen.getByRole('button', { name: 'Meer' });
    expect(more.className).not.toContain('bg-accent/12');
    expect(screen.getAllByRole('link', { name: 'Home' }).some((a) => a.getAttribute('aria-current') === 'page')).toBe(true);
    expect(screen.getByTitle('Zijbalk in- of uitklappen')).toBeInTheDocument();
  });
});

describe('modules', () => {
  test('collection and nose tabs', async () => {
    nav.pathname = '/app/collection';
    const { unmount } = await renderServer(<CollectionTabs header={<h1>Head</h1>}><p>c</p></CollectionTabs>);
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    unmount();
    nav.pathname = '/app/nose';
    await renderServer(<NoseTabs><p>n</p></NoseTabs>);
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  test('module gate: on, off, mixlab, Dutch', async () => {
    const { unmount } = render(await ModuleGate({ module: 'nose', children: <p>nose page</p> }));
    expect(screen.getByText('nose page')).toBeInTheDocument();
    unmount();
    const r2 = render(await ModuleGate({ module: 'mixlab', children: <p>x</p> }));
    expect(screen.getByRole('heading', { name: 'Mixlab is still off' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    r2.unmount();
    h.modules = { nose: false, collection: true, mixlab: false };
    h.locale = 'nl';
    const r3 = render(await ModuleGate({ module: 'nose', children: <p>x</p> }));
    expect(screen.getByRole('heading', { name: 'Je neus staat nog uit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aanzetten' })).toBeInTheDocument();
    r3.unmount();
    render(await ModuleGate({ module: 'mixlab', children: <p>x</p> }));
    expect(screen.getByText(/samen mooi zijn/)).toBeInTheDocument();
    h.locale = 'en';
    h.modules = { nose: false, collection: true, mixlab: false };
    const r5 = render(await ModuleGate({ module: 'nose', children: <p>x</p> }));
    expect(screen.getByText(/keep a scent journal/)).toBeInTheDocument();
    r5.unmount();
    h.modules = { nose: true, collection: true, mixlab: false };
  });

  test('turn on a module: success, failure, thrown error', async () => {
    const user = userEvent.setup();
    h.turnOn.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error('x'));
    render(<TurnOnModule module="nose" label="Turn on" errorText="Could not" />);
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not');
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(h.turnOn).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('landing and legal', () => {
  test.each([true, false])('landing sections (nl=%s)', async (nl) => {
    h.locale = nl ? 'nl' : 'en';
    render(<><Faq nl={nl} /><FirstSteps nl={nl} /><HeroWindow nl={nl} /><BoardShot nl={nl} /><LabShot nl={nl} /><BatchShot nl={nl} /><PyramidCard nl={nl} /><JourneyBar nl={nl} steps={['a', 'b', 'c']} current={1} animate /><JourneyBar nl={nl} steps={['a']} current={0} /></>);
    await renderServer(<SiteFooter />);
    expect(screen.getAllByRole('group').length + document.querySelectorAll('details').length).toBeGreaterThan(0);
    expect(firstSteps(nl)).toHaveLength(5);
  });

  test('legal page pieces', async () => {
    expect(legalStrings('nl')).not.toBe(legalStrings('en'));
    render(<p>{withEmail('Mail {email} or {email}.')}</p>);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    render(<LegalSection id="s" title="Section"><LegalTable label="T" head={['A', 'B']} rows={[['r1', 'x'], ['r2', 'y']]} /></LegalSection>);
    expect(screen.getByRole('region', { name: 'T' })).toBeInTheDocument();
    for (const l of ['nl', 'en'] as const) {
      h.locale = l;
      const { unmount } = await renderServer(<LegalPage l={l} title={`Privacy ${l}`} intro="Intro" other={{ href: '/terms', label: 'Terms' }}><p>body</p></LegalPage>);
      expect(screen.getByRole('heading', { level: 1, name: `Privacy ${l}` })).toBeInTheDocument();
      unmount();
    }
  });

  test('auth shell', async () => {
    const first = await renderServer(<AuthShell l="en"><p>form</p></AuthShell>);
    expect(screen.getByText('form')).toBeInTheDocument();
    first.unmount();
    await renderServer(<AuthShell l="nl" wide><p>form</p></AuthShell>);
  });
});

void act;
