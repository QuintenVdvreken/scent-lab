// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LabStart from '@/components/formulas/lab/LabStart';
import LumenStart, { startPrompt, type LumenStartProps } from '@/components/formulas/lab/LumenStart';
import { kText } from '@/lib/i18n/wp/k';
import { l } from './fixtures';

const lumen = (over: Partial<LumenStartProps> = {}): LumenStartProps => ({ nl: false, text: 'Fig by the sea', onText: vi.fn(), hasStock: true, busy: false, error: null, onStart: vi.fn(), onStop: vi.fn(), ...over });
const go = () => screen.getByRole('button', { name: 'Make a first version' });

describe('LumenStart', () => {
  test('the prompt names the oil, the stock wish, an extra line and a text that fits the route', () => {
    const k = kText(false);
    expect(startPrompt(k, { text: '  ', grams: 2, onlyMine: false })).toBe('Make a first version of this formula. The lines together weigh 2 g of oil, without alcohol or other solvent.');
    expect(startPrompt(k, { text: '', grams: 2, onlyMine: false, extra: 'Keep these.' })).toMatch(/Keep these\.$/);
    for (const nl of [true, false]) expect(startPrompt(kText(nl), { text: 'a'.repeat(3000), grams: 2.5, onlyMine: true, extra: l.lAmountsPrompt }).length).toBeLessThanOrEqual(1000);
  });

  test('sends the chosen amount; an own amount must be above 0', async () => {
    const user = userEvent.setup();
    const props = lumen();
    render(<LumenStart {...props} />);
    await user.type(screen.getByRole('textbox'), '!');
    expect(props.onText).toHaveBeenCalledWith('Fig by the sea!');
    await user.click(screen.getByRole('button', { name: '10 g' }));
    await user.click(screen.getByRole('checkbox', { name: 'Only materials I have' }));
    await user.click(go());
    expect(props.onStart).toHaveBeenLastCalledWith(expect.not.stringContaining('in stock'), 10);
    await user.click(screen.getByRole('button', { name: 'Other' }));
    const own = screen.getByRole('textbox', { name: 'Grams of oil' });
    await user.click(go());
    expect(own).toHaveAccessibleDescription('Enter grams above 0.');
    expect(own).toHaveFocus();
    await user.type(own, '0');
    expect(own).not.toHaveAttribute('aria-invalid');
    await user.click(go());
    expect(props.onStart).toHaveBeenCalledTimes(1);
    await user.clear(own);
    await user.type(own, '3,5');
    await user.click(go());
    expect(props.onStart).toHaveBeenLastCalledWith(expect.stringContaining('3.5 g'), 3.5);
  });

  test('busy can be stopped; a failure says why and offers another try', async () => {
    const props = lumen({ busy: true, hasStock: false });
    const view = render(<LumenStart {...props} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stop' }));
    expect(props.onStop).toHaveBeenCalled();
    view.rerender(<LumenStart {...props} busy={false} error="Too busy" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Too busy');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

describe('LabStart', () => {
  test('photos and one main button; with undo and Lumen when there is something to do', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const onUndo = vi.fn();
    const { container, rerender } = render(<LabStart photos={['rose', 'lemon']} onChoose={onChoose} lumen={lumen()} onUndo={onUndo} nl={false} />);
    expect(container.querySelectorAll('img')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: l.lChoose }));
    await user.click(screen.getByRole('button', { name: l.lUndo }));
    expect([onChoose.mock.calls.length, onUndo.mock.calls.length]).toEqual([1, 1]);
    expect(go()).toBeInTheDocument();
    rerender(<LabStart photos={[]} onChoose={onChoose} lumen={null} nl />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Kies geuren']);
  });
});
