import { describe, expect, it } from 'vitest';

import { bestPushAttempt, canPlan, levelsFromTest, testExerciseFor } from '../fitnessTest';
import type { FitnessTestResult, PlankVariant, PushVariant, Sex } from '../types';

const base: FitnessTestResult = {
  date: '2026-12-02',
  push: null,
  chairStand: null,
  bridge: null,
  plank: null,
};
const test = (patch: Partial<FitnessTestResult>): FitnessTestResult => ({ ...base, ...patch });
const push = (sex: Sex, variant: PushVariant, reps: number) =>
  levelsFromTest(test({ push: { variant, reps } }), sex, 30).push;
const plank = (variant: PlankVariant, seconds: number) =>
  levelsFromTest(test({ plank: { variant, seconds } }), 'male', 30).core;

describe('levelsFromTest: push-ups', () => {
  it.each([
    ['knees', 7, 0],
    ['knees', 8, 1],
    ['floor', 0, 0],
    ['floor', 1, 1],
    ['floor', 14, 1],
    ['floor', 15, 2],
    ['wall', 30, 0],
  ] as const)('man %s %i -> %i', (variant, reps, level) => {
    expect(push('male', variant, reps)).toBe(level);
  });

  it.each([
    ['knees', 4, 0],
    ['knees', 5, 1],
    ['knees', 15, 2],
    ['floor', 0, 0],
    ['floor', 4, 1],
    ['floor', 5, 2],
  ] as const)('woman %s %i -> %i', (variant, reps, level) => {
    expect(push('female', variant, reps)).toBe(level);
  });

  it('keeps the better of two attempts', () => {
    const wall = { variant: 'wall', reps: 25 } as const;
    const knees = { variant: 'knees', reps: 9 } as const;
    expect(bestPushAttempt(wall, knees, 'male')).toBe(knees);
    expect(bestPushAttempt(knees, wall, 'male')).toBe(knees);
    expect(bestPushAttempt({ variant: 'floor', reps: 0 }, knees, 'male')).toBe(knees);
  });
});

describe('levelsFromTest: other zones', () => {
  const chair = (sex: Sex, n: number) => levelsFromTest(test({ chairStand: n }), sex, 30).legs;
  const bridge = (n: number) => levelsFromTest(test({ bridge: n }), 'female', 30).posterior;

  it.each([
    ['male', 13, 0],
    ['male', 14, 1],
    ['male', 20, 2],
    ['female', 11, 0],
    ['female', 12, 1],
    ['female', 18, 2],
  ] as const)('chair stand %s %i -> %i', (sex, n, level) => {
    expect(chair(sex, n)).toBe(level);
  });

  it.each([
    [7, 0],
    [8, 1],
    [15, 2],
  ] as const)('bridge %i -> %i', (n, level) => {
    expect(bridge(n)).toBe(level);
  });

  it.each([
    ['knees', 29, 0],
    ['knees', 30, 1],
    ['floor', 9, 0],
    ['floor', 10, 1],
    ['floor', 44, 1],
    ['floor', 45, 2],
  ] as const)('plank %s %i s -> %i', (variant, seconds, level) => {
    expect(plank(variant, seconds)).toBe(level);
  });

  it('never gives 3 and derives pull from push', () => {
    const best = levelsFromTest(
      test({
        push: { variant: 'floor', reps: 99 },
        chairStand: 99,
        bridge: 99,
        plank: { variant: 'floor', seconds: 99 },
      }),
      'male',
      30,
    );
    expect(best).toEqual({ push: 2, pull: 1, legs: 2, posterior: 2, core: 2 });
    expect(levelsFromTest(test({ push: { variant: 'floor', reps: 1 } }), 'male', 30).pull).toBe(0);
  });

  it('gives 0 everywhere without a test', () => {
    const zeros = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
    expect(levelsFromTest(null, 'male', 30)).toEqual(zeros);
    expect(levelsFromTest(test({}), 'female', 30)).toEqual(zeros);
  });

  it('caps every zone at 1 under 14', () => {
    const strong = test({
      push: { variant: 'floor', reps: 99 },
      chairStand: 99,
      bridge: 99,
      plank: { variant: 'floor', seconds: 99 },
    });
    expect(Object.values(levelsFromTest(strong, 'male', 13)).every((l) => l <= 1)).toBe(true);
    expect(levelsFromTest(strong, 'male', 14).push).toBe(2);
  });
});

describe('testExerciseFor and canPlan', () => {
  it('names the canonical test exercise of a zone', () => {
    expect(testExerciseFor('push')).toBe('Pushups');
    expect(testExerciseFor('legs')).toBe('Chair_Sit_To_Stand');
    expect(testExerciseFor('posterior')).toBe('Butt_Lift_Bridge');
    expect(testExerciseFor('core')).toBe('Plank');
    expect(testExerciseFor('pull')).toBeUndefined();
  });

  it('asks for the age first, then the safety answer', () => {
    expect(canPlan({ profile: { age: null }, safety: null })).toBe('needsAge');
    expect(canPlan({ profile: { age: 30 }, safety: null })).toBe('ok');
    expect(canPlan({ profile: { age: 30 }, safety: { flagged: false } })).toBe('ok');
    expect(canPlan({ profile: { age: 30 }, safety: { flagged: true } })).toBe('safetyBlocked');
  });
});
