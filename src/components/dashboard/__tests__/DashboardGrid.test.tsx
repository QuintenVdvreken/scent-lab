// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';

const prefs = vi.hoisted(() => ({ saveDashboard: vi.fn(async (_s: unknown) => ({ ok: true })) }));
vi.mock('@/app/actions/prefs', () => prefs);

import DashboardGrid, { type DashboardBlockView } from '@/components/dashboard/DashboardGrid';
import { DEFAULT_DASHBOARD } from '@/lib/dashboard';

const blocks: DashboardBlockView[] = [
  { key: 'kpis', label: 'Numbers', node: <p>KPI body</p> },
  { key: 'today', label: 'Today', node: <p>Today body</p> },
  { key: 'maturation', label: 'Maturing', node: null },
  { key: 'evals', label: 'Evals', node: <p>Evals body</p> },
  { key: 'continue', label: 'Continue', node: <p>Continue body</p> },
  { key: 'stock', label: 'Stock', node: <p>Stock body</p> },
];
const initial = DEFAULT_DASHBOARD.map((s) => (s.key === 'evals' ? { ...s, hidden: true } : { ...s }));

describe('DashboardGrid', () => {
  test('view mode shows filled, visible blocks; customize enters edit mode', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo');
    render(<DashboardGrid blocks={blocks} initial={initial} nl={false} />);
    expect(screen.getByText('KPI body')).toBeInTheDocument();
    expect(screen.queryByText('Evals body')).toBeNull();
    expect(screen.getByText('KPI body').parentElement!.className).toContain('lg:col-span-full');
    fireEvent.click(screen.getByRole('button', { name: 'Customize dashboard' }));
    expect(scrollTo).toHaveBeenCalled();
    expect(screen.getByText(/Hide, move or switch/)).toBeInTheDocument();
    expect(screen.getByText('Nothing to show right now; appears once there is.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(/Hide, move or switch/)).toBeNull();
  });

  test('edit: move, switch column, hide/show, reset, debounced save', async () => {
    vi.useFakeTimers();
    render(<DashboardGrid blocks={blocks} initial={initial} nl={false} startEditing />);
    expect(screen.getByRole('button', { name: 'Move Today up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Evals down' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move Today down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Today up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Stock to the other column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show Evals' }));
    expect(screen.getByText('Evals body')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Numbers' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(prefs.saveDashboard).toHaveBeenCalledTimes(1);
    prefs.saveDashboard.mockResolvedValueOnce({ ok: false });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(prefs.saveDashboard).toHaveBeenLastCalledWith(DEFAULT_DASHBOARD);
    vi.useRealTimers();
  });

  test('Dutch labels; a single filled column drops the two-column grid', () => {
    const only: DashboardBlockView[] = [{ key: 'today', label: 'Vandaag', node: <p>V</p> }, { key: 'stock', label: 'Voorraad', node: null }];
    const { container, unmount } = render(<DashboardGrid blocks={only} initial={DEFAULT_DASHBOARD} nl startEditing />);
    expect(screen.getByRole('button', { name: 'Vandaag omhoog' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vandaag omlaag' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vandaag naar de andere kolom' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vandaag verbergen' })).toBeInTheDocument();
    expect(screen.getByText('Nu niets te tonen; verschijnt zodra er iets is.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voorraad verbergen' }));
    expect(screen.getByRole('button', { name: 'Voorraad tonen' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Standaard herstellen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Klaar' }));
    expect(container.innerHTML).not.toContain('lg:grid-cols-');
    expect(screen.getByRole('button', { name: 'Dashboard aanpassen' })).toBeInTheDocument();
    unmount();
  });
});
