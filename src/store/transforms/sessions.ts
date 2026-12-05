import {
  addDays,
  diffDays,
  type HistoryEntry,
  historyEntry,
  type IsoDate,
  isTeen,
  levelsAt,
  levelUp,
  type LoadedSession,
  MAX_HOLD_SECONDS,
  nextBlock,
  PROGRESSION,
  type Zone,
} from '@/engine';

import { CATALOG } from '../catalog';
import { derivePlan, engineState } from '../derived';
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
      // The partner has the kit of the owner, whatever their own state says.
      equipment: engineState(state).equipment,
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

/**
 * Ends the easier-variant swaps that earned it after a session was recorded: when the easier variant
 * reached the range maximum in all of its sets in each of its last 2 sessions in a row (3 for 14-17;
 * for a hold, the 60 s of the counter), the original comes back from the next session. Sessions
 * without a logged set (`assumed`) never count.
 */
export function withSwapReturn(
  state: AppState,
  history: readonly HistoryEntry[],
  setLogs: SetLogs,
  sessionId: IsoDate,
): AppState {
  const swaps = state.easierSwaps;
  if (!swaps?.some((w) => w.until === undefined)) return state;
  const needed = isTeen(state.profile.age) ? PROGRESSION.sessionsMinor : PROGRESSION.sessions;
  const sessions = derivePlan(state).plan.sessions;
  const ended = swaps.map((w) => {
    if (w.until !== undefined) return w;
    const last = history
      .filter((e) => e.exerciseId === w.easierId && e.sessionId >= w.from && !e.assumed)
      .sort((a, b) => (a.sessionId < b.sessionId ? -1 : 1))
      .slice(-needed);
    const atMax = (e: HistoryEntry): boolean => {
      const item = sessions
        .find((s) => s.id === e.sessionId)
        ?.items.find((i) => i.exerciseId === w.easierId);
      const logs = setLogs[e.sessionId]?.[w.easierId];
      if (!item || !logs) return false;
      const max = item.prescription.type === 'timed' ? MAX_HOLD_SECONDS : item.reps.max;
      return (
        logs.length >= item.sets && logs.slice(0, item.sets).every((n) => n !== null && n >= max)
      );
    };
    return last.length === needed && last.every(atMax) ? { ...w, until: sessionId } : w;
  });
  return ended.some((w, i) => w !== swaps[i]) ? { ...state, easierSwaps: ended } : state;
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
  const swapped = withSwapReturn(next, recorded, setLogs, sessionId);
  return { state: withLevelUp(swapped, recorded, sessionId), history: recorded };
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
  const swapped = withSwapReturn(next, recorded, setLogs, sessionId);
  return { state: withLevelUp(swapped, recorded, sessionId), history: recorded };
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
