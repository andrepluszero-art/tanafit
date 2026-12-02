import {
  type EndFeedback,
  type HistoryEntry,
  historyEntry,
  type IsoDate,
  type Override,
  overrideFromSets,
  overrideKey,
} from '@/engine';

import { derivePlan } from '../derived';
import type { AppState } from '../schema';
import { completedSets } from '../selectors';
import type { Patch, SetLogs, Snapshot } from '../types';
import { recordSession, withLevelUp } from './sessions';

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

function replaceEntry(
  history: readonly HistoryEntry[],
  sessionId: string,
  exerciseId: string,
  entry: HistoryEntry | undefined,
): HistoryEntry[] {
  const others = history.filter(
    (candidate) => !(candidate.sessionId === sessionId && candidate.exerciseId === exerciseId),
  );
  return entry ? [...others, entry] : others;
}

/** The most reps (or seconds) a single set can hold, whatever the plan says. */
const MAX_SET = 60;

/**
 * What was planned for an exercise as calculated without the user's own
 * numbers for it, so that logging a set never feeds on its own result.
 */
function plannedOf(state: AppState, sessionId: IsoDate, exerciseId: string): number | undefined {
  const key = overrideKey(exerciseId, sessionId);
  const bare =
    key in state.overrides ? { ...state, overrides: without(state.overrides, key) } : state;
  const item = derivePlan(bare)
    .plan.sessions.find((candidate) => candidate.id === sessionId)
    ?.items.find((candidate) => candidate.exerciseId === exerciseId);
  const p = item?.prescription;
  return p && (p.type === 'timed' ? p.seconds : p.reps);
}

/**
 * Logs the reps (or seconds) really done in one set; `null` takes the set back.
 *
 * - The number is kept between 0 and min(60, 2 × planned); 0 is a failed set.
 * - The reps done feed the engine through the override of the exercise
 *   (spec v2 §7.2); correcting a set recomputes it and the history.
 * - Finishing the last set of an exercise records its result; finishing the
 *   last set of the session marks the session as done and records all of it.
 */
export function logSet(
  { state, history, setLogs }: Snapshot,
  sessionId: IsoDate,
  exerciseId: string,
  index: number,
  done: number | null,
): Patch {
  const session = derivePlan(state).plan.sessions.find((candidate) => candidate.id === sessionId);
  const item = session?.items.find((candidate) => candidate.exerciseId === exerciseId);
  const planned = plannedOf(state, sessionId, exerciseId);
  if (!session || !item || planned === undefined || index < 0 || index >= item.sets) return {};

  const logs = Array.from(
    { length: item.sets },
    (_, i) => setLogs[sessionId]?.[exerciseId]?.[i] ?? null,
  );
  logs[index] =
    done === null ? null : Math.max(0, Math.min(Math.round(done), Math.min(MAX_SET, 2 * planned)));
  const nextLogs: SetLogs = {
    ...setLogs,
    [sessionId]: { ...setLogs[sessionId], [exerciseId]: logs },
  };

  // The user's own weight is kept; reps and rating follow from the sets.
  const key = overrideKey(exerciseId, sessionId);
  const weight = state.overrides[key]?.weight;
  const override: Override = {
    ...(weight !== undefined && { weight }),
    ...overrideFromSets(planned, logs),
  };
  const withOverride: AppState = {
    ...state,
    overrides:
      Object.keys(override).length > 0
        ? { ...state.overrides, [key]: override }
        : without(state.overrides, key),
  };

  const after = derivePlan(withOverride).plan.sessions.find(
    (candidate) => candidate.id === sessionId,
  );
  const current = after?.items.find((candidate) => candidate.exerciseId === exerciseId);
  if (!after || !current) return {};
  const count = completedSets(nextLogs, sessionId, current);

  if (logs[index] === null) {
    const recorded = history.some((e) => e.sessionId === sessionId && e.exerciseId === exerciseId);
    return {
      state: withOverride,
      setLogs: nextLogs,
      history: recorded
        ? replaceEntry(history, sessionId, exerciseId, historyEntry(after, current, count))
        : history,
    };
  }

  const sessionComplete = after.items.every(
    (other) => completedSets(nextLogs, sessionId, other) >= other.sets,
  );
  if (sessionComplete) {
    const nextState: AppState = {
      ...withOverride,
      done: { ...state.done, [sessionId]: true },
      skipped: without(state.skipped, sessionId),
    };
    const recorded = recordSession(history, after, nextLogs);
    return {
      state: withLevelUp(nextState, recorded, sessionId),
      setLogs: nextLogs,
      history: recorded,
    };
  }

  return {
    state: withOverride,
    setLogs: nextLogs,
    history:
      count >= current.sets
        ? replaceEntry(history, sessionId, exerciseId, historyEntry(after, current, count))
        : history,
  };
}

/** Ticks a set as planned or takes it back; a thin wrapper of `logSet` for the session screen. */
export function toggleSet(
  snapshot: Snapshot,
  sessionId: IsoDate,
  exerciseId: string,
  index: number,
): Patch {
  const ticked = snapshot.setLogs[sessionId]?.[exerciseId]?.[index] != null;
  return logSet(
    snapshot,
    sessionId,
    exerciseId,
    index,
    ticked ? null : (plannedOf(snapshot.state, sessionId, exerciseId) ?? null),
  );
}

/** How a finished session felt; `null` clears it (spec v2 §7.2). */
export function setEndFeedback(
  { state }: Snapshot,
  sessionId: IsoDate,
  feedback: EndFeedback | null,
): Patch {
  return {
    state: {
      ...state,
      endFeedback:
        feedback === null
          ? without(state.endFeedback, sessionId)
          : { ...state.endFeedback, [sessionId]: feedback },
    },
  };
}
