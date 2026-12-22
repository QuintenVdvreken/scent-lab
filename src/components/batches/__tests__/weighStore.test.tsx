// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { emptyWeigh } from '@/lib/batches/weigh';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const acts = vi.hoisted(() => ({ saveWeights: vi.fn(async (..._a: unknown[]): Promise<Any> => ({ ok: true, status: 'planned' })) }));
vi.mock('@/app/actions/batches', () => acts);

import { initialState, sendable, useWeighStore, weighStore, type ServerWeigh } from '@/components/batches/weigh/weighStore';

const server = (o: Partial<ServerWeigh> = {}): ServerWeigh => ({
  items: [
    { id: 'a', actual: null, lot: null },
    { id: 'b', actual: 1, lot: 'L1' },
  ],
  unmeasured: [],
  weigh: emptyWeigh(),
  status: 'planned',
  ...o,
});
const payload = (n = -1) => acts.saveWeights.mock.calls.at(n)![1] as Any;

beforeEach(() => {
  acts.saveWeights.mockResolvedValue({ ok: true, status: 'planned' });
});

describe('weighStore', () => {
  test('a line that was just added shows at once, with what you typed kept', () => {
    const seen: string[][] = [];
    const { rerender } = renderHook(({ s }) => { const state = useWeighStore('grow', s); seen.push(state.lines.map((l) => `${l.id}=${l.actual}`)); return state; }, { initialProps: { s: server() } });
    act(() => weighStore('grow').setLine('a', { actual: '2.5' }));
    const before = seen.length;
    rerender({ s: server({ items: [...server().items, { id: 'c', actual: null, lot: null }] }) });
    /* The very first render with the new line already has it. */
    expect(seen[before]).toEqual(['a=2.5', 'b=1', 'c=']);
    const after = seen.length;
    rerender({ s: server({ items: [{ id: 'a', actual: null, lot: null }, { id: 'c', actual: null, lot: null }, { id: 'd', actual: 1, lot: null }] }) });
    expect(seen[after].map((l) => l[0])).toEqual(['a', 'c', 'd']);
  });

  test('settle waits for what is still being saved', async () => {
    renderHook(() => useWeighStore('settle', server()));
    expect(await weighStore('settle').settle()).toBe(true);
    let done!: (v: Any) => void;
    acts.saveWeights.mockReturnValueOnce(new Promise((ok) => { done = ok; }));
    act(() => weighStore('settle').setLine('a', { actual: '2' }));
    let first: Promise<unknown>;
    act(() => { first = weighStore('settle').flush(); });
    let settled: boolean | null = null;
    const wait = weighStore('settle').settle().then((ok) => { settled = ok; });
    await act(async () => {});
    expect(settled).toBeNull();
    await act(async () => { done({ ok: true, status: 'planned' }); await first; await wait; });
    expect(settled).toBe(true);
    acts.saveWeights.mockResolvedValueOnce({ ok: false });
    act(() => weighStore('settle').setLine('a', { actual: '3' }));
    await act(async () => expect(await weighStore('settle').settle()).toBe(false));
  });

  test('sendable: empty or a number ≥ 0 without a trailing separator', () => {
    expect(sendable('')).toBe(true);
    expect(sendable('1,5')).toBe(true);
    expect(sendable('1.')).toBe(false);
    expect(sendable('-1')).toBe(false);
    expect(sendable('x')).toBe(false);
  });

  test('the server snapshot is the initial state (no module state on the server)', () => {
    function Probe() {
      const state = useWeighStore('ssr', server());
      return <i>{state.lines.map((l) => `${l.id}=${l.actual}`).join(',')}</i>;
    }
    expect(renderToString(<Probe />)).toContain('a=,b=1');
    expect(initialState(server()).confirmed).toEqual({ a: { actual: null, lot: '' }, b: { actual: 1, lot: 'L1' } });
  });

  test('refresh: a non-dirty line takes the server value, a dirty line keeps what was typed (D1 AC4)', async () => {
    const { result, rerender } = renderHook(({ s }) => useWeighStore('b1', s), { initialProps: { s: server() } });
    expect(result.current.lines.map((l) => l.actual)).toEqual(['', '1']);
    act(() => weighStore('b1').setLine('a', { actual: '2.5' }));
    expect(result.current.lines[0]).toMatchObject({ actual: '2.5', dirty: true });
    rerender({ s: server({ items: [{ id: 'a', actual: null, lot: null }, { id: 'b', actual: 1.2, lot: 'L1' }], status: 'planned' }) });
    expect(result.current.lines.map((l) => l.actual)).toEqual(['2.5', '1.2']);
    /* Typing back to the stored value is no longer dirty. */
    act(() => weighStore('b1').setLine('b', { actual: '1.2' }));
    expect(result.current.lines[1].dirty).toBe(false);
    /* Other lines (an edited recipe): everything is replaced. */
    rerender({ s: server({ items: [{ id: 'z', actual: 3, lot: null }] }) });
    expect(result.current.lines).toEqual([{ id: 'z', actual: '3', lot: '', dirty: false }]);
  });

  test('only changed lines are sent, with strictNull; lot only when it changed; clear when blanked', async () => {
    const saved = vi.fn();
    const { result } = renderHook(() => useWeighStore('b1', server(), saved));
    act(() => weighStore('b1').setLine('b', { lot: 'L2' }));
    await act(() => weighStore('b1').flush());
    expect(payload()).toEqual({ items: [{ id: 'b', actual_g: 1, lot_code: 'L2' }], strictNull: true });
    expect(saved).toHaveBeenCalledWith({ ok: true, status: 'planned' });
    expect(result.current.save).toBe('saved');
    act(() => weighStore('b1').setLine('b', { actual: '' }));
    await act(() => weighStore('b1').flush());
    expect(payload()).toEqual({ items: [{ id: 'b', actual_g: null, clear: true }], strictNull: true });
    expect(result.current.confirmed.b).toEqual({ actual: null, lot: 'L2' });
    /* Nothing changed: no call. An invalid value is not sent either. */
    acts.saveWeights.mockClear();
    expect(await act(() => weighStore('b1').flush())).toBeNull();
    act(() => weighStore('b1').setLine('a', { actual: 'abc' }));
    act(() => weighStore('b1').schedule(1000));
    act(() => weighStore('b1').schedule(10));
    expect(result.current.save).toBe('pending');
    expect(weighStore('b1').pending()).toBe(true);
    await waitFor(() => expect(result.current.save).toBe('idle'));
    expect(acts.saveWeights).not.toHaveBeenCalled();
    /* Flushing by hand stops the clock. */
    act(() => weighStore('b1').setLine('a', { actual: '1' }));
    act(() => weighStore('b1').schedule(1000));
    await act(() => weighStore('b1').flush());
    expect(weighStore('b1').pending()).toBe(false);
    expect(weighStore('b1').get().confirmed.a.actual).toBe(1);
  });

  test('unmeasured and the weigh patch go along only when they changed', async () => {
    renderHook(() => useWeighStore('b1', server()));
    act(() => weighStore('b1').setUnmeasured(['a']));
    await act(() => weighStore('b1').flush());
    expect(payload()).toEqual({ items: [], strictNull: true, unmeasured: ['a'] });
    const w = { ...emptyWeigh(), tare: 'cumulative' as const };
    act(() => weighStore('b1').setWeigh(w));
    await act(() => weighStore('b1').flush());
    expect(payload()).toEqual({ items: [], strictNull: true, weigh: w });
  });

  test('saves are serialised: an edit during a save goes in the next one (D1 AC3)', async () => {
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    renderHook(() => useWeighStore('b1', server()));
    act(() => weighStore('b1').setLine('a', { actual: '2' }));
    let first: Promise<unknown> = Promise.resolve();
    act(() => void (first = weighStore('b1').flush()));
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    act(() => weighStore('b1').setLine('b', { actual: '1.5' }));
    expect(await act(() => weighStore('b1').flush())).toBeNull();
    expect(acts.saveWeights).toHaveBeenCalledTimes(1);
    await act(async () => {
      release({ ok: true, status: 'planned' });
      await first;
    });
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(payload(0).items).toEqual([{ id: 'a', actual_g: 2 }]);
    expect(payload(1).items).toEqual([{ id: 'b', actual_g: 1.5 }]);
  });

  test('an edit during a save without a second flush is sent when the first one returns', async () => {
    let release: (v: Any) => void = () => {};
    acts.saveWeights.mockReturnValueOnce(new Promise((r) => (release = r)));
    renderHook(() => useWeighStore('b1', server()));
    act(() => weighStore('b1').setLine('a', { actual: '2' }));
    let first: Promise<unknown> = Promise.resolve();
    act(() => void (first = weighStore('b1').flush()));
    act(() => weighStore('b1').setLine('a', { actual: '2.2' }));
    await act(async () => {
      release({ ok: true });
      await first;
    });
    await waitFor(() => expect(acts.saveWeights).toHaveBeenCalledTimes(2));
    expect(payload(1).items).toEqual([{ id: 'a', actual_g: 2.2 }]);
  });

  test('failures count up and keep the edit; a thrown call is a failure; success resets', async () => {
    const { result } = renderHook(() => useWeighStore('b1', server()));
    act(() => weighStore('b1').setLine('a', { actual: '2' }));
    acts.saveWeights.mockResolvedValueOnce({ ok: false, detail: 'vergrendeld' }).mockRejectedValueOnce(new Error('offline'));
    await act(() => weighStore('b1').flush());
    expect(result.current).toMatchObject({ save: 'error', detail: 'vergrendeld', failures: 1 });
    await act(() => weighStore('b1').flush());
    expect(result.current).toMatchObject({ save: 'error', detail: null, failures: 2 });
    expect(result.current.lines[0]).toMatchObject({ actual: '2', dirty: true });
    await act(() => weighStore('b1').flush());
    expect(result.current).toMatchObject({ save: 'saved', failures: 0, status: 'planned' });
  });

  test('a blank refused by a weighed batch reopens the line with the kept value', async () => {
    const { result } = renderHook(() => useWeighStore('b1', server()));
    act(() => weighStore('b1').setLine('b', { actual: '' }));
    acts.saveWeights.mockResolvedValueOnce({ ok: true, status: 'weighed' });
    await act(() => weighStore('b1').flush());
    expect(result.current.lines[1]).toEqual({ id: 'b', actual: '1', lot: 'L1', dirty: false });
    expect(result.current.reopened).toEqual({ ids: ['b'], n: 1 });
    expect(result.current.status).toBe('weighed');
    /* A save without a status keeps the known status. */
    act(() => weighStore('b1').setLine('a', { actual: '2' }));
    acts.saveWeights.mockResolvedValueOnce({ ok: true });
    await act(() => weighStore('b1').flush());
    expect(result.current.status).toBe('weighed');
  });

  test('a re-seed keeps unsaved list changes; the last mounted onSaved wins; the store goes with its last reader', async () => {
    const one = vi.fn();
    const two = vi.fn();
    const first = renderHook(({ s }) => useWeighStore('b1', s, one), { initialProps: { s: server() } });
    const second = renderHook(() => useWeighStore('b1', server(), two));
    act(() => {
      weighStore('b1').setUnmeasured(['a']);
      weighStore('b1').setWeigh({ ...emptyWeigh(), tare: 'cumulative' });
    });
    first.rerender({ s: server({ unmeasured: ['b'] }) });
    expect(first.result.current.unmeasured).toEqual(['a']);
    expect(first.result.current.weigh.tare).toBe('cumulative');
    await act(() => weighStore('b1').flush());
    expect(two).toHaveBeenCalled();
    expect(one).not.toHaveBeenCalled();
    second.unmount();
    act(() => weighStore('b1').setLine('a', { actual: '3' }));
    await act(() => weighStore('b1').flush());
    expect(one).not.toHaveBeenCalled();
    /* The last reader leaves: a pending save is dropped with the store. */
    act(() => weighStore('b1').setLine('a', { actual: '4' }));
    act(() => weighStore('b1').schedule(5));
    acts.saveWeights.mockClear();
    first.unmount();
    await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(acts.saveWeights).not.toHaveBeenCalled();
    const again = renderHook(() => useWeighStore('b1', server()));
    expect(again.result.current.lines[0].actual).toBe('');
  });
});
