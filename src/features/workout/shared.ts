import type { Exercise } from '@/data';
import type { LoadedItem } from '@/engine';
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

/** What was logged for each set of an exercise of a session; null where nothing was. */
export const logsOf = (logs: SetLogs, sessionId: string, item: LoadedItem) =>
  Array.from({ length: item.sets }, (_, i) => logs[sessionId]?.[item.exerciseId]?.[i] ?? null);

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
