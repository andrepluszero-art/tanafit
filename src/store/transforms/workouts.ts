import {
  type CardioActivity,
  type EndFeedback,
  estimateKcal,
  type Intensity,
  intensityFromRpe,
  type IsoDate,
  MET,
  toIsoDate,
} from '@/engine';

import type { WorkoutLog } from '../schema';
import { latestBodyWeight } from '../selectors';
import type { Patch, Snapshot } from '../types';
import { toggleSessionDone } from './sessions';

type Start =
  { kind: 'strength'; sessionId: IsoDate } | { kind: 'cardio'; activity: CardioActivity };

/** Starts the clock. Only the start time is stored: elapsed time is always derived from it. */
export function startWorkout({ state }: Snapshot, what: Start, now: number): Patch {
  return { state: { ...state, active: { ...what, startedAt: now } } };
}

export function cancelWorkout({ state }: Snapshot): Patch {
  return { state: { ...state, active: null } };
}

/**
 * Throws a started workout away: the clock, and everything logged for the session (sets, the edits
 * and ratings they produced, history entries, an easier-variant swap made in it), so that none of it
 * counts for progression or levels.
 */
export function discardWorkout({ state, history, setLogs }: Snapshot, sessionId: IsoDate): Patch {
  const { [sessionId]: _dropped, ...logs } = setLogs;
  const swaps = state.easierSwaps?.filter((w) => w.from !== sessionId);
  return {
    state: {
      ...state,
      active: null,
      overrides: Object.fromEntries(
        Object.entries(state.overrides).filter(([key]) => !key.endsWith(`|${sessionId}`)),
      ),
      ...(swaps && { easierSwaps: swaps }),
    },
    setLogs: logs,
    history: history.filter((entry) => entry.sessionId !== sessionId),
  };
}

/** An unrated workout counts as moderate. */
function kcalFor(
  s: Snapshot,
  met: (intensity: Intensity) => number,
  minutes: number,
  rpe: number | null,
): number | null {
  const kg = latestBodyWeight(s.state.bodyWeights)?.kg ?? null;
  return estimateKcal(met(rpe === null ? 'moderate' : intensityFromRpe(rpe)), kg, minutes);
}

const upsert = (workouts: readonly WorkoutLog[], log: WorkoutLog): WorkoutLog[] => [
  ...workouts.filter((w) => w.id !== log.id),
  log,
];

/**
 * Ends the running workout and records it. A strength session is also marked
 * as done, unless it already was. `minutes` overrides the measured time.
 */
export function finishWorkout(
  s: Snapshot,
  a: { now: number; rpe: number | null; km?: number; minutes?: number; label?: string },
): Patch {
  const { active } = s.state;
  if (!active) return {};
  const minutes = a.minutes ?? Math.max(1, Math.round((a.now - active.startedAt) / 60_000));
  const date = toIsoDate(new Date(active.startedAt));
  const cleared: Snapshot = { ...s, state: { ...s.state, active: null } };

  if (active.kind === 'strength' && active.sessionId) {
    const log: WorkoutLog = {
      id: `s:${active.sessionId}`,
      kind: 'strength',
      date,
      startedAt: active.startedAt,
      minutes,
      sessionId: active.sessionId,
      rpe: a.rpe,
      kcal: kcalFor(s, (i) => MET.strength[i], minutes, a.rpe),
      ...(a.label && { label: a.label }),
    };
    const workouts = upsert(s.workouts, log);
    if (s.state.done[active.sessionId]) return { state: cleared.state, workouts };
    return { ...toggleSessionDone(cleared, active.sessionId), workouts };
  }

  const activity = active.activity ?? 'run';
  const log: WorkoutLog = {
    id: `c:${active.startedAt}`,
    kind: 'cardio',
    date,
    startedAt: active.startedAt,
    minutes,
    activity,
    ...(a.km !== undefined && { km: a.km }),
    rpe: a.rpe,
    kcal: kcalFor(s, (i) => MET.cardio[activity][i], minutes, a.rpe),
    ...(a.label && { label: a.label }),
  };
  return { state: cleared.state, workouts: upsert(s.workouts, log) };
}

/** RPE used for kcal and charts after "Facile / Giusto / Duro". stima (spec v2 §7.2) */
export const FEEDBACK_RPE: Record<EndFeedback, number> = { easy: 3, ok: 6, hard: 9 };

/** Rewrites RPE and kcal of a saved strength workout from the end-of-session answer. */
export function rateStrengthWorkout(
  s: Snapshot,
  sessionId: IsoDate,
  feedback: EndFeedback | null,
): Patch {
  const log = s.workouts.find((w) => w.id === `s:${sessionId}`);
  if (!log) return {};
  const rpe = feedback === null ? null : FEEDBACK_RPE[feedback];
  return {
    workouts: upsert(s.workouts, {
      ...log,
      rpe,
      kcal: kcalFor(s, (i) => MET.strength[i], log.minutes, rpe),
    }),
  };
}

/**
 * Adds the cool-down done after a strength workout was saved to its duration (and so to kcal).
 * `minutes` is the time actually spent: rounded, at least 1, at most `maxMinutes`. It is added once.
 */
export function addCoolDown(
  s: Snapshot,
  sessionId: IsoDate,
  minutes: number,
  maxMinutes: number,
): Patch {
  const log = s.workouts.find((w) => w.id === `s:${sessionId}`);
  if (!log || log.coolDown !== undefined) return {};
  const added = Math.min(Math.max(1, Math.round(maxMinutes)), Math.max(1, Math.round(minutes)));
  const total = log.minutes + added;
  return {
    workouts: upsert(s.workouts, {
      ...log,
      minutes: total,
      coolDown: added,
      kcal: kcalFor(s, (i) => MET.strength[i], total, log.rpe),
    }),
  };
}

/** Records a cardio session done earlier, without a timer. */
export function logCardio(
  s: Snapshot,
  a: {
    activity: CardioActivity;
    date: IsoDate;
    minutes: number;
    km?: number;
    rpe: number | null;
    label?: string;
  },
): Patch {
  const [y = 0, m = 1, d = 1] = a.date.split('-').map(Number);
  // Noon of that day: a stable moment that cannot fall on the neighbouring date.
  const startedAt = new Date(y, m - 1, d, 12).getTime();
  const log: WorkoutLog = {
    // Random suffix: several entries on the same day must not overwrite each other.
    id: `c:${startedAt}-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'cardio',
    date: a.date,
    startedAt,
    minutes: a.minutes,
    activity: a.activity,
    ...(a.km !== undefined && { km: a.km }),
    rpe: a.rpe,
    kcal: kcalFor(s, (i) => MET.cardio[a.activity][i], a.minutes, a.rpe),
    ...(a.label && { label: a.label }),
  };
  return { workouts: upsert(s.workouts, log) };
}
