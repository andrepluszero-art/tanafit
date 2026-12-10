import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cancel, isSpeaking } from '@/lib/voice';
import { actions } from '@/store';

import { useVoice } from './useVoice';

class FakeUtterance {
  voice: unknown = null;
  lang = '';
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

let heard: FakeUtterance[];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) });
  heard = [];
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: vi.fn(),
    speak: (u: FakeUtterance) => void heard.push(u),
    getVoices: () => [],
  });
});

afterEach(() => {
  cancel();
  actions.setVoice(true);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useVoice say', () => {
  it('tells when the phrase is over', () => {
    const { result } = renderHook(() => useVoice());
    const onEnd = vi.fn();
    act(() => result.current.say('Done.', { onEnd }));
    expect(onEnd).not.toHaveBeenCalled();
    act(() => heard[0]?.onend?.());
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('goes on at once with the voice off', () => {
    actions.setVoice(false);
    const { result } = renderHook(() => useVoice());
    const onEnd = vi.fn();
    act(() => result.current.say('Done.', { onEnd }));
    expect(heard).toEqual([]);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('keeps a phrase said with keep when the screen goes away, and silences the others', () => {
    const first = renderHook(() => useVoice());
    act(() => first.result.current.say('Cool-down over. Workout finished.', { keep: true }));
    first.unmount();
    expect(isSpeaking()).toBe(true);
    cancel();
    const second = renderHook(() => useVoice());
    act(() => second.result.current.say('Something else'));
    second.unmount();
    expect(isSpeaking()).toBe(false);
  });
});
