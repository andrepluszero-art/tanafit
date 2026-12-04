import { useEffect, useSyncExternalStore } from 'react';

import { readPref, writePref } from './storage';
import { applyTheme, getTheme } from './theme';

/** `app` follows the theme of the app (the default); `dark` makes the workout dark whatever it is. */
export type WorkoutTheme = 'app' | 'dark';

const PREF_KEY = 'workoutTheme';
const listeners = new Set<() => void>();

export const getWorkoutTheme = (): WorkoutTheme => (readPref(PREF_KEY) === 'dark' ? 'dark' : 'app');

export function setWorkoutTheme(theme: WorkoutTheme): void {
  writePref(PREF_KEY, theme === 'dark' ? 'dark' : null);
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The choice and a setter that remembers it on the device. */
export function useWorkoutThemeSetting(): [WorkoutTheme, (theme: WorkoutTheme) => void] {
  return [useSyncExternalStore(subscribe, getWorkoutTheme), setWorkoutTheme];
}

/** While the workout is on screen, shows it dark if the user chose so; the app theme comes back after. */
export function useWorkoutTheme(): void {
  const [theme] = useWorkoutThemeSetting();
  useEffect(() => {
    if (theme !== 'dark') return;
    applyTheme('dark');
    return () => applyTheme(getTheme());
  }, [theme]);
}
