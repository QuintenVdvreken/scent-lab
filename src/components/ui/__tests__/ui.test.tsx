// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const search = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('@/app/actions/search', () => ({ searchAll: (...a: unknown[]) => search.fn(...a) }));
vi.mock('@/lib/i18n', async (orig) => ({ ...(await orig<typeof import('@/lib/i18n')>()), getT: async () => ({ l: h.locale, t: (k: string) => k }) }));
const h = vi.hoisted(() => ({ locale: 'en' }));

import {
  Button, ButtonLink, Card, Check, Empty, ErrorSummary, Field, Input, Notice, PageHeader, Pill, Segmented, Select, Status, Textarea,
  buttonClass, chipClass, describedBy, segItem, stepBullet, stepItem, tabItem, Actions, Drawer, DrawerActions, Panel, SaveIndicator, AutoTextarea, Dialog,
} from '@/components/ui';
import { Spinner } from '@/components/ui/Spinner';
import { Logo, LogoMark } from '@/components/ui/Logo';
import { Tile, ICONS, NAV_TINTS } from '@/components/ui/Tile';
import { NavLink, isActive } from '@/components/ui/NavLink';
import Reveal from '@/components/ui/Reveal';
import { ErrorState } from '@/components/ui/ErrorState';
import RouteTabs from '@/components/ui/RouteTabs';
import { Stepper } from '@/components/ui/Stepper';
import { ConfirmHost, confirmAction } from '@/components/ui/Confirm';
import NavProgress, { startNavigation, usePendingPath } from '@/components/ui/NavProgress';
import { ToastProvider, pushToast } from '@/components/ui/ToastProvider';
import SavedToast from '@/components/ui/SavedToast';
import PrintButton from '@/components/ui/PrintButton';
import { MotionProvider } from '@/components/ui/MotionProvider';
import { Beaker, BottleSvg, bottleVariant } from '@/components/ui/Beaker';
import CommandPalette from '@/components/ui/CommandPalette';
import { PageSkeleton, Skeleton, SkeletonCard, SkeletonForm, SkeletonGrid, SkeletonHeader, SkeletonList, SkeletonStats, SkeletonTable, SkeletonTabs, Bone } from '@/components/ui/Skeleton';
import LoadingPage from '@/components/ui/LoadingPage';
import { SPRING_SMOOTH, SPRING_SNAPPY } from '@/components/ui/motion';
import { useIsPhone } from '@/components/ui/Drawer';

beforeEach(() => {
  nav.reset();
  document.documentElement.lang = 'en';
  window.history.replaceState({}, '', '/app');
});
afterEach(() => { vi.useRealTimers(); });

describe('basic building blocks', () => {
  test('buttons, busy state, links', () => {
    const { rerender } = render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button');
    rerender(<Button aria-busy size="sm" variant="primary">Go</Button>);
    expect(document.querySelector('.spinner')).toHaveAttribute('width', '14');
    rerender(<Button aria-busy="true">Go</Button>);
    expect(document.querySelector('.spinner')).toHaveAttribute('width', '16');
    render(<><ButtonLink href="/app/x">In</ButtonLink><ButtonLink href="#a" variant="quiet">Anchor</ButtonLink></>);
    expect(screen.getByRole('link', { name: 'In' })).toHaveAttribute('href', '/app/x');
    expect(screen.getByRole('link', { name: 'Anchor' })).toHaveAttribute('href', '#a');
    expect(buttonClass()).toContain('bg-fill');
    expect(buttonClass('danger', 'sm', 'x')).toContain('text-danger');
  });

  test('form controls and fields', () => {
    render(
      <>
        <Field label="Name" htmlFor="n" help="Help" error="Bad" action={<span>act</span>}><Input id="n" className="c" /></Field>
        <Field label="Plain" hidden><Select aria-label="s" /></Field>
        <Field label="No id" help="h2" error="e2"><Textarea aria-label="t" mono /></Field>
        <Textarea aria-label="t2" />
        <Check label="Agree" defaultChecked />
      </>,
    );
    expect(screen.getByText('Help')).toHaveAttribute('id', 'n-h');
    expect(screen.getByText('Bad')).toHaveAttribute('id', 'n-e');
    expect(screen.getByText('h2')).not.toHaveAttribute('id');
    expect(screen.getByLabelText('t').className).toContain('font-mono');
    expect(screen.getByLabelText('Agree')).toBeChecked();
    expect(describedBy('x', 'h', 'e')).toBe('x-h x-e');
    expect(describedBy('x')).toBeUndefined();
  });

  test('cards, headers, pills, status, notices, empty, error summary', () => {
    const { container } = render(
      <>
        <Card title="T" actions={<button>A</button>} id="c" labelledBy="l">body</Card>
        <Card actions={<button>Only</button>} as="div">b2</Card>
        <Card>b3</Card>
        <PageHeader title="Page" sub="Sub" actions={<button>Act</button>}>Crumb</PageHeader>
        <PageHeader title="Bare" />
        <PageHeader title="Inline" inline actions={<button>More</button>} />
        <Pill>n</Pill><Pill tone="bad" className="x">b</Pill>
        <Status>s</Status><Status tone="ok">o</Status>
        <Notice>ok</Notice><Notice tone="bad" role="alert">bad</Notice>
        <Empty role="alert">nothing</Empty><Empty className="e">nothing2</Empty>
        <ErrorSummary title="Fix" errors={{ a: 'A wrong' }} prefix="f-" />
        <ErrorSummary title="None" errors={{}} />
        <ErrorSummary title="Cleared" errors={{ a: undefined, b: '' }} />
      </>,
    );
    expect(screen.getByRole('heading', { name: 'T' })).toBeInTheDocument();
    expect(screen.getByText('Crumb')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'A wrong' })).toHaveAttribute('href', '#f-a');
    expect(screen.queryByText('None')).toBeNull();
    expect(screen.queryByText('Cleared')).toBeNull();
    expect(container.querySelectorAll('[role=alert]')).toHaveLength(3);
  });

  test('class helpers', () => {
    expect(chipClass(true)).toContain('bg-accent');
    expect(chipClass(false)).toContain('bg-fill');
    expect(tabItem(true)).toContain('border-accent');
    expect(tabItem(true, true)).toContain('border-transparent');
    expect(tabItem(false)).toContain('text-muted');
    expect(segItem(true)).toContain('seg-lens');
    expect(segItem(true, true)).not.toContain('seg-lens');
    expect(segItem(false)).toContain('text-muted');
    for (const s of ['done', 'now', 'todo'] as const) { expect(stepItem(s)).toBeTruthy(); expect(stepBullet(s)).toBeTruthy(); }
    expect(SPRING_SMOOTH.type).toBe('spring');
    expect(SPRING_SNAPPY.stiffness).toBeGreaterThan(0);
    expect(Object.keys(ICONS).length).toBeGreaterThan(5);
    expect(NAV_TINTS.dashboard).toHaveLength(2);
  });

  test('segmented control', async () => {
    const onChange = vi.fn();
    render(<Segmented label="View" value="a" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'A' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'B' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  test('spinner, logo, tile, print, motion provider', async () => {
    render(<><Spinner label="Busy" size={20} className="x" /><Spinner /><Logo showWordmark /><Logo /><LogoMark className="m" /><Tile icon="flask" from="#000" to="#fff" /><MotionProvider><span>moved</span></MotionProvider><PrintButton label="Print" /><PrintButton label="Print2" variant="secondary" size="md" /></>);
    expect(screen.getByRole('status', { name: 'Busy' })).toBeInTheDocument();
    expect(screen.getByText('Scent Lab')).toBeInTheDocument();
    expect(screen.getByText('moved')).toBeInTheDocument();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await userEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalled();
  });

  test('panel and save indicator', async () => {
    const retry = vi.fn();
    const { rerender } = render(<Panel id="p" title="Title" meta="3" description="Desc" actions={<button>Do</button>} footer={<span>Foot</span>}>Body</Panel>);
    expect(screen.getByRole('heading', { name: /Title/ })).toHaveAttribute('id', 'p-title');
    rerender(<Panel actions={<button>Only</button>} bleed>B</Panel>);
    rerender(<Panel>Plain</Panel>);
    expect(screen.getByText('Plain')).toBeInTheDocument();
    const states = render(<SaveIndicator state="idle" nl={false} />);
    expect(states.container).toBeEmptyDOMElement();
    for (const [state, nl, text] of [['pending', true, 'Bewaren…'], ['saving', false, 'Saving…'], ['saved', true, 'Bewaard'], ['saved', false, 'Saved'], ['error', true, 'Niet bewaard'], ['error', false, 'Not saved']] as const) {
      states.rerender(<SaveIndicator state={state} nl={nl} onRetry={retry} />);
      expect(screen.getByRole('status')).toHaveTextContent(text);
    }
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    states.rerender(<SaveIndicator state="error" nl onRetry={retry} />);
    expect(screen.getByRole('button', { name: 'Opnieuw' })).toBeInTheDocument();
    states.rerender(<SaveIndicator state="error" nl />);
    expect(screen.queryByRole('button', { name: 'Opnieuw' })).toBeNull();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  test('auto textarea grows with its value', () => {
    const { rerender } = render(<AutoTextarea aria-label="a" value="x" onChange={() => {}} />);
    const el = screen.getByLabelText('a') as HTMLTextAreaElement;
    Object.defineProperty(el, 'scrollHeight', { value: 42, configurable: true });
    rerender(<AutoTextarea aria-label="a" value="xy" onChange={() => {}} minRows={2} className="c" />);
    expect(el.style.height).toBe('42px');
    expect(el).toHaveAttribute('rows', '2');
  });

  test('auto textarea stops at maxRows, follows its width and passes its ref on', () => {
    let resized = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb; } observe() {} disconnect() {} });
    const seen = vi.fn();
    const box = { current: null as HTMLTextAreaElement | null };
    const { rerender } = render(<AutoTextarea aria-label="a" value="x" onChange={() => {}} maxRows={3} ref={seen} />);
    const el = screen.getByLabelText('a') as HTMLTextAreaElement;
    expect(seen).toHaveBeenCalledWith(el);
    Object.defineProperty(el, 'scrollHeight', { value: 200, configurable: true });
    rerender(<AutoTextarea aria-label="a" value="xy" onChange={() => {}} maxRows={3} ref={box} style={{ lineHeight: '10px', paddingTop: 4, paddingBottom: 4 }} />);
    expect(box.current).toBe(el);
    expect(el.style.height).toBe('38px');
    expect(el.style.overflowY).toBe('auto');
    Object.defineProperty(el, 'scrollHeight', { value: 20, configurable: true });
    resized();
    expect(el.style.height).toBe('38px');
    Object.defineProperty(el, 'clientWidth', { value: 90, configurable: true });
    resized();
    expect(el.style.height).toBe('20px');
    expect(el.style.overflowY).toBe('hidden');
    vi.unstubAllGlobals();
  });

  test('stepper', () => {
    render(<Stepper label="Steps" highlight={0} doneLabel="done" skippedLabel="skipped" footer={<span>Next</span>} className="x" steps={[
      { key: 'a', label: 'A', state: 'done' }, { key: 'b', label: 'B', state: 'skipped' }, { key: 'c', label: 'C', state: 'now' }, { key: 'd', label: 'D', state: 'todo' },
    ]} />);
    expect(screen.getByText('done')).toBeInTheDocument();
    expect(screen.getByText('skipped')).toBeInTheDocument();
    expect(screen.getByTitle('C')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Next')).toBeInTheDocument();
    render(<Stepper label="Plain" steps={[{ key: 'a', label: 'A', state: 'done' }, { key: 'b', label: 'B', state: 'skipped' }]} />);
  });

  test('stepper with a body and a step in the bad tone', () => {
    render(<Stepper label="Batch" body={<p>Now body</p>} steps={[{ key: 'a', label: 'A', state: 'skipped', tone: 'bad' }, { key: 'b', label: 'B', state: 'todo' }]} />);
    expect(screen.getByText('Now body').parentElement).toHaveClass('border-t');
    expect(screen.getByTitle('A').firstElementChild).toHaveClass('text-danger');
    expect(screen.getByTitle('B').firstElementChild).toHaveClass('text-muted');
  });

  test('bottle icons', () => {
    for (const seed of ['a', 'b', 'c']) {
      const { container, unmount } = render(<BottleSvg color="#f00" seed={seed} />);
      expect(container.querySelector('svg')).not.toBeNull();
      unmount();
    }
    expect(new Set(['a', 'b', 'c'].map(bottleVariant))).toEqual(new Set([1, 2, 0]));
  });

  test('beaker', () => {
    const { rerender } = render(<Beaker label="Mix" layers={[{ id: 'a', color: '#f00', n: 3 }, { id: 'b', color: '#0f0', n: 0 }]} pulse={1} />);
    expect(screen.getByRole('img', { name: 'Mix' })).toBeInTheDocument();
    rerender(<Beaker label="Empty" layers={[]} max={10} />);
    expect(screen.getByRole('img', { name: 'Empty' })).toBeInTheDocument();
  });

  test('reveal shows when visible, with and without IntersectionObserver', async () => {
    const { container } = render(<Reveal className="x" delay={50}>hi</Reveal>);
    await waitFor(() => expect(container.firstElementChild!.className).toContain('opacity-100'));
    const io = globalThis.IntersectionObserver;
    // @ts-expect-error remove for the fallback branch
    delete globalThis.IntersectionObserver;
    const other = render(<Reveal>hey</Reveal>);
    await waitFor(() => expect(other.container.firstElementChild!.className).toContain('opacity-100'));
    globalThis.IntersectionObserver = class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(el: Element) { this.cb([{ isIntersecting: false, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
      unobserve() {} disconnect() {} takeRecords() { return []; }
    } as unknown as typeof IntersectionObserver;
    const hidden = render(<Reveal>later</Reveal>);
    expect(hidden.container.firstElementChild!.className).toContain('opacity-0');
    globalThis.IntersectionObserver = io;
  });

  test('error state in both languages', async () => {
    const reset = vi.fn();
    const { unmount } = render(<ErrorState reset={reset} digest="abc" />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalled();
    expect(screen.getByText('abc')).toBeInTheDocument();
    unmount();
    document.documentElement.lang = 'nl';
    render(<ErrorState reset={reset} />);
    expect(await screen.findByRole('button', { name: 'Opnieuw proberen' })).toBeInTheDocument();
  });

  test('skeletons', async () => {
    const kinds = ['dashboard', 'list', 'table', 'grid', 'detail', 'form', 'settings', 'board', 'workspace'] as const;
    for (const kind of kinds) {
      const { unmount } = render(<PageSkeleton kind={kind} tabs={2} label="Laden" />);
      expect(screen.getByRole('status')).toHaveTextContent('Laden…');
      unmount();
    }
    render(<PageSkeleton kind="detail" />).unmount();
    /* The batch page: the Now panel (6 steps, hero, context), 4 tab bones and the weigh table. */
    const batch = render(<PageSkeleton kind="batch" />);
    const nowCard = batch.container.querySelector('[data-skeleton="now"]')!;
    expect(nowCard).toHaveClass('card', 'rounded-card');
    expect(nowCard.querySelectorAll('.size-5')).toHaveLength(6);
    expect(nowCard.querySelector('.card.rounded-card')).not.toBeNull();
    expect(batch.container.querySelectorAll('.border-b.border-line > span.h-10')).toHaveLength(4);
    batch.unmount();
    const all = render(<><PageSkeleton kind="list" /><Skeleton /><Skeleton rows={2} /><SkeletonCard title={false} className="x" /><SkeletonCard /><SkeletonForm /><SkeletonGrid media /><SkeletonGrid /><SkeletonHeader crumb actions={2} sub={false} /><SkeletonHeader actions={0} /><SkeletonList className="x" /><SkeletonStats /><SkeletonTable /><SkeletonTabs kind="segment" /><SkeletonTabs /><Bone className="w-4" /></>);
    all.unmount();
    for (const locale of ['nl', 'en']) {
      h.locale = locale;
      const ui = await LoadingPage({ kind: 'list', tabs: 1 });
      const { unmount } = render(ui);
      expect(screen.getAllByRole('status')[0]).toHaveTextContent(locale === 'nl' ? 'Laden…' : 'Loading…');
      unmount();
    }
  });
});

describe('navigation pieces', () => {
  test('isActive and NavLink', async () => {
    expect(isActive('/app/stock', '/app/materials')).toBe(true);
    expect(isActive('/app/x', '/app', true)).toBe(false);
    expect(isActive('/app/batches/1', '/app/batches')).toBe(true);
    nav.pathname = '/app/materials';
    const onNavigate = vi.fn();
    render(<><NavLink href="/app/materials" label="Materials" icon={<svg />} onNavigate={onNavigate} /><NavLink href="/app" label="Home" exact quiet /></>);
    expect(screen.getByRole('link', { name: 'Materials' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  test('NavProgress tracks link clicks and router navigations', async () => {
    vi.useFakeTimers();
    let pendingSeen: (string | null)[] = [];
    function Probe() { const p = usePendingPath(); pendingSeen.push(p); return <span data-testid="p">{p ?? ''}</span>; }
    const { rerender } = render(<><NavProgress /><Probe /><a href="/app/batches">go</a><a href="/app/x" target="_blank">blank</a><a href="/app/y" download>dl</a><a href="https://other.test/z">ext</a><a href="/app">same</a><a href="/api/export">api</a><span>none</span></>);
    const bar = document.querySelector('.nav-progress')!;
    const stop = (ev: Event) => ev.preventDefault();
    window.addEventListener('click', stop);
    const click = (el: Element, init: MouseEventInit = {}) => { act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })); }); };
    for (const name of ['blank', 'dl', 'ext', 'same', 'api', 'none']) click(screen.getByText(name));
    click(screen.getByText('go'), { metaKey: true });
    expect(screen.getByTestId('p')).toHaveTextContent('');
    click(screen.getByText('go'));
    expect(screen.getByTestId('p')).toHaveTextContent('/app/batches');
    expect(bar.getAttribute('data-phase')).toBe('run');
    nav.pathname = '/app/batches';
    rerender(<><NavProgress /><Probe /></>);
    expect(screen.getByTestId('p')).toHaveTextContent('');
    expect(bar.getAttribute('data-phase')).toBe('done');
    act(() => { vi.advanceTimersByTime(500); });
    expect(bar.getAttribute('data-phase')).toBe('idle');
    act(() => startNavigation('https://other.test/'));
    act(() => startNavigation('/app'));
    expect(screen.getByTestId('p')).toHaveTextContent('');
    act(() => startNavigation('/app/stock'));
    act(() => startNavigation('/app/stock'));
    expect(screen.getByTestId('p')).toHaveTextContent('/app/stock');
    act(() => { vi.advanceTimersByTime(15_000); });
    expect(screen.getByTestId('p')).toHaveTextContent('');
    pendingSeen = [];
    window.removeEventListener('click', stop);
  });

  test('pending path is empty on the server', async () => {
    const { renderToString } = await import('react-dom/server');
    function Probe() { return <span>{usePendingPath() ?? 'none'}</span>; }
    expect(renderToString(<Probe />)).toContain('none');
  });

  test('route tabs switch with a pending state', async () => {
    nav.pathname = '/app/a';
    const items = [{ href: '/app/a', label: 'A' }, { href: '/app/b', label: 'B' }];
    let resolvePush: () => void = () => {};
    nav.router.push.mockImplementation(() => new Promise<void>((r) => { resolvePush = r; }));
    render(<RouteTabs items={items} header={<h1>Head</h1>}><p>content</p></RouteTabs>);
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: 'A' }));
    expect(nav.router.push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('tab', { name: 'B' }));
    expect(nav.router.push).toHaveBeenCalledWith('/app/b');
    resolvePush();
  });

});

describe('feedback', () => {
  test('toasts: tones, action, dismiss, dedupe, timeout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<ToastProvider><p>app</p></ToastProvider>);
    act(() => { pushToast('Saved'); pushToast('  '); pushToast({ message: 'Plain' }); });
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Saved');
    const run = vi.fn();
    act(() => pushToast({ message: 'Deleted', tone: 'bad', action: { label: 'Undo', run } }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(run).toHaveBeenCalled();
    expect(screen.queryByText('Deleted')).toBeNull();
    act(() => { pushToast({ id: 'x', message: 'One', tone: 'warn' }); pushToast({ id: 'x', message: 'Two', tone: 'info', durationMs: 100 }); });
    expect(screen.queryByText('One')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByRole('status')).toBeNull();
    document.documentElement.lang = 'nl';
    act(() => { for (const m of ['a', 'b', 'c', 'd']) pushToast(m); });
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Sluiten' })).toHaveLength(3);
  });

  test('saved toast cleans the URL once', () => {
    const received: string[] = [];
    render(<ToastProvider><p /></ToastProvider>);
    render(<SavedToast message="Rose" />);
    window.history.replaceState({}, '', '/app/materials?saved=Rose&x=1#top');
    const { rerender } = render(<SavedToast message="Iris" />);
    expect(window.location.search).toBe('?x=1');
    expect(window.location.hash).toBe('#top');
    rerender(<SavedToast message="Iris" />);
    rerender(<SavedToast message={null} />);
    window.history.replaceState({}, '', '/app');
    rerender(<SavedToast message="Other" param="done" />);
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toEqual(['Rose', 'Iris', 'Other']);
    void received;
  });

  test('confirm: the native browser confirm without a host, styled dialog with one', async () => {
    const native = vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(await confirmAction({ title: 'Sure?', body: 'Really' })).toBe(true);
    expect(native).toHaveBeenCalledWith('Sure?\n\nReally');
    render(<ConfirmHost />);
    let p: Promise<boolean>;
    act(() => { p = confirmAction({ title: 'Delete?', body: 'Gone', confirmLabel: 'Delete', danger: true }); });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await p!).toBe(true);
    act(() => { p = confirmAction({ title: 'Again?' }); });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await p!).toBe(false);
    document.documentElement.lang = 'nl';
    let first: Promise<boolean>;
    act(() => { first = confirmAction({ title: 'One' }); });
    act(() => { p = confirmAction({ title: 'Two', cancelLabel: 'Nee' }); });
    expect(await first!).toBe(false);
    await screen.findByRole('button', { name: 'Doorgaan' });
    await userEvent.keyboard('{Escape}');
    expect(await p!).toBe(false);
  });
});

describe('drawer', () => {
  test('opens with title, description and footer; closes', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Drawer open onClose={onClose} title="Edit" description="Desc" footer={<button>Save</button>} size="lg" className="x" bodyClassName="b"><p>inside</p></Drawer>);
    expect(await screen.findByText('inside')).toBeInTheDocument();
    expect(screen.getByText('Desc')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    rerender(<Dialog open onClose={onClose} title="Hidden" hideHeader side="left" swipeInContent={false} escapeCloses={false}><p>quiet</p></Dialog>);
    expect(await screen.findByText('quiet')).toBeInTheDocument();
    onClose.mockClear();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('phone sheet, Dutch close label, actions', async () => {
    const mm = window.matchMedia;
    const listeners: (() => void)[] = [];
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: (_: string, fn: () => void) => listeners.push(fn), removeEventListener: () => {} })) as any;
    document.documentElement.lang = 'nl';
    function PhoneProbe() { return <span>{useIsPhone() ? 'phone' : 'desk'}</span>; }
    render(<><PhoneProbe /><Drawer open onClose={() => {}} title="Sheet"><Actions inDrawer><button>A</button></Actions><Actions inDrawer={false}><button>B</button></Actions><DrawerActions className="x"><button>C</button></DrawerActions></Drawer></>);
    expect(await screen.findByText('phone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sluiten' })).toBeInTheDocument();
    act(() => listeners.forEach((fn) => fn()));
    window.matchMedia = mm;
  });
});

describe('command palette', () => {
  const L = { searchTitle: 'Search', searchMaterials: 'Materials', searchFormulas: 'Formulas', searchBatches: 'Batches', searchPlaceholder: 'Find', searchEmpty: 'Type', loading: 'Loading', searchNoResults: 'Nothing for {q}', searchHint: 'hint' };
  test('opens with the shortcut or event, searches, navigates with keys and mouse', async () => {
    const user = userEvent.setup();
    search.fn.mockResolvedValue([
      { kind: 'material', id: '1', title: 'Rose', sub: 'CAS', href: '/app/materials/1' },
      { kind: 'formula', id: '2', title: 'Rosy', sub: null, href: '/app/atelier/2' },
      { kind: 'batch', id: '3', title: 'B1', href: '/app/batches/3' },
    ]);
    render(<CommandPalette L={L} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Type')).toBeInTheDocument();
    const input = screen.getByRole('textbox', { name: 'Find' });
    await user.type(input, 'ro');
    expect(await screen.findByText('Rose')).toBeInTheDocument();
    expect(search.fn).toHaveBeenCalledWith('ro');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(nav.router.push).toHaveBeenCalledWith('/app/atelier/2');
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { window.dispatchEvent(new Event('scentlab:search')); });
    await user.type(screen.getByRole('textbox', { name: 'Find' }), 'ro');
    await screen.findByText('B1');
    await user.hover(screen.getByText('B1'));
    await user.click(screen.getByText('B1'));
    expect(nav.router.push).toHaveBeenLastCalledWith('/app/batches/3');
    await user.keyboard('{Meta>}K{/Meta}');
    await user.keyboard('a');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Meta>}k{/Meta}');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('loading, no results, stale answers, enter with nothing', async () => {
    const user = userEvent.setup();
    let resolveFirst: (v: unknown) => void = () => {};
    search.fn.mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; })).mockResolvedValue([]);
    render(<CommandPalette L={L} />);
    await user.keyboard('{Control>}k{/Control}');
    const input = screen.getByRole('textbox', { name: 'Find' });
    await user.type(input, 'ab');
    await waitFor(() => expect(search.fn).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Loading')).toBeInTheDocument();
    await user.type(input, 'c');
    expect(await screen.findByText('Nothing for abc')).toBeInTheDocument();
    resolveFirst([{ kind: 'material', id: '9', title: 'Stale', href: '/x' }]);
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByText('Stale')).toBeNull();
    await user.keyboard('{Enter}');
    expect(nav.router.push).not.toHaveBeenCalled();
    await user.clear(input);
    expect(screen.getByText('Type')).toBeInTheDocument();
  });
});
