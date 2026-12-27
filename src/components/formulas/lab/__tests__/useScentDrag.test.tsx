// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { useScentDrag } from '@/components/formulas/lab/useScentDrag';

const onDrop = vi.fn();
const onClick = vi.fn();
function Board({ enabled, scrollPage, bare }: { enabled?: boolean; scrollPage?: boolean; bare?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useScentDrag(root, onDrop, enabled === undefined && scrollPage === undefined ? undefined : { enabled, scrollPage });
  if (bare) return null;
  return (
    <div ref={root}>
      <button data-drag="a" data-photo="/a.webp" onClick={onClick}>A</button>
      <button data-drag="b">B</button>
      <span>plain</span>
      <div data-zone="top" data-testid="top" />
      <div data-zone="heart" data-testid="heart" />
    </div>
  );
}
const ghost = () => document.querySelector<HTMLElement>('.scent-ghost');
const boxes = () => {
  screen.getByTestId('top').getBoundingClientRect = () => new DOMRect(0, 200, 100, 100);
  screen.getByTestId('heart').getBoundingClientRect = () => new DOMRect(110, 200, 100, 100);
};
const down = (name = 'A', over: object = {}) => fireEvent.pointerDown(screen.getByText(name), { button: 0, clientX: 10, clientY: 100, pointerType: 'mouse', ...over });
const move = (clientX: number, clientY: number) => fireEvent.pointerMove(window, { clientX, clientY });

beforeEach(() => {
  vi.useFakeTimers();
  window.scrollBy = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe('useScentDrag', () => {
  test('a mouse drags a photo to the nearest layer; the click afterwards is swallowed once', () => {
    render(<Board />);
    boxes();
    down();
    move(12, 101);
    expect(ghost()).toBeNull();
    move(50, 180);
    expect(ghost()!.style.backgroundImage).toContain('/a.webp');
    expect(document.documentElement).toHaveAttribute('data-scent-drag');
    expect(screen.getByTestId('top')).toHaveAttribute('data-over');
    /* Tussen twee lagen telt de dichtste. */
    move(107, 250);
    expect(screen.getByTestId('heart')).toHaveAttribute('data-over');
    expect(screen.getByTestId('top')).not.toHaveAttribute('data-over');
    move(108, 250);
    fireEvent.pointerUp(window);
    expect(onDrop).toHaveBeenCalledWith('a', 'heart');
    expect(ghost()).toBeNull();
    fireEvent.click(screen.getByText('A'));
    expect(onClick).not.toHaveBeenCalled();
    act(() => vi.runAllTimers());
    fireEvent.click(screen.getByText('A'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('outside a layer, with another button, elsewhere, or a second finger nothing drops', () => {
    render(<Board />);
    boxes();
    down('A', { button: 2 });
    fireEvent.pointerDown(screen.getByText('plain'), { button: 0 });
    move(50, 250);
    expect(ghost()).toBeNull();
    fireEvent.pointerUp(window);
    down('B');
    down('A');
    move(400, 600);
    expect(ghost()!.style.backgroundImage).toBe('');
    fireEvent.pointerUp(window);
    expect(onDrop).not.toHaveBeenCalled();
  });

  test('the page scrolls along near the edges, unless told not to', () => {
    const view = render(<Board />);
    down();
    move(10, 20);
    move(10, window.innerHeight - 5);
    move(10, 300);
    expect(vi.mocked(window.scrollBy).mock.calls).toEqual([[0, -12], [0, 12]]);
    view.unmount();
    expect(ghost()).toBeNull();
    render(<Board enabled scrollPage={false} />);
    down();
    move(10, 20);
    expect(window.scrollBy).toHaveBeenCalledTimes(2);
  });

  test('a finger holds first; moving straight away is scrolling', () => {
    render(<Board />);
    boxes();
    down('A', { pointerType: 'touch' });
    move(12, 103);
    move(10, 140);
    act(() => vi.advanceTimersByTime(500));
    expect(ghost()).toBeNull();
    down('A', { pointerType: 'touch' });
    expect(fireEvent.touchMove(window)).toBe(true);
    act(() => vi.advanceTimersByTime(230));
    expect(ghost()).not.toBeNull();
    expect(fireEvent.touchMove(window)).toBe(false);
    expect(fireEvent.contextMenu(screen.getByText('A'))).toBe(false);
    move(50, 250);
    fireEvent.pointerUp(window);
    expect(onDrop).toHaveBeenCalledWith('a', 'top');
    expect(fireEvent.contextMenu(screen.getByText('A'))).toBe(true);
  });

  test('Escape and a cancelled pointer put the photo back; the browser does not drag the image itself', () => {
    render(<Board />);
    boxes();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerCancel(window);
    down();
    move(50, 250);
    fireEvent.keyDown(window, { key: 'a' });
    expect(ghost()).not.toBeNull();
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(false);
    expect(ghost()).toBeNull();
    fireEvent.pointerUp(window);
    down();
    move(50, 250);
    fireEvent.pointerCancel(window);
    expect(onDrop).not.toHaveBeenCalled();
    expect(fireEvent.dragStart(screen.getByText('A'))).toBe(false);
    expect(fireEvent.dragStart(screen.getByText('plain'))).toBe(true);
  });

  test('off, or without a board, it does nothing', () => {
    const view = render(<Board enabled={false} />);
    down();
    move(50, 250);
    expect(ghost()).toBeNull();
    view.unmount();
    render(<Board bare />);
  });
});
