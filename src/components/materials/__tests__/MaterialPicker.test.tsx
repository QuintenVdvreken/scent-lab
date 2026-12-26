// @vitest-environment jsdom
import { describe, expect, test, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import MaterialPicker, { type PickerOption } from '@/components/materials/MaterialPicker';

const options: PickerOption[] = [
  { id: 'b', name: 'Bergamot', dilutionPct: 100, position: 'top', family: 'Citrus', odor: 'fresh, bitter', stockLabel: '12 g' },
  { id: 'a', name: 'Ambroxan', dilutionPct: 10, position: 'base', odor: 'amber', cas: '6790-58-5' },
  { id: 'r', name: 'Rose absolute', dilutionPct: 100, position: 'heart', family: 'Floral' },
  { id: 'e', name: 'Ethanol', dilutionPct: 100, isSolvent: true },
  { id: 'c', name: 'Cétone V', dilutionPct: 100, position: null },
  { id: 'l', name: 'Lemon', dilutionPct: 100, position: 'top', stockLabel: 'out' },
  { id: 'x', name: 'Xylo amber', dilutionPct: 100 },
];
const labels = { all: 'All', top: 'Top', heart: 'Heart', base: 'Base', solvent: 'Solvent', added: 'In formula' };

function Harness(props: Partial<React.ComponentProps<typeof MaterialPicker>> & { start?: string }) {
  const [value, setValue] = useState(props.start ?? '');
  return (
    <>
      <MaterialPicker
        value={value}
        options={options}
        placeholder="Pick a material"
        empty="Nothing found"
        tierLabels={labels}
        {...props}
        onChange={(id) => {
          setValue(id);
          props.onChange?.(id);
        }}
      />
      <button type="button">outside</button>
    </>
  );
}

const names = () => within(screen.getByRole('listbox')).queryAllByRole('option').map((li) => li.querySelector('span.truncate')!.firstChild!.textContent);
const rect = (r: Partial<DOMRect>) => () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {}, ...r }) as DOMRect;

afterEach(() => {
  document.querySelectorAll('[data-lumen-dock]').forEach((el) => el.remove());
  vi.unstubAllGlobals();
});

describe('MaterialPicker', () => {
  test('opens on focus, sorts by tier, filters by tier and search, chooses by click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} inFormulaIds={new Set(['a', 'b'])} start="b" />);
    const box = screen.getByRole('combobox');
    expect(box).toHaveValue('Bergamot');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    await user.click(box);
    expect(box).toHaveValue('');
    expect(names()).toEqual(['Bergamot', 'Lemon', 'Rose absolute', 'Ambroxan', 'Cétone V', 'Xylo amber', 'Ethanol']);
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByText('In formula')).toHaveLength(1);
    expect(within(list).getByText('10%')).toBeInTheDocument();
    expect(within(list).getByText('Solvent')).toBeInTheDocument();
    expect(within(list).getByText('Citrus · 12 g')).toBeInTheDocument();
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    expect(within(list).getByText('Floral').parentElement).toHaveTextContent(/^Floral$/);
    expect(within(list).getByText(/amber$/, { selector: 'p' })).toHaveTextContent(/^amber$/);
    expect(within(list).getByText(/fresh, bitter/)).toHaveTextContent('Citrus · 12 g · fresh, bitter');

    await user.click(screen.getByRole('button', { name: 'Top' }));
    expect(screen.getByRole('button', { name: 'Top' })).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual(['Bergamot', 'Lemon']);
    await user.click(screen.getByRole('button', { name: 'Base' }));
    expect(names()).toEqual(['Ambroxan']);
    await user.click(screen.getByRole('button', { name: 'All' }));

    await user.type(box, 'amber');
    expect(names()).toEqual(['Xylo amber', 'Ambroxan']);
    await user.clear(box);
    await user.type(box, 'cetone');
    expect(names()).toEqual(['Cétone V']);
    await user.clear(box);
    await user.type(box, '6790');
    expect(names()).toEqual(['Ambroxan']);
    await user.clear(box);
    await user.type(box, 'floral');
    expect(names()).toEqual(['Rose absolute']);
    await user.clear(box);
    await user.type(box, 'zzz');
    expect(screen.getByText('Nothing found')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'e');
    expect(names()).toEqual(['Ethanol', 'Bergamot', 'Rose absolute', 'Cétone V', 'Lemon', 'Xylo amber', 'Ambroxan']);
    await user.click(screen.getByText('Lemon'));
    expect(onChange).toHaveBeenCalledWith('l');
    expect(box).toHaveValue('Lemon');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  test('keyboard: arrows clamp, hover moves the active row, Enter chooses, Escape cancels', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onChange = vi.fn();
    render(<Harness onCancel={onCancel} onChange={onChange} />);
    const box = screen.getByRole('combobox');
    await user.keyboard('{ArrowDown}');
    box.focus();
    await user.type(box, 'o');
    await user.keyboard('{ArrowUp}{ArrowDown}{ArrowDown}');
    const rows = screen.getAllByRole('option').map((li) => li.querySelector('button')!);
    expect(rows[2].className).toContain('bg-fill/80');
    for (let i = 0; i < 10; i++) await user.keyboard('{ArrowDown}');
    expect(rows[rows.length - 1].className).toContain('bg-fill/80');
    fireEvent.mouseEnter(rows[0]);
    expect(rows[0].className).toContain('bg-fill/80');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{ArrowDown}{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.type(box, 'x');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  test('clicking outside closes and cancels; clicks inside do not; works without onCancel or labels', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const { unmount } = render(<Harness onCancel={onCancel} />);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('combobox'));
    fireEvent.mouseDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onCancel).toHaveBeenCalledTimes(1);
    unmount();

    render(<Harness tierLabels={undefined} autoFocus />);
    expect(screen.getByRole('combobox')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Alle' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hart' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Basis' })).toBeInTheDocument();
    expect(screen.getByText('Oplosmiddel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{Escape}');
  });

  test('default "added" label, no tier bar without positions, shows only 30', async () => {
    const user = userEvent.setup();
    const many: PickerOption[] = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, name: `Mat ${String(i).padStart(2, '0')}`, dilutionPct: 100 }));
    render(<Harness options={many} tierLabels={{ all: 'All', top: 'Top', heart: 'Heart', base: 'Base' }} inFormulaIds={new Set(['m0'])} />);
    await user.click(screen.getByRole('combobox'));
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(30);
    expect(screen.getByText('In formule')).toBeInTheDocument();
    await user.type(screen.getByRole('combobox'), 'mat');
    expect(screen.getAllByRole('option')).toHaveLength(30);
  });

  test('places the menu below, above near the bottom, and clear of the floating Lumen bar', async () => {
    let observed: (() => void) | null = null;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          observed = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const user = userEvent.setup();
    render(<Harness />);
    const field = screen.getByRole('combobox').parentElement!;
    const menu = () => screen.getByRole('listbox').parentElement!;

    field.getBoundingClientRect = rect({ top: 100, bottom: 130, left: 900, width: 200 });
    await user.click(screen.getByRole('combobox'));
    expect(menu().style.top).toBe('136px');
    expect(menu().style.bottom).toBe('');
    expect(menu().style.width).toBe('310px');
    expect(menu().style.left).toBe(`${window.innerWidth - 310 - 8}px`);

    field.getBoundingClientRect = rect({ top: 412, bottom: 416, left: 4, width: 500 });
    act(() => window.dispatchEvent(new Event('resize')));
    expect(menu().style.bottom).toBe(`${window.innerHeight - 412 + 6}px`);
    expect(menu().style.transformOrigin).toBe('center bottom');
    expect(menu().style.left).toBe('8px');
    expect(menu().style.width).toBe('420px');

    field.getBoundingClientRect = rect({ top: 362, bottom: 366 });
    act(() => window.dispatchEvent(new Event('scroll')));
    expect(menu().style.top).toBe('372px');

    field.getBoundingClientRect = rect({ top: 100, bottom: 416 });
    act(() => window.dispatchEvent(new Event('scroll')));
    expect(menu().style.top).toBe('422px');

    field.getBoundingClientRect = rect({ top: 700, bottom: 730 });
    act(() => window.dispatchEvent(new Event('resize')));
    expect(menu().style.bottom).not.toBe('');

    await user.click(screen.getByRole('button', { name: 'outside' }));
    const dock = document.createElement('div');
    dock.dataset.lumenDock = 'float';
    dock.getBoundingClientRect = rect({ top: window.innerHeight - 60 });
    document.body.append(dock);
    field.getBoundingClientRect = rect({ top: 100, bottom: 130 });
    await user.click(screen.getByRole('combobox'));
    expect(menu().style.top).toBe('136px');
    field.getBoundingClientRect = rect({ top: 300, bottom: 410 });
    act(() => observed!());
    expect(menu().style.bottom).toBe(`${window.innerHeight - 300 + 6}px`);
  });
});
