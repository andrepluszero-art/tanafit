import { describe, expect, it } from 'vitest';

import type { FitnessTestResult } from '@/engine';
import { addDays, levelsAt, levelsFromTest } from '@/engine';
import { createIntermediateSnapshot } from '@/test/intermediateSample';

import { derivePlan } from '../../derived';
import { diffPlanExercises, latestBodyWeight, planExerciseIds } from '../../selectors';
import type { Snapshot } from '../../types';
import * as settings from '../settings';

const today = '2026-10-14';
const sample = createIntermediateSnapshot(today);
const own: Snapshot = { ...sample, state: { ...sample.state, setupDone: true } };

/** Applies a patch the way the store does. */
function apply(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

describe('sex change', () => {
  const test: FitnessTestResult = {
    date: '2026-10-01',
    push: { variant: 'floor', reps: 10 },
    chairStand: 13,
    bridge: 8,
    plank: { variant: 'floor', seconds: 20 },
  };
  const withTest = (
    sex: 'male' | 'female',
    age = 30,
    history?: Snapshot['state']['profile']['levelHistory'],
  ): Snapshot => ({
    ...own,
    state: {
      ...own.state,
      fitnessTest: test,
      profile: {
        ...own.state.profile,
        sex,
        age,
        levels: levelsFromTest(test, sex, age),
        ...(history && { levelHistory: history }),
      },
    },
  });
  const tomorrow = addDays(today, 1);
  const change = (snapshot: Snapshot, sex: 'male' | 'female') =>
    apply(snapshot, settings.setSex(snapshot, sex, today)).state.profile;

  it('recomputes the levels from the saved test with the new sex, from the next day', () => {
    const male = withTest('male');
    const profile = change(male, 'female');
    expect(profile.sex).toBe('female');
    const expected = levelsFromTest(test, 'female', 30);
    expect(expected).not.toEqual(male.state.profile.levels); // the test says something else for a woman
    expect(profile.levelHistory).toEqual([{ from: tomorrow, levels: expected }]);
    // Today and the sessions already planned keep the old levels.
    expect(levelsAt(profile, today)).toEqual(male.state.profile.levels);
    expect(levelsAt(profile, tomorrow)).toEqual(expected);
  });

  it('lowers a level that came from the test, but keeps one that had risen by progression', () => {
    // A woman: push L2 from the test. Her legs had risen from the test's level 1 to 2 by progression.
    const female = withTest('female', 30, [
      { from: '2026-10-10', levels: { ...levelsFromTest(test, 'female', 30), legs: 2 } },
    ]);
    const profile = change(female, 'male');
    const levels = levelsAt(profile, tomorrow);
    expect(levels.push).toBe(levelsFromTest(test, 'male', 30).push); // lowered: it was the test's
    expect(levelsFromTest(test, 'male', 30).push).toBeLessThan(
      levelsFromTest(test, 'female', 30).push,
    );
    expect(levels.legs).toBe(2); // the higher of the new (0) and the one reached
  });

  it('applies the minor caps', () => {
    const profile = change(withTest('male', 12), 'female');
    for (const level of Object.values(levelsAt(profile, tomorrow)))
      expect(level).toBeLessThanOrEqual(1);
  });

  it('changes only the sex without a test, or when the levels do not change', () => {
    const noTest = apply(own, settings.setSex(own, 'female', today)).state;
    expect(noTest.profile.sex).toBe('female');
    expect(noTest.profile.levelHistory).toBeUndefined();
    const same = {
      ...withTest('male'),
      state: {
        ...withTest('male').state,
        fitnessTest: { ...test, push: null, chairStand: null, bridge: null, plank: null },
      },
    };
    expect(change(same, 'female').levelHistory).toBeUndefined();
    expect(settings.setSex(own, own.state.profile.sex, today)).toEqual({});
  });
});

describe('profile', () => {
  it('merges changes and ends the sample mode', () => {
    const next = apply(sample, settings.setProfile(sample, { age: 41, sex: 'female' })).state;
    expect(next.profile).toEqual({ ...sample.state.profile, age: 41, sex: 'female' });
    expect(next.setupDone).toBe(true);
    expect(sample.state.setupDone).toBe(false); // the input is not mutated
  });

  it('replaces the sample weight with the first real one', () => {
    const next = apply(sample, settings.setBodyWeight(sample, 72.5, today)).state;
    expect(next.bodyWeights).toEqual([{ date: today, kg: 72.5 }]);
    expect(next.setupDone).toBe(true);
  });

  it('keeps earlier entries and replaces today once the profile is the user’s own', () => {
    const logged = {
      ...own,
      state: {
        ...own.state,
        bodyWeights: [
          { date: '2026-10-01', kg: 81 },
          { date: today, kg: 80 },
        ],
      },
    };
    expect(apply(logged, settings.setBodyWeight(logged, 79.4, today)).state.bodyWeights).toEqual([
      { date: '2026-10-01', kg: 81 },
      { date: today, kg: 79.4 },
    ]);
  });
});

describe('load scale', () => {
  it('clamps to 40–130 % and rounds to whole percent', () => {
    const scale = (value: number) => apply(own, settings.setLoadScale(own, value)).state.loadScale;
    expect(scale(0.85)).toBe(0.85);
    expect(scale(0.1)).toBe(0.4);
    expect(scale(2)).toBe(1.3);
    expect(scale(0.8500001)).toBe(0.85);
  });

  it('nudges without accumulating rounding errors', () => {
    let snapshot = own;
    for (let i = 0; i < 3; i++) snapshot = apply(snapshot, settings.nudgeLoadScale(snapshot, -0.1));
    expect(snapshot.state.loadScale).toBe(0.7);
    for (let i = 0; i < 20; i++)
      snapshot = apply(snapshot, settings.nudgeLoadScale(snapshot, 0.05));
    expect(snapshot.state.loadScale).toBe(1.3);
  });
});

describe('schedule', () => {
  it('toggles training days and keeps them sorted', () => {
    const added = apply(own, settings.toggleTrainingDay(own, 1));
    expect(added.state.schedule.days).toEqual([0, 1, 2, 4]);
    expect(apply(added, settings.toggleTrainingDay(added, 0)).state.schedule.days).toEqual([
      1, 2, 4,
    ]);
  });

  it('changes the session length', () => {
    expect(apply(own, settings.setSessionMinutes(own, 60)).state.schedule.minutes).toBe(60);
  });

  it('moves the plan without ending the sample mode', () => {
    const next = apply(sample, settings.setPlanShape(sample, { weeks: 8, deload: false })).state;
    expect(next.schedule).toMatchObject({ weeks: 8, deload: false, days: [0, 2, 4] });
    expect(next.setupDone).toBe(false);
  });
});

describe('focus', () => {
  it('stores the muscles to favor and ends the sample mode', () => {
    const next = apply(sample, settings.setFocus(sample, ['chest', 'back'])).state;
    expect(next.focus).toEqual(['chest', 'back']);
    expect(next.setupDone).toBe(true);
  });
});

describe('equipment', () => {
  it('toggles an item on and off', () => {
    const on = apply(own, settings.toggleEquipment(own, 'kb'));
    expect(on.state.equipment.kb).toBe(true);
    expect(apply(on, settings.toggleEquipment(on, 'kb')).state.equipment.kb).toBe(false);
  });

  it('merges equipment configuration', () => {
    const next = apply(own, settings.setEquipmentConfig(own, { db: [5, 10] })).state;
    expect(next.equipmentConfig.db).toEqual([5, 10]);
    expect(next.equipmentConfig.bb).toEqual(own.state.equipmentConfig.bb);
  });
});

describe('selectors', () => {
  it('finds the latest body weight', () => {
    expect(latestBodyWeight([])).toBeUndefined();
    expect(
      latestBodyWeight([
        { date: '2026-10-05', kg: 80 },
        { date: '2026-10-12', kg: 79 },
        { date: '2026-10-01', kg: 81 },
      ]),
    ).toEqual({ date: '2026-10-12', kg: 79 });
  });

  it('lists the exercises of a plan once each', () => {
    const ids = planExerciseIds(derivePlan(own.state).plan);
    expect(ids[0]).toBe('Goblet_Squat');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('reports which exercises a change added to and removed from the plan', () => {
    const before = derivePlan(own.state).plan;
    const withBarbell = apply(own, settings.toggleEquipment(own, 'bb')).state;
    const diff = diffPlanExercises(before, derivePlan(withBarbell).plan);
    expect(diff.added).toContain('Barbell_Deadlift');
    expect(diff.removed.length).toBeGreaterThan(0);
    expect(diffPlanExercises(before, before)).toEqual({ added: [], removed: [] });
  });
});

describe('personal plan', () => {
  const day = (name: string) => ({
    weekday: 2,
    name,
    items: [{ exerciseId: 'Pushups', sets: 3, repsMin: 8, repsMax: 12, rest: 90 }],
  });

  it('switches the plan mode', () => {
    expect(apply(own, settings.setPlanMode(own, 'custom')).state.planMode).toBe('custom');
  });

  it('drops the days trained together that the new mode does not have', () => {
    // Monday, Wednesday and Friday in the generated plan; only Wednesday in the personal one.
    const entry = {
      personId: 'p2' as const,
      name: 'G',
      since: today,
      pairDays: [0, 2, 4],
      active: true,
    };
    const paired: Snapshot = { ...own, state: { ...own.state, partner: entry } };
    const saved = apply(paired, settings.saveCustomDay(paired, day('A')));
    const custom = apply(saved, settings.setPlanMode(saved, 'custom'));
    expect(custom.state.partner?.pairDays).toEqual([2]);
    // Back to the generated plan: nothing comes back by itself, nothing is lost that was not already gone.
    expect(apply(custom, settings.setPlanMode(custom, 'auto')).state.partner?.pairDays).toEqual([
      2,
    ]);
    expect(apply(own, settings.setPlanMode(own, 'custom')).state.partner).toBeUndefined();
  });

  it('keeps one day per weekday: saving again replaces it', () => {
    const first = apply(own, settings.saveCustomDay(own, day('A')));
    const second = apply(first, settings.saveCustomDay(first, day('B')));
    expect(second.state.customPlan.map((d) => d.name)).toEqual(['B']);
  });

  it('deletes a day', () => {
    const saved = apply(own, settings.saveCustomDay(own, day('A')));
    expect(apply(saved, settings.deleteCustomDay(saved, 2)).state.customPlan).toEqual([]);
  });
});
