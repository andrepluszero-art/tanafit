import type { HistoryEntry } from '@/engine';

import type { AppState, WorkoutLog } from './schema';

/** Sets of the active person: session id → exercise id → reps or seconds done per set, null = not done. */
export type SetLogs = Record<string, Record<string, (number | null)[]>>;

/** Everything the store holds that is persisted (photos are loaded separately). */
export type Snapshot = {
  state: AppState;
  history: HistoryEntry[];
  setLogs: SetLogs;
  workouts: WorkoutLog[];
};

/** A partial update returned by a transform. Omitted parts stay untouched. */
export type Patch = Partial<Snapshot>;
