// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { usePresence } from '@/lib/utils/presence';
import { shrinkPhoto } from '@/lib/media/shrink';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useUnsavedChanges', () => {
  test('warns only while dirty', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { rerender, unmount } = renderHook(({ dirty }) => useUnsavedChanges(dirty), { initialProps: { dirty: false } });
    expect(add.mock.calls.some((c) => c[0] === 'beforeunload')).toBe(false);
    rerender({ dirty: true });
    const handler = add.mock.calls.find((c) => c[0] === 'beforeunload')![1] as (e: Event) => void;
    const ev = new Event('beforeunload', { cancelable: true });
    handler(ev);
    expect(ev.defaultPrevented).toBe(true);
    unmount();
    expect(remove.mock.calls.some((c) => c[0] === 'beforeunload')).toBe(true);
  });
});

describe('usePresence', () => {
  const key = (s: string) => s;
  test('removed items linger as leaving, then go', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ items }) => usePresence(items, key, 100), { initialProps: { items: ['a', 'b', 'c'] } });
    expect(result.current.map((p) => p.key)).toEqual(['a', 'b', 'c']);
    rerender({ items: ['a', 'c'] });
    expect(result.current.map((p) => [p.key, p.leaving])).toEqual([['a', false], ['b', true], ['c', false]]);
    rerender({ items: ['c'] });
    expect(result.current.map((p) => p.key)).toEqual(['b', 'a', 'c']);
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current.map((p) => p.key)).toEqual(['c']);
  });
  test('an item that comes back cancels its exit; unmount clears timers', () => {
    vi.useFakeTimers();
    const { result, rerender, unmount } = renderHook(({ items }) => usePresence(items, key), { initialProps: { items: ['a', 'b'] } });
    rerender({ items: ['b'] });
    expect(result.current[0]).toMatchObject({ key: 'a', leaving: true });
    rerender({ items: ['a', 'b'] });
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.map((p) => [p.key, p.leaving])).toEqual([['a', false], ['b', false]]);
    rerender({ items: [] });
    unmount();
  });
});

describe('shrinkPhoto', () => {
  const setup = (opts: { w: number; h: number; fail?: boolean; blob?: Blob | null; ctx?: boolean }) => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }));
    class FakeImage {
      naturalWidth = opts.w;
      naturalHeight = opts.h;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => (opts.fail ? this.onerror?.() : this.onload?.()));
      }
    }
    vi.stubGlobal('Image', FakeImage);
    const drawImage = vi.fn();
    const canvas = document.createElement('canvas');
    canvas.getContext = vi.fn(() => (opts.ctx === false ? null : { drawImage })) as any;
    canvas.toBlob = (cb: BlobCallback) => cb(opts.blob === undefined ? new Blob(['x'], { type: 'image/jpeg' }) : opts.blob);
    const orig = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => (tag === 'canvas' ? canvas : orig(tag)));
    return { canvas, drawImage };
  };
  const file = new File(['x'], 'p.jpg');

  test('large photos are scaled down', async () => {
    const { canvas, drawImage } = setup({ w: 3200, h: 1600 });
    const blob = await shrinkPhoto(file);
    expect(blob.type).toBe('image/jpeg');
    expect([canvas.width, canvas.height]).toEqual([1600, 800]);
    expect(drawImage).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
  test('small photos keep their size; no 2d context is tolerated', async () => {
    const { canvas } = setup({ w: 0, h: 0, ctx: false });
    await shrinkPhoto(file, 100);
    expect([canvas.width, canvas.height]).toEqual([1, 1]);
  });
  test('load and encode errors reject', async () => {
    setup({ w: 10, h: 10, fail: true });
    await expect(shrinkPhoto(file)).rejects.toThrow('image');
    setup({ w: 10, h: 10, blob: null });
    await expect(shrinkPhoto(file)).rejects.toThrow('blob');
  });
});
