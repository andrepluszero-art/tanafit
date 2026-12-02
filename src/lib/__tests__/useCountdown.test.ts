import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { beep } from '../beep';
import { useCountdown } from '../useCountdown';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 14, 12, 0) }));

describe('useCountdown', () => {
  it('starts idle with the full time', () => {
    const { result } = renderHook(() => useCountdown(30));
    expect(result.current).toMatchObject({ remaining: 30, running: false });
  });

  it('counts down from the clock', () => {
    const { result } = renderHook(() => useCountdown(30));
    act(() => result.current.start());
    expect(result.current.running).toBe(true);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(result.current.remaining).toBe(20);
  });

  it('reaches 0 after 30 s even if the ticks were skipped', () => {
    const { result } = renderHook(() => useCountdown(30));
    act(() => result.current.start());
    // The tab slept: the clock jumped, no tick ran in between.
    act(() => {
      vi.setSystemTime(Date.now() + 30_000);
      vi.advanceTimersByTime(250);
    });
    expect(result.current).toMatchObject({ remaining: 0, running: false });
  });

  it('stop returns to idle', () => {
    const { result } = renderHook(() => useCountdown(30));
    act(() => result.current.start());
    act(() => result.current.stop());
    expect(result.current).toMatchObject({ remaining: 30, running: false });
  });
});

describe('beep', () => {
  it('is silent when Web Audio is missing', () => {
    expect(() => beep('tick')).not.toThrow();
    expect(() => beep('end')).not.toThrow();
  });
});
