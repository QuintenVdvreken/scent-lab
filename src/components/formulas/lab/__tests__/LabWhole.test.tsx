// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LabWhole, { SafetyIcon, ShareStrip, safetyOf, safetyText, type WholeProps } from '@/components/formulas/lab/LabWhole';
import { F, L, l } from './fixtures';

vi.mock('@/components/formulas/EvaporationTimeline', () => ({ default: () => <div data-testid="timeline" /> }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const result = (name: string, status: string, over: object = {}) => ({ id: `k-${name}`, name, status, actualPct: 0.5, limitPct: 0.4, ...over });
const none = { rows: [], groups: [], unchecked: 0, worst: 'ok' };
const analysis = (over: object = {}, ifra: object[] = []) => ({ ifra: { results: ifra }, allergens: { declared: [], missing: [] }, influence: [], projection: null, longevityHours: null, ...over }) as Any;

const ui = (over: Partial<WholeProps> = {}) => {
  const props: WholeProps = {
    shares: { top: 20, heart: 40, base: 40 }, total: 5, safety: { state: 'ok', count: 0 }, analysis: analysis(), cumulative: none as Any, category: '4', pct: 18,
    strengths: [{ pct: 10, label: 'EDT 10%' }, { pct: 18, label: 'EDP 18%' }], safeMax: 40, shortage: [], untracked: [], evaporation: { hasData: false, points: [], milestones: [] } as Any, families: [], locked: false,
    onCategory: vi.fn(), onStrength: vi.fn(), onLowerAll: vi.fn(), onFocusRow: vi.fn(), hrefOf: (key) => `/m/${key}`, l, L, F, nl: false, ...over,
  };
  return { ...render(<LabWhole {...props} />), props };
};
const open = async (name: RegExp | string) => {
  const button = screen.getByRole('button', { name });
  await userEvent.setup().click(button);
  return within(document.getElementById(button.getAttribute('aria-controls')!)!);
};

describe('safetyOf', () => {
  test('nothing weighed, the worst state first, and unknown is never fine', () => {
    expect(safetyOf(false, [{ name: 'a', status: 'over' }], none as Any)).toEqual({ state: 'none', count: 0 });
    expect(safetyOf(true, [{ name: 'a', status: 'over' }, { name: 'b', status: 'unknown' }], none as Any)).toEqual({ state: 'over', count: 1 });
    expect(safetyOf(true, [{ name: 'a', status: 'ok' }, { name: 'b', status: 'unknown' }, { name: 'c', status: 'warn' }], none as Any)).toEqual({ state: 'unknown', count: 1 });
    expect(safetyOf(true, [{ name: 'a', status: 'ok' }], none as Any)).toEqual({ state: 'ok', count: 0 });
  });

  test('a constituent from one scent is the same warning; from two scents it counts', () => {
    const results = [{ name: 'Rose', status: 'over' as const }];
    const rows = [
      { cas: '1', status: 'over', from: [{ name: 'Rose' }] },
      { cas: '2', status: 'over', from: [{ name: 'Rose' }, { name: 'Fig' }] },
      { cas: '3', status: 'over', from: [{ name: 'Fig' }] },
    ];
    const groups = [{ status: 'over', cas: ['1'] }, { status: 'over', cas: ['9'] }, { status: 'ok', cas: ['8'] }];
    expect(safetyOf(true, results, { rows, groups } as Any)).toEqual({ state: 'over', count: 4 });
  });

  test('says it in words, one or more, never "safe"', () => {
    const texts = (['none', 'over', 'unknown', 'warn', 'ok'] as const).flatMap((state) => [1, 2].map((count) => safetyText({ state, count }, l)));
    expect(texts).toEqual([l.lSafeNone, l.lSafeNone, l.lSafeOver1, '2 over the IFRA limit', l.lSafeUnknown1, '2 without a known limit', l.lSafeWarn1, '2 close to the IFRA limit', l.lSafeOk, l.lSafeOk]);
    expect(texts.join(' ')).not.toMatch(/\bsafe\b/i);
    const { container } = render(<><SafetyIcon state="none" /><SafetyIcon state="ok" /><SafetyIcon state="over" /></>);
    expect(container.querySelectorAll('svg')).toHaveLength(3);
  });
});

describe('LabWhole', () => {
  test('the pyramid on real shares, with a word on each layer', () => {
    const view = ui({ shares: { top: 2, heart: 78, base: 20 } });
    expect(screen.getByRole('img', { name: 'Pyramid: top 2%, heart 78%, base 20%' })).toBeInTheDocument();
    expect(screen.getAllByText(/^low, usually/).length).toBeGreaterThan(0);
    expect(screen.getByText(/^high, usually/)).toBeInTheDocument();
    expect(screen.getByText(l.lGuide)).toBeInTheDocument();
    view.unmount();
    ui();
    expect(screen.getAllByText(l.lRight)).toHaveLength(3);
    expect(screen.queryByText(l.lGuide)).toBeNull();
  });

  test('without amounts every check says what it waits for', async () => {
    ui({ shares: null, total: 0, safety: { state: 'none', count: 0 }, safeMax: null });
    expect(screen.getByRole('img', { name: l.lPyramidNone })).toBeInTheDocument();
    expect(screen.getAllByText(/^usually/)).toHaveLength(3);
    expect((await open(/No amounts yet/)).queryByText(L.allergenTitle)).toBeNull();
    for (const name of [/Nothing to weigh/, /How long it lasts/, /What it smells of/]) expect((await open(name)).getByText(l.lAmountFirst)).toBeInTheDocument();
  });

  test('IFRA: category, strength, what is over, unknown limits, combined substances and allergens', async () => {
    const user = userEvent.setup();
    const { props } = ui({
      safety: { state: 'over', count: 2 },
      safeMax: 7,
      analysis: analysis({ allergens: { declared: [{ inci: 'LIMONENE', pct: 0.5 }], missing: ['Fig'] } }, [result('Rose', 'over'), result('Fig', 'warn'), result('Moss', 'unknown', { limitPct: null }), result('Iso', 'ok')]),
      cumulative: {
        rows: [{ cas: '1', label: 'Citral', pct: 0.2, limitPct: 0.1, status: 'over', from: [{ name: 'Rose' }, { name: 'Fig' }] }, { cas: '2', label: 'Linalool', pct: 0.1, limitPct: 1, status: 'ok', from: [{ name: 'Fig' }] }],
        groups: [{ label: 'Ionones', pct: 0.1, limitPct: 0.11, status: 'warn', cas: ['3'] }],
        unchecked: 2,
        worst: 'over',
      } as Any,
    });
    const part = await open(/2 over the IFRA limit/);
    await user.selectOptions(part.getByRole('combobox', { name: L.ifraCategory }), '5A');
    expect(props.onCategory).toHaveBeenCalledWith('5A');
    await user.selectOptions(part.getByRole('combobox', { name: l.lStrength }), '10');
    expect(props.onStrength).toHaveBeenCalledWith(10);
    expect(part.getByText('Your formula may go up to 7% strength.')).toBeInTheDocument();
    await user.click(part.getByRole('button', { name: /^Rose/ }));
    expect(props.onFocusRow).toHaveBeenCalledWith('k-Rose');
    await user.click(part.getByRole('button', { name: l.lLowerAll }));
    expect(props.onLowerAll).toHaveBeenCalled();
    expect(part.getByRole('link', { name: 'Moss' })).toHaveAttribute('href', '/m/k-Moss');
    expect(part.getByText(L.cumTitle).closest('details')).toHaveAttribute('open');
    expect(part.getByText('Rose, Fig')).toBeInTheDocument();
    expect(part.getByText(L.cumGroup)).toBeInTheDocument();
    expect(part.getByText(L.cumUnchecked.replace('{n}', '2'))).toBeInTheDocument();
    expect(part.getByText('LIMONENE 0.5%')).toBeInTheDocument();
    expect(part.getByText(L.allergenMissing.replace('{names}', 'Fig'))).toBeInTheDocument();
  });

  test('IFRA: any strength, never within the limits, silent about "any" while a limit is unknown, and locked', async () => {
    let view = ui();
    let part = await open(/Within IFRA limits/);
    expect(part.getByText(l.lSafeAny)).toBeInTheDocument();
    expect(part.getByText(L.allergenNone)).toBeInTheDocument();
    expect(part.queryByText(L.cumTitle)).toBeNull();
    view.unmount();
    view = ui({ analysis: analysis({}, [result('Moss', 'unknown')]), cumulative: { ...none, rows: [{ cas: '1', label: 'Citral', pct: 0.1, limitPct: 1, status: 'ok', from: [] }] } as Any });
    part = await open(/Within IFRA limits/);
    expect(part.queryByText(l.lSafeAny)).toBeNull();
    expect(part.getByText(L.cumTitle).closest('details')).not.toHaveAttribute('open');
    view.unmount();
    ui({ safeMax: 0, locked: true, safety: { state: 'over', count: 1 }, analysis: analysis({}, [result('Rose', 'over')]) });
    part = await open(/1 over the IFRA limit/);
    expect(part.getByText('Even at 0.5% strength this formula is over the limit.')).toBeInTheDocument();
    expect(part.queryByRole('button', { name: l.lLowerAll })).toBeNull();
    expect(part.getByRole('combobox', { name: l.lStrength })).toBeDisabled();
  });

  test('stock: short, not tracked, and enough', async () => {
    const short = { key: 'r1', name: 'Rose', need: 2, left: 0.5 };
    let view = ui({ shortage: [short], untracked: ['Fig'] });
    const part = await open(/1 not enough in stock/);
    await userEvent.setup().click(part.getByRole('button', { name: /Rose.*2 g needed, 0.5 g left/ }));
    expect(view.props.onFocusRow).toHaveBeenCalledWith('r1');
    expect(part.getByText('Not tracked: Fig.')).toBeInTheDocument();
    view.unmount();
    view = ui({ shortage: [short, { ...short, key: 'r2' }] });
    expect(screen.getByText('2 not enough in stock')).toBeInTheDocument();
    view.unmount();
    view = ui({ untracked: ['Fig'] });
    expect(screen.getByRole('button', { name: /Stock not tracked.*for 1 of these scents/ })).toBeInTheDocument();
    view.unmount();
    ui();
    expect((await open(/Everything is in stock/)).getByText(l.lStockFine)).toBeInTheDocument();
  });

  test('how long, how far, families and influence', async () => {
    const families = ['Woody', 'Citrus'].map((label, i) => ({ key: label, label, share: 0.5 - i * 0.1 }));
    let view = ui({ evaporation: { hasData: true, points: [], milestones: [] } as Any, families, analysis: analysis({ longevityHours: 12.4, projection: 2.5, influence: [{ key: 'a', name: 'Rose', share: 0.7 }] }) });
    let part = await open(/Lasts about 12 hours/);
    expect(part.getByTestId('timeline')).toBeInTheDocument();
    expect(part.getByText('2.5 out of 5')).toBeInTheDocument();
    part = await open(/Mostly woody and citrus/);
    expect(part.getByText('70%')).toBeInTheDocument();
    view.unmount();
    view = ui({ families: families.slice(0, 1) });
    expect(screen.getByText('Mostly woody')).toBeInTheDocument();
    part = await open(/How long it lasts/);
    expect(part.getByText(l.lLastsHelp)).toBeInTheDocument();
  });

  test('the strip for a phone', () => {
    const { container, rerender } = render(<ShareStrip shares={{ top: 20, heart: 30, base: 50 }} L={L} />);
    expect(container).toHaveTextContent('Top 20%Heart 30%Base 50%');
    rerender(<ShareStrip shares={null} L={L} />);
    expect(container).toHaveTextContent('Top –Heart –Base –');
  });
});
