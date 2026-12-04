import { useEffect, useSyncExternalStore } from 'react';

import { readPref, writePref } from './storage';

/**
 * Experimental: a silent audio loop plus a Media Session, to try to keep the page alive when the
 * screen locks on Android. It is off unless the user turns it on, and nothing is promised: it may do
 * nothing on some phones. The sound is generated here (digital silence), no file and no network.
 */
const PREF_KEY = 'keepAlive';
const listeners = new Set<() => void>();

export const getKeepAlive = (): boolean => readPref(PREF_KEY) === 'on';

export function setKeepAlive(on: boolean): void {
  writePref(PREF_KEY, on ? 'on' : null);
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useKeepAliveSetting(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, getKeepAlive), setKeepAlive];
}

// stima (spec v2 §7.4): one second of mono 8 kHz 8-bit silence, looped
const SAMPLE_RATE = 8000;

/** A WAV file of silence, built in memory. */
export function silentWav(seconds = 1): Blob {
  const samples = SAMPLE_RATE * seconds;
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE, true); // bytes per second
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(buffer, 44).fill(128); // 8-bit PCM: 128 is silence
  return new Blob([buffer], { type: 'audio/wav' });
}

/** While `active`, plays the silent loop and shows a lock-screen entry. Never throws. */
export function useKeepAlive(active: boolean, title: string): void {
  useEffect(() => {
    if (!active) return;
    let audio: HTMLAudioElement | undefined;
    let url: string | undefined;
    try {
      url = URL.createObjectURL(silentWav());
      audio = new Audio(url);
      audio.loop = true;
      audio.volume = 0;
      void audio.play()?.catch(() => undefined);
      if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
        navigator.mediaSession.metadata = new MediaMetadata({ title });
      }
    } catch {
      // Not available here: the workout works the same.
    }
    return () => {
      try {
        audio?.pause();
        if (url) URL.revokeObjectURL(url);
        if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
      } catch {
        // nothing to clean up
      }
    };
  }, [active, title]);
}
