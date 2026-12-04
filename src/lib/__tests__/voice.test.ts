import { afterEach, describe, expect, it, vi } from 'vitest';

import { cancel, isVoiceAvailable, speak } from '../voice';

class FakeUtterance {
  voice: unknown = null;
  lang = '';
  constructor(public text: string) {}
}

function fake(voices: { lang: string; name: string }[] = []) {
  const events: string[] = [];
  const spoken: FakeUtterance[] = [];
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    cancel: () => events.push('cancel'),
    speak: (u: FakeUtterance) => {
      events.push(`speak:${u.text}`);
      spoken.push(u);
    },
    getVoices: () => voices,
  });
  return { events, spoken };
}

afterEach(() => vi.unstubAllGlobals());

describe('voice', () => {
  it('cancels the previous announcement before a new one', () => {
    const { events } = fake();
    speak('uno', { lang: 'it-IT' });
    speak('due', { lang: 'it-IT' });
    expect(events).toEqual(['cancel', 'speak:uno', 'cancel', 'speak:due']);
  });

  it('prefers the exact language, then the same language, else the default voice', () => {
    const voices = [
      { lang: 'en-US', name: 'en' },
      { lang: 'it_IT', name: 'it' },
    ];
    const { spoken } = fake(voices);
    speak('ciao', { lang: 'it-IT' });
    expect(spoken[0]?.lang).toBe('it-IT');
    expect(spoken[0]?.voice).toBe(voices[1]);
    speak('hi', { lang: 'de-DE' });
    expect(spoken[1]?.voice).toBeNull();
  });

  it('reports whether speech exists', () => {
    expect(isVoiceAvailable()).toBe(false);
    fake();
    expect(isVoiceAvailable()).toBe(true);
  });

  it('is silent and never throws without the API', () => {
    expect(() => {
      speak('ciao', { lang: 'it-IT' });
      cancel();
    }).not.toThrow();
  });

  it('never throws when the API throws', () => {
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', {
      cancel: () => {
        throw new Error('boom');
      },
      speak: () => undefined,
      getVoices: () => [],
    });
    expect(() => {
      speak('ciao', { lang: 'it-IT' });
      cancel();
    }).not.toThrow();
  });
});
