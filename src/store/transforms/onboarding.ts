import { addDays, type FitnessTestResult, type IsoDate, levelsFromTest } from '@/engine';

import type { Patch, Snapshot } from '../types';

/** Saves the age (and sex, which the test thresholds depend on); this ends the sample mode. */
export function setAgeAndSex(
  { state }: Snapshot,
  age: number,
  sex: Snapshot['state']['profile']['sex'],
): Patch {
  return { state: { ...state, setupDone: true, profile: { ...state.profile, age, sex } } };
}

/** A parent confirmed the "use it with a parent" screen for a minor. */
export function confirmMinor({ state }: Snapshot, today: IsoDate): Patch {
  return { state: { ...state, minorAck: today } };
}

/** Saves the outcome of the safety questions: only "at least one yes" and the date, never the answers. */
export function saveSafety({ state }: Snapshot, flagged: boolean, today: IsoDate): Patch {
  return { state: { ...state, safety: { flagged, date: today } } };
}

/**
 * Saves the initial test and the zone levels it gives (a zone skipped is level 0).
 * On a repeat the old levels stay in force for the sessions already planned: the
 * new ones start the day after, like a level-up.
 */
export function saveFitnessTest({ state }: Snapshot, test: FitnessTestResult): Patch {
  const levels = levelsFromTest(test, state.profile.sex, state.profile.age);
  const profile =
    state.fitnessTest === null
      ? { ...state.profile, levels }
      : {
          ...state.profile,
          levelHistory: [
            ...(state.profile.levelHistory ?? []),
            { from: addDays(test.date, 1), levels },
          ],
        };
  return { state: { ...state, setupDone: true, fitnessTest: test, profile } };
}
