import type { Exercise } from '@/data/schema';

import type { EndFeedback, LoadedSession, NextSessionChange, Override } from './types';

/** Reps or seconds taken off a single remaining set after "hard": stima (spec v2 §7.2). */
export const HARD_CUT = 0.2;

export type SetAdjustment = { nextTarget: number; reason: 'asPlanned' | 'lowered' | 'failed' };

/**
 * What the next sets of an exercise should aim for after a set. At or below
 * 80 % of the plan they drop to what was done (timed: rounded down to 5 s);
 * 0 means failure. stima (spec v2 §7.2)
 */
export function adjustAfterSet(planned: number, done: number, timed: boolean): SetAdjustment {
  if (done <= 0) return { nextTarget: 0, reason: 'failed' };
  // Integer comparison: done <= 0.8 × planned without float surprises.
  if (done * 5 > planned * 4) return { nextTarget: planned, reason: 'asPlanned' };
  return { nextTarget: timed ? Math.max(5, Math.floor(done / 5) * 5) : done, reason: 'lowered' };
}

/** The target of the next set given the sets logged so far; null before the first one. */
export function nextSetTarget(
  planned: number,
  logs: readonly (number | null)[],
  timed: boolean,
): SetAdjustment | null {
  const last = [...logs].reverse().find((reps) => reps !== null);
  return last === undefined || last === null ? null : adjustAfterSet(planned, last, timed);
}

/**
 * The engine override that follows from the sets really done: the reps (or
 * seconds) of the last set done, "fail" when every set done was 0. Nothing when no set was logged or
 * the last set was as planned.
 */
export function overrideFromSets(
  planned: number,
  done: readonly (number | null)[],
): Override | undefined {
  const sets = done.filter((reps): reps is number => reps !== null);
  const last = sets.at(-1);
  if (last === undefined) return undefined;
  if (sets.every((reps) => reps <= 0)) return { reps: 1, rating: 'fail' };
  // Extra reps count only as the real reps: no "easy" rating on top, so they are not
  // counted twice and cannot push the load up beyond what 2-per-2 allows (spec v2 §7.2).
  if (last === planned) return undefined;
  return { reps: Math.max(1, last) };
}

/**
 * True when the last 2 sessions each had at least half of their exercises at
 * or below 80 % of the plan: the next session gets one set fewer per
 * exercise. stima (spec v2 §7.2)
 */
export function shouldDropSet(recent: readonly { planned: number; done: number }[][]): boolean {
  const last = recent.slice(-2);
  return (
    last.length === 2 &&
    last.every(
      (session) =>
        session.length > 0 &&
        session.filter((r) => r.done * 5 <= r.planned * 4).length * 2 >= session.length,
    )
  );
}

/**
 * What changes for one exercise in the next session actually done.
 * "Hard" and the under-target rule take a set off (never below 1; a single
 * set loses 20 % of reps or seconds after "hard"); "easy" adds one rep, or 5 s
 * if timed, to bodyweight exercises only. stima (spec v2 §7.2)
 */
export function changesForNext(
  feedback: EndFeedback | null,
  underTarget: boolean,
  exercise: Pick<Exercise, 'type'>,
  sets: number,
): NextSessionChange {
  if (feedback === 'hard') return { kind: sets > 1 ? 'dropSet' : 'fewerReps', reason: 'hard' };
  if (underTarget) return { kind: sets > 1 ? 'dropSet' : 'none', reason: 'underTarget' };
  if (feedback === 'easy' && exercise.type !== 'weighted')
    return { kind: 'plusOneRep', reason: 'easy' };
  return { kind: 'none', reason: 'easy' };
}

/**
 * The changes planned for the first session after `afterId` that is neither
 * done nor skipped, with the exercises they apply to, for the end-of-session
 * summary.
 */
export function changesAfter(
  sessions: readonly LoadedSession[],
  afterId: string,
  flags: { done: Partial<Record<string, true>>; skipped: Partial<Record<string, true>> },
):
  | { session: LoadedSession; changes: { exerciseId: string; change: NextSessionChange }[] }
  | undefined {
  const from = sessions.findIndex((s) => s.id === afterId);
  const session = sessions.slice(from + 1).find((s) => !flags.done[s.id] && !flags.skipped[s.id]);
  if (!session) return undefined;
  const changes = session.items.flatMap((item) =>
    item.change && item.change.kind !== 'none'
      ? [{ exerciseId: item.exerciseId, change: item.change }]
      : [],
  );
  return { session, changes };
}
