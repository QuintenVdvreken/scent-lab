// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BatchTabs, { type BatchTab } from '@/components/batches/BatchTabs';

const TABS: BatchTab[] = [
  { key: 'weigh', label: 'Weighing', content: <p>weigh panel</p> },
  { key: 'smell', label: 'Smelling', count: 3, content: <input aria-label="note" /> },
  { key: 'notes', label: 'Notes', count: 0, content: <p>notes panel</p> },
];

afterEach(() => window.history.replaceState(null, '', '/'));

describe('BatchTabs', () => {
  test('opens on the stage tab, switches, keeps panels mounted and writes ?tab=', async () => {
    const user = userEvent.setup();
    render(<BatchTabs tabs={TABS} initial="weigh" label="Parts" />);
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

  test('a ?tab= link wins; an unknown one or an unknown initial falls back', () => {
    window.history.replaceState(null, '', '/?tab=notes');
    const { unmount } = render(<BatchTabs tabs={TABS} initial="weigh" label="Parts" />);
    expect(screen.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-selected', 'true');
    unmount();
    window.history.replaceState(null, '', '/?tab=nope');
    render(<BatchTabs tabs={TABS} initial="gone" label="Parts" />);
    expect(screen.getByRole('tab', { name: 'Weighing' })).toHaveAttribute('aria-selected', 'true');
  });

  test('a new stage opens its own tab; a tab that disappears falls back', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BatchTabs tabs={TABS} initial="weigh" label="Parts" />);
    await user.click(screen.getByRole('tab', { name: 'Notes' }));
    rerender(<BatchTabs tabs={TABS} initial="smell" label="Parts" />);
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Weighing' }));
    rerender(<BatchTabs tabs={TABS.slice(1)} initial="smell" label="Parts" />);
    expect(screen.getByRole('tab', { name: /^Smelling/ })).toHaveAttribute('aria-selected', 'true');
  });

  test('a single part needs no tabs', () => {
    render(<BatchTabs tabs={TABS.slice(0, 1)} initial="weigh" label="Parts" />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('weigh panel')).toBeInTheDocument();
  });
});
