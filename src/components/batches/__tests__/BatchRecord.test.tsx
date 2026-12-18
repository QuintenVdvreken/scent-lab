// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BatchRecord, { type RecordTab } from '@/components/batches/BatchRecord';
import { openBatchTab, resolveTab } from '@/lib/batches/tabs';
import { SaveIndicator, type SaveState } from '@/components/ui';

const TABS: RecordTab[] = [
  { key: 'lines', label: 'Weighing', content: <p>weigh panel</p> },
  { key: 'smell', label: 'Smelling', count: 3, content: <input aria-label="note" id="note" /> },
  { key: 'notes', label: 'Notes', count: 0, content: <p>notes panel</p> },
];

afterEach(() => window.history.replaceState(null, '', '/'));

/* Verhuisd uit de oude tabbladtests (titels behouden waar het gedrag gelijk bleef). */
describe('BatchRecord', () => {
  test('opens on the stage tab, switches, keeps panels mounted and writes ?tab=', async () => {
    const user = userEvent.setup();
    render(<BatchRecord tabs={TABS} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tablist', { name: 'Parts' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveTextContent('Smelling3');
    /* Een telling van 0 toont geen getal. */
    expect(screen.getByRole('tab', { name: 'Notes' })).toBeInTheDocument();
    expect(screen.getByText('weigh panel')).toBeVisible();

    // Half ingevuld blijft staan als je wisselt: de panelen blijven gemount.
    await user.click(screen.getByRole('tab', { name: /^Smelling/ }));
    await user.type(screen.getByRole('textbox', { name: 'note' }), 'soft');
    expect(window.location.search).toBe('?tab=smell');
    await user.click(screen.getByRole('tab', { name: 'Notes' }));
    expect(screen.getByText('weigh panel')).not.toBeVisible();
    await user.click(screen.getByRole('tab', { name: /^Smelling/ }));
    expect(screen.getByRole('textbox', { name: 'note' })).toHaveValue('soft');
  });

  test('an unknown initial falls back to the first tab; old keys are aliases', () => {
    render(<BatchRecord tabs={TABS} initial="gone" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
    expect(resolveTab('weigh')).toBe('lines');
    expect(resolveTab('recipe')).toBe('lines');
    expect(resolveTab('card')).toBe('card');
    expect(resolveTab(null)).toBe('');
  });

  test('a new stage opens its own tab; a tab that disappears falls back', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BatchRecord tabs={TABS} initial="lines" label="Parts" notSaved="Not saved" />);
    await user.click(screen.getByRole('tab', { name: 'Notes' }));
    rerender(<BatchRecord tabs={TABS} initial="smell" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Weighing' }));
    rerender(<BatchRecord tabs={TABS.slice(1)} initial="smell" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveAttribute('aria-selected', 'true');
  });

  test('a single part needs no tabs', () => {
    render(<BatchRecord tabs={TABS.slice(0, 1)} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('weigh panel')).toBeInTheDocument();
  });

  test('roving tabindex with arrows, Home and End; other keys do nothing', async () => {
    const user = userEvent.setup();
    render(<BatchRecord tabs={TABS} initial="lines" label="Parts" notSaved="Not saved" />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    tabs[0].focus();
    await user.keyboard('{ArrowRight}');
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    await user.keyboard('{End}');
    expect(tabs[2]).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(tabs[0]).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(tabs[2]).toHaveFocus();
    await user.keyboard('{Home}');
    expect(tabs[0]).toHaveFocus();
    await user.keyboard('a');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });

  test('back and forward follow ?tab=; the batch-tab event opens a tab and focuses a field', async () => {
    render(<BatchRecord tabs={TABS} initial="lines" label="Parts" notSaved="Not saved" />);
    window.history.replaceState(null, '', '/?tab=notes');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true');
    window.history.replaceState(null, '', '/?tab=weigh');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
    window.history.replaceState(null, '', '/?tab=nope');
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');

    act(() => openBatchTab('smell', 'note'));
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?tab=smell');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'note' })).toHaveFocus());
    act(() => openBatchTab('recipe'));
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
    /* An unknown tab or an event without detail changes nothing. */
    act(() => openBatchTab('card'));
    act(() => void window.dispatchEvent(new CustomEvent('scentlab:batch-tab')));
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
  });

  test('a save error in a panel puts a dot with "Not saved" on its tab; it goes when the save works again', () => {
    const Panel = ({ state }: { state: SaveState }) => <SaveIndicator state={state} nl={false} />;
    const tabs = (a: SaveState, b: SaveState): RecordTab[] => [
      { key: 'lines', label: 'Weighing', content: <Panel state={a} /> },
      { key: 'notes', label: 'Notes', content: <><Panel state={b} /><Panel state="idle" /></> },
    ];
    const { rerender, unmount } = render(<BatchRecord tabs={tabs('saved', 'idle')} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: 'Notes' })).toBeInTheDocument();
    rerender(<BatchRecord tabs={tabs('saved', 'error')} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: /^Notes\s*Not saved$/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Weighing' })).toBeInTheDocument();
    rerender(<BatchRecord tabs={tabs('error', 'error')} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: /^Weighing\s*Not saved$/ })).toBeInTheDocument();
    rerender(<BatchRecord tabs={tabs('saved', 'error')} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: 'Weighing' })).toBeInTheDocument();
    rerender(<BatchRecord tabs={tabs('saved', 'saved')} initial="lines" label="Parts" notSaved="Not saved" />);
    expect(screen.getByRole('tab', { name: 'Notes' })).toBeInTheDocument();
    unmount();
  });
});
