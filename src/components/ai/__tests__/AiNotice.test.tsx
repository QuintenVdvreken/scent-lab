// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/navigation', async () => (await import('@/test/nav')).navigation);
const prefs = vi.hoisted(() => ({ markAiNoticeSeen: vi.fn(async () => ({ ok: true })), turnOffLumenFromNotice: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/actions/prefs', () => prefs);

type Mod = typeof import('@/components/ai/AiNotice');
let M: Mod;
let refresh: () => void;
beforeEach(async () => {
  vi.resetModules();
  /* The next/navigation mock survives resetModules, so take the router it hands out. */
  const { useRouter } = await import('next/navigation');
  refresh = useRouter().refresh;
  vi.mocked(refresh).mockClear();
  localStorage.clear();
  document.documentElement.lang = 'en';
  M = await import('@/components/ai/AiNotice');
});

describe('requestAiNotice', () => {
  test('without a host it lets the call through', async () => {
    expect(await M.requestAiNotice()).toBe(true);
  });

  test('got it: remembers locally and on the server', async () => {
    const user = userEvent.setup();
    render(<M.AiNoticeHost seen={false} aiEnabled />);
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => { first = M.requestAiNotice(); second = M.requestAiNotice(); });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(await screen.findByRole('button', { name: 'Got it' }).catch(() => screen.getAllByRole('button').at(-1)!));
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(localStorage.getItem('scentlab.ai_notice_seen')).toBe('1');
    expect(prefs.markAiNoticeSeen).toHaveBeenCalled();
    expect(await M.requestAiNotice()).toBe(true);
  });

  test('stored flag, seen on server, AI off skip the panel', async () => {
    localStorage.setItem('scentlab.ai_notice_seen', '1');
    const { rerender } = render(<M.AiNoticeHost seen={false} aiEnabled />);
    expect(await M.requestAiNotice()).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<M.AiNoticeHost seen aiEnabled />);
    expect(await M.requestAiNotice()).toBe(true);
  });

  test('AI off on the server', async () => {
    render(<M.AiNoticeHost seen={false} aiEnabled={false} />);
    expect(await M.requestAiNotice()).toBe(true);
  });

  test('Dutch panel, closing says no, storage that throws', async () => {
    document.documentElement.lang = 'nl';
    const user = userEvent.setup();
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('private'); });
    render(<M.AiNoticeHost seen={false} aiEnabled />);
    let p!: Promise<boolean>;
    await act(async () => { p = M.requestAiNotice(); });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(await p).toBe(false);
    get.mockRestore();
  });

  test('got it when storage and the server fail', async () => {
    const user = userEvent.setup();
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('private'); });
    prefs.markAiNoticeSeen.mockRejectedValueOnce(new Error('down'));
    render(<M.AiNoticeHost seen={false} aiEnabled />);
    let p!: Promise<boolean>;
    await act(async () => { p = M.requestAiNotice(); });
    const buttons = await screen.findAllByRole('button');
    await user.click(buttons.at(-1)!);
    expect(await p).toBe(true);
    set.mockRestore();
  });

  test('turn off: error first, then success refreshes', async () => {
    const user = userEvent.setup();
    const { en } = await import('@/lib/utils/i18n/wp/e');
    prefs.turnOffLumenFromNotice.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error('x'));
    render(<M.AiNoticeHost seen={false} aiEnabled />);
    let p!: Promise<boolean>;
    await act(async () => { p = M.requestAiNotice(); });
    const off = await screen.findByRole('button', { name: en.eAiNoticeOff });
    await user.click(off);
    expect(await screen.findByRole('alert')).toHaveTextContent(en.eAiNoticeError);
    await user.click(off);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.click(off);
    expect(await p).toBe(false);
    expect(refresh).toHaveBeenCalled();
    expect(await M.requestAiNotice()).toBe(true);
  });

  test('unmounting answers an open request with no', async () => {
    const { unmount } = render(<M.AiNoticeHost seen={false} aiEnabled />);
    let p!: Promise<boolean>;
    await act(async () => { p = M.requestAiNotice(); });
    unmount();
    expect(await p).toBe(false);
    expect(await M.requestAiNotice()).toBe(true);
  });
});
