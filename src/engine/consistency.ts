import { addDays, diffDays, weekday } from './dates';
import type { IsoDate } from './types';

/** The Monday of the Monday-to-Sunday week that contains `date`. */
export function weekStart(date: IsoDate): IsoDate {
  return addDays(date, -weekday(date));
}

/** How many of `dates` fall in the same week as `today`. */
export function countInWeek(dates: readonly IsoDate[], today: IsoDate): number {
  const start = weekStart(today);
  return dates.filter((d) => diffDays(start, d) >= 0 && diffDays(start, d) < 7).length;
}

/** The part of a workout record the consistency charts need. */
export type LoggedWorkout = {
  date: IsoDate;
  minutes: number;
  kcal: number | null;
  rpe: number | null;
};

/** One entry per week from the week of `from` to the week of `to`, empty weeks included. */
export function weeklyCounts(
  logs: readonly LoggedWorkout[],
  from: IsoDate,
  to: IsoDate,
): { week: IsoDate; count: number; minutes: number; kcal: number }[] {
  const weeks = new Map<IsoDate, { week: IsoDate; count: number; minutes: number; kcal: number }>();
  for (let w = weekStart(from); w <= weekStart(to); w = addDays(w, 7)) {
    weeks.set(w, { week: w, count: 0, minutes: 0, kcal: 0 });
  }
  for (const l of logs) {
    const entry = weeks.get(weekStart(l.date));
    if (!entry) continue;
    entry.count += 1;
    entry.minutes += l.minutes;
    entry.kcal += l.kcal ?? 0;
  }
  return [...weeks.values()];
}

/** Consecutive weeks with a workout; the current week counts only once it has one. */
export function streakWeeks(logs: readonly LoggedWorkout[], today: IsoDate): number {
  const active = new Set(logs.map((l) => weekStart(l.date)));
  let week = weekStart(today);
  if (!active.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (active.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

/** Workouts per day, for the days in `from`..`to` that have any. */
export function calendarDays(
  logs: readonly LoggedWorkout[],
  from: IsoDate,
  to: IsoDate,
): Record<IsoDate, number> {
  const days: Record<IsoDate, number> = {};
  for (const l of logs) {
    if (l.date >= from && l.date <= to) days[l.date] = (days[l.date] ?? 0) + 1;
  }
  return days;
}
