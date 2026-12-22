// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CarrierPicker, CheckList, StrengthPicker, WeighRow, weighDigits } from '@/components/batches/MixParts';
import { dict } from '@/lib/i18n/dict';
import { kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import { DEFAULT_CONCENTRATIONS } from '@/lib/prefs';

const k = kText(false);
const f = makeFormat('en');

test('two decimals unless a line needs three', () => {
  expect(weighDigits([1, 0.25])).toBe(2);
  expect(weighDigits([1, 0.005])).toBe(3);
});

describe('StrengthPicker below a strength that is already in the glass', () => {
  function Pick({ start, onPct, below = 20 as number | null }: { start: number | null; onPct: (n: number) => void; below?: number | null }) {
    const [pct, setPct] = useState<number | null>(start);
    return <StrengthPicker kind="oil" pct={pct} onPct={(n) => { setPct(n); onPct(n); }} presets={DEFAULT_CONCENTRATIONS} below={below} k={k} f={f} />;
  }
  test('nothing chosen yet; only weaker strengths; the own field explains the limit', async () => {
    const onPct = vi.fn();
    render(<Pick start={null} onPct={onPct} />);
    expect(screen.getByRole('button', { name: '15%' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: '20%' })).toBeNull();
    expect(screen.queryByLabelText('Own percentage')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Other…' }));
    const own = screen.getByLabelText('Own percentage');
    expect(own).toHaveValue('');
    await userEvent.type(own, '30');
    expect(screen.getByText('It already has alcohol in it: choose less than 20%.')).toBeInTheDocument();
    expect(onPct).toHaveBeenLastCalledWith(3);
    await userEvent.clear(own);
    await userEvent.type(own, '0');
    expect(screen.getByText('It already has alcohol in it: choose less than 20%.')).toBeInTheDocument();
    await userEvent.clear(own);
    await userEvent.type(own, 'x');
    expect(screen.getByText('It already has alcohol in it: choose less than 20%.')).toBeInTheDocument();
    await userEvent.clear(own);
    await userEvent.type(own, '12');
    expect(onPct).toHaveBeenLastCalledWith(12);
  });
  test('typing straight into the field of an odd strength', async () => {
    const onPct = vi.fn();
    render(<Pick start={12} onPct={onPct} below={null} />);
    await userEvent.type(screen.getByLabelText('Own percentage'), '.5');
    expect(onPct).toHaveBeenLastCalledWith(12.5);
  });
});

test('a row can carry a note', () => {
  render(<dl><WeighRow label="Bergamot" value="1 g" note="extra" strong /></dl>);
  expect(screen.getByText('extra')).toBeInTheDocument();
});

test('the check list: worst first, by name or place when there is no material', () => {
  render(
    <CheckList
      checks={[
        { code: 'stock_untracked', level: 'info', n: 2 },
        { code: 'zero_lines', level: 'warn', n: 1 },
        { code: 'ifra_over', level: 'block', name: 'Clove', limit: 0.5, share: 1 },
      ] as never}
      category="4"
      onConfirmSpec={() => {}}
      L={dict.en as never}
      f={f}
    />,
  );
  const rows = screen.getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent(/Clove/);
  expect(rows).toHaveLength(3);
});

test('several carriers and none chosen yet', () => {
  render(<CarrierPicker kind="home" solvents={[{ id: 'a', name: 'DPG', pricePerG: null, stock: null }, { id: 'b', name: 'IPM', pricePerG: null, stock: null }]} value={null} onChange={() => {}} k={k} />);
  expect(screen.getByLabelText('Mixed with')).toBeInTheDocument();
});
