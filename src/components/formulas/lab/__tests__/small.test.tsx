// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { dict } from '@/lib/i18n/dict';
import TelemetryBar, { IFRA_STATUS_CLS, IFRA_STATUS_ICON } from '@/components/formulas/lab/TelemetryBar';
import CompactTestTube, { niceCapacity } from '@/components/formulas/lab/CompactTestTube';
import NotesPyramid from '@/components/formulas/lab/NotesPyramid';
import type { analyse } from '@/lib/formulas/atelier';

const L = dict.en as Record<string, string>;
const N = dict.nl as Record<string, string>;
const fmt = (v: number, d = 2) => v.toFixed(d);

describe('TelemetryBar', () => {
  test('clamps the bar and defaults the colour', () => {
    const { container, rerender } = render(<TelemetryBar label="Alcohol" share={140} suffix="80%" />);
    const bar = container.querySelector('.h-full') as HTMLElement;
    expect(screen.getByText('Alcohol')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(bar.style.width).toBe('100%');
    expect(bar.style.background).toBe('var(--blue)');
    rerender(<TelemetryBar label="x" share={-5} suffix="" color="red" />);
    expect(bar.style.width).toBe('0%');
    expect(bar.style.background).toBe('red');
    expect(IFRA_STATUS_ICON.over).toBe('✕');
    expect(IFRA_STATUS_CLS.unknown).toContain('warn');
  });
});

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

describe('NotesPyramid', () => {
  type A = ReturnType<typeof analyse>;
  const analysis = (pyramid: Partial<A['pyramid']>, unplaced: string[] = []) =>
    ({ pyramid: { top: [], heart: [], base: [], ...pyramid }, unplaced }) as unknown as A;

  test('shares per layer, notes with bars, unplaced and scent profile', async () => {
    const onFocusRow = vi.fn();
    const a = analysis(
      {
        top: [{ key: 'b', name: 'Bergamot', weight: 30 }],
        base: [
          { key: 'v', name: 'Vetiver', weight: 69.5 },
          { key: 'm', name: 'Musk', weight: 0.5 },
        ],
      } as Partial<A['pyramid']>,
      ['Mystery'],
    );
    const profile = Array.from({ length: 6 }, (_, i) => ({ key: `f${i}`, label: `Fam ${i}`, share: i === 0 ? 0.01 : 0.2 }));
    const { container } = render(<NotesPyramid analysis={a} familyProfile={profile} onFocusRow={onFocusRow} nl={false} L={L} />);
    const bars = [...container.querySelectorAll('.flex.h-2 > div')];
    expect(bars.map((b) => b.getAttribute('title'))).toEqual(['Top: 30%', 'Base: 70%']);
    expect(screen.getAllByText('30%').length).toBeGreaterThan(0);
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('No notes yet')).toBeInTheDocument();
    expect(screen.getByText('<1%')).toBeInTheDocument();
    expect(screen.getByText(L.unplaced.replace('{names}', 'Mystery'))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Scent profile' })).toBeInTheDocument();
    expect(screen.getByText('pure weight')).toBeInTheDocument();
    expect(screen.queryByText('Fam 5')).toBeNull();
    expect((screen.getByText('Fam 0').parentElement!.querySelector('.bg-ink\\/55') as HTMLElement).style.width).toBe('4%');
    await userEvent.setup().click(screen.getByRole('button', { name: /Vetiver/ }));
    expect(onFocusRow).toHaveBeenCalledWith('v');
  });

  test('empty and weightless notes; Dutch labels and heart bar title', () => {
    const view = render(<NotesPyramid analysis={analysis({})} familyProfile={[]} onFocusRow={() => {}} nl L={N} />);
    expect(screen.getAllByText('–')).toHaveLength(6);
    expect(screen.getAllByText('Nog geen noten')).toHaveLength(3);
    expect(screen.queryByRole('heading')).toBeNull();
    view.unmount();
    const { container } = render(
      <NotesPyramid
        analysis={analysis({ heart: [{ key: 'r', name: 'Rose', weight: 0 }] } as Partial<A['pyramid']>)}
        familyProfile={[{ key: 'f', label: 'Floral', share: 1 }]}
        onFocusRow={() => {}}
        nl
        L={N}
      />,
    );
    expect(screen.getByText('<1%')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Geurprofiel' })).toBeInTheDocument();
    expect(screen.getByText('puur gewicht')).toBeInTheDocument();
    expect(container.querySelectorAll('.flex.h-2 > div')).toHaveLength(0);
    view.unmount();
  });

  test('heart bar title', () => {
    const { container } = render(<NotesPyramid analysis={analysis({ heart: [{ key: 'r', name: 'Rose', weight: 2 }] } as Partial<A['pyramid']>)} familyProfile={[]} onFocusRow={() => {}} nl={false} L={L} />);
    expect(container.querySelector('.flex.h-2 > div')).toHaveAttribute('title', 'Heart: 100%');
  });
});
