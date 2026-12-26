// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LabStart, { startPrompt } from '@/components/formulas/lab/LabStart';
import { kText } from '@/lib/i18n/wp/k';

type Props = React.ComponentProps<typeof LabStart>;
const ui = (over: Partial<Props> = {}) => {
  const props: Props = {
    nl: false,
    aiEnabled: true,
    text: 'Fig by the sea',
    onText: vi.fn(),
    hasStock: true,
    busy: false,
    error: null,
    onStart: vi.fn(),
    onStop: vi.fn(),
    chips: [{ id: 'rose', name: 'Rose' }],
    scents: [],
    onPickAll: vi.fn(),
    options: [{ id: 'rose', name: 'Rose', dilutionPct: 100 }],
    tierLabels: { top: 'Top', heart: 'Heart', base: 'Base', all: 'All' },
    onPick: vi.fn(),
    onOpenOrgan: vi.fn(),
    ...over,
  };
  return { ...render(<LabStart {...props} />), props };
};

describe('LabStart', () => {
  test('the prompt names the oil, the stock wish and a text that fits the route', () => {
    const k = kText(false);
    expect(startPrompt(k, { text: '  ', grams: 2, onlyMine: false })).toBe('Make a first version of this formula. The lines together weigh 2 g of oil, without alcohol or other solvent.');
    for (const nl of [true, false]) expect(startPrompt(kText(nl), { text: 'a'.repeat(3000), grams: 2.5, onlyMine: true }).length).toBeLessThanOrEqual(1000);
  });

  test('sends the chosen amount; an own amount must be above 0', async () => {
    const user = userEvent.setup();
    const { props } = ui();
    await user.click(screen.getByRole('button', { name: '10 g' }));
    await user.click(screen.getByRole('checkbox', { name: 'Only materials I have' }));
    await user.click(screen.getByRole('button', { name: 'Make a first version' }));
    expect(props.onStart).toHaveBeenLastCalledWith(expect.not.stringContaining('in stock'), 10);

    await user.click(screen.getByRole('button', { name: 'Other' }));
    const own = screen.getByRole('textbox', { name: 'Grams of oil' });
    await user.click(screen.getByRole('button', { name: 'Make a first version' }));
    expect(own).toHaveAccessibleDescription('Enter grams above 0.');
    expect(own).toHaveFocus();
    await user.type(own, '0');
    expect(own).not.toHaveAttribute('aria-invalid');
    await user.click(screen.getByRole('button', { name: 'Make a first version' }));
    expect(props.onStart).toHaveBeenCalledTimes(1);
    await user.clear(own);
    await user.type(own, '3,5');
    await user.click(screen.getByRole('button', { name: 'Make a first version' }));
    expect(props.onStart).toHaveBeenLastCalledWith(expect.stringContaining('3.5 g'), 3.5);
  });

  test('a chip adds its material; without stock there is no stock wish', async () => {
    const user = userEvent.setup();
    const { props } = ui({ hasStock: false });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rose' }));
    expect(props.onPick).toHaveBeenCalledWith('rose');
  });

  test('chosen scents show what the photo is and what is in the bottle; one, all, or add what is missing', async () => {
    const user = userEvent.setup();
    const { props } = ui({
      scents: [
        { key: '1', name: 'Citronellol', photo: 'rose', tier: 'heart', id: 'cit', href: '/x' },
        { key: '2', name: 'Cherry', photo: 'cherry', tier: 'heart', href: '/add/cherry' },
        { key: '3', name: 'Mystery', photo: null, tier: 'base', href: '/add/mystery' },
      ],
    });
    const card = within(screen.getByRole('region', { name: 'Your chosen scents' }));
    expect(screen.queryByText('From your materials')).toBeNull();
    await user.click(card.getByRole('button', { name: /rose.*Citronellol.*Heart/ }));
    expect(props.onPick).toHaveBeenCalledWith('cit');
    await user.click(card.getByRole('button', { name: 'Put all on the scale' }));
    expect(props.onPickAll).toHaveBeenCalledTimes(1);
    expect(card.getByRole('link', { name: /^cherry ?Heart · not yours yet/ })).toHaveAttribute('href', '/add/cherry');
    expect(card.getByRole('link', { name: /^Mystery/ })).toHaveTextContent('Base');
  });

  test('none of the chosen scents are yours: no button for all, and your own materials to start with', () => {
    ui({ scents: [{ key: '2', name: 'Cherry', photo: 'cherry', tier: 'heart', href: '/add/cherry' }] });
    expect(screen.queryByRole('button', { name: 'Put all on the scale' })).toBeNull();
    expect(screen.getByText(/don’t have these scents/)).toBeInTheDocument();
    expect(screen.getByText('From your materials')).toBeInTheDocument();
  });

  test('without materials there is one way on', () => {
    ui({ options: [], chips: [] });
    expect(screen.getByRole('link', { name: 'Add materials' })).toHaveAttribute('href', '/app/materials');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
