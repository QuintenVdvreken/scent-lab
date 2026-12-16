// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useVoice } from '@/components/formulas/lab/useVoice';

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
const made: Rec[] = [];
let failStart = false;
class FakeRecognition implements Rec {
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: Rec['onresult'] = null;
  onerror: Rec['onerror'] = null;
  onend: Rec['onend'] = null;
  start = vi.fn(() => {
    if (failStart) throw new Error('busy');
  });
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn();
  constructor() {
    made.push(this);
  }
}
const w = window as unknown as Record<string, unknown>;
afterEach(() => {
  delete w.SpeechRecognition;
  delete w.webkitSpeechRecognition;
  made.length = 0;
  failStart = false;
  vi.useRealTimers();
});
const res = (transcript: string, isFinal: boolean) => ({ isFinal, 0: { transcript } });

describe('useVoice', () => {
  test('unsupported browsers do nothing', () => {
    const { result } = renderHook(() => useVoice(false, vi.fn()));
    expect(result.current.supported).toBe(false);
    act(() => result.current.start());
    act(() => result.current.stop());
    expect(result.current.listening).toBe(false);
  });

  test('live text, the final sentence after silence, and no double start', () => {
    vi.useFakeTimers();
    w.SpeechRecognition = FakeRecognition;
    const onFinal = vi.fn();
    const { result, unmount } = renderHook(() => useVoice(true, onFinal));
    expect(result.current.supported).toBe(true);
    act(() => result.current.start());
    const r = made[0];
    expect(r).toMatchObject({ lang: 'nl-BE', continuous: true, interimResults: true });
    expect(result.current.listening).toBe(true);
    act(() => result.current.start());
    expect(made).toHaveLength(1);
    act(() => r.onresult!({ resultIndex: 0, results: [res('voeg twee', true), res('gram', false)] }));
    expect(result.current.interim).toBe('voeg twee gram');
    act(() => r.onresult!({ resultIndex: 1, results: [res('voeg twee', true), res('gram Hedione', true)] }));
    expect(result.current.interim).toBe('voeg twee gram Hedione');
    act(() => vi.advanceTimersByTime(1600));
    expect(r.stop).toHaveBeenCalled();
    expect(onFinal).toHaveBeenCalledWith('voeg twee gram Hedione');
    expect(result.current.listening).toBe(false);
    unmount();
  });

  test('stop by hand, silence without words, errors and webkit prefix', () => {
    w.webkitSpeechRecognition = FakeRecognition;
    const onFinal = vi.fn();
    const { result, rerender, unmount } = renderHook(({ nl }) => useVoice(nl, onFinal), { initialProps: { nl: false } });
    act(() => result.current.start());
    const r = made[0];
    expect(r.lang).toBe('en-GB');
    act(() => r.onerror!({ error: 'no-speech' }));
    act(() => r.onerror!({ error: 'aborted' }));
    expect(result.current.error).toBeNull();
    act(() => r.onerror!({ error: 'not-allowed' }));
    expect(result.current.error).toBe('The microphone is blocked. Allow it in your browser and try again.');
    act(() => r.onerror!({ error: 'network' }));
    expect(result.current.error).toBe('Speech didn’t work just now. Try again.');
    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
    act(() => result.current.stop());
    expect(onFinal).not.toHaveBeenCalled();

    rerender({ nl: true });
    act(() => result.current.start());
    act(() => made[1].onerror!({ error: 'service-not-allowed' }));
    expect(result.current.error).toBe('De microfoon is geblokkeerd. Sta hem toe in je browser en probeer opnieuw.');
    act(() => made[1].onerror!({ error: 'audio-capture' }));
    expect(result.current.error).toBe('Spraak werkte even niet. Probeer opnieuw.');
    act(() => made[1].onresult!({ resultIndex: 0, results: [res('hallo', true)] }));
    act(() => result.current.stop());
    expect(onFinal).toHaveBeenCalledWith('hallo');
    act(() => result.current.start());
    unmount();
    expect(made[2].abort).toHaveBeenCalled();
  });

  test('a recogniser that fails to start resets listening; unmount without a session is quiet', () => {
    w.SpeechRecognition = FakeRecognition;
    failStart = true;
    const { result, unmount } = renderHook(() => useVoice(false, vi.fn()));
    act(() => result.current.start());
    expect(result.current.listening).toBe(false);
    act(() => made[0].onend!());
    unmount();
    expect(made[0].abort).not.toHaveBeenCalled();
  });
});
