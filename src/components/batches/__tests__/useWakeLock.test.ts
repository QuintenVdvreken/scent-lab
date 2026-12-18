// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { useWakeLock } from '@/components/batches/weigh/useWakeLock';

const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).wakeLock;
});

/* Ported from the BenchMode wake-lock cases: the hook moved verbatim into weigh/useWakeLock.ts. */
describe('useWakeLock', () => {
  test('keeps the screen awake while open, asks again on return, releases on close', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const { rerender } = renderHook(({ on }) => useWakeLock(on), { initialProps: { on: true } });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    expect(request).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    rerender({ on: false });
    expect(release).toHaveBeenCalled();
  });

  test('a lock that arrives after closing is released; refusals and failed releases are fine', async () => {
    let grant: (v: { release: () => Promise<void> }) => void = () => {};
    const late = vi.fn(async () => Promise.reject(new Error('gone')));
    const request = vi
      .fn()
      .mockReturnValueOnce(new Promise((r) => (grant = r)))
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce({ release: late });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const first = renderHook(() => useWakeLock(true));
    first.unmount();
    await act(async () => grant({ release: late }));
    expect(late).toHaveBeenCalledTimes(1);
    const second = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    second.unmount();
    const third = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    await wait(0);
    third.unmount();
    expect(late).toHaveBeenCalledTimes(2);
  });

  test('without support or while closed: nothing', () => {
    const { unmount } = renderHook(() => useWakeLock(true));
    unmount();
    const request = vi.fn();
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    renderHook(() => useWakeLock(false));
    expect(request).not.toHaveBeenCalled();
  });
});
