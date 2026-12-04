import { type HistoryEntry, historyEntry, type IsoDate, overrideKey, type SlotKey } from '@/engine';

import { derivePlan } from '../derived';
import type { AppState } from '../schema';
import type { Patch, Snapshot } from '../types';

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

/**
 * Keeps the history in step with an edit: if a result was already recorded
 * for this exercise in this session, it is rewritten from the new numbers.
 */
function rerecord(
  history: HistoryEntry[],
  state: AppState,
  sessionId: IsoDate,
  exerciseId: string,
): HistoryEntry[] {
  const index = history.findIndex(
    (entry) => entry.sessionId === sessionId && entry.exerciseId === exerciseId,
  );
  const recorded = history[index];
  if (!recorded) return history;

  const session = derivePlan(state).plan.sessions.find((s) => s.id === sessionId);
  const item = session?.items.find((i) => i.exerciseId === exerciseId);
  const updated = session && item ? historyEntry(session, item, recorded.sets) : undefined;
  if (!updated) return history;
  return history.map((entry, i) => (i === index ? updated : entry));
}

/** Puts an exercise into a template slot, or returns the slot to automatic choice. */
export function swapExercise({ state }: Snapshot, slot: SlotKey, exerciseId: string | null): Patch {
  const swaps =
    exerciseId === null ? without(state.swaps, slot) : { ...state.swaps, [slot]: exerciseId };
  return { state: { ...state, swaps } };
}

/**
 * After 0 reps: the easier variant of an exercise from this session on. Earlier sessions stay as they
 * were; what was logged for the original in this session (sets, edit, history) is dropped, so the 0
 * counts for nothing. The original comes back when the easier one has reached its range maximum in all
 * sets for 2 sessions in a row (3 for 14-17), see `withSwapReturn`.
 */
export function swapToEasier(
  { state, history, setLogs }: Snapshot,
  sessionId: IsoDate,
  exerciseId: string,
  easierId: string,
): Patch {
  const open = state.easierSwaps?.some((w) => w.exerciseId === exerciseId && w.until === undefined);
  const key = overrideKey(exerciseId, sessionId);
  const { [exerciseId]: _dropped, ...kept } = setLogs[sessionId] ?? {};
  const next: AppState = {
    ...state,
    easierSwaps: [
      ...(state.easierSwaps ?? []),
      ...(open ? [] : [{ exerciseId, easierId, from: sessionId }]),
    ],
    overrides: without(state.overrides, key),
  };
  return {
    state: next,
    setLogs:
      Object.keys(kept).length > 0
        ? { ...setLogs, [sessionId]: kept }
        : without(setLogs, sessionId),
    history: history.filter((e) => !(e.sessionId === sessionId && e.exerciseId === exerciseId)),
  };
}

/**
 * Takes an easier-variant swap back (it was chosen by mistake): the original returns from the
 * current session on, from the estimate it had before; the past sessions stay as recorded. What was
 * logged for the easier variant in this session is dropped. The swap that started in this very
 * session simply disappears. Refused (no-op) when a session already done, from this one on, used
 * the swap.
 */
export function undoEasierSwap(
  { state, history, setLogs }: Snapshot,
  sessionId: IsoDate,
  exerciseId: string,
): Patch {
  const swap = state.easierSwaps?.find(
    (w) => w.exerciseId === exerciseId && w.until === undefined && w.from <= sessionId,
  );
  if (!swap) return {};
  // Taking the swap back from a session on rewrites it: refused when a session already done from
  // there on used the swap (its logs and history would be erased or orphaned).
  if (Object.keys(state.done).some((id) => id >= sessionId && id >= swap.from)) return {};
  const sessions = derivePlan(state).plan.sessions;
  const before = sessions.filter((s) => s.id < sessionId).at(-1)?.id;
  const easierSwaps = (state.easierSwaps ?? []).flatMap((w) =>
    w !== swap ? [w] : before && before >= w.from ? [{ ...w, until: before, undone: true }] : [],
  );
  const { [swap.easierId]: _dropped, ...kept } = setLogs[sessionId] ?? {};
  return {
    state: {
      ...state,
      easierSwaps,
      overrides: without(state.overrides, overrideKey(swap.easierId, sessionId)),
    },
    setLogs:
      Object.keys(kept).length > 0
        ? { ...setLogs, [sessionId]: kept }
        : without(setLogs, sessionId),
    history: history.filter((e) => !(e.sessionId === sessionId && e.exerciseId === swap.easierId)),
  };
}

/** Removes an exercise from every workout until it is restored. */
export function excludeExercise({ state }: Snapshot, exerciseId: string): Patch {
  return { state: { ...state, excluded: { ...state.excluded, [exerciseId]: true } } };
}

export function restoreExercise({ state }: Snapshot, exerciseId: string): Patch {
  return { state: { ...state, excluded: without(state.excluded, exerciseId) } };
}

/**
 * Records what the user actually did (or will do) for an exercise in a
 * session. `reps` holds seconds for timed exercises. A rating given earlier
 * is kept.
 */
export function editPrescription(
  { state, history }: Snapshot,
  exerciseId: string,
  sessionId: IsoDate,
  values: { weight?: number; reps: number },
): Patch {
  const key = overrideKey(exerciseId, sessionId);
  const next: AppState = {
    ...state,
    overrides: { ...state.overrides, [key]: { ...state.overrides[key], ...values } },
  };
  return { state: next, history: rerecord(history, next, sessionId, exerciseId) };
}

/** Drops the edit and the rating of an exercise in a session. */
export function restoreCalculation(
  { state, history }: Snapshot,
  exerciseId: string,
  sessionId: IsoDate,
): Patch {
  const next: AppState = {
    ...state,
    overrides: without(state.overrides, overrideKey(exerciseId, sessionId)),
  };
  return { state: next, history: rerecord(history, next, sessionId, exerciseId) };
}
