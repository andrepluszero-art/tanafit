import { describe, expect, it } from 'vitest';

import {
  bestPushAttempt,
  canPlan,
  capacityFromTest,
  levelsAt,
  levelsFromTest,
  testExerciseFor,
} from '../fitnessTest';
import { levelChanges, levelUp } from '../levels';
import { computeLoads } from '../loads';
import { buildPlan } from '../plan';
import type {
  FitnessTestResult,
  HistoryEntry,
  PlankVariant,
  PushVariant,
  Sex,
  Zone,
  ZoneLevel,
} from '../types';
import { catalog, makeInput } from './helpers';

const pull = (sex: Sex, variant: 'pullup' | 'row', reps: number, age = 30) =>
  levelsFromTest(test({ push: { variant: 'floor', reps: 99 }, pull: { variant, reps } }), sex, age)
    .pull;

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

describe('levelsFromTest: pull-up bar test (provisional thresholds)', () => {
  it.each([
    ['pullup', 0, 0],
    ['pullup', 1, 1],
    ['pullup', 4, 1],
    ['pullup', 5, 2],
    ['row', 0, 0],
    ['row', 4, 0],
    ['row', 5, 1],
    ['row', 99, 1],
  ] as const)('man %s %i -> %i', (variant, reps, level) => {
    expect(pull('male', variant, reps)).toBe(level);
  });

  it.each([
    ['pullup', 1, 1],
    ['pullup', 2, 1],
    ['pullup', 3, 2],
    ['row', 2, 0],
    ['row', 3, 1],
    ['row', 99, 1],
  ] as const)('woman %s %i -> %i', (variant, reps, level) => {
    expect(pull('female', variant, reps)).toBe(level);
  });

  it('is independent of the push-ups when done, and at most 1 under 14', () => {
    const weakPush = test({
      push: { variant: 'wall', reps: 3 },
      pull: { variant: 'pullup', reps: 8 },
    });
    expect(levelsFromTest(weakPush, 'male', 30).pull).toBe(2);
    expect(pull('male', 'pullup', 20, 13)).toBe(1);
  });

  it('not asked (no bar, old data) the pull is push - 1, minimum 0; skipped it is 0', () => {
    const levels = (patch: Partial<FitnessTestResult>) => levelsFromTest(test(patch), 'male', 30);
    expect(levels({ push: { variant: 'floor', reps: 15 } }).pull).toBe(1);
    expect(levels({ push: { variant: 'floor', reps: 15 }, pull: null }).pull).toBe(0);
    expect(levels({ push: { variant: 'floor', reps: 1 }, pull: null }).pull).toBe(0);
    expect(levels({ pull: null }).pull).toBe(0);
  });

  it('starts the capacity of the pull chain from the measured exercise', () => {
    const exercise = (id: string) => catalog.byId.get(id)!;
    const measured = test({ pull: { variant: 'pullup', reps: 5 } });
    expect(capacityFromTest(exercise('Pullups'), measured)).toBe(5);
    expect(capacityFromTest(exercise('Chin-Up'), measured)).toBe(7.5);
    expect(capacityFromTest(exercise('Inverted_Row'), measured)).toBe(11.25);
    const rows = test({ pull: { variant: 'row', reps: 10 } });
    expect(capacityFromTest(exercise('Inverted_Row'), rows)).toBe(10);
    expect(capacityFromTest(exercise('Chin-Up'), rows)).toBeUndefined();
    expect(capacityFromTest(exercise('Pullups'), rows)).toBeUndefined();
    expect(capacityFromTest(exercise('Towel_Row'), rows)).toBeCloseTo(15);
    expect(capacityFromTest(exercise('Pullups'), test({}))).toBeUndefined();
  });
});

describe('capacityFromTest: never towards harder variants than the one tested', () => {
  const exercise = (id: string) => catalog.byId.get(id)!;
  it('push: wall and knee results do not reach the floor push-up', () => {
    const wall = test({ push: { variant: 'wall', reps: 25 } });
    expect(capacityFromTest(exercise('Wall_Push-Up'), wall)).toBe(25);
    expect(capacityFromTest(exercise('Knee_Push-Up'), wall)).toBeUndefined();
    const knees = test({ push: { variant: 'knees', reps: 20 } });
    expect(capacityFromTest(exercise('Pushups'), knees)).toBeUndefined();
    expect(capacityFromTest(exercise('Wall_Push-Up'), knees)).toBeGreaterThan(20);
    const floor = test({ push: { variant: 'floor', reps: 10 } });
    expect(capacityFromTest(exercise('Knee_Push-Up'), floor)).toBeCloseTo(15);
  });
  it('plank: the knee plank does not reach the plank', () => {
    const knees = test({ plank: { variant: 'knees', seconds: 40 } });
    expect(capacityFromTest(exercise('Plank'), knees)).toBeUndefined();
    expect(capacityFromTest(exercise('Knee_Plank'), knees)).toBe(40);
  });
});

describe('plan after a test with inverted rows only', () => {
  const planFor = (reps: number) => {
    const result = test({
      push: { variant: 'floor', reps: 15 },
      pull: { variant: 'row', reps },
    });
    const input = makeInput({
      fitnessTest: result,
      profile: { ...makeInput().profile, levels: levelsFromTest(result, 'male', 30) },
    });
    return computeLoads(buildPlan(input, catalog), input, catalog)
      .sessions.flatMap((s) => s.items)
      .map((i) => i.exerciseId);
  };
  it('prescribes neither Chin-Up nor Pullups to who did 0 pull-ups and 25 rows', () => {
    const ids = planFor(25);
    expect(ids).not.toContain('Chin-Up');
    expect(ids).not.toContain('Pullups');
  });
  it('prescribes the inverted row itself to who did 12 rows (at least the minimum of its range)', () => {
    const ids = planFor(12);
    expect(ids).toContain('Inverted_Row');
    expect(ids).not.toContain('Towel_Row');
    expect(ids).not.toContain('Chin-Up');
    expect(ids).not.toContain('Pullups');
  });
  it('keeps the easier towel row for who did fewer rows than the minimum of the range', () => {
    const ids = planFor(3);
    expect(ids).not.toContain('Inverted_Row');
    expect(ids).toContain('Towel_Row');
  });
});

describe('plan after a test with floor push-ups at level 1', () => {
  const idsFor = (reps: number) => {
    const result = test({ push: { variant: 'floor', reps } });
    const levels = levelsFromTest(result, 'male', 30);
    const input = makeInput({ fitnessTest: result, profile: { ...makeInput().profile, levels } });
    // The horizontal push slot of the first week: the one the test decides.
    return computeLoads(buildPlan(input, catalog), input, catalog)
      .sessions.filter((s) => s.week === 0)
      .flatMap((s) => s.items)
      .filter((i) => i.pattern === 'push_horizontal');
  };

  it('gives the easier variant to a man whose working sets would fall under the range (8 measured)', () => {
    const ids = idsFor(8).map((i) => i.exerciseId);
    expect(ids).not.toContain('Pushups');
    expect(ids).toContain('Knee_Push-Up');
  });

  it('gives the push-up itself when the measured reps leave the range minimum (11 measured)', () => {
    const items = idsFor(11);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.exerciseId === 'Pushups')).toBe(true);
    for (const item of items)
      if (item.prescription.type === 'reps')
        expect(item.prescription.reps).toBeGreaterThanOrEqual(item.reps.min);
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
    expect(canPlan({ profile: { age: 30 }, safety: null })).toBe('needsSafety');
    expect(canPlan({ profile: { age: 30 }, safety: { flagged: false } })).toBe('ok');
    expect(canPlan({ profile: { age: 30 }, safety: { flagged: true } })).toBe('safetyBlocked');
  });
});

describe('levelsAt: under 14', () => {
  const twos: Record<Zone, ZoneLevel> = { push: 2, pull: 2, legs: 2, posterior: 2, core: 2 };
  it('caps every zone at level 1, also after a level-up', () => {
    const history = [{ from: '2026-12-05', levels: { ...twos, push: 3 as const } }];
    const profile = { levels: twos, levelHistory: history };
    expect(levelsAt({ ...profile, age: 12 }, '2026-12-01')).toEqual({
      push: 1,
      pull: 1,
      legs: 1,
      posterior: 1,
      core: 1,
    });
    expect(levelsAt({ ...profile, age: 12 }, '9999-12-31').push).toBe(1);
    expect(levelsAt({ ...profile, age: 14 }, '9999-12-31').push).toBe(3);
    expect(levelsAt(profile, '2026-12-01')).toEqual(twos);
  });
});

describe('levelUp: entries without logged sets', () => {
  const zeros: Record<Zone, ZoneLevel> = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
  const person = { levels: zeros, age: 30, goal: 'hypertrophy' as const, equipment: {} };
  const row = (date: string, assumed?: true): HistoryEntry => ({
    sessionId: date,
    exerciseId: 'Wall_Push-Up',
    date,
    weight: null,
    reps: 8,
    sets: 2,
    capacity: 10,
    rating: null,
    ...(assumed && { assumed }),
  });

  it('does not count entries recorded at the planned reps without any logged set', () => {
    expect(levelUp(person, [row('2026-12-01', true), row('2026-12-03', true)], catalog)).toEqual(
      zeros,
    );
    expect(levelUp(person, [row('2026-12-01'), row('2026-12-03', true)], catalog)).toEqual(zeros);
    expect(levelUp(person, [row('2026-12-01'), row('2026-12-03')], catalog).push).toBe(1);
  });
});

describe('levelUp', () => {
  const zeros: Record<Zone, ZoneLevel> = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
  const person = (levels = zeros, age: number | null = 30) => ({
    levels,
    age,
    goal: 'hypertrophy' as const,
    equipment: {},
  });
  const done = (exerciseId: string, date: string, reps: number): HistoryEntry => ({
    sessionId: date,
    exerciseId,
    date,
    weight: null,
    reps,
    sets: 2,
    capacity: 10,
    rating: null,
  });
  // Hypertrophy compound range.min is 6; Wall_Push-Up is the level-0 push exercise.
  const wall = (date: string, reps: number) => done('Wall_Push-Up', date, reps);

  it('raises a zone by one level after two sessions at the range minimum', () => {
    const history = [wall('2026-12-01', 6), wall('2026-12-03', 8)];
    expect(levelUp(person(), history, catalog)).toEqual({ ...zeros, push: 1 });
  });

  it('changes nothing after one session, or when the last one is below the minimum', () => {
    expect(levelUp(person(), [wall('2026-12-03', 8)], catalog)).toEqual(zeros);
    expect(levelUp(person(), [wall('2026-12-01', 8), wall('2026-12-03', 5)], catalog)).toEqual(
      zeros,
    );
  });

  it('never goes above level 1 under 14, nor above 3', () => {
    const ones = { ...zeros, push: 1 as const };
    const history = [
      done('Knee_Push-Up', '2026-12-01', 10),
      done('Knee_Push-Up', '2026-12-03', 10),
    ];
    expect(levelUp(person(ones, 13), history, catalog).push).toBe(1);
    expect(levelUp(person(ones, 30), history, catalog).push).toBe(2);
    const threes = { ...zeros, push: 3 as const };
    expect(levelUp(person(threes, 30), history, catalog).push).toBe(3);
  });
});

describe('levelUp: chain exercise not doable', () => {
  const zeros: Record<Zone, ZoneLevel> = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
  const row = (id: string, date: string): HistoryEntry => ({
    sessionId: date,
    exerciseId: id,
    date,
    weight: null,
    reps: 10,
    sets: 2,
    capacity: 10,
    rating: null,
  });
  const person = (equipment: Record<string, boolean>) => ({
    levels: zeros,
    age: 30,
    goal: 'hypertrophy' as const,
    equipment,
  });
  const history = [
    row('One-Arm_Dumbbell_Row', '2026-12-01'),
    row('One-Arm_Dumbbell_Row', '2026-12-03'),
  ];

  it('without a towel a doable beginner pull exercise raises the zone', () => {
    expect(levelUp(person({ db: true }), history, catalog).pull).toBe(1);
  });

  it('with the towel only the towel row counts, as before', () => {
    expect(levelUp(person({ db: true, towel: true }), history, catalog).pull).toBe(0);
  });
});

describe('levelUp: 14-17 year olds and holds', () => {
  const zeros: Record<Zone, ZoneLevel> = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
  const person = (age: number) => ({
    levels: zeros,
    age,
    goal: 'hypertrophy' as const,
    equipment: {},
  });
  const wall = (date: string, reps: number): HistoryEntry => ({
    sessionId: date,
    exerciseId: 'Wall_Push-Up',
    date,
    weight: null,
    reps,
    sets: 2,
    capacity: 10,
    rating: null,
  });

  it('needs 3 sessions in a row between 14 and 17 (2 are enough for adults)', () => {
    const two = [wall('2026-12-01', 8), wall('2026-12-03', 8)];
    expect(levelUp(person(16), two, catalog).push).toBe(0);
    expect(levelUp(person(16), [wall('2026-11-29', 8), ...two], catalog).push).toBe(1);
    expect(levelUp(person(30), two, catalog).push).toBe(1);
  });

  it('counts a hold from 15 seconds, whatever the rep range', () => {
    const plank = (date: string, seconds: number): HistoryEntry => ({
      ...wall(date, seconds),
      exerciseId: 'Knee_Plank',
    });
    expect(
      levelUp(person(30), [plank('2026-12-01', 14), plank('2026-12-03', 20)], catalog).core,
    ).toBe(0);
    expect(
      levelUp(person(30), [plank('2026-12-01', 15), plank('2026-12-03', 20)], catalog).core,
    ).toBe(1);
  });

  it('counts only the sessions after the zone changed level', () => {
    const history = [wall('2026-12-01', 8), wall('2026-12-03', 8)];
    const now = {
      ...person(30),
      levels: { ...zeros, push: 1 as const },
      levelHistory: [{ from: '2026-12-04', levels: { ...zeros, push: 1 as const } }],
    };
    expect(levelsAt(now, '2026-12-03').push).toBe(1);
    expect(levelsAt({ ...now, levels: zeros }, '2026-12-03').push).toBe(0);
    const knee = (date: string): HistoryEntry => ({
      ...wall(date, 10),
      exerciseId: 'Knee_Push-Up',
    });
    const old = [knee('2026-12-01'), knee('2026-12-03')];
    expect(levelUp({ ...now, levels: zeros }, old, catalog).push).toBe(1);
    expect(levelUp({ ...now, levels: zeros }, [...old, ...history], catalog).push).toBe(1);
  });
});

describe('levelChanges', () => {
  it('names the zone, the levels and the exercise that changes', () => {
    const zeros: Record<Zone, ZoneLevel> = { push: 0, pull: 0, legs: 0, posterior: 0, core: 0 };
    const input = makeInput({ equipment: {} });
    const changes = levelChanges(zeros, { ...zeros, push: 1 }, catalog, input);
    expect(changes).toEqual([
      {
        zone: 'push',
        from: 0,
        to: 1,
        oldExerciseId: 'Wall_Push-Up',
        newExerciseId: 'Knee_Push-Up',
      },
    ]);
    expect(levelChanges(zeros, zeros, catalog, input)).toEqual([]);
  });
});
