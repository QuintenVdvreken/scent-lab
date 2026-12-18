// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { nav } from '@/test/nav';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const acts = vi.hoisted(() => ({ saveBatchNotes: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
vi.mock('@/app/actions/batches', () => acts);

import BatchNotesCard from '@/components/batches/BatchNotesCard';
import { resetNotesStores } from '@/components/batches/notesStore';
import BatchComposition from '@/components/batches/BatchComposition';
import LabelArt from '@/components/batches/label/LabelArt';
import type { LabelDesign } from '@/lib/batches/labelDesign';

const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

beforeEach(() => {
  nav.reset();
  resetNotesStores();
  acts.saveBatchNotes.mockClear();
});

describe('BatchNotesCard', () => {
  const L = { bNotes: 'Notes', hNotesCount: '{n} / {max}' };

  test('saves 0.6 s after typing; blur saves at once', async () => {
    const user = userEvent.setup();
    render(<BatchNotesCard batchId="b1" initialNotes="" locked={false} L={L} />);
    const box = screen.getByRole('textbox', { name: 'Notes' });
    await user.type(box, 'hi');
    expect(acts.saveBatchNotes).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Saving…');
    await wait(700);
    expect(acts.saveBatchNotes).toHaveBeenCalledWith('b1', 'hi');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    // leaving without changes does nothing
    await user.tab();
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(1);
    await user.type(box, '!');
    await user.tab();
    await waitFor(() => expect(acts.saveBatchNotes).toHaveBeenLastCalledWith('b1', 'hi!'));
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(2);
  });

  test('typing while a save runs saves again afterwards; a second flush waits', async () => {
    const user = userEvent.setup();
    let release: (v: { ok: boolean }) => void = () => {};
    acts.saveBatchNotes.mockReturnValueOnce(new Promise((r) => (release = r)));
    render(<BatchNotesCard batchId="b1" initialNotes="a" locked={false} locale="nl" L={L} />);
    const box = screen.getByRole('textbox', { name: 'Notes' });
    await user.type(box, 'b');
    await wait(700);
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(1);
    await user.type(box, 'c');
    await user.tab(); // flush while saving: waits for the running save
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(1);
    await act(async () => release({ ok: true }));
    await waitFor(() => expect(acts.saveBatchNotes).toHaveBeenLastCalledWith('b1', 'abc'));
    expect(await screen.findByText('Bewaard')).toBeInTheDocument();
  });

  test('a failed save offers a retry; leaving the field also retries', async () => {
    const user = userEvent.setup();
    acts.saveBatchNotes.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: false });
    render(<BatchNotesCard batchId="b1" initialNotes="" locked={false} L={L} />);
    const box = screen.getByRole('textbox', { name: 'Notes' });
    await user.type(box, 'x');
    await user.tab();
    const retry = await screen.findByRole('button', { name: 'Retry' });
    await user.click(box);
    await user.tab();
    await waitFor(() => expect(acts.saveBatchNotes).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument());
    expect(retry).not.toBeInTheDocument();
    expect(acts.saveBatchNotes).toHaveBeenCalledTimes(3);
  });

  test('locked: read-only, changes and blur save nothing; a pending save survives unmount', async () => {
    const { unmount } = render(<BatchNotesCard batchId="b1" initialNotes="fixed" locked L={L} />);
    const box = screen.getByRole('textbox', { name: 'Notes' });
    expect(box).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.blur(box);
    await wait(700);
    expect(acts.saveBatchNotes).not.toHaveBeenCalled();
    unmount();
    const user = userEvent.setup();
    const second = render(<BatchNotesCard batchId="b2" initialNotes="" locked={false} L={L} />);
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'z');
    second.unmount();
    await wait(700);
    expect(acts.saveBatchNotes).toHaveBeenCalledWith('b2', 'z');
  });

  test('the counter shows from 1 800 characters and turns red at the cap; a new server value fills the field', () => {
    const { rerender } = render(<BatchNotesCard batchId="b1" initialNotes={'a'.repeat(1799)} locked={false} L={L} />);
    expect(screen.queryByText(/\/ 2000/)).not.toBeInTheDocument();
    rerender(<BatchNotesCard batchId="b1" initialNotes={'a'.repeat(1800)} locked={false} L={L} />);
    expect(screen.getByText('1800 / 2000')).toHaveClass('text-muted');
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveAttribute('aria-describedby', 'bn-count');
    rerender(<BatchNotesCard batchId="b1" initialNotes={'a'.repeat(2000)} locked={false} L={L} />);
    expect(screen.getByText('2000 / 2000')).toHaveClass('text-danger');
  });
});

describe('BatchComposition', () => {
  const L = { compTitle: 'Composition', compSub: 'What went in', ingredients: 'Ingredients', colMaterial: 'Material', bActual: 'Actual', bLot: 'Lot', bTotal: 'Total' };
  const items = [
    { id: 'a', name: 'Iso E Super', dilution: 100, isSolvent: false, planned: 2, actual: 3, lot: ' L-1 ' },
    { id: 'b', name: 'Rose', dilution: 10, isSolvent: false, planned: 1, actual: null, lot: null },
    { id: 'c', name: 'Alcohol', dilution: 100, isSolvent: true, planned: 6, actual: 6, lot: '  ' },
    { id: 'd', name: 'Skipped', dilution: 100, isSolvent: false, planned: 0, actual: null, lot: null },
  ];

  test('sorted by weight with shares, dilution and lots; strength from the aroma share', () => {
    render(<BatchComposition items={items} showLotNumbers L={L} />);
    const rows = screen.getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'MaterialActual%Lot',
      'Alcohol6.00060%—',
      'Iso E Super3.00030%L-1',
      'Rose10%1.00010%—',
      'Total10.000100%',
    ]);
    expect(screen.getByText('4 ingredients')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  test('a given strength, Dutch numbers, no lots; nothing weighed hides the strength', () => {
    const { unmount } = render(<BatchComposition items={items.slice(0, 2)} concentratePct={18} decimals={1} locale="nl" L={L} />);
    expect(screen.getByText('18%')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Lot' })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('Total4,0100%');
    unmount();
    const { unmount: u2 } = render(<BatchComposition items={[items[3]]} L={L} />);
    expect(screen.getByRole('row', { name: /Total/ })).toHaveTextContent('Total0.000100%');
    expect(screen.getAllByText(/^\d+(\.\d)?%$/)).toHaveLength(1);
    u2();
    render(<BatchComposition items={items.slice(0, 1)} concentratePct={null} L={L} />);
    expect(screen.getAllByText('100%')).toHaveLength(2);
  });
});

describe('LabelArt', () => {
  const values = { name: 'Rain', conc: 'EDP', ml: '50 ml', batch: 'B-1', code: 'F-1', date: '2026' };
  const design = (over: Partial<LabelDesign> = {}): LabelDesign => ({
    v: 1,
    w: 60,
    h: 40,
    theme: 'paper',
    frame: true,
    els: [
      { id: 't1', kind: 'text', x: 5, y: 5, text: '{name}\n\nBatch {batch}', size: 4, weight: 700, font: 'serif', tone: 'ink', align: 'start', caps: true, track: 0.1 },
      { id: 't2', kind: 'text', x: 5, y: 15, text: '{conc}', size: 2, weight: 400, font: 'mono', tone: 'muted', align: 'end', caps: false, track: 0 },
      { id: 'h', kind: 'text', x: 0, y: 0, text: 'hidden', size: 2, weight: 400, font: 'sans', tone: 'ink', align: 'start', caps: false, track: 0, hidden: true },
      { id: 'q', kind: 'qr', x: 40, y: 20, size: 14 },
      { id: 'lg', kind: 'logo', x: 2, y: 30, w: 10, h: 6 },
      { id: 'ln', kind: 'line', x: 2, y: 25, w: 30 },
    ],
    ...over,
  });

  test('renders text lines, QR, a logo placeholder, a line and the frame in real millimetres', () => {
    const { container } = render(<LabelArt design={design()} values={values} qrPath="M0 0h1v1H0z" qrSize={21} title="Label Rain" />);
    const svg = screen.getByRole('img', { name: 'Label Rain' });
    expect(svg).toHaveAttribute('width', '60mm');
    expect(container.querySelectorAll('rect[stroke]')).toHaveLength(2); // frame + logo placeholder
    const tspans = [...container.querySelectorAll('[data-el="t1"] tspan')].map((t) => t.textContent);
    expect(tspans).toEqual(['RAIN', ' ', 'BATCH B-1']);
    expect(container.querySelector('[data-el="t1"] text')).toHaveAttribute('letter-spacing', '0.4');
    expect(container.querySelector('[data-el="t2"] text')).not.toHaveAttribute('letter-spacing');
    expect(container.querySelector('[data-el="t2"] text')).toHaveAttribute('fill', '#6D675E');
    expect(container.querySelector('[data-el="h"]')).toBeNull();
    expect(container.querySelector('[data-el="q"] path')).toHaveAttribute('d', 'M0 0h1v1H0z');
    expect(container.querySelector('[data-el="ln"] rect')).toBeNull();
  });

  test('editor mode: bind props, a hit strip on lines, a logo image, overlay and no frame on dark', () => {
    const bind = vi.fn((el: { id: string }) => ({ 'data-bound': el.id }) as never);
    const { container } = render(
      <LabelArt design={design({ theme: 'dark', frame: false })} values={values} qrPath="" qrSize={21} logo="data:image/png;base64,x" bind={bind} overlay={<circle data-testid="sel" />} svgProps={{ 'data-drag': '1' } as never} />,
    );
    expect(bind).toHaveBeenCalledTimes(5);
    expect(container.querySelector('[data-el="q"]')).toHaveAttribute('data-bound', 'q');
    expect(container.querySelector('[data-el="ln"] rect')).toHaveAttribute('fill', 'transparent');
    expect(container.querySelector('image')).toHaveAttribute('href', 'data:image/png;base64,x');
    expect(within(container).getByTestId('sel')).toBeInTheDocument();
    expect(container.querySelector('svg')).toHaveAttribute('data-drag', '1');
    expect(container.querySelector('svg > rect')).toHaveAttribute('fill', '#17171A');
    expect(container.querySelectorAll('rect[stroke]')).toHaveLength(0);
  });

  test('a bind that returns nothing still renders; a tiny label keeps a minimum inset', () => {
    const { container } = render(<LabelArt design={design({ w: 4, h: 3, theme: 'kraft' })} values={values} qrPath="" qrSize={21} bind={() => undefined as never} />);
    expect(container.querySelectorAll('rect[stroke]')[0]).toHaveAttribute('x', '0.6');
  });
});
