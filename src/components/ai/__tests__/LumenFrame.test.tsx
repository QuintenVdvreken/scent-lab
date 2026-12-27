// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import LumenFrame from '@/components/ai/LumenFrame';
import { LumenEmblem } from '@/components/ai/LumenEmblem';

function Harness({ start = true, nl = false, onClear, hiddenTab }: { start?: boolean; nl?: boolean; onClear?: () => void; hiddenTab?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <div hidden={hiddenTab}>
      <LumenFrame open={open} onOpenChange={setOpen} busy={false} nl={nl} onClear={onClear} sub="6 materials" tools={<i>tools</i>} besideLauncher={<i>mic</i>}>
        <input aria-label="inside" />
      </LumenFrame>
      <input aria-label="outside" />
    </div>
  );
}
const handle = () => screen.getByRole('separator', { name: 'Panel height' });
const height = () => Number(handle().getAttribute('aria-valuenow'));
const panel = () => screen.getByRole('region', { name: 'Lumen' });
const phone = (on: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: on, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  localStorage.clear();
  window.innerHeight = 900;
  phone(false);
  Element.prototype.setPointerCapture = vi.fn();
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
});

test('emblem sizes and activity', () => {
  const { container, rerender } = render(<LumenEmblem />);
  expect(container.firstChild).toHaveClass('size-8');
  expect(container.querySelector('path')).not.toHaveClass('animate-pulse');
  rerender(<LumenEmblem active size="sm" />);
  expect(container.firstChild).toHaveClass('size-7', 'ring-2');
  expect(container.querySelector('path')).toHaveClass('animate-pulse');
});

describe('opening and closing', () => {
  test('launcher, close, Escape inside only, focus back', async () => {
    const user = userEvent.setup();
    render(<Harness start={false} />);
    expect(screen.getByText('mic')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ask Lumen' }));
    expect(screen.getByText('6 materials')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();
    await user.click(screen.getByLabelText('outside'));
    await user.keyboard('{Escape}');
    expect(panel()).toBeInTheDocument();
    await user.click(screen.getByLabelText('inside'));
    await user.keyboard('x{Escape}');
    expect(screen.getByRole('button', { name: 'Ask Lumen' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Ask Lumen' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region')).toBeNull();
  });

  test('Ctrl+J toggles, but not under a dialog or on a hidden tab', () => {
    const view = render(<Harness start={false} />);
    const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);
    for (const no of [{ key: 'k', ctrlKey: true }, { key: 'j' }, { key: 'j', ctrlKey: true, shiftKey: true }, { key: 'j', ctrlKey: true, altKey: true }]) press(no);
    expect(screen.queryByRole('region')).toBeNull();
    const dialog = document.body.appendChild(Object.assign(document.createElement('div'), { role: 'dialog' }));
    dialog.setAttribute('role', 'dialog');
    press({ key: 'j', metaKey: true });
    expect(screen.queryByRole('region')).toBeNull();
    dialog.remove();
    press({ key: 'J', metaKey: true });
    expect(panel()).toBeInTheDocument();
    press({ key: 'j', ctrlKey: true });
    expect(screen.queryByRole('region')).toBeNull();
    view.rerender(<Harness start={false} hiddenTab />);
    press({ key: 'j', ctrlKey: true });
    expect(screen.queryByRole('region', { hidden: true })).toBeNull();
  });

  test('new chat, in Dutch', async () => {
    const onClear = vi.fn();
    render(<Harness nl onClear={onClear} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nieuw gesprek' }));
    expect(onClear).toHaveBeenCalled();
  });
});

describe('height', () => {
  test('keys, full height button, double click; survives a reload and a smaller window', async () => {
    const view = render(<Harness />);
    expect(height()).toBe(560);
    fireEvent.keyDown(handle(), { key: 'ArrowUp' });
    expect(height()).toBe(600);
    fireEvent.keyDown(handle(), { key: 'ArrowDown' });
    fireEvent.keyDown(handle(), { key: 'ArrowDown' });
    expect(height()).toBe(520);
    fireEvent.keyDown(handle(), { key: 'a' });
    fireEvent.keyDown(handle(), { key: 'Home' });
    expect(height()).toBe(320);
    fireEvent.keyDown(handle(), { key: 'End' });
    expect(height()).toBe(860);
    await userEvent.click(screen.getByRole('button', { name: 'Smaller' }));
    expect(height()).toBe(560);
    fireEvent.doubleClick(handle());
    expect(localStorage.getItem('scent:lumen-h')).toBe('860');
    view.unmount();
    render(<Harness />);
    expect(height()).toBe(860);
    window.innerHeight = 500;
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(height()).toBe(460);
    expect(panel()).toHaveStyle({ height: '460px' });
  });

  test('dragging follows the pointer and saves on release; a tap changes nothing', () => {
    render(<Harness />);
    fireEvent.pointerMove(handle(), { clientY: 10 });
    expect(height()).toBe(560);
    fireEvent.pointerDown(handle(), { clientY: 400 });
    fireEvent.pointerMove(handle(), { clientY: 350 });
    expect(height()).toBe(610);
    expect(localStorage.getItem('scent:lumen-h')).toBeNull();
    fireEvent.lostPointerCapture(handle(), { clientY: 300 });
    expect(localStorage.getItem('scent:lumen-h')).toBe('660');
    fireEvent.pointerDown(handle(), { clientY: 400 });
    fireEvent.lostPointerCapture(handle(), { clientY: 401 });
    fireEvent.lostPointerCapture(handle(), { clientY: 1 });
    expect(height()).toBe(660);
  });

  test('works without storage', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private'); });
    render(<Harness />);
    fireEvent.keyDown(handle(), { key: 'End' });
    expect(height()).toBe(860);
    get.mockRestore();
    set.mockRestore();
  });
});

describe('phone', () => {
  test('two stops', () => {
    phone(true);
    render(<Harness />);
    expect(height()).toBe(540);
    fireEvent.keyDown(handle(), { key: 'ArrowUp' });
    expect(height()).toBe(828);
    fireEvent.keyDown(handle(), { key: 'ArrowDown' });
    expect(height()).toBe(540);
    fireEvent.pointerDown(handle(), { clientY: 400 });
    fireEvent.pointerMove(handle(), { clientY: 300 });
    expect(height()).toBe(640);
    fireEvent.lostPointerCapture(handle(), { clientY: 200 });
    expect(height()).toBe(828);
    expect(localStorage.getItem('scent:lumen-h-phone')).toBe('0.92');
    fireEvent.doubleClick(handle());
    expect(height()).toBe(540);
  });

  test('moves above the keyboard', () => {
    phone(true);
    const vv = Object.assign(new EventTarget(), { height: 900, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    const view = render(<Harness />);
    expect(panel()).toHaveStyle({ height: '540px' });
    vv.height = 500;
    act(() => void vv.dispatchEvent(new Event('resize')));
    expect(panel()).toHaveStyle({ height: '492px', bottom: '400px' });
    view.unmount();
  });
});

test('on a phone the button steps aside while you scroll down, and comes back on the way up', () => {
  phone(true);
  render(<Harness start={false} />);
  const box = () => screen.getByRole('button', { name: 'Ask Lumen' }).parentElement!;
  const scroll = (y: number) => {
    window.scrollY = y;
    fireEvent.scroll(window);
  };
  scroll(40);
  expect(box()).not.toHaveClass('opacity-0');
  scroll(200);
  expect(box()).toHaveClass('opacity-0');
  scroll(196);
  expect(box()).toHaveClass('opacity-0');
  scroll(120);
  expect(box()).not.toHaveClass('opacity-0');
  window.scrollY = 0;
});

test('a page with its own button gets no floating one; the focus goes back to that button', async () => {
  const user = userEvent.setup();
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" data-ask-lumen="" onClick={() => setOpen(true)}>
          ask
        </button>
        <LumenFrame open={open} onOpenChange={setOpen} busy={false} nl={false} launcher={false} besideLauncher={<i>mic</i>}>
          <input aria-label="inside" />
        </LumenFrame>
      </>
    );
  }
  render(<Page />);
  expect(screen.queryByText('mic')).toBeNull();
  expect(screen.getAllByRole('button')).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'ask' }));
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'ask' })).toHaveFocus();
});
