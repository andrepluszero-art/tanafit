import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWakeLock } from '../useWakeLock';

type Sentinel = {
  release: () => Promise<void>;
  addEventListener: (t: string, f: () => void) => void;
  fire: () => void;
};

function install() {
  const sentinels: Sentinel[] = [];
  const request = vi.fn(() => {
    let onRelease = () => undefined as void;
    const sentinel: Sentinel = {
      release: vi.fn(() => Promise.resolve()),
      addEventListener: (_type, listener) => (onRelease = listener),
      fire: () => onRelease(),
    };
    sentinels.push(sentinel);
    return Promise.resolve(sentinel);
  });
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  return { request, sentinels };
}

const visibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  Reflect.deleteProperty(navigator, 'wakeLock');
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('useWakeLock', () => {
  it('asks for the lock again when the page comes back to the foreground', async () => {
    const { request, sentinels } = install();
    renderHook(() => useWakeLock(true));
    await flush();
    expect(request).toHaveBeenCalledTimes(1);

    // The browser releases the lock when the page is hidden.
    visibility('hidden');
    sentinels[0]?.fire();
    visibility('visible');
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice while it still holds the lock', async () => {
    const { request } = install();
    renderHook(() => useWakeLock(true));
    await flush();
    visibility('visible');
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('releases the lock when the workout ends and does nothing when inactive', async () => {
    const { request, sentinels } = install();
    const { unmount } = renderHook(() => useWakeLock(true));
    await flush();
    unmount();
    expect(sentinels[0]?.release).toHaveBeenCalled();
    renderHook(() => useWakeLock(false));
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
