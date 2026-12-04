import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getKeepAlive, setKeepAlive, silentWav, useKeepAlive } from '../keepAlive';

afterEach(() => {
  setKeepAlive(false);
  vi.unstubAllGlobals();
});

describe('keep alive (experimental)', () => {
  it('is off by default and the choice is remembered', () => {
    expect(getKeepAlive()).toBe(false);
    setKeepAlive(true);
    expect(getKeepAlive()).toBe(true);
    expect(localStorage.getItem('tanafit.keepAlive')).toBe('on');
    setKeepAlive(false);
    expect(localStorage.getItem('tanafit.keepAlive')).toBeNull();
  });

  it('builds a silent WAV without any file', async () => {
    const blob = silentWav(1);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 8000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(new Set(bytes.slice(44))).toEqual(new Set([128]));
  });

  it('plays a muted loop while active and stops it after', () => {
    const play = vi.fn(() => Promise.resolve());
    const pause = vi.fn();
    const made: { loop?: boolean; volume?: number } = {};
    vi.stubGlobal(
      'Audio',
      class {
        constructor() {
          Object.defineProperty(this, 'play', { value: play });
          Object.defineProperty(this, 'pause', { value: pause });
        }
        set loop(value: boolean) {
          made.loop = value;
        }
        set volume(value: number) {
          made.volume = value;
        }
      },
    );
    URL.createObjectURL = vi.fn(() => 'blob:silent');
    URL.revokeObjectURL = vi.fn();
    const { rerender, unmount } = renderHook(({ on }) => useKeepAlive(on, 'x'), {
      initialProps: { on: false },
    });
    expect(play).not.toHaveBeenCalled();
    rerender({ on: true });
    expect(play).toHaveBeenCalledTimes(1);
    expect(made).toMatchObject({ loop: true, volume: 0 });
    unmount();
    expect(pause).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:silent');
  });

  it('never throws when audio is not available', () => {
    vi.stubGlobal(
      'Audio',
      class {
        constructor() {
          throw new Error('no audio');
        }
      },
    );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    expect(() => renderHook(() => useKeepAlive(true, 'x')).unmount()).not.toThrow();
  });
});
