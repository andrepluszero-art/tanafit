import Dexie, { type Table } from 'dexie';

import type { HistoryEntry } from '@/engine';

import type { Photo, SetLog, WorkoutLog } from './schema';

/** A stored row: the data plus the person it belongs to. */
export type Row<T> = T & { personId: string };

/** One row of the `state` table per person; the id is the person id. */
export type StateRow = { id: string; data: unknown; updatedAt: number };

/**
 * IndexedDB layout. The main state is one small document per person; history,
 * set logs, workouts and photos live in their own tables, keyed by person, so
 * that saving the state stays cheap.
 */
export class TanafitDb extends Dexie {
  state!: Table<StateRow, string>;
  history!: Table<Row<HistoryEntry>, [string, string, string]>;
  setLogs!: Table<Row<SetLog>, [string, string]>;
  photos!: Table<Row<Photo>, string>;
  workouts!: Table<Row<WorkoutLog>, [string, string]>;

  constructor(name = 'tanafit-v2') {
    super(name);
    this.version(1).stores({
      state: 'id',
      history: '[personId+exerciseId+sessionId], personId, sessionId, date',
      setLogs: '[personId+sessionId], personId',
      workouts: '[personId+id], personId, date, kind',
      photos: 'id, personId, date, pose',
    });
  }
}

/** Deletes the database of version 1 (name `tanafit`) if it exists; true when it did. */
export async function resetV1Database(): Promise<boolean> {
  if (!(await Dexie.exists('tanafit'))) return false;
  await Dexie.delete('tanafit');
  return true;
}
