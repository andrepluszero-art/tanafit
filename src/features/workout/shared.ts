import type { Exercise } from '@/data';
import { type LoadedItem, type LoadedSession, mergeSessions, warmUpSeconds } from '@/engine';
import { CATALOG, type SetLogs } from '@/store';

/**
 * A duration longer than this many times the planned minutes is a workout left open, not a
 * real one: it is cut there. stima (spec v2 §7.2: no rule given, most prudent choice).
 */
const MAX_DURATION_FACTOR = 2;

/** The minutes of a finished workout: measured from its start, at least 1, cut at twice the plan. */
export const clampMinutes = (startedAt: number, planned: number) =>
  Math.min(
    Math.max(1, planned) * MAX_DURATION_FACTOR,
    Math.max(1, Math.round((Date.now() - startedAt) / 60_000)),
  );

/**
 * The planned minutes of a session with its warm-up, which is outside the chosen minutes but
 * inside the clock of the workout: the base of the cap on the saved duration. In a pair the longer
 * session counts and the warm-up is the one of both.
 */
export const plannedWithWarmUp = (session: LoadedSession, partnerSession?: LoadedSession) =>
  Math.max(session.minutes, partnerSession?.minutes ?? 0) +
  Math.ceil(
    warmUpSeconds(partnerSession ? mergeSessions(session, partnerSession) : session, CATALOG) / 60,
  );

/** What was logged for each set of an exercise of a session; null where nothing was. */
export const logsOf = (logs: SetLogs, sessionId: string, item: LoadedItem) =>
  Array.from({ length: item.sets }, (_, i) => logs[sessionId]?.[item.exerciseId]?.[i] ?? null);

/**
 * The exercises of a session with no set logged at all: a workout saved "as it is" must not count
 * them as done (they are passed as skipped, so they leave no record).
 */
export const neverStarted = (session: LoadedSession, logs: SetLogs): string[] =>
  session.items
    .filter((item) => logsOf(logs, session.id, item).every((done) => done === null))
    .map((item) => item.exerciseId);

/** The easier variant of an exercise, if the user has what it needs. */
export function easierVariant(
  exercise: Exercise,
  owned: Record<string, boolean | undefined>,
): Exercise | undefined {
  const id = exercise.progression?.easier;
  const variant = id ? CATALOG.byId.get(id) : undefined;
  return variant?.equipment.some((alternative) => alternative.every((gear) => owned[gear]))
    ? variant
    : undefined;
}

/** Timed sets are picked in steps of this many seconds when the target is above `COARSE_FROM`. stima */
const SECONDS_STEP = 5;
const COARSE_FROM = 20;

/** The numbers of the grid: up to the target ("fewer") or above it ("more"), in steps for long holds. */
export function pickOptions(target: number, max: number, timed: boolean, more: boolean): number[] {
  const step = timed && target > COARSE_FROM ? SECONDS_STEP : 1;
  const values: number[] = [];
  if (more) {
    for (let v = (Math.floor(target / step) + 1) * step; v <= max; v += step) values.push(v);
  } else {
    for (let v = 0; v < target; v += step) values.push(v);
    values.push(target);
  }
  return values;
}
