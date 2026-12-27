// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LabBench } from '@/components/formulas/lab/LabBench';
import { barWidth, type RowView } from '@/components/formulas/lab/LabRow';
import { F, L, l, rowActions, scent, view } from './fixtures';

type Props = React.ComponentProps<typeof LabBench>;
const ui = (rows: RowView[], over: Partial<Props> = {}) => {
  const act = rowActions();
  const props: Props = { rows, missing: [], scale: 4, openKey: null, lit: new Set(), locked: false, act, onMove: vi.fn(), onRemoveMissing: vi.fn(), onAdd: vi.fn(), l, L, F, decimals: 3, ...over };
  const out = render(<LabBench {...props} />);
  return { ...out, props, act };
};
const row = (name = 'Bergamot') => screen.getByRole('textbox', { name: `${L.colGrams}: ${name}` }).closest('li')!;

beforeEach(() => {
  /* jsdom kent geen pointer capture. */
  Element.prototype.setPointerCapture = vi.fn();
});

describe('LabBench: groups', () => {
  test('each layer with its scents and wishes, plus scents without a layer and solvents', async () => {
    const user = userEvent.setup();
    const { props } = ui([view(), view({ key: 'r2', name: 'Mystery', tier: null, ownTier: null }), view({ key: 'r3', name: 'DPG', solvent: true, tier: null, ownTier: null })], {
      missing: [scent({ key: 'w:1', name: 'Cherry', tier: 'heart', owned: false, photo: 'cherry', href: '/new/cherry' }), scent({ key: 'w:2', name: 'Qqq', tier: 'heart', owned: false, photo: null, href: '/new/q' })],
      lit: new Set(['r1']),
    });
    const heart = screen.getByRole('region', { name: L.noteHeart });
    expect(within(heart).getAllByRole('link', { name: l.lAddOwn })[0]).toHaveAttribute('href', '/new/cherry');
    await user.click(within(heart).getByRole('button', { name: `${l.lRemove}: Cherry` }));
    expect(props.onRemoveMissing).toHaveBeenCalledWith('w:1');
    await user.click(within(heart).getByRole('button', { name: 'Add to Heart' }));
    expect(props.onAdd).toHaveBeenLastCalledWith('heart');
    /* Een lege laag nodigt uit. */
    await user.click(within(screen.getByRole('region', { name: L.noteBase })).getByRole('button'));
    expect(props.onAdd).toHaveBeenLastCalledWith('base');
    expect(row('DPG').querySelector('[data-drag]')).toBeNull();
    expect(row()).toHaveClass('bg-tint/60');
    const none = screen.getByRole('region', { name: l.lNoLayer });
    await user.click(within(none).getByRole('button', { name: L.noteBase }));
    expect(props.act.onLayer).toHaveBeenCalledWith('r2', 'base');
    expect(screen.getByRole('region', { name: l.lSolvent })).toHaveTextContent('DPG');
  });

  test('a locked version only shows: no empty layers, sliders or buttons to change', () => {
    ui([view({ tier: null }), view({ key: 'r2', name: 'Rose', tier: 'heart' })], { locked: true, openKey: 'r2', missing: [scent({ key: 'w:1', name: 'Cherry', tier: 'heart', owned: false, href: '/x' })] });
    expect(screen.queryByRole('region', { name: L.noteTop })).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('link', { name: l.lAddOwn })).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['More about Rose', 'More about Bergamot']);
    expect(document.querySelector('[data-drag]')).toBeNull();
    expect(screen.getByText(l.lStock)).toBeInTheDocument();
  });
});

describe('LabRow: the amount', () => {
  test('a bar is twice as long for twice the amount and never disappears above zero', () => {
    expect(barWidth(0, 4)).toBe('0px');
    expect(barWidth(2, 4)).toContain('* 0.5');
    expect(barWidth(9, 4)).toContain('* 1)');
  });

  test('dragging the grip changes the amount in one step; shift is finer', () => {
    const { act } = ui([view()], { decimals: 2 });
    const grip = screen.getByRole('slider', { name: 'Amount of Bergamot' });
    expect(grip).toHaveAttribute('aria-valuetext', '2 grams');
    Object.defineProperty(grip.parentElement!, 'clientWidth', { value: 414 });
    fireEvent.pointerMove(grip, { clientX: 50 });
    fireEvent.pointerDown(grip, { button: 2, clientX: 0 });
    fireEvent.pointerMove(grip, { clientX: 50 });
    fireEvent.pointerUp(grip);
    expect(act.onStart).not.toHaveBeenCalled();
    expect(act.onSlideEnd).not.toHaveBeenCalled();
    fireEvent.pointerDown(grip, { button: 0, clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 100 });
    fireEvent.pointerMove(grip, { clientX: 100, shiftKey: true });
    fireEvent.pointerMove(grip, { clientX: 4000 });
    fireEvent.pointerMove(grip, { clientX: -4000 });
    fireEvent.pointerCancel(grip);
    expect(act.onStart).toHaveBeenCalledTimes(1);
    expect(act.onStart).toHaveBeenCalledWith('r1', true);
    expect(act.onSlide.mock.calls.map(([, g]) => g)).toEqual([3, 2.1, 4, 0]);
    expect(act.onSlideEnd).toHaveBeenCalledTimes(1);
  });

  test('the grip listens to the keyboard', () => {
    const { act } = ui([view()]);
    const grip = screen.getByRole('slider');
    for (const [key, shiftKey] of [['ArrowRight', false], ['ArrowUp', true], ['PageUp', false], ['ArrowLeft', false], ['ArrowDown', false], ['PageDown', false], ['Home', false], ['a', false]] as const) fireEvent.keyDown(grip, { key, shiftKey });
    expect(act.onSlide.mock.calls.map(([, g]) => g)).toEqual([2.05, 2.5, 2.5, 1.95, 1.95, 1.5, 0]);
    fireEvent.blur(grip);
    expect(act.onSlideEnd).toHaveBeenCalled();
  });

  test('in a tiny formula the keyboard takes tiny steps', () => {
    const { act } = ui([view({ grams: 0.1 })], { scale: 0.2, decimals: 3 });
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight', shiftKey: true });
    expect(act.onSlide.mock.calls.map(([, g]) => g)).toEqual([0.105, 0.15]);
  });

  test('no photo in a row, and a dilution shows its strength once', () => {
    ui([view({ name: 'Javanol 10% in Ethanol (parfumalcohol)', dilution: 10 })]);
    const face = document.querySelector('[data-row] [data-drag]')!;
    expect(document.querySelector('[data-row] img')).toBeNull();
    expect(face).toHaveTextContent(/^Javanol10%/);
    expect(face).toHaveAttribute('data-label', 'Javanol 10%');
    expect(face).toHaveAttribute('title', 'Javanol 10% in Ethanol (parfumalcohol)');
  });

  test('typing, arrows and Enter to the next scent', async () => {
    const user = userEvent.setup();
    const { act } = ui([view(), view({ key: 'r2', name: 'Lemon', grams: 0, text: '' })]);
    const [one, two] = screen.getAllByRole('textbox');
    await user.type(one, '5');
    expect(act.onType).toHaveBeenCalledWith('r1', '25');
    fireEvent.keyDown(one, { key: 'ArrowUp' });
    fireEvent.keyDown(one, { key: 'ArrowDown', shiftKey: true });
    fireEvent.keyDown(two, { key: 'ArrowDown' });
    expect(act.onSlide.mock.calls).toEqual([['r1', 2.01], ['r1', 1.9], ['r2', 0]]);
    await user.keyboard('{Enter}');
    expect(two).toHaveFocus();
    expect(act.onBlur).toHaveBeenCalledWith('r1');
    await user.keyboard('{Enter}');
    expect(document.body).toHaveFocus();
  });
});

describe('LabRow: warnings and details', () => {
  test('over, near and banned by IFRA, a typing error, short stock, left out, flags', async () => {
    const user = userEvent.setup();
    const over = { status: 'over' as const, now: 1, limit: 0.4 };
    const { act } = ui([
      view({ ifra: over, maxGrams: 1.5, flag: 'strong' }),
      view({ key: 'r2', name: 'Near', ifra: { status: 'warn', now: 0.35, limit: 0.4 }, maxGrams: 9, flag: 'weak', dilution: 10 }),
      view({ key: 'r3', name: 'Banned', ifra: { status: 'over', now: 1, limit: 0 }, maxGrams: null }),
      view({ key: 'r4', name: 'Typo', error: 'Not a number' }),
      view({ key: 'r5', name: 'Short', stock: 1 }),
      view({ key: 'r6', name: 'Off', off: true, stock: 1, ifra: over }),
      view({ key: 'r7', name: 'Odd', ifra: { status: 'over', now: 2, limit: 1 }, maxGrams: null }),
    ]);
    expect(row()).toHaveTextContent('Over the IFRA limit: at most 1.5 g here, 0.4% of the perfume.');
    expect(row()).toHaveTextContent(l.lTooStrong);
    await user.click(within(row()).getByRole('button', { name: l.lLower }));
    expect(act.onLower).toHaveBeenCalledWith('r1');
    expect(row('Near')).toHaveTextContent(/0\.35% of at most 0\.4%/);
    expect(row('Near')).toHaveTextContent(l.lTooWeak);
    expect(row('Near')).toHaveTextContent('10%');
    expect(row('Banned')).toHaveTextContent(l.lBanned);
    expect(within(row('Banned')).queryByRole('button', { name: l.lLower })).toBeNull();
    expect(screen.getByRole('textbox', { name: /Typo/ })).toHaveAccessibleDescription('Not a number');
    expect(row('Short')).toHaveTextContent('only 1 g in stock');
    expect(row('Off')).toHaveTextContent(l.lOff);
    expect(row('Off')).not.toHaveTextContent(l.lLower);
    expect(row('Odd')).toHaveTextContent('at most 0 g here');
  });

  test('details of a scent: facts, share, nudges, layer, notes and the rest', async () => {
    const user = userEvent.setup();
    const { act } = ui([view({ tier: 'heart', dilution: 10, pure: 0.2, ifra: { status: 'ok', now: 0.1, limit: 0.4 }, maxGrams: 3, strength: 2, typical: [0.5, 5], pctError: 'Too much', stock: 1 })], { openKey: 'r1' });
    expect(row()).toHaveTextContent('0.4% of the perfume, so 3 g here');
    expect(row()).toHaveTextContent('10%, so 0.2 g pure');
    expect(row()).toHaveTextContent('0.5–5%');
    expect(row()).toHaveTextContent(/Usually a top note/);
    expect(screen.getByRole('img', { name: '2/4' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Too much');
    const share = screen.getByRole('textbox', { name: `${L.labPct}: Bergamot` });
    await user.type(share, '1');
    expect(act.onPct).toHaveBeenCalledWith('r1', '401');
    fireEvent.keyDown(share, { key: 'Enter' });
    fireEvent.blur(share);
    expect(act.onPctDone).toHaveBeenCalledTimes(2);
    for (const name of [l.lLess, l.lMoreAmount, l.lDrop, '+0.1 g', '+0.5 g']) await user.click(screen.getByRole('button', { name }));
    expect(act.onNudge.mock.calls.map(([, change]) => change)).toEqual([{ factor: 0.9 }, { factor: 1.1 }, { delta: 0.04 }, { delta: 0.1 }, { delta: 0.5 }]);
    await user.click(within(screen.getByRole('group', { name: l.lLayer })).getByRole('button', { name: L.noteBase }));
    expect(act.onLayer).toHaveBeenCalledWith('r1', 'base');
    await user.click(screen.getByRole('button', { name: l.lFlagStrong }));
    await user.click(screen.getByRole('button', { name: l.lFlagWeak }));
    expect(act.onFlag.mock.calls).toEqual([['r1', 'strong'], ['r1', 'weak']]);
    await user.click(screen.getByRole('button', { name: l.lSwapFor }));
    await user.click(screen.getByRole('button', { name: l.lLeaveOut }));
    await user.click(screen.getByRole('button', { name: l.lDilute }));
    await user.click(screen.getByRole('button', { name: l.lRemove }));
    for (const done of [act.onSwap, act.onOff, act.onDilute, act.onRemove]) expect(done).toHaveBeenCalledWith('r1');
    expect(screen.getByRole('link', { name: l.lOpenMat })).toHaveAttribute('href', '/m/berg');
    await user.click(screen.getByRole('button', { name: 'More about Bergamot' }));
    fireEvent.click(row().querySelector('button[aria-hidden]')!);
    expect(act.onOpen).toHaveBeenCalledTimes(2);
  });

  test('details without much known, a set flag, left out, and a solvent', async () => {
    const user = userEvent.setup();
    const open = (over: Partial<RowView>) => ui([view(over)], { openKey: 'r1' });
    let r = open({ off: true, flag: 'strong', stock: null, odor: null, canDilute: false, ifra: { status: 'unknown', now: 0, limit: null } });
    expect(row()).toHaveTextContent(l.lNotKept);
    expect(screen.getByRole('link', { name: l.lLimitUnknown })).toHaveAttribute('href', '/m/berg#limit');
    expect(screen.getByRole('button', { name: l.lPutIn })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: l.lDilute })).toBeNull();
    await user.click(screen.getByRole('button', { name: l.lFlagStrong }));
    expect(r.act.onFlag).toHaveBeenLastCalledWith('r1', null);
    r.unmount();
    r = open({ flag: 'weak', stock: 0, ifra: { status: 'ok', now: 0, limit: null }, grams: 0, text: '' });
    expect(row()).toHaveTextContent(l.lNoneLeft);
    expect(row()).toHaveTextContent(l.lLimitNone);
    expect(screen.getByRole('button', { name: l.lLess })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: l.lFlagWeak }));
    expect(r.act.onFlag).toHaveBeenLastCalledWith('r1', null);
    r.unmount();
    r = open({ solvent: true, tier: null });
    expect(screen.queryByText(l.lWhenSmell)).toBeNull();
    /* Dicht en weer open: dan komt het rustig in beeld. */
    r.rerender(<LabBench {...r.props} openKey={null} />);
    expect(screen.queryByText(l.lStock)).toBeNull();
    r.rerender(<LabBench {...r.props} openKey="r1" />);
    expect(screen.getByText(l.lStock)).toBeInTheDocument();
  });
});
