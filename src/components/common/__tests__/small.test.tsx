// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, renderHook, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const toast = vi.hoisted(() => ({ pushToast: vi.fn() }));
vi.mock('@/components/ui/ToastProvider', async (orig) => ({ ...(await orig<object>()), pushToast: toast.pushToast }));
const formulas = vi.hoisted(() => ({ loadStarterAllergens: vi.fn(async () => ({ n: 26 })) }));
vi.mock('@/app/actions/formulas', () => formulas);
vi.mock('@/components/materials/CsvImport', () => ({ default: ({ kind, help }: { kind: string; help: string }) => <p>csv {kind} {help}</p> }));

import AllergenPanel from '@/components/common/AllergenPanel';
import { useToast } from '@/components/common/useToast';

beforeEach(() => nav.reset());

describe('useToast', () => {
  test('tone only, action with tone, action without tone', () => {
    const { result } = renderHook(() => useToast());
    expect(result.current.node).toBeNull();
    const action = { label: 'Undo', run: () => {} };
    result.current.flash('a', 'bad');
    result.current.flash('b', action, 'warn');
    result.current.flash('c', action);
    expect(toast.pushToast.mock.calls.map((c) => c[0])).toEqual([
      { message: 'a', tone: 'bad' },
      { message: 'b', action, tone: 'warn' },
      { message: 'c', action, tone: 'ok' },
    ]);
  });
});

describe('AllergenPanel', () => {
  const L = { allergenLibTitle: 'Allergens', allergenCount: '{n} allergens', libNotLoaded: 'Not loaded', allergenStarter: 'Load starter', allergenDone: '{n} loaded', allergenStarterHelp: 'help' };
  test('loads the starter list and refreshes', async () => {
    const user = userEvent.setup();
    render(<AllergenPanel L={L} count={3} />);
    expect(screen.getByText('3 allergens')).toBeInTheDocument();
    expect(screen.getByText('csv allergens help')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load starter' }));
    await waitFor(() => expect(nav.router.refresh).toHaveBeenCalled());
    expect(toast.pushToast).toHaveBeenCalledWith({ message: '26 loaded', tone: 'ok' });
  });
  test('empty library', () => {
    render(<AllergenPanel L={L} count={0} />);
    expect(screen.getByText('Not loaded')).toBeInTheDocument();
  });
});
