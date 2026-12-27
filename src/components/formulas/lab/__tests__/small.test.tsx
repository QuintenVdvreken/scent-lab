// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import CompactTestTube, { niceCapacity } from '@/components/formulas/lab/CompactTestTube';

const fmt = (v: number, d = 2) => v.toFixed(d);

describe('CompactTestTube', () => {
  test('niceCapacity rounds up to tube sizes', () => {
    expect([5, 10, 25, 30, 45, 80, 101, 151].map(niceCapacity)).toEqual([10, 10, 30, 30, 50, 100, 150, 200]);
  });

  test('stacks layers bottom-up with a surface and fill label', () => {
    const layers = [
      { key: 't', name: 'Top', color: 'yellow', grams: 2 },
      { key: 'b', name: 'Base', color: 'brown', grams: 3 },
      { key: 'z', name: 'Empty', color: 'grey', grams: 0 },
    ];
    const { container } = render(<CompactTestTube layers={layers} capacity={10} totalGrams={5} label="Tube" fmt={fmt} decimals={1} />);
    expect(screen.getByRole('img', { name: 'Tube' })).toBeInTheDocument();
    const rects = [...container.querySelectorAll('rect[fill="yellow"], rect[fill="brown"], rect[fill="grey"]')];
    expect(rects.map((r) => r.getAttribute('fill'))).toEqual(['grey', 'brown', 'yellow']);
    expect(rects[0].getAttribute('height')).toBe('0');
    expect(screen.getByText('Base: 3.0 g')).toBeInTheDocument();
    expect(container.querySelectorAll('ellipse')).toHaveLength(2);
    expect(screen.getByText('50% · 10g')).toBeInTheDocument();
    expect([...container.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['5g', '10g']);
  });

  test('overfull and fractional capacity, empty tube', () => {
    const view = render(<CompactTestTube layers={[{ key: 'a', name: 'A', color: 'red', grams: 12.5 }]} capacity={10} totalGrams={12.5} label="T" fmt={fmt} decimals={2} />);
    expect(screen.getByText('100% · 12.5g')).toBeInTheDocument();
    view.unmount();
    const { container } = render(<CompactTestTube layers={[]} capacity={0} totalGrams={0} label="T" fmt={fmt} decimals={2} />);
    expect(screen.getByText('0% · 1g')).toBeInTheDocument();
    expect(container.querySelectorAll('ellipse')).toHaveLength(1);
  });
});
