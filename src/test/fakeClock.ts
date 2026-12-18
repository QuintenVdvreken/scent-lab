import { vi } from 'vitest';
import userEvent from '@testing-library/user-event';

/**
 * A fake clock for tests about a debounce: only `setTimeout`/`clearTimeout` are faked, so the pause ends when the test
 * says so and not when a busy machine happens to get there. The `jest` stand-in lets Testing Library (user-event,
 * `waitFor`) step this clock instead of waiting on it forever; it steps one real task later, so promise work that is
 * already running still finishes first, just as with real timers. Undo with `vi.useRealTimers()` and
 * `vi.unstubAllGlobals()` in `afterEach`.
 */
export function fakeClock(options: Parameters<typeof userEvent.setup>[0] = {}) {
  const realSetTimeout = globalThis.setTimeout;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('jest', {
    advanceTimersByTime: (ms: number) => void realSetTimeout(() => vi.isFakeTimers() && vi.advanceTimersByTime(ms), 0),
  });
  return userEvent.setup({ ...options, advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
}
