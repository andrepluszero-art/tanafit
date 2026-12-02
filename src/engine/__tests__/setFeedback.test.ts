import { describe, expect, it } from 'vitest';

import {
  adjustAfterSet,
  changesForNext,
  nextSetTarget,
  overrideFromSets,
  shouldDropSet,
} from '../setFeedback';

describe('adjustAfterSet', () => {
  it.each([
    [10, 10, false, 10, 'asPlanned'],
    [10, 9, false, 10, 'asPlanned'],
    [10, 8, false, 8, 'lowered'],
    [5, 4, false, 4, 'lowered'],
    [30, 24, true, 20, 'lowered'],
    [30, 25, true, 30, 'asPlanned'],
    [10, 0, false, 0, 'failed'],
  ] as const)('%i planned, %i done (timed %s)', (planned, done, timed, nextTarget, reason) => {
    expect(adjustAfterSet(planned, done, timed)).toEqual({ nextTarget, reason });
  });
});

describe('nextSetTarget', () => {
  it('follows the last set logged', () => {
    expect(nextSetTarget(10, [null, null, null], false)).toBeNull();
    expect(nextSetTarget(10, [8, null, null], false)).toEqual({ nextTarget: 8, reason: 'lowered' });
    expect(nextSetTarget(10, [8, 10, null], false)).toEqual({
      nextTarget: 10,
      reason: 'asPlanned',
    });
  });
});

describe('overrideFromSets', () => {
  it('takes the last set done', () => {
    expect(overrideFromSets(10, [10, 8, 7])).toEqual({ reps: 7 });
  });
  it('marks "easy" when every set beat the plan by 2', () => {
    expect(overrideFromSets(10, [12, 12])).toEqual({ reps: 12 });
  });
  it('has nothing for no sets or sets as planned', () => {
    expect(overrideFromSets(10, [null, null])).toBeUndefined();
    expect(overrideFromSets(10, [10, 10])).toBeUndefined();
  });
  it('marks a failure when every set was 0', () => {
    expect(overrideFromSets(10, [0, 0])).toEqual({ reps: 1, rating: 'fail' });
  });
});

describe('shouldDropSet', () => {
  const under = [
    { planned: 10, done: 8 },
    { planned: 10, done: 10 },
  ];
  const fine = [
    { planned: 10, done: 10 },
    { planned: 10, done: 9 },
  ];
  it('needs 2 sessions in a row with at least half of the exercises at 80 % or less', () => {
    expect(shouldDropSet([under, under])).toBe(true);
    expect(shouldDropSet([fine, under, under])).toBe(true);
    expect(shouldDropSet([under, fine])).toBe(false);
    expect(shouldDropSet([under])).toBe(false);
  });
});

describe('changesForNext', () => {
  const weighted = { type: 'weighted' } as const;
  const body = { type: 'reps' } as const;
  it('takes a set off after "hard", or 20 % where there is only one', () => {
    expect(changesForNext('hard', false, weighted, 3)).toEqual({ kind: 'dropSet', reason: 'hard' });
    expect(changesForNext('hard', false, weighted, 1)).toEqual({
      kind: 'fewerReps',
      reason: 'hard',
    });
  });
  it('adds a rep only to bodyweight exercises after "easy"', () => {
    expect(changesForNext('easy', false, body, 3).kind).toBe('plusOneRep');
    expect(changesForNext('easy', false, weighted, 3).kind).toBe('none');
    expect(changesForNext('ok', false, body, 3).kind).toBe('none');
  });
  it('takes a set off when under target, but never the last one', () => {
    expect(changesForNext(null, true, body, 2)).toEqual({ kind: 'dropSet', reason: 'underTarget' });
    expect(changesForNext(null, true, body, 1).kind).toBe('none');
  });
});
