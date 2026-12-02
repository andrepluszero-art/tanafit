import {
  addDays,
  diffDays,
  type HistoryEntry,
  historyEntry,
  type IsoDate,
  levelsAt,
  levelUp,
  type LoadedSession,
  nextBlock,
  type Zone,
} from '@/engine';

import { CATALOG } from '../catalog';
import { derivePlan } from '../derived';
import type { AppState } from '../schema';
import { completedSets } from '../selectors';
import type { Patch, SetLogs, Snapshot } from '../types';

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

/**
 * History rows for a finished session, replacing what was recorded for it
 * before. An exercise counts with the sets that were ticked, or with all of
 * its sets when the session was marked as done without ticking them. The
 * exercises in `skipped` (skipped during the workout) leave no record.
 */
export function recordSession(
  history: readonly HistoryEntry[],
  session: LoadedSession,
  setLogs: SetLogs,
  skipped: readonly string[] = [],
): HistoryEntry[] {
  const entries = session.items.flatMap((item) => {
    if (skipped.includes(item.exerciseId)) return [];
    const ticked = completedSets(setLogs, session.id, item);
    // No logged set: kept at the planned reps for the history, but flagged so it never raises a level.
    return historyEntry(session, item, ticked > 0 ? ticked : item.sets, ticked === 0) ?? [];
  });
  return [...history.filter((entry) => entry.sessionId !== session.id), ...entries];
}

/**
 * Raises the zone levels that earned it (spec v2 §6.3) after a session was
 * recorded. The new levels start the day after that session: sessions already
 * done keep what was planned for them.
 */
export function withLevelUp(
  state: AppState,
  history: readonly HistoryEntry[],
  sessionId: IsoDate,
): AppState {
  const levels = levelUp(
    {
      levels: state.profile.levels,
      levelHistory: state.profile.levelHistory,
      age: state.profile.age,
      goal: state.profile.goal,
      equipment: state.equipment,
    },
    history,
    CATALOG,
  );
  const current = levelsAt(state.profile, '9999-12-31');
  if (Object.keys(levels).every((zone) => levels[zone as Zone] === current[zone as Zone]))
    return state;
  const entry = { from: addDays(sessionId, 1), levels };
  return {
    ...state,
    profile: { ...state.profile, levelHistory: [...(state.profile.levelHistory ?? []), entry] },
  };
}

function findSession(state: AppState, sessionId: IsoDate): LoadedSession | undefined {
  return derivePlan(state).plan.sessions.find((session) => session.id === sessionId);
}

/** Marks a session as done after a workout in which some exercises were skipped: they are not recorded. */
export function completeSession(
  { state, history, setLogs }: Snapshot,
  sessionId: IsoDate,
  skipped: readonly string[],
): Patch {
  const next: AppState = {
    ...state,
    done: { ...state.done, [sessionId]: true },
    skipped: without(state.skipped, sessionId),
  };
  const session = findSession(next, sessionId);
  if (!session) return {};
  const recorded = recordSession(history, session, setLogs, skipped);
  return { state: withLevelUp(next, recorded, sessionId), history: recorded };
}

/** Marks a session as done (recording its results) or takes that back. */
export function toggleSessionDone(
  { state, history, setLogs }: Snapshot,
  sessionId: IsoDate,
): Patch {
  if (state.done[sessionId]) {
    return {
      state: { ...state, done: without(state.done, sessionId) },
      history: history.filter((entry) => entry.sessionId !== sessionId),
    };
  }

  const next: AppState = {
    ...state,
    done: { ...state.done, [sessionId]: true },
    skipped: without(state.skipped, sessionId),
  };
  const session = findSession(next, sessionId);
  const recorded = session ? recordSession(history, session, setLogs) : history;
  return { state: withLevelUp(next, recorded, sessionId), history: recorded };
}

/**
 * Starts the next training block: capacities reached in this one are carried
 * over, edits and shifts are cleared, the load scale returns to 100 % and the
 * plan restarts on the following Monday.
 */
export function startNextBlock({ state }: Snapshot, today: IsoDate): Patch {
  const { carried, start } = nextBlock(derivePlan(state).plan, state, CATALOG, today);
  return {
    state: {
      ...state,
      carried: Object.fromEntries(
        Object.entries(carried).filter(
          (entry): entry is [string, number] => entry[1] !== undefined,
        ),
      ),
      schedule: { ...state.schedule, start },
      shifts: [],
      overrides: {},
      loadScale: 1,
      block: state.block + 1,
    },
  };
}

/**
 * Moves a missed session to today. Every session planned on or after it
 * shifts forward by the same number of days, so the order and the spacing of
 * the plan are preserved.
 */
export function moveSessionToToday({ state }: Snapshot, sessionId: IsoDate, today: IsoDate): Patch {
  const session = findSession(state, sessionId);
  if (!session) return {};
  const days = diffDays(session.date, today);
  if (days <= 0) return {};
  return { state: { ...state, shifts: [...state.shifts, { at: sessionId, days }] } };
}

/** Leaves a session out of the plan without doing it. */
export function skipSession({ state }: Snapshot, sessionId: IsoDate): Patch {
  return { state: { ...state, skipped: { ...state.skipped, [sessionId]: true } } };
}

export function unskipSession({ state }: Snapshot, sessionId: IsoDate): Patch {
  return { state: { ...state, skipped: without(state.skipped, sessionId) } };
}
