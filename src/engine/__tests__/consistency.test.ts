import { describe, expect, it } from 'vitest';

import { calendarDays, countInWeek, streakWeeks, weeklyCounts, weekStart } from '../consistency';

describe('weekStart', () => {
  it('returns the Monday of the Monday-to-Sunday week', () => {
    expect(weekStart('2026-12-02')).toBe('2026-11-30'); // Wednesday
    expect(weekStart('2026-11-30')).toBe('2026-11-30'); // Monday
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
  });
});

describe('countInWeek', () => {
  it('counts the dates of the week of `today`, Sunday included', () => {
    const dates = ['2026-11-29', '2026-11-30', '2026-12-03', '2026-12-06', '2026-12-07'];
    expect(countInWeek(dates, '2026-12-06')).toBe(3);
    expect(countInWeek(dates, '2026-12-01')).toBe(3);
    expect(countInWeek([], '2026-12-01')).toBe(0);
  });
});

const log = (date: string, minutes = 30, kcal: number | null = 100) => ({
  date,
  minutes,
  kcal,
  rpe: null,
});

describe('weeklyCounts', () => {
  it('splits Sunday night and Monday into different weeks and keeps empty weeks', () => {
    const logs = [log('2026-12-06', 30, 100), log('2026-12-06', 20, null), log('2026-12-07')];
    expect(weeklyCounts(logs, '2026-11-24', '2026-12-07')).toEqual([
      { week: '2026-11-23', count: 0, minutes: 0, kcal: 0 },
      { week: '2026-11-30', count: 2, minutes: 50, kcal: 100 },
      { week: '2026-12-07', count: 1, minutes: 30, kcal: 100 },
    ]);
  });
});

describe('streakWeeks', () => {
  it('ignores an empty current week', () => {
    const logs = ['2026-11-10', '2026-11-17', '2026-11-24'].map((d) => log(d));
    expect(streakWeeks(logs, '2026-12-01')).toBe(3);
  });

  it('counts the current week when it already has a workout', () => {
    const logs = ['2026-11-24', '2026-12-01'].map((d) => log(d));
    expect(streakWeeks(logs, '2026-12-02')).toBe(2);
  });

  it('stops at the first gap', () => {
    const logs = ['2026-11-03', '2026-11-17', '2026-11-24'].map((d) => log(d));
    expect(streakWeeks(logs, '2026-12-01')).toBe(2);
    expect(streakWeeks([], '2026-12-01')).toBe(0);
  });
});

describe('calendarDays', () => {
  it('counts workouts per day inside the range', () => {
    const logs = [log('2026-12-01'), log('2026-12-01'), log('2026-12-02'), log('2026-10-01')];
    expect(calendarDays(logs, '2026-11-01', '2026-12-31')).toEqual({
      '2026-12-01': 2,
      '2026-12-02': 1,
    });
  });
});
