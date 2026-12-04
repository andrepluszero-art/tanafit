import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { applyTheme, setTheme } from '../theme';
import { getWorkoutTheme, setWorkoutTheme, useWorkoutTheme } from '../workoutTheme';

afterEach(() => {
  setWorkoutTheme('app');
  setTheme('system');
  applyTheme('system');
});

describe('workout theme', () => {
  it('follows the app by default and remembers a choice', () => {
    expect(getWorkoutTheme()).toBe('app');
    setWorkoutTheme('dark');
    expect(localStorage.getItem('tanafit.workoutTheme')).toBe('dark');
    expect(getWorkoutTheme()).toBe('dark');
    setWorkoutTheme('app');
    expect(localStorage.getItem('tanafit.workoutTheme')).toBeNull();
  });

  it('ignores a saved value it does not know', () => {
    localStorage.setItem('tanafit.workoutTheme', 'sepia');
    expect(getWorkoutTheme()).toBe('app');
  });

  it('leaves the app theme alone when the choice is "app"', () => {
    setTheme('light');
    const { unmount } = renderHook(() => useWorkoutTheme());
    expect(document.documentElement.dataset.theme).toBe('light');
    unmount();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('makes the workout dark and gives the app theme back afterwards', () => {
    setTheme('light');
    setWorkoutTheme('dark');
    const { unmount } = renderHook(() => useWorkoutTheme());
    expect(document.documentElement.dataset.theme).toBe('dark');
    unmount();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('goes back to the system theme afterwards, and reacts to the switch while open', () => {
    const { unmount } = renderHook(() => useWorkoutTheme());
    expect(document.documentElement.dataset.theme).toBeUndefined();
    act(() => setWorkoutTheme('dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    unmount();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
