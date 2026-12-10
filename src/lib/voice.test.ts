import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cancel, isSpeaking, speak, whenSilent } from './voice';

class FakeUtterance {
  voice: unknown = null;
  lang = '';
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

let spoken: FakeUtterance[];
let cancels: number;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 12, 0) });
  spoken = [];
  cancels = 0;
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: () => void cancels++,
    speak: (u: FakeUtterance) => void spoken.push(u),
    getVoices: () => [],
  });
});

afterEach(() => {
  cancel();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const lang = { lang: 'en-US' };

describe('speak', () => {
  it('calls onEnd when the voice ends the phrase', () => {
    const onEnd = vi.fn();
    speak('Hello there', { ...lang, onEnd });
    expect(isSpeaking()).toBe(true);
    spoken[0]?.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(isSpeaking()).toBe(false);
  });

  it('calls onEnd on an error too, and only once', () => {
    const onEnd = vi.fn();
    speak('Hello there', { ...lang, onEnd });
    spoken[0]?.onerror?.();
    spoken[0]?.onend?.();
    vi.advanceTimersByTime(60_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('falls back to the estimate (length / 10 characters a second, plus two) without onend', () => {
    const onEnd = vi.fn();
    const text = 'x'.repeat(30); // 3 s of speech + 2 s
    speak(text, { ...lang, onEnd });
    vi.advanceTimersByTime(4900);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('cuts the previous phrase by default and waits for it with queue', () => {
    const first = vi.fn();
    speak('one', { ...lang, onEnd: first });
    cancels = 0;
    speak('two', { ...lang, queue: true });
    expect(cancels).toBe(0);
    expect(first).not.toHaveBeenCalled();
    speak('three', lang);
    expect(cancels).toBe(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('times a queued phrase after the ones before it', () => {
    const onEnd = vi.fn();
    speak('x'.repeat(10), lang); // 3 s
    speak('x'.repeat(10), { ...lang, queue: true, onEnd }); // 3 s more
    vi.advanceTimersByTime(5900);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('calls onEnd at once when the browser cannot speak', () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
    const onEnd = vi.fn();
    speak('Hello', { ...lang, onEnd });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe('whenSilent', () => {
  it('runs at once when nothing is being said', () => {
    const listener = vi.fn();
    whenSilent(listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('waits for the whole queue, and not for the replacement of a phrase', () => {
    const listener = vi.fn();
    speak('one', lang);
    whenSilent(listener);
    speak('two', lang); // replaces "one": never silent in between
    expect(listener).not.toHaveBeenCalled();
    spoken[1]?.onend?.();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('can stop waiting', () => {
    const listener = vi.fn();
    speak('one', lang);
    const stop = whenSilent(listener);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('cancel', () => {
  it('stops everything and tells the waiting ones', () => {
    const listener = vi.fn();
    speak('one', lang);
    cancels = 0;
    whenSilent(listener);
    cancel();
    expect(cancels).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('leaves a phrase said with keep alone when asked to keep', () => {
    speak('The end', { ...lang, keep: true });
    cancels = 0;
    cancel({ keep: true });
    expect(cancels).toBe(0);
    expect(isSpeaking()).toBe(true);
    cancel();
    expect(isSpeaking()).toBe(false);
  });
});
