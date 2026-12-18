// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { emptyWeigh } from '@/lib/batches/weigh';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const acts = vi.hoisted(() => ({ saveWeights: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ ok: true, status: 'planned' })) }));
vi.mock('@/app/actions/batches', () => acts);

import { useWeighStore, type ServerWeigh } from '@/components/batches/weigh/weighStore';
import { pruneQueue, queueKey, queueSize, readQueue, useWeighQueue, writeQueue } from '@/components/batches/weigh/useWeighQueue';

const server = (o: Partial<ServerWeigh> = {}): ServerWeigh => ({
  items: [
    { id: 'a', actual: null, lot: null },
    { id: 'b', actual: 1, lot: null },
  ],
  unmeasured: [],
  weigh: emptyWeigh(),
  status: 'planned',
  ...o,
});
const KEY = queueKey('b1');
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
function useBoth(onSynced: (n: number) => void, s = server()) {
  const state = useWeighStore('b1', s);
  const queue = useWeighQueue('b1', state, onSynced);
  return { state, queue };
}

beforeEach(() => {
  localStorage.clear();
  acts.saveWeights.mockResolvedValue({ ok: true, status: 'planned' });
});
afterEach(() => vi.useRealTimers());

describe('queue storage', () => {
  test('read: missing, corrupt JSON and bad shapes are safe; bad values are dropped', () => {
    expect(readQueue('b1')).toEqual({ lines: {} });
    localStorage.setItem(KEY, '{nope');
    expect(readQueue('b1')).toEqual({ lines: {} });
    expect(localStorage.getItem(KEY)).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ lines: [] }));
    expect(readQueue('b1')).toEqual({ lines: {} });
    localStorage.setItem(KEY, JSON.stringify(null));
    expect(readQueue('b1')).toEqual({ lines: {} });
    localStorage.setItem(KEY, JSON.stringify({ lines: { a: 2, b: null, c: -1, d: 'x' }, weigh: { tare: 'cumulative' } }));
    expect(readQueue('b1')).toEqual({ lines: { a: 2, b: null }, weigh: { ...emptyWeigh(), tare: 'cumulative' } });
  });

  test('write removes an empty queue; prune drops what the server has', () => {
    writeQueue('b1', { lines: { a: 1 } });
    expect(stored()).toEqual({ lines: { a: 1 } });
    writeQueue('b1', { lines: {} });
    expect(localStorage.getItem(KEY)).toBeNull();
    const w = emptyWeigh();
    const state = { confirmed: { a: { actual: 1, lot: '' }, b: { actual: null, lot: '' } }, confirmedWeigh: JSON.stringify(w), reopened: { ids: [], n: 0 } };
    expect(pruneQueue({ lines: { a: 1, b: 2, gone: 3 }, weigh: w }, state)).toEqual({ lines: { b: 2 } });
    expect(pruneQueue({ lines: {}, weigh: { ...w, tare: 'cumulative' } }, state).weigh?.tare).toBe('cumulative');
    /* A blank the server refused (reopened) leaves the queue too. */
    expect(pruneQueue({ lines: { a: null } }, { ...state, reopened: { ids: ['a'], n: 1 } })).toEqual({ lines: {} });
    expect(queueSize({ lines: { a: 1 }, weigh: w })).toBe(2);
  });
});

describe('useWeighQueue', () => {
  test('enqueue stores on this device first, then saves; the server answer clears the queue', async () => {
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    const { result } = renderHook(() => useBoth(vi.fn()));
    expect(result.current.queue.view).toBe('idle');
    act(() => result.current.queue.enqueue({ a: 2 }, { ...emptyWeigh(), tare: 'cumulative' }));
    expect(stored()).toEqual({ lines: { a: 2 }, weigh: { ...emptyWeigh(), tare: 'cumulative' } });
    expect(result.current.queue).toMatchObject({ pending: 2, view: 'saving' });
    await act(async () => release({ ok: true, status: 'planned' }));
    expect(result.current.queue).toMatchObject({ pending: 0, view: 'saved' });
    expect(localStorage.getItem(KEY)).toBeNull();
    /* Without a weigh patch the queued one stays. */
    writeQueue('b1', { lines: {}, weigh: { ...emptyWeigh(), tare: 'line', events: [{ type: 'x', at: 't' }] } });
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    act(() => result.current.queue.enqueue({ a: 3 }));
    expect(stored().weigh.events).toHaveLength(1);
    await waitFor(() => expect(result.current.queue.view).toBe('queued'));
    /* Undo of a line that was empty: a blank in the queue. */
    act(() => result.current.queue.enqueue({ b: null }));
    expect(stored().lines.b).toBeNull();
    await waitFor(() => expect((acts.saveWeights.mock.calls.at(-1)![1] as Any).items).toContainEqual({ id: 'b', actual_g: null, clear: true }));
  });

  test('retries after 2 s, 5 s and 15 s, then by hand', async () => {
    vi.useFakeTimers();
    acts.saveWeights.mockResolvedValue({ ok: false });
    const { result } = renderHook(() => useBoth(vi.fn()));
    await act(async () => result.current.queue.enqueue({ a: 2 }));
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    expect(result.current.queue.view).toBe('queued');
    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(acts.saveWeights).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(acts.saveWeights).toHaveBeenCalledTimes(3);
    await act(() => vi.advanceTimersByTimeAsync(15000));
    expect(acts.saveWeights).toHaveBeenCalledTimes(4);
    expect(result.current.queue.view).toBe('error');
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(acts.saveWeights).toHaveBeenCalledTimes(4);
    acts.saveWeights.mockResolvedValue({ ok: true, status: 'planned' });
    await act(async () => result.current.queue.retry());
    expect(result.current.queue).toMatchObject({ view: 'saved', pending: 0 });
  });

  test('a conflict does not retry', async () => {
    vi.useFakeTimers();
    acts.saveWeights.mockResolvedValue({ ok: false, detail: 'vergrendeld' });
    const { result } = renderHook(() => useBoth(vi.fn()));
    await act(async () => result.current.queue.enqueue({ a: 2 }));
    expect(result.current.queue).toMatchObject({ conflict: true, view: 'error', pending: 1 });
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
  });

  test('replay on mount sends what was left and reports it; already saved or unknown lines are dropped', async () => {
    writeQueue('b1', { lines: { a: 2.5, b: 1, gone: 4 }, weigh: { ...emptyWeigh(), tare: 'cumulative' } });
    const synced = vi.fn();
    const { result } = renderHook(() => useBoth(synced));
    await waitFor(() => expect(synced).toHaveBeenCalledWith(1));
    expect(acts.saveWeights.mock.calls[0][1]).toEqual({ items: [{ id: 'a', actual_g: 2.5 }], strictNull: true, weigh: { ...emptyWeigh(), tare: 'cumulative' } });
    expect(result.current.queue.pending).toBe(0);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  test('replay: a blank and a failed replay are not reported; nothing left means nothing sent', async () => {
    writeQueue('b1', { lines: { b: null } });
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    const synced = vi.fn();
    const first = renderHook(() => useBoth(synced));
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(1));
    expect((acts.saveWeights.mock.calls[0][1] as Any).items).toEqual([{ id: 'b', actual_g: null, clear: true }]);
    expect(synced).not.toHaveBeenCalled();
    first.unmount();
    localStorage.clear();
    acts.saveWeights.mockClear();
    writeQueue('b1', { lines: { b: 1 } });
    renderHook(() => useBoth(synced));
    expect(acts.saveWeights).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
