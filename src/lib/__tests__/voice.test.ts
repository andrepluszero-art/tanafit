import { afterEach, describe, expect, it, vi } from 'vitest';

import { cancel, isVoiceAvailable, setVoicePref, speak, voicesFor } from '../voice';

class FakeUtterance {
  voice: unknown = null;
  lang = '';
  constructor(public text: string) {}
}

type V = { lang: string; name: string; voiceURI?: string; localService?: boolean };

function fake(voices: V[] = []) {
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

afterEach(() => {
  vi.unstubAllGlobals();
  setVoicePref(null);
});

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

  it('picks the better Italian voice and never a novelty one (iOS)', () => {
    const voices = [
      { lang: 'it-IT', name: 'Grandma (Italiano (Italia))', voiceURI: 'g', localService: true },
      { lang: 'it-IT', name: 'Alice', voiceURI: 'a', localService: true },
      { lang: 'it-IT', name: 'Alice (Enhanced)', voiceURI: 'ae', localService: true },
      { lang: 'it-IT', name: 'Google italiano', voiceURI: 'gi', localService: false },
    ];
    const { spoken } = fake(voices);
    speak('ciao', { lang: 'it-IT' });
    expect(spoken[0]?.voice).toBe(voices[2]);
    expect(
      voicesFor(voices as unknown as SpeechSynthesisVoice[], 'it-IT').map((v) => v.name),
    ).toEqual(['Alice (Enhanced)', 'Alice', 'Google italiano', 'Grandma (Italiano (Italia))']);
  });

  it('uses the voice chosen in the settings while it is installed', () => {
    const voices = [
      { lang: 'it-IT', name: 'Alice (Enhanced)', voiceURI: 'ae' },
      { lang: 'it-IT', name: 'Luca', voiceURI: 'l' },
    ];
    const { spoken } = fake(voices);
    setVoicePref('l');
    speak('ciao', { lang: 'it-IT' });
    expect(spoken[0]?.voice).toBe(voices[1]);
    setVoicePref('gone');
    speak('ciao', { lang: 'it-IT' });
    expect(spoken[1]?.voice).toBe(voices[0]);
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
