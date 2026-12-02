import { describe, expect, it } from 'vitest';

import { createSampleSnapshot } from '../../defaults';
import type { Snapshot } from '../../types';
import * as onboarding from '../onboarding';

const today = '2026-10-14';
const fresh = createSampleSnapshot(today);
const apply = (snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot => ({
  ...snapshot,
  ...patch,
});

describe('onboarding transforms', () => {
  it('saves age and sex', () => {
    const next = apply(fresh, onboarding.setAgeAndSex(fresh, 41, 'female')).state;
    expect(next.profile).toMatchObject({ age: 41, sex: 'female' });
    expect(next.setupDone).toBe(true);
  });

  it('saves the parent confirmation date', () => {
    expect(apply(fresh, onboarding.confirmMinor(fresh, today)).state.minorAck).toBe(today);
  });

  it('saves only the flag and the date of the safety questions', () => {
    expect(apply(fresh, onboarding.saveSafety(fresh, true, today)).state.safety).toEqual({
      flagged: true,
      date: today,
    });
  });

  it('saves the test and derives the levels by sex, 0 for skipped zones', () => {
    const test = {
      date: today,
      push: { variant: 'floor' as const, reps: 15 },
      chairStand: 18,
      bridge: null,
      plank: null,
    };
    const man = apply(apply(fresh, onboarding.setAgeAndSex(fresh, 30, 'male')), {});
    const next = apply(man, onboarding.saveFitnessTest(man, test)).state;
    expect(next.fitnessTest).toEqual(test);
    expect(next.profile.levels).toEqual({ push: 2, pull: 1, legs: 1, posterior: 0, core: 0 });
  });

  it('caps the levels at 1 under 14', () => {
    const kid = apply(fresh, onboarding.setAgeAndSex(fresh, 12, 'male'));
    const test = {
      date: today,
      push: { variant: 'floor' as const, reps: 30 },
      chairStand: 30,
      bridge: 20,
      plank: null,
    };
    expect(apply(kid, onboarding.saveFitnessTest(kid, test)).state.profile.levels).toMatchObject({
      push: 1,
      legs: 1,
      posterior: 1,
    });
  });

  it('on a repeat keeps the old levels and adds the new ones from the next day', () => {
    const first = apply(
      fresh,
      onboarding.saveFitnessTest(fresh, {
        date: today,
        push: null,
        chairStand: null,
        bridge: null,
        plank: null,
      }),
    );
    const again = onboarding.saveFitnessTest(first, {
      date: '2026-11-25',
      push: { variant: 'floor', reps: 30 },
      chairStand: null,
      bridge: null,
      plank: null,
    });
    expect(again.state?.profile.levels.push).toBe(0);
    expect(again.state?.profile.levelHistory).toEqual([
      { from: '2026-11-26', levels: { push: 2, pull: 1, legs: 0, posterior: 0, core: 0 } },
    ]);
  });
});
